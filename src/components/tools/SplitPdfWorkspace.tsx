import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, RotateCcw, Scissors } from 'lucide-react';
import { consumeHandoffFile } from '@/lib/pdf/handoff';
import {
  bytesToPdfBlob,
  bytesToZipBlob,
  formatOutputFilename,
  formatPageRanges,
  inspectPdfBytes,
  parsePageRanges,
  renderPdfThumbnails,
  revokeObjectUrls,
  runPdfWorkerTask,
  validatePdfFile,
} from '@/lib/pdf';
import type { PdfThumbnail, ProcessingProgress, ProcessingResult } from '@/lib/pdf/types';
import { formatBytes } from '@/lib/utils';
import { ErrorAlert } from '@/components/workspace/ErrorAlert';
import { FileDropzone } from '@/components/workspace/FileDropzone';
import { ProgressBar } from '@/components/workspace/ProgressBar';
import { ResultPanel } from '@/components/workspace/ResultPanel';

type SplitMode = 'extract' | 'individual';

export function SplitPdfWorkspace() {
  const [sourceFile, setSourceFile] = useState<{
    name: string;
    size: number;
    pageCount: number;
    bytes: Uint8Array;
  } | null>(null);
  const [thumbnails, setThumbnails] = useState<PdfThumbnail[]>([]);
  const [mode, setMode] = useState<SplitMode>('extract');
  const [selectedPages, setSelectedPages] = useState<Set<number>>(new Set());
  const [rangeInput, setRangeInput] = useState('');
  const [rangeError, setRangeError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isRendering, setIsRendering] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState<ProcessingProgress | null>(null);
  const [result, setResult] = useState<ProcessingResult | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const thumbUrlsRef = useRef<string[]>([]);
  const handoffCheckedRef = useRef(false);

  useEffect(() => {
    if (handoffCheckedRef.current) return;
    handoffCheckedRef.current = true;
    void consumeHandoffFile().then((file) => {
      if (file) void handleFile([file]);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const cleanupThumbs = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    revokeObjectUrls(thumbUrlsRef.current);
    thumbUrlsRef.current = [];
  };

  useEffect(() => {
    return () => cleanupThumbs();
  }, []);

  const sortedSelected = useMemo(
    () => Array.from(selectedPages).sort((a, b) => a - b),
    [selectedPages],
  );

  const handleFile = async (files: File[]) => {
    const file = files[0];
    if (!file) return;

    cleanupThumbs();
    setError(null);
    setRangeError(null);
    setResult(null);
    setThumbnails([]);
    setSelectedPages(new Set());
    setRangeInput('');

    const check = validatePdfFile(file);
    if (!check.valid) {
      setError(check.error ?? 'Invalid PDF file.');
      return;
    }

    setIsRendering(true);
    setProgress({ stage: 'loading', percent: 5, message: 'Reading PDF file…' });

    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const { pageCount } = await inspectPdfBytes(bytes, file.name);
      const initialSelection = new Set<number>(
        Array.from({ length: pageCount }, (_, i) => i),
      );
      setSourceFile({ name: file.name, size: file.size, pageCount, bytes });
      setSelectedPages(initialSelection);
      setRangeInput(formatPageRanges(Array.from(initialSelection)));

      const controller = new AbortController();
      abortRef.current = controller;

      await renderPdfThumbnails(bytes, {
        targetWidth: 220,
        signal: controller.signal,
        onProgress: setProgress,
        onThumbnail: (thumb) => {
          if (controller.signal.aborted) {
            revokeObjectUrls([thumb.url]);
            return;
          }
          thumbUrlsRef.current.push(thumb.url);
          setThumbnails((prev) => [...prev, thumb]);
        },
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load PDF.');
      setSourceFile(null);
    } finally {
      setIsRendering(false);
    }
  };

  const togglePage = (pageIndex: number) => {
    setSelectedPages((prev) => {
      const next = new Set(prev);
      if (next.has(pageIndex)) next.delete(pageIndex);
      else next.add(pageIndex);
      setRangeInput(formatPageRanges(Array.from(next)));
      setRangeError(null);
      return next;
    });
    setResult(null);
  };

  const handleRangeChange = (value: string) => {
    setRangeInput(value);
    setResult(null);
    if (!sourceFile) return;
    if (!value.trim()) {
      setSelectedPages(new Set());
      setRangeError(null);
      return;
    }
    const parsed = parsePageRanges(value, sourceFile.pageCount);
    if (parsed.error) {
      setRangeError(parsed.error);
    } else {
      setRangeError(null);
      setSelectedPages(new Set(parsed.indices));
    }
  };

  const selectAll = () => {
    if (!sourceFile) return;
    const all = Array.from({ length: sourceFile.pageCount }, (_, i) => i);
    setSelectedPages(new Set(all));
    setRangeInput(formatPageRanges(all));
    setRangeError(null);
    setResult(null);
  };

  const clearSelection = () => {
    setSelectedPages(new Set());
    setRangeInput('');
    setRangeError(null);
    setResult(null);
  };

  const handleSplit = async () => {
    if (!sourceFile) return;
    if (rangeError) {
      setError(rangeError);
      return;
    }
    if (sortedSelected.length === 0) {
      setError('Select at least one page or enter a valid page range.');
      return;
    }

    setError(null);
    setIsProcessing(true);
    setProgress({ stage: 'loading', percent: 5, message: 'Preparing split job…' });

    try {
      const shouldZip = mode === 'individual' && sortedSelected.length > 1;
      if (shouldZip) {
        const output = await runPdfWorkerTask(
          {
            type: 'split-zip',
            bytes: sourceFile.bytes,
            baseName: sourceFile.name,
            pageIndices: sortedSelected,
          },
          setProgress,
        );
        const blob = bytesToZipBlob(output.bytes);
        setResult({
          blob,
          filename: formatOutputFilename(sourceFile.name, 'split-pages', 'zip'),
          mimeType: 'application/zip',
          size: blob.size,
          outputType: 'zip',
          fileCount: output.fileCount ?? sortedSelected.length,
        });
      } else {
        const output = await runPdfWorkerTask(
          {
            type: 'extract',
            bytes: sourceFile.bytes,
            pageIndices: sortedSelected,
          },
          setProgress,
        );
        const blob = bytesToPdfBlob(output.bytes);
        const suffix =
          sortedSelected.length === 1 ? `page-${sortedSelected[0] + 1}` : 'extracted';
        setResult({
          blob,
          filename: formatOutputFilename(sourceFile.name, suffix, 'pdf'),
          mimeType: 'application/pdf',
          size: blob.size,
          outputType: 'pdf',
          pageCount: output.pageCount ?? sortedSelected.length,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to split PDF.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleReset = () => {
    cleanupThumbs();
    setSourceFile(null);
    setThumbnails([]);
    setSelectedPages(new Set());
    setRangeInput('');
    setRangeError(null);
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
          disabled={isRendering}
          label="Drop a PDF file here to split"
          hint="Preview every page thumbnail, choose exact pages or ranges, and download a single PDF or a ZIP of individual pages."
          buttonLabel="Select PDF file"
          onFiles={(files) => void handleFile(files)}
        />
      ) : (
        <div className="space-y-4">
          {/* File Header & Settings */}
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
                className="inline-flex h-8.5 items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 hover:text-navy-950"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Choose different PDF</span>
              </button>
            </div>

            <div className="mt-4 grid gap-4 md:grid-cols-2">
              {/* Output Mode */}
              <div>
                <p className="mb-1.5 text-xs font-semibold text-navy-950">Output mode</p>
                <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Split mode">
                  <button
                    type="button"
                    role="radio"
                    aria-checked={mode === 'extract'}
                    onClick={() => setMode('extract')}
                    className={`rounded-md border px-3 py-2 text-left text-xs transition-colors ${
                      mode === 'extract'
                        ? 'border-navy-950 bg-navy-950 text-white'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    <span className="block font-semibold">Extract to 1 PDF</span>
                    <span
                      className={`mt-0.5 block text-[11px] ${
                        mode === 'extract' ? 'text-slate-300' : 'text-slate-500'
                      }`}
                    >
                      Combine selected pages
                    </span>
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={mode === 'individual'}
                    onClick={() => setMode('individual')}
                    className={`rounded-md border px-3 py-2 text-left text-xs transition-colors ${
                      mode === 'individual'
                        ? 'border-navy-950 bg-navy-950 text-white'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    <span className="block font-semibold">Separate PDFs</span>
                    <span
                      className={`mt-0.5 block text-[11px] ${
                        mode === 'individual' ? 'text-slate-300' : 'text-slate-500'
                      }`}
                    >
                      Download as ZIP archive
                    </span>
                  </button>
                </div>
              </div>

              {/* Page Range Input */}
              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label htmlFor="split-range-input" className="text-xs font-semibold text-navy-950">
                    Pages or ranges (1–{sourceFile.pageCount})
                  </label>
                  <div className="flex items-center gap-2 text-[11px]">
                    <button
                      type="button"
                      onClick={selectAll}
                      className="font-semibold text-accent-700 hover:underline"
                    >
                      All
                    </button>
                    <button
                      type="button"
                      onClick={clearSelection}
                      className="font-semibold text-slate-600 hover:underline"
                    >
                      Clear
                    </button>
                  </div>
                </div>
                <input
                  id="split-range-input"
                  type="text"
                  value={rangeInput}
                  onChange={(event) => handleRangeChange(event.target.value)}
                  placeholder={`e.g. 1-${Math.min(3, sourceFile.pageCount)}, ${sourceFile.pageCount}`}
                  className={`h-9.5 w-full rounded-md border bg-white px-3 font-mono text-xs text-navy-950 focus:outline-none focus:ring-2 ${
                    rangeError
                      ? 'border-red-300 focus:border-red-500 focus:ring-red-200'
                      : 'border-slate-300 focus:border-accent-600 focus:ring-accent-600/20'
                  }`}
                />
                {rangeError && (
                  <p className="mt-1 text-[11px] text-red-700">{rangeError}</p>
                )}
              </div>
            </div>
          </div>

          {(isRendering || isProcessing) && progress && <ProgressBar progress={progress} />}

          {/* Thumbnail Grid */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {Array.from({ length: sourceFile.pageCount }, (_, index) => {
              const thumb = thumbnails.find((t) => t.pageIndex === index);
              const isSelected = selectedPages.has(index);
              return (
                <button
                  key={index}
                  type="button"
                  onClick={() => togglePage(index)}
                  aria-pressed={isSelected}
                  className={`group relative flex flex-col overflow-hidden rounded-md border bg-white p-2 text-left transition-colors ${
                    isSelected
                      ? 'border-accent-600 ring-1 ring-accent-600'
                      : 'border-slate-200 opacity-75 hover:border-slate-300 hover:opacity-100'
                  }`}
                >
                  <div className="relative flex aspect-[3/4] w-full items-center justify-center overflow-hidden rounded border border-slate-100 bg-slate-50">
                    {thumb ? (
                      <img
                        src={thumb.url}
                        alt={`Page ${index + 1} preview`}
                        className="h-full w-full object-contain"
                      />
                    ) : (
                      <span className="font-mono text-[11px] text-slate-400">
                        Rendering…
                      </span>
                    )}
                    <span
                      className={`absolute top-1.5 right-1.5 inline-flex h-5 w-5 items-center justify-center rounded border text-white transition-colors ${
                        isSelected
                          ? 'border-accent-600 bg-accent-600'
                          : 'border-slate-300 bg-white/90 text-transparent'
                      }`}
                      aria-hidden="true"
                    >
                      <Check className="h-3 w-3" strokeWidth={2.5} />
                    </span>
                  </div>
                  <span className="mt-2 text-center font-mono text-[11px] font-semibold text-navy-950 tabular-nums">
                    Page {index + 1}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Primary Action */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
            <p className="text-xs text-slate-600 tabular-nums">
              {sortedSelected.length === 0
                ? 'Select at least one page to continue.'
                : mode === 'individual' && sortedSelected.length > 1
                  ? `Will create a ZIP archive containing ${sortedSelected.length} single-page PDFs.`
                  : `Will export 1 PDF containing ${sortedSelected.length} page${sortedSelected.length === 1 ? '' : 's'}.`}
            </p>
            <button
              type="button"
              disabled={sortedSelected.length === 0 || Boolean(rangeError) || isProcessing}
              onClick={() => void handleSplit()}
              className="inline-flex h-10.5 items-center gap-2 rounded-md bg-navy-950 px-5 text-sm font-semibold text-white transition-colors hover:bg-navy-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Scissors className="h-4 w-4" aria-hidden="true" />
              <span>
                {isProcessing
                  ? 'Splitting…'
                  : mode === 'individual' && sortedSelected.length > 1
                    ? `Split ${sortedSelected.length} PDFs (ZIP)`
                    : `Extract ${sortedSelected.length} Page${sortedSelected.length === 1 ? '' : 's'}`}
              </span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
