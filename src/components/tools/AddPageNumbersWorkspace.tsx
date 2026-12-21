import { useEffect, useMemo, useRef, useState } from 'react';
import { Hash, RotateCcw } from 'lucide-react';
import {
  bytesToPdfBlob,
  formatOutputFilename,
  inspectPdfBytes,
  parsePageRanges,
  renderPdfThumbnails,
  revokeObjectUrls,
  runPdfWorkerTask,
  validatePdfFile,
} from '@/lib/pdf';
import type {
  PageNumberFormat,
  PageNumberPosition,
  PdfThumbnail,
  ProcessingProgress,
  ProcessingResult,
} from '@/lib/pdf/types';
import { formatBytes } from '@/lib/utils';
import { ErrorAlert } from '@/components/workspace/ErrorAlert';
import { FileDropzone } from '@/components/workspace/FileDropzone';
import { ProgressBar } from '@/components/workspace/ProgressBar';
import { ResultPanel } from '@/components/workspace/ResultPanel';

const POSITIONS: Array<{ id: PageNumberPosition; label: string }> = [
  { id: 'top-left', label: 'Top left' },
  { id: 'top-center', label: 'Top center' },
  { id: 'top-right', label: 'Top right' },
  { id: 'bottom-left', label: 'Bottom left' },
  { id: 'bottom-center', label: 'Bottom center' },
  { id: 'bottom-right', label: 'Bottom right' },
];

