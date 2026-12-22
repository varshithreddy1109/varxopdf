import { useEffect, useMemo, useRef, useState } from 'react';
import { Crop, RotateCcw } from 'lucide-react';
import { cropPdfPagesBytes } from '@/lib/edit';
import {
  bytesToPdfBlob,
  formatOutputFilename,
  inspectPdfBytes,
  parsePageRanges,
  renderPdfThumbnails,
  revokeObjectUrls,
  validatePdfFile,
} from '@/lib/pdf';
import type { PdfThumbnail, ProcessingResult } from '@/lib/pdf/types';
import { formatBytes } from '@/lib/utils';
import { ErrorAlert } from '@/components/workspace/ErrorAlert';
import { FileDropzone } from '@/components/workspace/FileDropzone';
import { ResultPanel } from '@/components/workspace/ResultPanel';

export function CropPdfWorkspace() {
  const [sourceFile, setSourceFile] = useState<{
    name: string;
    size: number;
    pageCount: number;
    bytes: Uint8Array;
  } | null>(null);
  const [previewThumb, setPreviewThumb] = useState<PdfThumbnail | null>(null);
  const [top, setTop] = useState(24);
  const [right, setRight] = useState(24);
  const [bottom, setBottom] = useState(24);
  const [left, setLeft] = useState(24);
  const [rangeMode, setRangeMode] = useState<'all' | 'custom'>('all');
  const [rangeInput, setRangeInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [result, setResult] = useState<ProcessingResult | null>(null);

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
    if (rangeMode === 'all') return { indices: Array.from({ length: sourceFile.pageCount }, (_, i) => i), error: undefined };
    return parsePageRanges(rangeInput, sourceFile.pageCount);
  }, [sourceFile, rangeMode, rangeInput]);

  const handleFile = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    cleanup();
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
        targetWidth: 380,
        signal: controller.signal,
        onThumbnail: (thumb) => {
          if (thumb.pageIndex === 0 && !controller.signal.aborted) {
            urlsRef.current.push(thumb.url);
            setPreviewThumb(thumb);
            controller.abort();
          } else {
            revokeObjectUrls([thumb.url]);
          }
        },
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load PDF.');
      setSourceFile(null);
    } finally {
      setIsLoading(false);
    }
  };

  const applyPreset = (val: number) => {
    setTop(val);
    setRight(val);
    setBottom(val);
    setLeft(val);
  };

  const handleCrop = async () => {
    if (!sourceFile) return;
    if (parsedRange.error || parsedRange.indices.length === 0) {
      setError(parsedRange.error ?? 'Select at least one page.');
      return;
    }
    setError(null);
    setIsProcessing(true);
    try {
      const out = await cropPdfPagesBytes(sourceFile.bytes, {
        marginsPt: { top, right, bottom, left },
        pageIndices: parsedRange.indices,
      });
      const blob = bytesToPdfBlob(out.bytes);
      setResult({
        blob,
        filename: formatOutputFilename(sourceFile.name, 'cropped', 'pdf'),
        mimeType: 'application/pdf',
        size: blob.size,
        outputType: 'pdf',
        pageCount: out.pageCount,
        note: `Cropped ${parsedRange.indices.length} page${parsedRange.indices.length === 1 ? '' : 's'} (T:${top} R:${right} B:${bottom} L:${left} pt).`,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to crop PDF.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleReset = () => {
    cleanup();
    setSourceFile(null);
    setPreviewThumb(null);
    setResult(null);
    setError(null);
  };

  const pct = (pt: number) => Math.min(40, (pt / 600) * 100);

  return (
    <div className="space-y-4">
      {error && <ErrorAlert message={error} onDismiss={() => setError(null)} />}

      {result ? (
        <ResultPanel result={result} onBackToEdit={() => setResult(null)} onReset={handleReset} />
      ) : !sourceFile ? (
        <FileDropzone
          accept=".pdf,application/pdf"
          disabled={isLoading}
          label={isLoading ? 'Loading PDF…' : 'Drop a PDF file here to crop margins'}
          hint="Visually trim excess whitespace around all pages or a specific page range without losing vector clarity."
          buttonLabel={isLoading ? 'Loading…' : 'Select PDF file'}
          onFiles={(files) => void handleFile(files)}
        />
      ) : (
        <div className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-12">
            <div className="space-y-4 rounded-md border border-slate-200 bg-white p-4 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-navy-950" title={sourceFile.name}>{sourceFile.name}</p>
                  <p className="text-xs text-slate-500 tabular-nums">{sourceFile.pageCount} pages · {formatBytes(sourceFile.size)}</p>
                </div>
                <button type="button" onClick={handleReset} className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100">
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Change PDF
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5 text-xs">
                <span className="mr-1 self-center font-semibold text-slate-600">Presets:</span>
                <button type="button" onClick={() => applyPreset(18)} className="rounded border border-slate-200 bg-slate-50 px-2.5 py-1 font-medium hover:bg-slate-100">Light (18 pt)</button>
                <button type="button" onClick={() => applyPreset(36)} className="rounded border border-slate-200 bg-slate-50 px-2.5 py-1 font-medium hover:bg-slate-100">Medium (36 pt)</button>
                <button type="button" onClick={() => applyPreset(60)} className="rounded border border-slate-200 bg-slate-50 px-2.5 py-1 font-medium hover:bg-slate-100">Tight (60 pt)</button>
                <button type="button" onClick={() => applyPreset(0)} className="rounded border border-slate-200 bg-white px-2.5 py-1 text-slate-600 hover:bg-slate-50">Reset</button>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 text-xs">
                <div>
                  <label className="mb-0.5 flex justify-between font-semibold text-navy-950"><span>Top trim</span><span className="font-mono font-normal">{top} pt</span></label>
                  <input type="range" min={0} max={180} value={top} onChange={(e) => setTop(Number(e.target.value))} className="w-full accent-accent-600" />
                </div>
                <div>
                  <label className="mb-0.5 flex justify-between font-semibold text-navy-950"><span>Bottom trim</span><span className="font-mono font-normal">{bottom} pt</span></label>
                  <input type="range" min={0} max={180} value={bottom} onChange={(e) => setBottom(Number(e.target.value))} className="w-full accent-accent-600" />
                </div>
                <div>
                  <label className="mb-0.5 flex justify-between font-semibold text-navy-950"><span>Left trim</span><span className="font-mono font-normal">{left} pt</span></label>
                  <input type="range" min={0} max={180} value={left} onChange={(e) => setLeft(Number(e.target.value))} className="w-full accent-accent-600" />
                </div>
                <div>
                  <label className="mb-0.5 flex justify-between font-semibold text-navy-950"><span>Right trim</span><span className="font-mono font-normal">{right} pt</span></label>
                  <input type="range" min={0} max={180} value={right} onChange={(e) => setRight(Number(e.target.value))} className="w-full accent-accent-600" />
                </div>
              </div>

              <div className="border-t border-slate-100 pt-3 text-xs">
                <p className="mb-1.5 font-semibold text-navy-950">Apply to pages</p>
                <div className="flex flex-wrap gap-3">
                  <label className="flex cursor-pointer items-center gap-1.5"><input type="radio" checked={rangeMode === 'all'} onChange={() => setRangeMode('all')} /> All pages (1–{sourceFile.pageCount})</label>
                  <label className="flex cursor-pointer items-center gap-1.5"><input type="radio" checked={rangeMode === 'custom'} onChange={() => setRangeMode('custom')} /> Custom range</label>
                </div>
                {rangeMode === 'custom' && (
                  <div className="mt-2">
                    <input type="text" value={rangeInput} onChange={(e) => setRangeInput(e.target.value)} aria-label="Pages to crop" className="h-9 w-full rounded border border-slate-300 px-3 font-mono text-xs" />
                    {parsedRange.error && <p className="mt-1 text-[11px] text-red-700">{parsedRange.error}</p>}
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-col rounded-md border border-slate-200 bg-white p-4 lg:col-span-5">
              <p className="mb-2 text-xs font-semibold text-navy-950">Visual crop preview (page 1)</p>
              <div className="flex flex-1 items-center justify-center rounded border border-slate-100 bg-slate-100 p-4">
                <div className="relative w-full max-w-[260px] overflow-hidden border border-slate-300 bg-white shadow-xs">
                  {previewThumb ? (
                    <img src={previewThumb.url} alt="Crop preview" className="block w-full" />
                  ) : (
                    <div className="flex h-[280px] items-center justify-center text-xs text-slate-400">Rendering…</div>
                  )}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute border-2 border-dashed border-accent-600"
                    style={{
                      top: `${pct(top)}%`,
                      right: `${pct(right)}%`,
                      bottom: `${pct(bottom)}%`,
                      left: `${pct(left)}%`,
                      boxShadow: '0 0 0 9999px rgba(11, 21, 38, 0.35)',
                    }}
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
            <p className="text-xs text-slate-600">Updates PDF <code className="font-mono">/CropBox</code> &amp; <code className="font-mono">/MediaBox</code> without rasterizing text.</p>
            <button type="button" disabled={isProcessing || Boolean(parsedRange.error)} onClick={() => void handleCrop()} className="inline-flex h-10.5 items-center gap-2 rounded-md bg-navy-950 px-5 text-sm font-semibold text-white hover:bg-navy-800 disabled:opacity-50">
              <Crop className="h-4 w-4" aria-hidden="true" />
              <span>{isProcessing ? 'Cropping…' : 'Crop & Download PDF'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
