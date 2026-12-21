import { useState } from 'react';
import { Eye, EyeOff, RotateCcw, ShieldCheck, Unlock } from 'lucide-react';
import {
  bytesToPdfBlob,
  detectPdfEncryption,
  formatOutputFilename,
  runPdfWorkerTask,
  validatePdfFile,
} from '@/lib/pdf';
import type { ProcessingProgress, ProcessingResult } from '@/lib/pdf/types';
import { formatBytes } from '@/lib/utils';
import { ErrorAlert } from '@/components/workspace/ErrorAlert';
import { FileDropzone } from '@/components/workspace/FileDropzone';
import { ProgressBar } from '@/components/workspace/ProgressBar';
import { ResultPanel } from '@/components/workspace/ResultPanel';

export function UnlockPdfWorkspace() {
  const [sourceFile, setSourceFile] = useState<{
    name: string;
    size: number;
    bytes: Uint8Array;
  } | null>(null);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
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
    setPassword('');

    const check = validatePdfFile(file);
    if (!check.valid) {
      setError(check.error ?? 'Invalid PDF file.');
      return;
    }

    setIsLoading(true);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const encrypted = await detectPdfEncryption(bytes);
      if (!encrypted) {
        setError(`“${file.name}” is not password-protected—no unlocking is required.`);
        return;
      }
      setSourceFile({ name: file.name, size: file.size, bytes });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to read PDF.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleUnlock = async (event: React.SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!sourceFile) return;
    if (!password) {
      setError('Enter the password used to open this PDF.');
      return;
    }

    setError(null);
    setIsProcessing(true);
    setProgress({ stage: 'loading', percent: 10, message: 'Preparing decryption…' });

    try {
      const output = await runPdfWorkerTask(
        {
          type: 'unlock',
          bytes: sourceFile.bytes,
          password,
        },
        setProgress,
      );

      const blob = bytesToPdfBlob(output.bytes);
      setResult({
        blob,
        filename: formatOutputFilename(sourceFile.name, 'unlocked', 'pdf'),
        mimeType: 'application/pdf',
        size: blob.size,
        outputType: 'pdf',
        pageCount: output.pageCount,
        note: 'Decrypted locally and verified that the output opens without a password.',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to unlock PDF.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleReset = () => {
    setSourceFile(null);
    setPassword('');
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
          label={isLoading ? 'Checking encryption status…' : 'Drop an encrypted PDF here to unlock'}
          hint="Enter the correct opening password to remove encryption from PDFs you own. No password cracking or bypass."
          buttonLabel={isLoading ? 'Checking…' : 'Select encrypted PDF'}
          onFiles={(files) => void handleFile(files)}
        />
      ) : (
        <form onSubmit={(e) => void handleUnlock(e)} className="space-y-4">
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
                  Encrypted PDF · {formatBytes(sourceFile.size)}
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

            <div className="mt-4 max-w-md">
              <label htmlFor="unlock-password" className="mb-1 block text-xs font-semibold text-navy-950">
                Current PDF password
              </label>
              <div className="relative">
                <input
                  id="unlock-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  required
                  placeholder="Enter the password to decrypt"
                  className="h-10 w-full rounded-md border border-slate-300 bg-white pr-9 pl-3 text-xs text-navy-950 focus:border-accent-600 focus:ring-2 focus:ring-accent-600/20 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute top-1/2 right-2 -translate-y-1/2 text-slate-500 hover:text-navy-950"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
              <p className="mt-2 text-[11px] text-slate-500">
                Your password is checked strictly in local browser memory and is never sent anywhere.
              </p>
            </div>
          </div>

          {isProcessing && progress && <ProgressBar progress={progress} />}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
            <p className="inline-flex items-center gap-1.5 text-xs text-slate-600">
              <ShieldCheck className="h-4 w-4 shrink-0 text-accent-700" aria-hidden="true" />
              Requires the authorized password—no bypass or recovery attempted.
            </p>
            <button
              type="submit"
              disabled={isProcessing || !password}
              className="inline-flex h-10.5 items-center gap-2 rounded-md bg-navy-950 px-5 text-sm font-semibold text-white transition-colors hover:bg-navy-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Unlock className="h-4 w-4" aria-hidden="true" />
              <span>{isProcessing ? 'Decrypting…' : 'Unlock & Download PDF'}</span>
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
