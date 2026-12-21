import { useEffect, useMemo, useRef, useState } from 'react';
import { Archive, Download, FileImage, RotateCcw } from 'lucide-react';
import { renderPdfToPngPages } from '@/lib/convert';
import type { PngResolutionScale, RenderedPngPage } from '@/lib/convert/types';
import {
  bytesToZipBlob,
  downloadBlob,
  formatOutputFilename,
  inspectPdfBytes,
  parsePageRanges,
  revokeObjectUrls,
  validatePdfFile,
} from '@/lib/pdf';
import type { ProcessingProgress } from '@/lib/pdf/types';
import { formatBytes } from '@/lib/utils';
import { ErrorAlert } from '@/components/workspace/ErrorAlert';
import { FileDropzone } from '@/components/workspace/FileDropzone';
import { ProgressBar } from '@/components/workspace/ProgressBar';

const SCALE_OPTIONS: Array<{ value: PngResolutionScale; label: string; detail: string }> = [
  { value: 1, label: '1× (72 DPI)', detail: 'Compact screen preview' },
  { value: 1.5, label: '1.5× (108 DPI)', detail: 'Balanced lossless PNG' },
  { value: 2, label: '2× (144 DPI)', detail: 'Crisp high-detail PNG' },
  { value: 3, label: '3× (216 DPI)', detail: 'Print-ready, larger size' },
];

