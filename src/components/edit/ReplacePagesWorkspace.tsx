import { useEffect, useRef, useState } from 'react';
import { Replace, RotateCcw } from 'lucide-react';
import { replacePdfPagesBytes } from '@/lib/edit';
import {
  bytesToPdfBlob,
  formatOutputFilename,
  inspectPdfBytes,
  renderPdfThumbnails,
  revokeObjectUrls,
  validatePdfFile,
} from '@/lib/pdf';
import type { PdfThumbnail, ProcessingResult } from '@/lib/pdf/types';
import { formatBytes } from '@/lib/utils';
import { ErrorAlert } from '@/components/workspace/ErrorAlert';
import { FileDropzone } from '@/components/workspace/FileDropzone';
import { ResultPanel } from '@/components/workspace/ResultPanel';

interface PdfSlot {
  name: string;
  size: number;
  pageCount: number;
  bytes: Uint8Array;
  thumbs: PdfThumbnail[];
}

export function ReplacePagesWorkspace() {
  const [basePdf, setBasePdf] = useState<PdfSlot | null>(null);
  const [replPdf, setReplPdf] = useState<PdfSlot | null>(null);
  const [targetMap, setTargetMap] = useState<Record<number, number | ''>>({});
  const [error, setError] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [result, setResult] = useState<ProcessingResult | null>(null);
  const urlsRef = useRef<string[]>([]);

  useEffect(() => () => revokeObjectUrls(urlsRef.current), []);

  const loadSlot = async (files: File[], kind: 'base' | 'repl') => {
    const file = files[0];
    if (!file) return;
    setError(null);
    setResult(null);

    const check = validatePdfFile(file);
    if (!check.valid) {
      setError(check.error ?? 'Invalid PDF file.');
      return;
    }

    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const { pageCount } = await inspectPdfBytes(bytes, file.name);
      const slot: PdfSlot = { name: file.name, size: file.size, pageCount, bytes, thumbs: [] };
      if (kind === 'base') {
        setBasePdf(slot);
        setTargetMap({});
      } else {
        setReplPdf(slot);
      }

      await renderPdfThumbnails(bytes, {
        targetWidth: 180,
        onThumbnail: (thumb) => {
          urlsRef.current.push(thumb.url);
          if (kind === 'base') {
            setBasePdf((prev) => (prev && prev.name === file.name ? { ...prev, thumbs: [...prev.thumbs, thumb] } : prev));
          } else {
            setReplPdf((prev) => (prev && prev.name === file.name ? { ...prev, thumbs: [...prev.thumbs, thumb] } : prev));
          }
        },
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load PDF.');
    }
  };

  const activeMappings = Object.entries(targetMap)
    .filter(([, val]) => val !== '' && typeof val === 'number')
    .map(([baseIdx, replIdx]) => ({
      basePageIndex: Number(baseIdx),
      replacementPageIndex: Number(replIdx),
    }));

  const handleReplace = async () => {
    if (!basePdf || !replPdf) return;
    if (activeMappings.length === 0) {
      setError('Select at least one page replacement mapping below.');
      return;
    }
    setError(null);
    setIsProcessing(true);
    try {
      const out = await replacePdfPagesBytes(basePdf.bytes, replPdf.bytes, activeMappings);
      const blob = bytesToPdfBlob(out.bytes);
      setResult({
        blob,
        filename: formatOutputFilename(basePdf.name, 'replaced', 'pdf'),
        mimeType: 'application/pdf',
        size: blob.size,
        outputType: 'pdf',
        pageCount: out.pageCount,
        note: `Replaced ${activeMappings.length} page${activeMappings.length === 1 ? '' : 's'} using pages from “${replPdf.name}”.`,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to replace PDF pages.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleReset = () => {
    revokeObjectUrls(urlsRef.current);
    urlsRef.current = [];
    setBasePdf(null);
    setReplPdf(null);
    setTargetMap({});
    setResult(null);
    setError(null);
  };

  return (
    <div className="space-y-4">
      {error && <ErrorAlert message={error} onDismiss={() => setError(null)} />}

      {result ? (
        <ResultPanel result={result} onBackToEdit={() => setResult(null)} onReset={handleReset} />
      ) : (
        <div className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-md border border-slate-200 bg-white p-4">
              <p className="mb-2 text-xs font-semibold text-navy-950 uppercase tracking-wide">1. Original PDF</p>
              {!basePdf ? (
                <FileDropzone accept=".pdf,application/pdf" label="Drop original PDF" hint="Document whose pages will be replaced." buttonLabel="Select original PDF" onFiles={(f) => void loadSlot(f, 'base')} />
              ) : (
                <div className="flex items-center justify-between gap-2 rounded border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                  <div className="min-w-0"><p className="truncate font-semibold text-navy-950">{basePdf.name}</p><p className="text-slate-500 tabular-nums">{basePdf.pageCount} pages · {formatBytes(basePdf.size)}</p></div>
                  <button type="button" onClick={() => { setBasePdf(null); setTargetMap({}); }} className="text-accent-700 font-semibold hover:underline">Change</button>
                </div>
              )}
            </div>

            <div className="rounded-md border border-slate-200 bg-white p-4">
              <p className="mb-2 text-xs font-semibold text-navy-950 uppercase tracking-wide">2. Replacement PDF</p>
              {!replPdf ? (
                <FileDropzone accept=".pdf,application/pdf" label="Drop replacement PDF" hint="Source containing the new pages to swap in." buttonLabel="Select replacement PDF" onFiles={(f) => void loadSlot(f, 'repl')} />
              ) : (
                <div className="flex items-center justify-between gap-2 rounded border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                  <div className="min-w-0"><p className="truncate font-semibold text-navy-950">{replPdf.name}</p><p className="text-slate-500 tabular-nums">{replPdf.pageCount} pages · {formatBytes(replPdf.size)}</p></div>
                  <button type="button" onClick={() => { setReplPdf(null); setTargetMap({}); }} className="text-accent-700 font-semibold hover:underline">Change</button>
                </div>
              )}
            </div>
          </div>

          {basePdf && replPdf && (
            <>
              <div className="rounded-md border border-slate-200 bg-white p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-navy-950">Choose which base pages to replace</p>
                  <button type="button" onClick={handleReset} className="inline-flex h-7.5 items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2.5 text-[11px] font-semibold text-slate-700"><RotateCcw className="h-3 w-3" aria-hidden="true" />Reset all</button>
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                  {Array.from({ length: basePdf.pageCount }, (_, i) => {
                    const chosen = targetMap[i];
                    const isReplaced = chosen !== undefined && chosen !== '';
                    const thumb = isReplaced
                      ? replPdf.thumbs.find((t) => t.pageIndex === Number(chosen))
                      : basePdf.thumbs.find((t) => t.pageIndex === i);
                    return (
                      <div key={i} className={`rounded-md border p-2 text-xs ${isReplaced ? 'border-accent-500 bg-accent-50/30' : 'border-slate-200 bg-white'}`}>
                        <div className="mb-1.5 flex aspect-[3/4] items-center justify-center overflow-hidden rounded border border-slate-100 bg-slate-50">
                          {thumb ? <img src={thumb.url} alt={`Base page ${i + 1} preview`} className="h-full w-full object-contain" /> : <span className="font-mono text-[10px] text-slate-400">Rendering…</span>}
                        </div>
                        <p className="mb-1 font-mono text-[11px] font-semibold text-navy-950">Base Page {i + 1}</p>
                        <select
                          aria-label={`Replacement for base page ${i + 1}`}
                          value={chosen ?? ''}
                          onChange={(e) => setTargetMap((prev) => ({ ...prev, [i]: e.target.value === '' ? '' : Number(e.target.value) }))}
                          className="h-8 w-full rounded border border-slate-300 bg-white px-1.5 text-[11px]"
                        >
                          <option value="">Keep original</option>
                          {Array.from({ length: replPdf.pageCount }, (_, rIdx) => (
                            <option key={rIdx} value={rIdx}>Replace w/ P.{rIdx + 1}</option>
                          ))}
                        </select>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
                <p className="text-xs text-slate-600 tabular-nums">
                  {activeMappings.length === 0
                    ? 'Choose at least one replacement page above.'
                    : `${activeMappings.length} page${activeMappings.length === 1 ? '' : 's'} will be swapped; ${basePdf.pageCount - activeMappings.length} preserved.`}
                </p>
                <button type="button" disabled={activeMappings.length === 0 || isProcessing} onClick={() => void handleReplace()} className="inline-flex h-10.5 items-center gap-2 rounded-md bg-navy-950 px-5 text-sm font-semibold text-white hover:bg-navy-800 disabled:opacity-50">
                  <Replace className="h-4 w-4" aria-hidden="true" />
                  <span>{isProcessing ? 'Replacing…' : 'Replace Pages & Download'}</span>
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
