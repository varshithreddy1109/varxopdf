import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Circle, Minus, RotateCcw, Shapes, Square, Trash2, Undo2 } from 'lucide-react';
import { addShapesToPdfBytes } from '@/lib/edit';
import type { ShapeKind, ShapeOverlayItem } from '@/lib/edit/types';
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

let shapeCounter = 0;

export function AddShapesWorkspace() {
  const [sourceFile, setSourceFile] = useState<{
    name: string;
    size: number;
    pageCount: number;
    bytes: Uint8Array;
  } | null>(null);
  const [thumbnails, setThumbnails] = useState<PdfThumbnail[]>([]);
  const [activePage, setActivePage] = useState(0);
  const [shapes, setShapes] = useState<ShapeOverlayItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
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

  const selected = shapes.find((s) => s.id === selectedId) ?? null;
  const activeThumb = thumbnails.find((t) => t.pageIndex === activePage) ?? null;
  const pageShapes = shapes.filter((s) => s.pageIndex === activePage);

  const handleFile = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    cleanup();
    setError(null);
    setResult(null);
    setThumbnails([]);
    setShapes([]);
    setSelectedId(null);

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

      const controller = new AbortController();
      abortRef.current = controller;
      await renderPdfThumbnails(bytes, {
        targetWidth: 400,
        signal: controller.signal,
        onThumbnail: (thumb) => {
          if (controller.signal.aborted) {
            revokeObjectUrls([thumb.url]);
            return;
          }
          urlsRef.current.push(thumb.url);
          setThumbnails((prev) => [...prev, thumb]);
        },
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load PDF.');
      setSourceFile(null);
    } finally {
      setIsLoading(false);
    }
  };

  const addShape = (kind: ShapeKind) => {
    const id = `shape-${++shapeCounter}`;
    const item: ShapeOverlayItem = {
      id,
      kind,
      pageIndex: activePage,
      xPercent: 25,
      yPercent: 30,
      widthPercent: kind === 'line' || kind === 'arrow' ? 40 : 28,
      heightPercent: kind === 'line' || kind === 'arrow' ? 10 : 18,
      strokeColor: '#1D4ED8',
      fillColor: kind === 'rectangle' || kind === 'ellipse' ? null : null,
      strokeWidth: 2.5,
      opacity: 0.9,
    };
    setShapes((prev) => [...prev, item]);
    setSelectedId(id);
  };

  const updateSelected = (patch: Partial<ShapeOverlayItem>) => {
    if (!selectedId) return;
    setShapes((prev) => prev.map((s) => (s.id === selectedId ? { ...s, ...patch } : s)));
  };

  const handleSave = async () => {
    if (!sourceFile || shapes.length === 0) return;
    setError(null);
    setIsProcessing(true);
    try {
      const out = await addShapesToPdfBytes(sourceFile.bytes, shapes);
      const blob = bytesToPdfBlob(out.bytes);
      setResult({
        blob,
        filename: formatOutputFilename(sourceFile.name, 'shapes', 'pdf'),
        mimeType: 'application/pdf',
        size: blob.size,
        outputType: 'pdf',
        pageCount: out.pageCount,
        note: `Added ${shapes.length} vector shape${shapes.length === 1 ? '' : 's'} to the document.`,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add shapes.');
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="space-y-4">
      {error && <ErrorAlert message={error} onDismiss={() => setError(null)} />}

      {result ? (
        <ResultPanel result={result} onBackToEdit={() => setResult(null)} onReset={() => { cleanup(); setSourceFile(null); setShapes([]); setResult(null); }} />
      ) : !sourceFile ? (
        <FileDropzone
          accept=".pdf,application/pdf"
          disabled={isLoading}
          label={isLoading ? 'Loading PDF…' : 'Drop a PDF file here to draw shapes'}
          hint="Add crisp vector rectangles, circles/ellipses, lines, and arrows with stroke, fill, and opacity controls."
          buttonLabel={isLoading ? 'Loading…' : 'Select PDF file'}
          onFiles={(files) => void handleFile(files)}
        />
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-white px-4 py-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-navy-950" title={sourceFile.name}>{sourceFile.name}</p>
              <p className="text-xs text-slate-500 tabular-nums">{sourceFile.pageCount} pages · {formatBytes(sourceFile.size)} · {shapes.length} shapes</p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button type="button" onClick={() => addShape('rectangle')} className="inline-flex h-8.5 items-center gap-1 rounded border border-slate-300 bg-white px-2.5 text-xs font-semibold hover:bg-slate-50"><Square className="h-3.5 w-3.5" aria-hidden="true" />Rect</button>
              <button type="button" onClick={() => addShape('ellipse')} className="inline-flex h-8.5 items-center gap-1 rounded border border-slate-300 bg-white px-2.5 text-xs font-semibold hover:bg-slate-50"><Circle className="h-3.5 w-3.5" aria-hidden="true" />Circle</button>
              <button type="button" onClick={() => addShape('line')} className="inline-flex h-8.5 items-center gap-1 rounded border border-slate-300 bg-white px-2.5 text-xs font-semibold hover:bg-slate-50"><Minus className="h-3.5 w-3.5" aria-hidden="true" />Line</button>
              <button type="button" onClick={() => addShape('arrow')} className="inline-flex h-8.5 items-center gap-1 rounded border border-slate-300 bg-white px-2.5 text-xs font-semibold hover:bg-slate-50"><ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />Arrow</button>
              {shapes.length > 0 && (
                <button type="button" onClick={() => setShapes((p) => p.slice(0, -1))} className="inline-flex h-8.5 items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold text-slate-700"><Undo2 className="h-3.5 w-3.5" aria-hidden="true" />Undo</button>
              )}
              <button type="button" onClick={() => { cleanup(); setSourceFile(null); setShapes([]); }} className="inline-flex h-8.5 items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold text-slate-700"><RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />Reset</button>
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-12">
            <div className="rounded-md border border-slate-200 bg-white p-4 lg:col-span-7">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-xs font-semibold text-navy-950">Preview</span>
                <select aria-label="Target page" value={activePage} onChange={(e) => setActivePage(Number(e.target.value))} className="h-8 rounded border border-slate-300 bg-white px-2 text-xs">
                  {Array.from({ length: sourceFile.pageCount }, (_, i) => <option key={i} value={i}>Page {i + 1}</option>)}
                </select>
              </div>
              <div className="flex justify-center rounded bg-slate-100 p-4">
                <div className="relative w-full max-w-[380px] overflow-hidden border border-slate-300 bg-white shadow-xs">
                  {activeThumb ? (
                    <img src={activeThumb.url} alt={`Page ${activePage + 1}`} className="block w-full" />
                  ) : (
                    <div className="flex h-[320px] items-center justify-center text-xs text-slate-400">Rendering…</div>
                  )}
                  <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full pointer-events-none">
                    {pageShapes.map((s) => {
                      const op = s.opacity;
                      const sw = Math.max(0.4, s.strokeWidth * 0.25);
                      if (s.kind === 'rectangle') {
                        return <rect key={s.id} x={s.xPercent} y={s.yPercent} width={s.widthPercent} height={s.heightPercent} fill={s.fillColor ?? 'none'} stroke={s.strokeColor} strokeWidth={sw} opacity={op} />;
                      }
                      if (s.kind === 'ellipse') {
                        return <ellipse key={s.id} cx={s.xPercent + s.widthPercent / 2} cy={s.yPercent + s.heightPercent / 2} rx={s.widthPercent / 2} ry={s.heightPercent / 2} fill={s.fillColor ?? 'none'} stroke={s.strokeColor} strokeWidth={sw} opacity={op} />;
                      }
                      const x2 = s.xPercent + s.widthPercent;
                      const y2 = s.yPercent + s.heightPercent;
                      const ang = Math.atan2(y2 - s.yPercent, x2 - s.xPercent);
                      return (
                        <g key={s.id} opacity={op}>
                          <line x1={s.xPercent} y1={s.yPercent} x2={x2} y2={y2} stroke={s.strokeColor} strokeWidth={sw} />
                          {s.kind === 'arrow' && (
                            <>
                              <line x1={x2} y1={y2} x2={x2 - 4 * Math.cos(ang - 0.5)} y2={y2 - 4 * Math.sin(ang - 0.5)} stroke={s.strokeColor} strokeWidth={sw} />
                              <line x1={x2} y1={y2} x2={x2 - 4 * Math.cos(ang + 0.5)} y2={y2 - 4 * Math.sin(ang + 0.5)} stroke={s.strokeColor} strokeWidth={sw} />
                            </>
                          )}
                        </g>
                      );
                    })}
                  </svg>
                </div>
              </div>
            </div>

            <div className="space-y-3 rounded-md border border-slate-200 bg-white p-4 lg:col-span-5 text-xs">
              <p className="font-semibold text-navy-950">Shapes ({shapes.length})</p>
              {shapes.length === 0 ? (
                <p className="rounded border border-dashed border-slate-300 bg-slate-50 px-3 py-5 text-center text-slate-600">Pick a shape button above to add it.</p>
              ) : (
                <ul className="max-h-32 space-y-1 overflow-y-auto">
                  {shapes.map((s) => (
                    <li key={s.id} className={`flex items-center justify-between rounded border px-2.5 py-1.5 ${selectedId === s.id ? 'border-accent-500 bg-accent-50/50' : 'border-slate-200 bg-slate-50'}`}>
                      <button type="button" onClick={() => { setSelectedId(s.id); setActivePage(s.pageIndex); }} className="flex-1 text-left font-medium capitalize">{s.kind} · P.{s.pageIndex + 1}</button>
                      <button type="button" onClick={() => setShapes((prev) => prev.filter((x) => x.id !== s.id))} aria-label="Delete shape" className="text-slate-500 hover:text-red-700"><Trash2 className="h-3.5 w-3.5" aria-hidden="true" /></button>
                    </li>
                  ))}
                </ul>
              )}

              {selected && (
                <div className="space-y-2.5 border-t border-slate-100 pt-3">
                  <div className="grid grid-cols-2 gap-2">
                    <div><label className="mb-1 block font-semibold">Stroke</label><input type="color" value={selected.strokeColor} onChange={(e) => updateSelected({ strokeColor: e.target.value })} className="h-7 w-full rounded border border-slate-300" /></div>
                    <div><label className="mb-1 block font-semibold">Fill</label>
                      <div className="flex gap-1">
                        <input type="color" value={selected.fillColor ?? '#dbeafe'} onChange={(e) => updateSelected({ fillColor: e.target.value })} className="h-7 flex-1 rounded border border-slate-300" />
                        <button type="button" onClick={() => updateSelected({ fillColor: null })} className="rounded border border-slate-200 px-1.5 text-[10px]">None</button>
                      </div>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div><label className="block font-semibold">Stroke ({selected.strokeWidth} pt)</label><input type="range" min={1} max={10} step={0.5} value={selected.strokeWidth} onChange={(e) => updateSelected({ strokeWidth: Number(e.target.value) })} className="w-full accent-accent-600" /></div>
                    <div><label className="block font-semibold">Opacity ({Math.round(selected.opacity * 100)}%)</label><input type="range" min={15} max={100} value={Math.round(selected.opacity * 100)} onChange={(e) => updateSelected({ opacity: Number(e.target.value) / 100 })} className="w-full accent-accent-600" /></div>
                    <div><label className="block font-semibold">X ({selected.xPercent}%)</label><input type="range" min={2} max={90} value={selected.xPercent} onChange={(e) => updateSelected({ xPercent: Number(e.target.value) })} className="w-full accent-accent-600" /></div>
                    <div><label className="block font-semibold">Y ({selected.yPercent}%)</label><input type="range" min={2} max={90} value={selected.yPercent} onChange={(e) => updateSelected({ yPercent: Number(e.target.value) })} className="w-full accent-accent-600" /></div>
                    <div><label className="block font-semibold">Width ({selected.widthPercent}%)</label><input type="range" min={5} max={90} value={selected.widthPercent} onChange={(e) => updateSelected({ widthPercent: Number(e.target.value) })} className="w-full accent-accent-600" /></div>
                    <div><label className="block font-semibold">Height ({selected.heightPercent}%)</label><input type="range" min={2} max={80} value={selected.heightPercent} onChange={(e) => updateSelected({ heightPercent: Number(e.target.value) })} className="w-full accent-accent-600" /></div>
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
            <p className="text-xs text-slate-600">Drawn as crisp PDF vector paths preserving underlying content.</p>
            <button type="button" disabled={shapes.length === 0 || isProcessing} onClick={() => void handleSave()} className="inline-flex h-10.5 items-center gap-2 rounded-md bg-navy-950 px-5 text-sm font-semibold text-white hover:bg-navy-800 disabled:opacity-50">
              <Shapes className="h-4 w-4" aria-hidden="true" />
              <span>{isProcessing ? 'Saving…' : 'Save PDF with Shapes'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
