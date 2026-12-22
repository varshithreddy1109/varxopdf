import { useMemo, useState } from 'react';
import { Maximize2, RotateCcw } from 'lucide-react';
import { resizePdfPagesBytes } from '@/lib/edit';
import type { DimensionUnit, ResizeOrientation, ResizePagePreset, ResizeScaleMode } from '@/lib/edit/types';
import { bytesToPdfBlob, formatOutputFilename, inspectPdfBytes, parsePageRanges, validatePdfFile } from '@/lib/pdf';
import type { ProcessingResult } from '@/lib/pdf/types';
import { formatBytes } from '@/lib/utils';
import { ErrorAlert } from '@/components/workspace/ErrorAlert';
import { FileDropzone } from '@/components/workspace/FileDropzone';
import { ResultPanel } from '@/components/workspace/ResultPanel';

function toPoints(value: number, unit: DimensionUnit): number {
  if (unit === 'in') return value * 72;
  if (unit === 'mm') return (value / 25.4) * 72;
  return value;
}

export function ResizePdfWorkspace() {
  const [sourceFile, setSourceFile] = useState<{
    name: string;
    size: number;
    pageCount: number;
    bytes: Uint8Array;
  } | null>(null);
  const [preset, setPreset] = useState<ResizePagePreset>('a4');
  const [orientation, setOrientation] = useState<ResizeOrientation>('match');
  const [scaleMode, setScaleMode] = useState<ResizeScaleMode>('fit');
  const [customUnit, setCustomUnit] = useState<DimensionUnit>('mm');
  const [customW, setCustomW] = useState(210);
  const [customH, setCustomH] = useState(297);
  const [rangeMode, setRangeMode] = useState<'all' | 'custom'>('all');
  const [rangeInput, setRangeInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [result, setResult] = useState<ProcessingResult | null>(null);

  const parsedRange = useMemo(() => {
    if (!sourceFile) return { indices: [] as number[], error: undefined as string | undefined };
    if (rangeMode === 'all') return { indices: Array.from({ length: sourceFile.pageCount }, (_, i) => i), error: undefined };
    return parsePageRanges(rangeInput, sourceFile.pageCount);
  }, [sourceFile, rangeMode, rangeInput]);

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
      setRangeInput(`1-${pageCount}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read PDF.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleResize = async () => {
    if (!sourceFile) return;
    if (parsedRange.error || parsedRange.indices.length === 0) {
      setError(parsedRange.error ?? 'Select at least one page.');
      return;
    }
    const cwPt = toPoints(customW, customUnit);
    const chPt = toPoints(customH, customUnit);
    if (preset === 'custom' && (cwPt < 36 || chPt < 36)) {
      setError('Custom dimensions must be at least 36 pt (0.5 in / 12.7 mm).');
      return;
    }

    setError(null);
    setIsProcessing(true);
    try {
      const out = await resizePdfPagesBytes(sourceFile.bytes, {
        preset,
        orientation,
        scaleMode,
        customWidthPt: cwPt,
        customHeightPt: chPt,
        pageIndices: parsedRange.indices,
      });
      const blob = bytesToPdfBlob(out.bytes);
      setResult({
        blob,
        filename: formatOutputFilename(sourceFile.name, `resized-${preset}`, 'pdf'),
        mimeType: 'application/pdf',
        size: blob.size,
        outputType: 'pdf',
        pageCount: out.pageCount,
        note: `Resized ${parsedRange.indices.length} page${parsedRange.indices.length === 1 ? '' : 's'} to ${preset === 'custom' ? `${customW}×${customH} ${customUnit}` : preset.toUpperCase()} (${scaleMode} mode).`,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to resize PDF.');
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="space-y-4">
      {error && <ErrorAlert message={error} onDismiss={() => setError(null)} />}

      {result ? (
        <ResultPanel result={result} onBackToEdit={() => setResult(null)} onReset={() => { setSourceFile(null); setResult(null); }} />
      ) : !sourceFile ? (
        <FileDropzone
          accept=".pdf,application/pdf"
          disabled={isLoading}
          label={isLoading ? 'Reading PDF…' : 'Drop a PDF file here to resize pages'}
          hint="Standardize pages to A4, A3, US Letter, US Legal, or custom dimensions while keeping crisp vector quality."
          buttonLabel={isLoading ? 'Loading…' : 'Select PDF file'}
          onFiles={(files) => void handleFile(files)}
        />
      ) : (
        <div className="space-y-4">
          <div className="rounded-md border border-slate-200 bg-white p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-navy-950" title={sourceFile.name}>{sourceFile.name}</p>
                <p className="text-xs text-slate-500 tabular-nums">{sourceFile.pageCount} pages · {formatBytes(sourceFile.size)}</p>
              </div>
              <button type="button" onClick={() => setSourceFile(null)} className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100">
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Change PDF
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-3 text-xs">
              <div>
                <label htmlFor="rs-preset" className="mb-1 block font-semibold text-navy-950">Target page size</label>
                <select id="rs-preset" value={preset} onChange={(e) => setPreset(e.target.value as ResizePagePreset)} className="h-9.5 w-full rounded-md border border-slate-300 bg-white px-2.5">
                  <option value="a4">A4 (210 × 297 mm)</option>
                  <option value="a3">A3 (297 × 420 mm)</option>
                  <option value="letter">US Letter (8.5 × 11 in)</option>
                  <option value="legal">US Legal (8.5 × 14 in)</option>
                  <option value="custom">Custom dimensions</option>
                </select>
              </div>

              <div>
                <label htmlFor="rs-orient" className="mb-1 block font-semibold text-navy-950">Orientation</label>
                <select id="rs-orient" disabled={preset === 'custom'} value={orientation} onChange={(e) => setOrientation(e.target.value as ResizeOrientation)} className="h-9.5 w-full rounded-md border border-slate-300 bg-white px-2.5 disabled:bg-slate-100 disabled:text-slate-400">
                  <option value="match">Match original</option>
                  <option value="portrait">Portrait</option>
                  <option value="landscape">Landscape</option>
                </select>
              </div>

              <div>
                <label htmlFor="rs-scale" className="mb-1 block font-semibold text-navy-950">Content scaling</label>
                <select id="rs-scale" value={scaleMode} onChange={(e) => setScaleMode(e.target.value as ResizeScaleMode)} className="h-9.5 w-full rounded-md border border-slate-300 bg-white px-2.5">
                  <option value="fit">Fit proportionally</option>
                  <option value="center">Center (no scaling)</option>
                </select>
              </div>
            </div>

            {preset === 'custom' && (
              <div className="grid gap-3 rounded-md border border-slate-200 bg-slate-50 p-3 sm:grid-cols-3 text-xs">
                <div>
                  <label htmlFor="rs-cw" className="mb-1 block font-semibold text-navy-950">Width</label>
                  <input id="rs-cw" type="number" min={10} value={customW} onChange={(e) => setCustomW(Number(e.target.value) || 0)} className="h-9 w-full rounded border border-slate-300 bg-white px-2.5" />
                </div>
                <div>
                  <label htmlFor="rs-ch" className="mb-1 block font-semibold text-navy-950">Height</label>
                  <input id="rs-ch" type="number" min={10} value={customH} onChange={(e) => setCustomH(Number(e.target.value) || 0)} className="h-9 w-full rounded border border-slate-300 bg-white px-2.5" />
                </div>
                <div>
                  <label htmlFor="rs-unit" className="mb-1 block font-semibold text-navy-950">Unit</label>
                  <select id="rs-unit" value={customUnit} onChange={(e) => setCustomUnit(e.target.value as DimensionUnit)} className="h-9 w-full rounded border border-slate-300 bg-white px-2.5">
                    <option value="mm">Millimeters (mm)</option>
                    <option value="in">Inches (in)</option>
                    <option value="pt">Points (pt)</option>
                  </select>
                </div>
              </div>
            )}

            <div className="border-t border-slate-100 pt-3 text-xs">
              <p className="mb-1.5 font-semibold text-navy-950">Pages to resize</p>
              <div className="flex flex-wrap gap-3">
                <label className="flex cursor-pointer items-center gap-1.5"><input type="radio" checked={rangeMode === 'all'} onChange={() => setRangeMode('all')} /> All pages</label>
                <label className="flex cursor-pointer items-center gap-1.5"><input type="radio" checked={rangeMode === 'custom'} onChange={() => setRangeMode('custom')} /> Custom range</label>
              </div>
              {rangeMode === 'custom' && (
                <div className="mt-2">
                  <input type="text" value={rangeInput} onChange={(e) => setRangeInput(e.target.value)} className="h-9 w-full rounded border border-slate-300 px-3 font-mono text-xs" />
                  {parsedRange.error && <p className="mt-1 text-[11px] text-red-700">{parsedRange.error}</p>}
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
            <p className="text-xs text-slate-600">Vector pages are embedded directly—selectable text remains sharp.</p>
            <button type="button" disabled={isProcessing || Boolean(parsedRange.error)} onClick={() => void handleResize()} className="inline-flex h-10.5 items-center gap-2 rounded-md bg-navy-950 px-5 text-sm font-semibold text-white hover:bg-navy-800 disabled:opacity-50">
              <Maximize2 className="h-4 w-4" aria-hidden="true" />
              <span>{isProcessing ? 'Resizing…' : 'Resize & Download PDF'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
