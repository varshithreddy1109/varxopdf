import { useEffect, useRef, useState } from 'react';
import { FileDiff, RotateCcw } from 'lucide-react';
import { extractPdfStructuredContent, renderPdfPagesToJpegBytes } from '@/lib/convert';
import type { ExtractedPageContent } from '@/lib/convert/types';
import { computeLineDiff } from '@/lib/edit';
import type { TextDiffSummary } from '@/lib/edit/types';
import { inspectPdfBytes, validatePdfFile } from '@/lib/pdf';
import { formatBytes } from '@/lib/utils';
import { ErrorAlert } from '@/components/workspace/ErrorAlert';
import { FileDropzone } from '@/components/workspace/FileDropzone';

interface ComparedPdf {
  name: string;
  size: number;
  pageCount: number;
  bytes: Uint8Array;
  pages: ExtractedPageContent[];
  rendered: Array<{ pageIndex: number; width: number; height: number; dataUrl: string }>;
}

async function computePixelDiffOverlay(
  urlA: string | undefined,
  urlB: string | undefined,
): Promise<{ diffUrl: string | null; diffPercent: number }> {
  if (!urlA && !urlB) return { diffUrl: null, diffPercent: 0 };
  if (!urlA || !urlB) return { diffUrl: null, diffPercent: 100 };

  const loadImg = (src: string) =>
    new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = src;
    });

  const [imgA, imgB] = await Promise.all([loadImg(urlA), loadImg(urlB)]);
  const w = Math.max(imgA.width, imgB.width);
  const h = Math.max(imgA.height, imgB.height);

  const cA = document.createElement('canvas'); cA.width = w; cA.height = h;
  const cB = document.createElement('canvas'); cB.width = w; cB.height = h;
  const cOut = document.createElement('canvas'); cOut.width = w; cOut.height = h;

  const ctxA = cA.getContext('2d');
  const ctxB = cB.getContext('2d');
  const ctxOut = cOut.getContext('2d');
  if (!ctxA || !ctxB || !ctxOut) return { diffUrl: null, diffPercent: 0 };

  ctxA.fillStyle = '#FFFFFF'; ctxA.fillRect(0, 0, w, h); ctxA.drawImage(imgA, 0, 0);
  ctxB.fillStyle = '#FFFFFF'; ctxB.fillRect(0, 0, w, h); ctxB.drawImage(imgB, 0, 0);

  const dataA = ctxA.getImageData(0, 0, w, h).data;
  const dataB = ctxB.getImageData(0, 0, w, h).data;
  const outImg = ctxOut.createImageData(w, h);
  const out = outImg.data;
  let changed = 0;
  const totalPixels = w * h;

  for (let i = 0; i < dataA.length; i += 4) {
    const dr = Math.abs(dataA[i] - dataB[i]);
    const dg = Math.abs(dataA[i + 1] - dataB[i + 1]);
    const db = Math.abs(dataA[i + 2] - dataB[i + 2]);
    if (dr + dg + db > 28) {
      changed++;
      out[i] = 220; out[i + 1] = 38; out[i + 2] = 127; out[i + 3] = 255; // magenta highlight
    } else {
      const lum = Math.round(dataB[i] * 0.25 + 255 * 0.75);
      out[i] = lum; out[i + 1] = lum; out[i + 2] = lum; out[i + 3] = 255;
    }
  }
  ctxOut.putImageData(outImg, 0, 0);
  const blob = await new Promise<Blob | null>((res) => cOut.toBlob(res, 'image/png'));
  cA.width = 0; cA.height = 0; cB.width = 0; cB.height = 0; cOut.width = 0; cOut.height = 0;

  return {
    diffUrl: blob ? URL.createObjectURL(blob) : null,
    diffPercent: totalPixels > 0 ? Number(((changed / totalPixels) * 100).toFixed(2)) : 0,
  };
}

