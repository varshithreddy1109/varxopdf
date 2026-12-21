import { useState } from 'react';
import { Eye, EyeOff, Lock, RotateCcw, ShieldCheck } from 'lucide-react';
import {
  bytesToPdfBlob,
  detectPdfEncryption,
  formatOutputFilename,
  inspectPdfBytes,
  runPdfWorkerTask,
  validatePdfFile,
} from '@/lib/pdf';
import type { ProcessingProgress, ProcessingResult } from '@/lib/pdf/types';
import { formatBytes } from '@/lib/utils';
import { ErrorAlert } from '@/components/workspace/ErrorAlert';
import { FileDropzone } from '@/components/workspace/FileDropzone';
import { ProgressBar } from '@/components/workspace/ProgressBar';
import { ResultPanel } from '@/components/workspace/ResultPanel';

export function ProtectPdfWorkspace() {
  const [sourceFile, setSourceFile] = useState<{
    name: string;
    size: number;
    pageCount: number;
    bytes: Uint8Array;
  } | null>(null);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [ownerPassword, setOwnerPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [allowPrinting, setAllowPrinting] = useState(true);
  const [allowCopying, setAllowCopying] = useState(false);
  const [allowModifying, setAllowModifying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState<ProcessingProgress | null>(null);
  const [result, setResult] = useState<ProcessingResult | null>(null);

  const handleFile = async (files: File[]) => {
    const file = files[0];
    if (!file) return;

    setError(null);
    setResult(null);

    const check = validatePdfFile(file);
    if (!check.valid) {
      setError(check.error ?? 'Invalid PDF file.');
      return;
    }

    setIsLoading(true);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const encrypted = await detectPdfEncryption(bytes);
      if (encrypted) {
        setError(
          `“${file.name}” is already password-protected. Unlock it first before applying a new password.`,
        );
        return;
      }
      const { pageCount } = await inspectPdfBytes(bytes, file.name);
      setSourceFile({ name: file.name, size: file.size, pageCount, bytes });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to inspect PDF.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleProtect = async (event: React.SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!sourceFile) return;

    if (password.length < 4) {
      setError('Use a password of at least 4 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match. Re-enter both fields.');
      return;
    }

    setError(null);
    setIsProcessing(true);
    setProgress({ stage: 'loading', percent: 5, message: 'Preparing encryption…' });

    try {
      const output = await runPdfWorkerTask(
        {
          type: 'protect',
          bytes: sourceFile.bytes,
          options: {
            userPassword: password,
            ownerPassword: ownerPassword.trim() || undefined,
            permissions: {
              printing: allowPrinting,
              copying: allowCopying,
              modifying: allowModifying,
            },
          },
        },
        setProgress,
      );

      const blob = bytesToPdfBlob(output.bytes);
      setResult({
        blob,
        filename: formatOutputFilename(sourceFile.name, 'protected', 'pdf'),
        mimeType: 'application/pdf',
        size: blob.size,
        outputType: 'pdf',
        pageCount: output.pageCount ?? sourceFile.pageCount,
        note: 'Encrypted with AES-256 (ISO 32000-2). Verified locally that the output requires your password to open and unlocks cleanly with it.',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to encrypt PDF.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleReset = () => {
    setSourceFile(null);
    setPassword('');
    setConfirmPassword('');
    setOwnerPassword('');
    setError(null);
    setProgress(null);
    setResult(null);
  };

  return (
    <div className="space-y-4">
      {error && <ErrorAlert message={error} onDismiss={() => setError(null)} />}

      {result ? (
        <ResultPanel
          result={result}
          onBackToEdit={() => {
            setResult(null);
            setProgress(null);
          }}
          onReset={handleReset}
        />
      ) : !sourceFile ? (
        <FileDropzone
          accept=".pdf,application/pdf"
          disabled={isLoading}
          label={isLoading ? 'Checking PDF…' : 'Drop a PDF file here to encrypt'}
          hint="Applies genuine AES-256 password encryption locally inside your browser. Passwords never leave your device."
          buttonLabel={isLoading ? 'Loading…' : 'Select PDF file'}
          onFiles={(files) => void handleFile(files)}
        />
      ) : (
        <form onSubmit={(e) => void handleProtect(e)} className="space-y-4">
          <div className="rounded-md border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div className="min-w-0">
                <p
                  className="truncate text-sm font-semibold text-navy-950"
                  title={sourceFile.name}
                >
                  {sourceFile.name}
                </p>
                <p className="text-xs text-slate-500 tabular-nums">
                  {sourceFile.pageCount} page{sourceFile.pageCount === 1 ? '' : 's'} ·{' '}
                  {formatBytes(sourceFile.size)}
                </p>
              </div>
              <button
                type="button"
                disabled={isProcessing}
                onClick={handleReset}
                className="inline-flex h-8.5 items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 hover:text-navy-950"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Choose different PDF</span>
              </button>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="protect-password" className="mb-1 block text-xs font-semibold text-navy-950">
                  Open password
                </label>
                <div className="relative">
                  <input
                    id="protect-password"
                    type={showPasswords ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="new-password"
                    required
                    minLength={4}
                    placeholder="Enter strong password"
                    className="h-9.5 w-full rounded-md border border-slate-300 bg-white pr-9 pl-3 text-xs text-navy-950 focus:border-accent-600 focus:ring-2 focus:ring-accent-600/20 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPasswords((v) => !v)}
                    aria-label={showPasswords ? 'Hide passwords' : 'Show passwords'}
                    className="absolute top-1/2 right-2 -translate-y-1/2 text-slate-500 hover:text-navy-950"
                  >
                    {showPasswords ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="protect-confirm" className="mb-1 block text-xs font-semibold text-navy-950">
                  Confirm password
                </label>
                <input
                  id="protect-confirm"
                  type={showPasswords ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  autoComplete="new-password"
                  required
                  minLength={4}
                  placeholder="Re-enter password"
                  className="h-9.5 w-full rounded-md border border-slate-300 bg-white px-3 text-xs text-navy-950 focus:border-accent-600 focus:ring-2 focus:ring-accent-600/20 focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="protect-owner" className="mb-1 block text-xs font-semibold text-navy-950">
                  Permissions password <span className="font-normal text-slate-500">(optional — defaults to open password)</span>
                </label>
                <input
                  id="protect-owner"
                  type={showPasswords ? 'text' : 'password'}
                  value={ownerPassword}
                  onChange={(e) => setOwnerPassword(e.target.value)}
                  autoComplete="new-password"
                  placeholder="Optional owner password"
                  className="h-9.5 w-full rounded-md border border-slate-300 bg-white px-3 text-xs text-navy-950 focus:border-accent-600 focus:ring-2 focus:ring-accent-600/20 focus:outline-none"
                />
              </div>
            </div>

            <fieldset className="mt-4 border-t border-slate-100 pt-3">
              <legend className="text-xs font-semibold text-navy-950">
                User permissions after opening
              </legend>
              <div className="mt-2 flex flex-wrap gap-4 text-xs text-slate-700">
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={allowPrinting}
                    onChange={(e) => setAllowPrinting(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-accent-600"
                  />
                  Allow printing
                </label>
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={allowCopying}
                    onChange={(e) => setAllowCopying(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-accent-600"
                  />
                  Allow copying text
                </label>
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={allowModifying}
                    onChange={(e) => setAllowModifying(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-accent-600"
                  />
                  Allow editing &amp; forms
                </label>
              </div>
            </fieldset>
          </div>

          {isProcessing && progress && <ProgressBar progress={progress} />}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
            <p className="inline-flex items-center gap-1.5 text-xs text-slate-600">
              <ShieldCheck className="h-4 w-4 shrink-0 text-accent-700" aria-hidden="true" />
              AES-256 encryption verified in-browser immediately before download.
            </p>
            <button
              type="submit"
              disabled={isProcessing || !password || !confirmPassword}
              className="inline-flex h-10.5 items-center gap-2 rounded-md bg-navy-950 px-5 text-sm font-semibold text-white transition-colors hover:bg-navy-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Lock className="h-4 w-4" aria-hidden="true" />
              <span>{isProcessing ? 'Encrypting…' : 'Encrypt & Download PDF'}</span>
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