export function AddPageNumbersWorkspace() {
  const [sourceFile, setSourceFile] = useState<{
    name: string;
    size: number;
    pageCount: number;
    bytes: Uint8Array;
  } | null>(null);
  const [previewThumb, setPreviewThumb] = useState<PdfThumbnail | null>(null);
  const [position, setPosition] = useState<PageNumberPosition>('bottom-center');
  const [format, setFormat] = useState<PageNumberFormat>('page-n-of-total');
  const [startNumber, setStartNumber] = useState(1);
  const [fontSize, setFontSize] = useState(11);
  const [margin, setMargin] = useState(24);
  const [rangeMode, setRangeMode] = useState<'all' | 'custom'>('all');
  const [rangeInput, setRangeInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState<ProcessingProgress | null>(null);
  const [result, setResult] = useState<ProcessingResult | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const thumbUrlsRef = useRef<string[]>([]);

  const cleanupThumbs = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    revokeObjectUrls(thumbUrlsRef.current);
    thumbUrlsRef.current = [];
  };

  useEffect(() => () => cleanupThumbs(), []);

  const parsedRange = useMemo(() => {
    if (!sourceFile) return { indices: [] as number[], error: undefined as string | undefined };
    if (rangeMode === 'all') {
      return {
        indices: Array.from({ length: sourceFile.pageCount }, (_, i) => i),
        error: undefined,
      };
    }
    return parsePageRanges(rangeInput, sourceFile.pageCount);
  }, [sourceFile, rangeMode, rangeInput]);

  const sampleLabel = useMemo(() => {
    const total = startNumber + Math.max(parsedRange.indices.length, 1) - 1;
    if (format === 'page-n') return `Page ${startNumber}`;
    if (format === 'n-of-total') return `${startNumber} / ${total}`;
    if (format === 'page-n-of-total') return `Page ${startNumber} of ${total}`;
    return `${startNumber}`;
  }, [format, startNumber, parsedRange.indices.length]);

  const handleFile = async (files: File[]) => {
    const file = files[0];
    if (!file) return;

    cleanupThumbs();
    setError(null);
    setResult(null);
    setPreviewThumb(null);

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
      setRangeInput(`1-${pageCount}`);

      const controller = new AbortController();
      abortRef.current = controller;
      await renderPdfThumbnails(bytes, {
        targetWidth: 360,
        signal: controller.signal,
        onThumbnail: (thumb) => {
          if (thumb.pageIndex === 0 && !controller.signal.aborted) {
            thumbUrlsRef.current.push(thumb.url);
            setPreviewThumb(thumb);
            controller.abort();
          } else {
            revokeObjectUrls([thumb.url]);
          }
        },
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load PDF.');
      setSourceFile(null);
    } finally {
      setIsLoading(false);
    }
  };

  const handleApply = async () => {
    if (!sourceFile) return;
    if (parsedRange.error || parsedRange.indices.length === 0) {
      setError(parsedRange.error ?? 'Select at least one page to number.');
      return;
    }

    setError(null);
    setIsProcessing(true);
    setProgress({ stage: 'loading', percent: 5, message: 'Preparing numbering job…' });

    try {
      const output = await runPdfWorkerTask(
        {
          type: 'page-numbers',
          bytes: sourceFile.bytes,
          options: {
            position,
            format,
            startNumber: Math.max(0, startNumber),
            fontSize,
            margin,
            pageIndices: parsedRange.indices,
          },
        },
        setProgress,
      );
      const blob = bytesToPdfBlob(output.bytes);
      setResult({
        blob,
        filename: formatOutputFilename(sourceFile.name, 'numbered', 'pdf'),
        mimeType: 'application/pdf',
        size: blob.size,
        outputType: 'pdf',
        pageCount: output.pageCount ?? sourceFile.pageCount,
        note: `Applied “${sampleLabel}” numbering across ${parsedRange.indices.length} page${parsedRange.indices.length === 1 ? '' : 's'}.`,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add page numbers.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleReset = () => {
    cleanupThumbs();
    setSourceFile(null);
    setPreviewThumb(null);
    setError(null);
    setProgress(null);
    setResult(null);
  };

  const overlayPosClass = (() => {
    const v = position.startsWith('top') ? 'top-3' : 'bottom-3';
    const h = position.endsWith('left')
      ? 'left-4 text-left'
      : position.endsWith('right')
        ? 'right-4 text-right'
        : 'left-1/2 -translate-x-1/2 text-center';
    return `${v} ${h}`;
  })();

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
          label={isLoading ? 'Loading PDF preview…' : 'Drop a PDF file here to add page numbers'}
          hint="Configure position, format, starting number, font size, margins, and target page range with a live preview."
          buttonLabel={isLoading ? 'Loading…' : 'Select PDF file'}
          onFiles={(files) => void handleFile(files)}
        />
      ) : (
        <div className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-12">
            {/* Settings Panel */}
            <div className="space-y-4 rounded-md border border-slate-200 bg-white p-4 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-navy-950" title={sourceFile.name}>
                    {sourceFile.name}
                  </p>
                  <p className="text-xs text-slate-500 tabular-nums">
                    {sourceFile.pageCount} page{sourceFile.pageCount === 1 ? '' : 's'} · {formatBytes(sourceFile.size)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleReset}
                  className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Change PDF
                </button>
              </div>

              <div>
                <p className="mb-1.5 text-xs font-semibold text-navy-950">Position</p>
                <div className="grid grid-cols-3 gap-1.5">
                  {POSITIONS.map((pos) => (
                    <button
                      key={pos.id}
                      type="button"
                      onClick={() => setPosition(pos.id)}
                      className={`rounded-md border px-2.5 py-2 text-[11px] font-semibold transition-colors ${
                        position === pos.id
                          ? 'border-navy-950 bg-navy-950 text-white'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300'
                      }`}
                    >
                      {pos.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="pn-format" className="mb-1 block text-xs font-semibold text-navy-950">
                    Format
                  </label>
                  <select
                    id="pn-format"
                    value={format}
                    onChange={(e) => setFormat(e.target.value as PageNumberFormat)}
                    className="h-9.5 w-full rounded-md border border-slate-300 bg-white px-2.5 text-xs text-navy-950"
                  >
                    <option value="number">1, 2, 3</option>
                    <option value="page-n">Page 1, Page 2</option>
                    <option value="n-of-total">1 / N, 2 / N</option>
                    <option value="page-n-of-total">Page 1 of N</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="pn-start" className="mb-1 block text-xs font-semibold text-navy-950">
                    Starting number
                  </label>
                  <input
                    id="pn-start"
                    type="number"
                    min={0}
                    max={9999}
                    value={startNumber}
                    onChange={(e) => setStartNumber(Math.max(0, Number(e.target.value) || 0))}
                    className="h-9.5 w-full rounded-md border border-slate-300 bg-white px-3 text-xs text-navy-950 tabular-nums"
                  />
                </div>

                <div>
                  <label htmlFor="pn-font-size" className="mb-1 block text-xs font-semibold text-navy-950">
                    Font size ({fontSize} pt)
                  </label>
                  <input
                    id="pn-font-size"
                    type="range"
                    min={8}
                    max={28}
                    value={fontSize}
                    onChange={(e) => setFontSize(Number(e.target.value))}
                    className="w-full accent-accent-600"
                  />
                </div>

                <div>
                  <label htmlFor="pn-margin" className="mb-1 block text-xs font-semibold text-navy-950">
                    Edge margin ({margin} pt)
                  </label>
                  <input
                    id="pn-margin"
                    type="range"
                    min={10}
                    max={72}
                    value={margin}
                    onChange={(e) => setMargin(Number(e.target.value))}
                    className="w-full accent-accent-600"
                  />
                </div>
              </div>

              <div className="border-t border-slate-100 pt-3">
                <p className="mb-1.5 text-xs font-semibold text-navy-950">Pages to number</p>
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <label className="flex cursor-pointer items-center gap-1.5">
                    <input
                      type="radio"
                      name="pn-range-mode"
                      checked={rangeMode === 'all'}
                      onChange={() => setRangeMode('all')}
                    />
                    All pages (1–{sourceFile.pageCount})
                  </label>
                  <label className="flex cursor-pointer items-center gap-1.5">
                    <input
                      type="radio"
                      name="pn-range-mode"
                      checked={rangeMode === 'custom'}
                      onChange={() => setRangeMode('custom')}
                    />
                    Custom range
                  </label>
                </div>
                {rangeMode === 'custom' && (
                  <div className="mt-2">
                    <input
                      type="text"
                      value={rangeInput}
                      onChange={(e) => setRangeInput(e.target.value)}
                      placeholder={`e.g. 2-${sourceFile.pageCount}`}
                      aria-label="Page range to number"
                      className="h-9 w-full rounded-md border border-slate-300 bg-white px-3 font-mono text-xs text-navy-950"
                    />
                    {parsedRange.error && (
                      <p className="mt-1 text-[11px] text-red-700">{parsedRange.error}</p>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Live Page 1 Preview */}
            <div className="flex flex-col rounded-md border border-slate-200 bg-white p-4 lg:col-span-5">
              <p className="mb-2 text-xs font-semibold text-navy-950">
                Preview (first page placement)
              </p>
              <div className="flex flex-1 items-center justify-center rounded border border-slate-100 bg-slate-100 p-4">
                <div className="relative inline-flex max-h-[340px] w-full max-w-[260px] items-center justify-center overflow-hidden border border-slate-300 bg-white shadow-xs">
                  {previewThumb ? (
                    <img
                      src={previewThumb.url}
                      alt="First page preview with page number placement"
                      className="max-h-[340px] w-full object-contain"
                    />
                  ) : (
                    <div className="flex h-[280px] w-full items-center justify-center text-xs text-slate-400">
                      Rendering preview…
                    </div>
                  )}
                  <span
                    className={`pointer-events-none absolute rounded bg-white/85 px-1.5 py-0.5 font-sans font-medium text-navy-950 shadow-2xs ${overlayPosClass}`}
                    style={{ fontSize: `${Math.max(9, Math.round(fontSize * 0.85))}px` }}
                  >
                    {sampleLabel}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {isProcessing && progress && <ProgressBar progress={progress} />}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
            <p className="text-xs text-slate-600 tabular-nums">
              {parsedRange.error
                ? 'Fix the page range above to continue.'
                : `Stamps “${sampleLabel}” across ${parsedRange.indices.length} page${parsedRange.indices.length === 1 ? '' : 's'}.`}
            </p>
            <button
              type="button"
              disabled={isProcessing || Boolean(parsedRange.error) || parsedRange.indices.length === 0}
              onClick={() => void handleApply()}
              className="inline-flex h-10.5 items-center gap-2 rounded-md bg-navy-950 px-5 text-sm font-semibold text-white transition-colors hover:bg-navy-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Hash className="h-4 w-4" aria-hidden="true" />
              <span>{isProcessing ? 'Numbering…' : 'Apply Page Numbers'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