export function PdfToPngWorkspace() {
  const [sourceFile, setSourceFile] = useState<{
    name: string;
    size: number;
    pageCount: number;
    bytes: Uint8Array;
  } | null>(null);
  const [scale, setScale] = useState<PngResolutionScale>(1.5);
  const [rangeMode, setRangeMode] = useState<'all' | 'custom'>('all');
  const [rangeInput, setRangeInput] = useState('');
  const [rendered, setRendered] = useState<RenderedPngPage[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isRendering, setIsRendering] = useState(false);
  const [isZipping, setIsZipping] = useState(false);
  const [progress, setProgress] = useState<ProcessingProgress | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const urlsRef = useRef<string[]>([]);

  const cleanup = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    revokeObjectUrls(urlsRef.current);
    urlsRef.current = [];
  };

  useEffect(() => () => cleanup(), []);

  const parsedRange = useMemo(() => {
    if (!sourceFile) return { indices: [] as number[], error: undefined as string | undefined };
    if (rangeMode === 'all') {
      return { indices: Array.from({ length: sourceFile.pageCount }, (_, i) => i), error: undefined };
    }
    return parsePageRanges(rangeInput, sourceFile.pageCount);
  }, [sourceFile, rangeMode, rangeInput]);

  const handleFile = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    cleanup();
    setError(null);
    setRendered([]);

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
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load PDF.');
      setSourceFile(null);
    } finally {
      setIsLoading(false);
    }
  };

  const handleConvert = async () => {
    if (!sourceFile) return;
    if (parsedRange.error || parsedRange.indices.length === 0) {
      setError(parsedRange.error ?? 'Select at least one page.');
      return;
    }

    cleanup();
    setRendered([]);
    setError(null);
    setIsRendering(true);
    setProgress({ stage: 'loading', percent: 5, message: 'Loading PNG renderer…' });

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      await renderPdfToPngPages(sourceFile.bytes, {
        pageIndices: parsedRange.indices,
        baseName: sourceFile.name,
        scale,
        signal: controller.signal,
        onProgress: setProgress,
        onPage: (page) => {
          if (controller.signal.aborted) {
            revokeObjectUrls([page.url]);
            return;
          }
          urlsRef.current.push(page.url);
          setRendered((prev) => [...prev, page]);
        },
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PNG conversion failed.');
    } finally {
      setIsRendering(false);
    }
  };

  const handleZip = async () => {
    if (!sourceFile || rendered.length === 0) return;
    setIsZipping(true);
    try {
      const { zipSync } = await import('fflate');
      const entries: Record<string, Uint8Array> = {};
      for (const page of rendered) {
        entries[page.filename] = new Uint8Array(await page.blob.arrayBuffer());
      }
      const zipBlob = bytesToZipBlob(zipSync(entries, { level: 0 }));
      downloadBlob(zipBlob, formatOutputFilename(sourceFile.name, 'png-pages', 'zip'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create ZIP.');
    } finally {
      setIsZipping(false);
    }
  };

  const handleReset = () => {
    cleanup();
    setSourceFile(null);
    setRendered([]);
    setError(null);
    setProgress(null);
  };

  return (
    <div className="space-y-4">
      {error && <ErrorAlert message={error} onDismiss={() => setError(null)} />}

      {!sourceFile ? (
        <FileDropzone
          accept=".pdf,application/pdf"
          disabled={isLoading}
          label={isLoading ? 'Reading PDF…' : 'Drop a PDF file here to convert to PNG'}
          hint="Exports lossless PNG images at your chosen resolution. Download individual pages or all pages in a ZIP."
          buttonLabel={isLoading ? 'Loading…' : 'Select PDF file'}
          onFiles={(files) => void handleFile(files)}
        />
      ) : (
        <div className="space-y-4">
          <div className="rounded-md border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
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
                disabled={isRendering}
                onClick={handleReset}
                className="inline-flex h-8.5 items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Change PDF
              </button>
            </div>

            <div className="mt-4 space-y-4">
              <div>
                <p className="mb-1.5 text-xs font-semibold text-navy-950">Resolution</p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {SCALE_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setScale(opt.value)}
                      className={`rounded-md border px-2.5 py-2 text-left text-xs ${
                        scale === opt.value
                          ? 'border-navy-950 bg-navy-950 text-white'
                          : 'border-slate-200 bg-slate-50 text-slate-700'
                      }`}
                    >
                      <span className="block font-semibold">{opt.label}</span>
                      <span className={`mt-0.5 block text-[10px] ${scale === opt.value ? 'text-slate-300' : 'text-slate-500'}`}>
                        {opt.detail}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <label className="flex cursor-pointer items-center gap-1.5">
                    <input type="radio" name="png-range" checked={rangeMode === 'all'} onChange={() => setRangeMode('all')} />
                    All pages (1–{sourceFile.pageCount})
                  </label>
                  <label className="flex cursor-pointer items-center gap-1.5">
                    <input type="radio" name="png-range" checked={rangeMode === 'custom'} onChange={() => setRangeMode('custom')} />
                    Custom range
                  </label>
                  {rangeMode === 'custom' && (
                    <input
                      type="text"
                      value={rangeInput}
                      onChange={(e) => setRangeInput(e.target.value)}
                      aria-label="Page range for PNG export"
                      className="h-8.5 w-36 rounded border border-slate-300 bg-white px-2.5 font-mono text-xs text-navy-950"
                    />
                  )}
                </div>
                <button
                  type="button"
                  disabled={isRendering || Boolean(parsedRange.error) || parsedRange.indices.length === 0}
                  onClick={() => void handleConvert()}
                  className="inline-flex h-9.5 items-center gap-2 rounded-md bg-navy-950 px-4 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-50"
                >
                  <FileImage className="h-4 w-4" aria-hidden="true" />
                  <span>{isRendering ? 'Rendering…' : `Convert ${parsedRange.indices.length} page${parsedRange.indices.length === 1 ? '' : 's'} to PNG`}</span>
                </button>
              </div>
              {rangeMode === 'custom' && parsedRange.error && (
                <p className="text-[11px] text-red-700">{parsedRange.error}</p>
              )}
            </div>
          </div>

          {isRendering && progress && <ProgressBar progress={progress} />}

          {rendered.length > 0 && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-accent-200 bg-white px-4 py-3">
                <p className="text-xs font-medium text-navy-950 tabular-nums">
                  {rendered.length} PNG image{rendered.length === 1 ? '' : 's'} ready ·{' '}
                  {formatBytes(rendered.reduce((s, p) => s + p.size, 0))} total
                </p>
                {rendered.length > 1 && (
                  <button
                    type="button"
                    disabled={isZipping}
                    onClick={() => void handleZip()}
                    className="inline-flex h-9 items-center gap-1.5 rounded-md bg-navy-950 px-3.5 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-50"
                  >
                    <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{isZipping ? 'Creating ZIP…' : 'Download All (ZIP)'}</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                {rendered.map((page) => (
                  <article key={page.pageIndex} className="flex flex-col rounded-md border border-slate-200 bg-white p-2.5">
                    <div className="flex aspect-[3/4] items-center justify-center overflow-hidden rounded border border-slate-100 bg-slate-50">
                      <img src={page.url} alt={`Page ${page.pageIndex + 1} PNG preview`} className="h-full w-full object-contain" />
                    </div>
                    <div className="mt-2 flex items-center justify-between text-[11px]">
                      <span className="font-mono font-semibold text-navy-950 tabular-nums">Page {page.pageIndex + 1}</span>
                      <span className="font-mono text-[10px] text-slate-500 tabular-nums">{formatBytes(page.size)}</span>
                    </div>
                    <p className="font-mono text-[10px] text-slate-400 tabular-nums">
                      {page.width} × {page.height} px
                    </p>
                    <button
                      type="button"
                      onClick={() => downloadBlob(page.blob, page.filename)}
                      className="mt-2 inline-flex h-8 w-full items-center justify-center gap-1 rounded border border-slate-300 bg-white text-[11px] font-semibold text-navy-950 hover:bg-slate-50"
                    >
                      <Download className="h-3 w-3" aria-hidden="true" />
                      Download PNG
                    </button>
                  </article>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
