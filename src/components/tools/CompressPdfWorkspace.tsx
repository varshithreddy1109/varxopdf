import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Minimize2, RotateCcw } from 'lucide-react';
import { consumeHandoffFile } from '@/lib/pdf/handoff';
import {
  bytesToPdfBlob,
  compressPdfByRasterizing,
  formatOutputFilename,
  inspectPdfBytes,
  runPdfWorkerTask,
  validatePdfFile,
} from '@/lib/pdf';
import type { CompressMode, ProcessingProgress, ProcessingResult } from '@/lib/pdf/types';
import { formatBytes } from '@/lib/utils';
import { ErrorAlert } from '@/components/workspace/ErrorAlert';
import { FileDropzone } from '@/components/workspace/FileDropzone';
import { ProgressBar } from '@/components/workspace/ProgressBar';
import { ResultPanel } from '@/components/workspace/ResultPanel';

const MODE_OPTIONS: Array<{
  id: CompressMode;
  label: string;
  summary: string;
  preservesText: boolean;
}> = [
  {
    id: 'structural',
    label: 'Lossless cleanup',
    summary: 'Repacks object streams & optionally strips metadata. Keeps selectable text.',
    preservesText: true,
  },
  {
    id: 'balanced',
    label: 'Balanced (image-based)',
    summary: 'Re-renders pages at 1.35× JPEG (72% quality). Good for scans & photo PDFs.',
    preservesText: false,
  },
  {
    id: 'strong',
    label: 'Strong (image-based)',
    summary: 'Re-renders pages at 1.0× JPEG (55% quality). Maximum shrink for large scans.',
    preservesText: false,
  },
];

export function CompressPdfWorkspace() {
  const [sourceFile, setSourceFile] = useState<{
    name: string;
    size: number;
    pageCount: number;
    bytes: Uint8Array;
  } | null>(null);
  const [mode, setMode] = useState<CompressMode>('structural');
  const [stripMetadata, setStripMetadata] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState<ProcessingProgress | null>(null);
  const [result, setResult] = useState<ProcessingResult | null>(null);
  const handoffCheckedRef = useRef(false);

  useEffect(() => {
    if (handoffCheckedRef.current) return;
    handoffCheckedRef.current = true;
    void consumeHandoffFile().then((file) => {
      if (file) void handleFile([file]);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
      const { pageCount } = await inspectPdfBytes(bytes, file.name);
      setSourceFile({ name: file.name, size: file.size, pageCount, bytes });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to read PDF.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleCompress = async () => {
    if (!sourceFile) return;
    setError(null);
    setIsProcessing(true);
    setProgress({ stage: 'loading', percent: 5, message: 'Analyzing PDF…' });

    try {
      const output =
        mode === 'structural'
          ? await runPdfWorkerTask(
              {
                type: 'compress-structural',
                bytes: sourceFile.bytes,
                stripMetadata,
              },
              setProgress,
            )
          : await compressPdfByRasterizing(sourceFile.bytes, mode, setProgress);

      const blob = bytesToPdfBlob(output.bytes);
      const reduced = sourceFile.size - blob.size;
      const pctChange = (reduced / Math.max(sourceFile.size, 1)) * 100;

      let note: string;
      if (reduced <= 0) {
        note =
          mode === 'structural'
            ? 'This PDF is already tightly packed—lossless cleanup produced no meaningful reduction. For scanned or image-heavy files, try Balanced or Strong mode.'
            : 'Re-encoding did not reduce this file’s size (common for small vector/text PDFs). Try Lossless cleanup or keep the original file.';
      } else if (pctChange < 5) {
        note = `Only a small reduction (${pctChange.toFixed(1)}%) was achieved because this document is already compact.`;
      } else if (mode !== 'structural') {
        note = `Saved ${formatBytes(reduced)} using image-based page optimization. Note that text in this output is rasterized.`;
      } else {
        note = `Saved ${formatBytes(reduced)} using lossless structural optimization while preserving selectable text.`;
      }

      setResult({
        blob,
        filename: formatOutputFilename(sourceFile.name, 'compressed', 'pdf'),
        mimeType: 'application/pdf',
        size: blob.size,
        originalSize: sourceFile.size,
        outputType: 'pdf',
        pageCount: output.pageCount ?? sourceFile.pageCount,
        note,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to compress PDF.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleReset = () => {
    setSourceFile(null);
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
          label={isLoading ? 'Analyzing PDF…' : 'Drop a PDF file here to compress'}
          hint="Choose lossless structural cleanup or image-based downsampling. Shows real original vs. output file sizes."
          buttonLabel={isLoading ? 'Reading…' : 'Select PDF file'}
          onFiles={(files) => void handleFile(files)}
        />
      ) : (
        <div className="space-y-4">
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
                  {formatBytes(sourceFile.size)} original size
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

            <div className="mt-4">
              <p className="mb-2 text-xs font-semibold text-navy-950">Optimization mode</p>
              <div className="grid gap-2.5 md:grid-cols-3" role="radiogroup" aria-label="Compression mode">
                {MODE_OPTIONS.map((option) => {
                  const selected = mode === option.id;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => setMode(option.id)}
                      className={`rounded-md border p-3.5 text-left transition-colors ${
                        selected
                          ? 'border-navy-950 bg-navy-950 text-white'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300'
                      }`}
                    >
                      <span className="block text-xs font-semibold">{option.label}</span>
                      <span
                        className={`mt-1 block text-[11px] leading-relaxed ${
                          selected ? 'text-slate-300' : 'text-slate-600'
                        }`}
                      >
                        {option.summary}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {mode === 'structural' ? (
              <label className="mt-4 flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={stripMetadata}
                  onChange={(event) => setStripMetadata(event.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-accent-600 focus:ring-accent-600"
                />
                <span>Strip document metadata fields (title, author, producer, keywords)</span>
              </label>
            ) : (
              <div className="mt-4 flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                <p>
                  Image-based modes render each page as a JPEG image to shrink heavy scans. Text will no longer be selectable or searchable in the output.
                </p>
              </div>
            )}
          </div>

          {isProcessing && progress && <ProgressBar progress={progress} />}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
            <p className="text-xs text-slate-600">
              Actual file sizes are compared after optimization—results are never estimated or fabricated.
            </p>
            <button
              type="button"
              disabled={isProcessing}
              onClick={() => void handleCompress()}
              className="inline-flex h-10.5 items-center gap-2 rounded-md bg-navy-950 px-5 text-sm font-semibold text-white transition-colors hover:bg-navy-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Minimize2 className="h-4 w-4" aria-hidden="true" />
              <span>{isProcessing ? 'Compressing…' : 'Compress PDF'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