export function ComparePdfWorkspace() {
  const [leftPdf, setLeftPdf] = useState<ComparedPdf | null>(null);
  const [rightPdf, setRightPdf] = useState<ComparedPdf | null>(null);
  const [activePage, setActivePage] = useState(0);
  const [viewMode, setViewMode] = useState<'text' | 'visual'>('text');
  const [textDiffs, setTextDiffs] = useState<TextDiffSummary[]>([]);
  const [visualOverlay, setVisualOverlay] = useState<{ url: string | null; pct: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const urlsRef = useRef<string[]>([]);

  useEffect(() => () => urlsRef.current.forEach((u) => URL.revokeObjectURL(u)), []);

  const loadPdf = async (files: File[], side: 'left' | 'right') => {
    const file = files[0];
    if (!file) return;
    setError(null);
    const check = validatePdfFile(file);
    if (!check.valid) { setError(check.error ?? 'Invalid PDF.'); return; }

    setIsLoading(true);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const { pageCount } = await inspectPdfBytes(bytes, file.name);
      const [pages, rendered] = await Promise.all([
        extractPdfStructuredContent(bytes),
        renderPdfPagesToJpegBytes(bytes, 1.0, 0.8),
      ]);
      const entry: ComparedPdf = { name: file.name, size: file.size, pageCount, bytes, pages, rendered };
      if (side === 'left') setLeftPdf(entry);
      else setRightPdf(entry);
      setActivePage(0);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to read PDF.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (!leftPdf || !rightPdf) {
      setTextDiffs([]);
      return;
    }
    const maxPages = Math.max(leftPdf.pageCount, rightPdf.pageCount);
    const diffs: TextDiffSummary[] = [];
    for (let i = 0; i < maxPages; i++) {
      const tA = leftPdf.pages[i]?.plainText ?? '';
      const tB = rightPdf.pages[i]?.plainText ?? '';
      diffs.push(computeLineDiff(tA, tB));
    }
    setTextDiffs(diffs);
  }, [leftPdf, rightPdf]);

  useEffect(() => {
    if (!leftPdf || !rightPdf || viewMode !== 'visual') return;
    let cancelled = false;
    setVisualOverlay(null);
    const urlA = leftPdf.rendered[activePage]?.dataUrl;
    const urlB = rightPdf.rendered[activePage]?.dataUrl;
    void computePixelDiffOverlay(urlA, urlB).then(({ diffUrl, diffPercent }) => {
      if (cancelled) {
        if (diffUrl) URL.revokeObjectURL(diffUrl);
        return;
      }
      if (diffUrl) urlsRef.current.push(diffUrl);
      setVisualOverlay({ url: diffUrl, pct: diffPercent });
    });
    return () => { cancelled = true; };
  }, [leftPdf, rightPdf, activePage, viewMode]);

  const maxPages = leftPdf && rightPdf ? Math.max(leftPdf.pageCount, rightPdf.pageCount) : 0;
  const totalAdded = textDiffs.reduce((s, d) => s + d.added, 0);
  const totalRemoved = textDiffs.reduce((s, d) => s + d.removed, 0);
  const changedPages = textDiffs.filter((d) => d.added > 0 || d.removed > 0).length;
  const currentDiff = textDiffs[activePage];

  const handleReset = () => {
    urlsRef.current.forEach((u) => URL.revokeObjectURL(u));
    urlsRef.current = [];
    setLeftPdf(null);
    setRightPdf(null);
    setTextDiffs([]);
    setVisualOverlay(null);
    setError(null);
  };

  return (
    <div className="space-y-4">
      {error && <ErrorAlert message={error} onDismiss={() => setError(null)} />}

      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-md border border-slate-200 bg-white p-4">
          <p className="mb-2 text-xs font-semibold text-navy-950 uppercase tracking-wide">Original PDF (A)</p>
          {!leftPdf ? (
            <FileDropzone accept=".pdf,application/pdf" disabled={isLoading} label="Drop original PDF" hint="Baseline document." buttonLabel="Select PDF A" onFiles={(f) => void loadPdf(f, 'left')} />
          ) : (
            <div className="flex items-center justify-between gap-2 rounded border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
              <div className="min-w-0"><p className="truncate font-semibold text-navy-950">{leftPdf.name}</p><p className="text-slate-500 tabular-nums">{leftPdf.pageCount} {leftPdf.pageCount === 1 ? 'page' : 'pages'} · {formatBytes(leftPdf.size)}</p></div>
              <button type="button" onClick={() => setLeftPdf(null)} className="text-accent-700 font-semibold hover:underline">Change</button>
            </div>
          )}
        </div>

        <div className="rounded-md border border-slate-200 bg-white p-4">
          <p className="mb-2 text-xs font-semibold text-navy-950 uppercase tracking-wide">Revised PDF (B)</p>
          {!rightPdf ? (
            <FileDropzone accept=".pdf,application/pdf" disabled={isLoading} label="Drop revised PDF" hint="Updated version to compare." buttonLabel="Select PDF B" onFiles={(f) => void loadPdf(f, 'right')} />
          ) : (
            <div className="flex items-center justify-between gap-2 rounded border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
              <div className="min-w-0"><p className="truncate font-semibold text-navy-950">{rightPdf.name}</p><p className="text-slate-500 tabular-nums">{rightPdf.pageCount} {rightPdf.pageCount === 1 ? 'page' : 'pages'} · {formatBytes(rightPdf.size)}</p></div>
              <button type="button" onClick={() => setRightPdf(null)} className="text-accent-700 font-semibold hover:underline">Change</button>
            </div>
          )}
        </div>
      </div>

      {leftPdf && rightPdf && (
        <div className="space-y-4">
          {/* Summary Stats */}
          <div className="grid grid-cols-2 gap-3 rounded-md border border-slate-200 bg-white p-4 sm:grid-cols-4 text-xs">
            <div>
              <p className="text-slate-500">Page count</p>
              <p className="mt-0.5 font-mono font-bold text-navy-950 tabular-nums">
                {leftPdf.pageCount} vs {rightPdf.pageCount}
                {leftPdf.pageCount !== rightPdf.pageCount ? ' (diff)' : ''}
              </p>
            </div>
            <div>
              <p className="text-slate-500">Pages w/ text diffs</p>
              <p className="mt-0.5 font-mono font-bold text-navy-950 tabular-nums">{changedPages} / {maxPages}</p>
            </div>
            <div>
              <p className="text-slate-500">Lines added</p>
              <p className="mt-0.5 font-mono font-bold text-emerald-700 tabular-nums">+{totalAdded}</p>
            </div>
            <div>
              <p className="text-slate-500">Lines removed</p>
              <p className="mt-0.5 font-mono font-bold text-red-700 tabular-nums">−{totalRemoved}</p>
            </div>
          </div>

          {/* Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-white px-4 py-2.5">
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setViewMode('text')} className={`rounded px-3 py-1.5 text-xs font-semibold ${viewMode === 'text' ? 'bg-navy-950 text-white' : 'bg-slate-100 text-slate-700'}`}>Text Diff</button>
              <button type="button" onClick={() => setViewMode('visual')} className={`rounded px-3 py-1.5 text-xs font-semibold ${viewMode === 'visual' ? 'bg-navy-950 text-white' : 'bg-slate-100 text-slate-700'}`}>Visual Diff</button>
            </div>
            <div className="flex items-center gap-2">
              <select aria-label="Compared page" value={activePage} onChange={(e) => setActivePage(Number(e.target.value))} className="h-8 rounded border border-slate-300 bg-white px-2 text-xs">
                {Array.from({ length: maxPages }, (_, i) => (
                  <option key={i} value={i}>Page {i + 1}{textDiffs[i] && (textDiffs[i].added > 0 || textDiffs[i].removed > 0) ? ' *' : ''}</option>
                ))}
              </select>
              <button type="button" onClick={handleReset} className="inline-flex h-8 items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold text-slate-700"><RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />Reset</button>
            </div>
          </div>

          {viewMode === 'text' && currentDiff && (
            <div className="rounded-md border border-slate-200 bg-white p-4">
              <div className="mb-2 flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-navy-950"><FileDiff className="h-4 w-4 text-accent-700" aria-hidden="true" />Page {activePage + 1} Text Comparison</span>
                <span className="font-mono text-[11px] text-slate-600 tabular-nums">+{currentDiff.added} / −{currentDiff.removed}</span>
              </div>
              {currentDiff.lines.length === 0 ? (
                <p className="py-4 text-center text-xs text-slate-500">No selectable text on this page—switch to Visual Diff to inspect image differences.</p>
              ) : (
                <div className="max-h-[400px] overflow-auto rounded border border-slate-200 font-mono text-xs">
                  {currentDiff.lines.map((line, i) => (
                    <div
                      key={i}
                      className={`flex gap-3 px-3 py-1 whitespace-pre-wrap ${
                        line.type === 'added' ? 'bg-emerald-50 text-emerald-950' : line.type === 'removed' ? 'bg-red-50 text-red-950 line-through' : 'bg-white text-slate-700'
                      }`}
                    >
                      <span className="w-4 shrink-0 select-none font-bold">{line.type === 'added' ? '+' : line.type === 'removed' ? '−' : ' '}</span>
                      <span className="flex-1 break-words">{line.text || ' '}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {viewMode === 'visual' && (
            <div className="space-y-3 rounded-md border border-slate-200 bg-white p-4">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-navy-950">Page {activePage + 1} Visual Comparison</span>
                {visualOverlay && <span className="font-mono text-[11px] text-accent-700 tabular-nums">{visualOverlay.pct}% pixels changed</span>}
              </div>
              <div className="grid gap-3 md:grid-cols-3">
                <div className="rounded border border-slate-200 bg-slate-50 p-2">
                  <p className="mb-1 text-center text-[11px] font-semibold text-slate-600">Original (A)</p>
                  {leftPdf.rendered[activePage] ? <img src={leftPdf.rendered[activePage].dataUrl} alt={`Original page ${activePage + 1}`} className="w-full border border-slate-200 bg-white" /> : <p className="py-12 text-center text-xs text-slate-400">Page missing</p>}
                </div>
                <div className="rounded border border-slate-200 bg-slate-50 p-2">
                  <p className="mb-1 text-center text-[11px] font-semibold text-slate-600">Revised (B)</p>
                  {rightPdf.rendered[activePage] ? <img src={rightPdf.rendered[activePage].dataUrl} alt={`Revised page ${activePage + 1}`} className="w-full border border-slate-200 bg-white" /> : <p className="py-12 text-center text-xs text-slate-400">Page missing</p>}
                </div>
                <div className="rounded border border-accent-200 bg-accent-50/30 p-2">
                  <p className="mb-1 text-center text-[11px] font-semibold text-accent-700">Pixel Diff (magenta)</p>
                  {visualOverlay?.url ? <img src={visualOverlay.url} alt={`Diff overlay page ${activePage + 1}`} className="w-full border border-slate-200 bg-white" /> : <p className="py-12 text-center text-xs text-slate-400">{visualOverlay ? 'Only exists in one PDF' : 'Computing diff…'}</p>}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
