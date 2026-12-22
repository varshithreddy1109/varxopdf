import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { Highlighter, RotateCcw, Trash2, Undo2 } from 'lucide-react';
import { extractPdfTextSpanBoxes, type TextSpanBox } from '@/lib/advanced';
import { editPdfOverlaysBytes, type EditOverlayItem } from '@/lib/edit';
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

const COLORS = [
  { label: 'Yellow', hex: '#fde047' },
  { label: 'Green', hex: '#86efac' },
  { label: 'Cyan', hex: '#7dd3fc' },
  { label: 'Pink', hex: '#f9a8d4' },
  { label: 'Orange', hex: '#fdba74' },
];

type HighlightItem = Extract<EditOverlayItem, { kind: 'highlight' }>;

export function HighlightPdfWorkspace() {
  const [sourceFile, setSourceFile] = useState<{
    name: string;
    size: number;
    pageCount: number;
    bytes: Uint8Array;
  } | null>(null);
  const [thumbs, setThumbs] = useState<PdfThumbnail[]>([]);
  const [activePage, setActivePage] = useState(0);
  const [mode, setMode] = useState<'draw' | 'text'>('draw');
  const [colorHex, setColorHex] = useState(COLORS[0].hex);
  const [opacity, setOpacity] = useState(0.38);
  const [highlights, setHighlights] = useState<HighlightItem[]>([]);
  const [spans, setSpans] = useState<TextSpanBox[]>([]);
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null);
  const [dragCurrent, setDragCurrent] = useState<{ x: number; y: number } | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ProcessingResult | null>(null);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const urlsRef = useRef<string[]>([]);
  const abortRef = useRef<AbortController | null>(null);

  const cleanup = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    revokeObjectUrls(urlsRef.current);
    urlsRef.current = [];
  };

  useEffect(() => () => cleanup(), []);

  useEffect(() => {
    if (!sourceFile) {
      setSpans([]);
      return;
    }
    let cancelled = false;
    extractPdfTextSpanBoxes(sourceFile.bytes, activePage)
      .then((boxes) => {
        if (!cancelled) setSpans(boxes);
      })
      .catch(() => {
        if (!cancelled) setSpans([]);
      });
    return () => {
      cancelled = true;
    };
  }, [sourceFile, activePage]);

  const handleFile = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    cleanup();
    setError(null);
    setResult(null);
    setHighlights([]);
    setThumbs([]);
    setActivePage(0);

    const check = validatePdfFile(file);
    if (!check.valid) {
      setError(check.error ?? 'Invalid PDF file.');
      return;
    }

    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const { pageCount } = await inspectPdfBytes(bytes, file.name);
      setSourceFile({ name: file.name, size: file.size, pageCount, bytes });

      const controller = new AbortController();
      abortRef.current = controller;
      await renderPdfThumbnails(bytes, {
        targetWidth: 640,
        signal: controller.signal,
        onThumbnail: (thumb) => {
          if (!controller.signal.aborted) {
            urlsRef.current.push(thumb.url);
            setThumbs((prev) => [...prev, thumb].sort((a, b) => a.pageIndex - b.pageIndex));
          } else {
            revokeObjectUrls([thumb.url]);
          }
        },
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load PDF.');
      setSourceFile(null);
    }
  };

  const getPctCoords = (e: MouseEvent<HTMLDivElement>) => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return { x: 0, y: 0 };
    return {
      x: Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100)),
      y: Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100)),
    };
  };

  const handleMouseDown = (e: MouseEvent<HTMLDivElement>) => {
    if (mode !== 'draw') return;
    const pt = getPctCoords(e);
    setDragStart(pt);
    setDragCurrent(pt);
  };

  const handleMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    if (mode !== 'draw' || !dragStart) return;
    setDragCurrent(getPctCoords(e));
  };

  const handleMouseUp = () => {
    if (mode !== 'draw' || !dragStart || !dragCurrent) {
      setDragStart(null);
      setDragCurrent(null);
      return;
    }
    const x = Math.min(dragStart.x, dragCurrent.x);
    const y = Math.min(dragStart.y, dragCurrent.y);
    const w = Math.abs(dragCurrent.x - dragStart.x);
    const h = Math.abs(dragCurrent.y - dragStart.y);
    setDragStart(null);
    setDragCurrent(null);
    if (w < 1.2 || h < 1.0) return;

    setHighlights((prev) => [
      ...prev,
      {
        id: `hl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        kind: 'highlight',
        pageIndex: activePage,
        xPercent: x,
        yPercent: y,
        widthPercent: w,
        heightPercent: h,
        colorHex,
        opacity,
      },
    ]);
  };

  const highlightSpan = (span: TextSpanBox) => {
    setHighlights((prev) => [
      ...prev,
      {
        id: `hl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        kind: 'highlight',
        pageIndex: activePage,
        xPercent: span.xPercent,
        yPercent: span.yPercent,
        widthPercent: span.widthPercent,
        heightPercent: span.heightPercent,
        colorHex,
        opacity,
      },
    ]);
  };

  const handleExport = async () => {
    if (!sourceFile) return;
    if (highlights.length === 0) {
      setError('Add at least one highlight before exporting.');
      return;
    }
    setError(null);
    setIsProcessing(true);
    try {
      // Reuses existing Edit PDF highlighting engine directly (no duplicate engine)
      const out = await editPdfOverlaysBytes(sourceFile.bytes, highlights);
      const blob = bytesToPdfBlob(out.bytes);
      setResult({
        blob,
        filename: formatOutputFilename(sourceFile.name, 'highlighted', 'pdf'),
        mimeType: 'application/pdf',
        size: blob.size,
        outputType: 'pdf',
        pageCount: out.pageCount,
        note: `Applied ${highlights.length} translucent highlight ${highlights.length === 1 ? 'overlay' : 'overlays'} locally.`,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save highlighted PDF.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleReset = () => {
    cleanup();
    setSourceFile(null);
    setThumbs([]);
    setHighlights([]);
    setSpans([]);
    setResult(null);
    setError(null);
  };

  const currentThumb = thumbs.find((t) => t.pageIndex === activePage);
  const pageHighlights = highlights.filter((h) => h.pageIndex === activePage);
  const draftRect =
    dragStart && dragCurrent
      ? {
          left: Math.min(dragStart.x, dragCurrent.x),
          top: Math.min(dragStart.y, dragCurrent.y),
          width: Math.abs(dragCurrent.x - dragStart.x),
          height: Math.abs(dragCurrent.y - dragStart.y),
        }
      : null;

  return (
    <div className="space-y-4">
      {error && <ErrorAlert message={error} onDismiss={() => setError(null)} />}

      <div className="rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs leading-relaxed text-navy-900">
        <strong>Shared highlight engine:</strong> Powered by Varxo PDF’s existing <code>editPdfOverlaysBytes</code> engine. Highlights are written as translucent vector rectangles layered onto the page content stream (preserving underlying selectable text), rather than separate popup comment annotations.
      </div>

      {result ? (
        <ResultPanel result={result} onBackToEdit={() => setResult(null)} onReset={handleReset} />
      ) : !sourceFile ? (
        <FileDropzone
          accept="application/pdf,.pdf"
          label="Drop a PDF to highlight text passages or regions"
          hint="Click detected text lines or drag custom highlight bands · Zero uploads"
          onFiles={handleFile}
        />
      ) : (
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-navy-950">{sourceFile.name}</p>
              <p className="text-xs text-slate-500 tabular-nums">
                {sourceFile.pageCount} {sourceFile.pageCount === 1 ? 'page' : 'pages'} · {formatBytes(sourceFile.size)} · {highlights.length} {highlights.length === 1 ? 'highlight' : 'highlights'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={activePage}
                onChange={(e) => setActivePage(Number(e.target.value))}
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-navy-950"
              >
                {Array.from({ length: sourceFile.pageCount }, (_, i) => (
                  <option key={i} value={i}>
                    Page {i + 1} ({highlights.filter((h) => h.pageIndex === i).length})
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Reset
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            <div className="inline-flex rounded-md border border-slate-200 p-0.5">
              <button
                type="button"
                onClick={() => setMode('draw')}
                className={`rounded px-2.5 py-1 font-medium ${mode === 'draw' ? 'bg-navy-950 text-white' : 'text-slate-600 hover:bg-slate-50'}`}
              >
                Draw area
              </button>
              <button
                type="button"
                onClick={() => setMode('text')}
                className={`rounded px-2.5 py-1 font-medium ${mode === 'text' ? 'bg-navy-950 text-white' : 'text-slate-600 hover:bg-slate-50'}`}
              >
                Click text ({spans.length})
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              {COLORS.map((c) => (
                <button
                  key={c.hex}
                  type="button"
                  title={c.label}
                  onClick={() => setColorHex(c.hex)}
                  style={{ backgroundColor: c.hex }}
                  className={`h-6 w-6 rounded-full border ${colorHex === c.hex ? 'border-navy-950 ring-2 ring-brand-500' : 'border-slate-300'}`}
                />
              ))}
            </div>

            <label className="inline-flex items-center gap-1.5">
              <span className="text-slate-600">Opacity</span>
              <input
                type="range"
                min={0.15}
                max={0.7}
                step={0.05}
                value={opacity}
                onChange={(e) => setOpacity(Number(e.target.value))}
                className="w-20"
              />
              <span className="font-mono text-[11px] text-slate-700 tabular-nums">{Math.round(opacity * 100)}%</span>
            </label>

            <button
              type="button"
              disabled={highlights.length === 0}
              onClick={() => setHighlights((prev) => prev.slice(0, -1))}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              <Undo2 className="h-3.5 w-3.5" /> Undo
            </button>
          </div>

          <div className="grid gap-4 lg:grid-cols-[1fr_260px]">
            <div className="flex flex-col items-center rounded-lg border border-slate-200 bg-slate-100 p-3">
              <p className="mb-2 text-[11px] text-slate-500">
                {mode === 'draw'
                  ? 'Click and drag to draw translucent highlight bands.'
                  : 'Click any detected text box outline to highlight that exact passage.'}
              </p>
              {currentThumb ? (
                <div
                  ref={stageRef}
                  onMouseDown={handleMouseDown}
                  onMouseMove={handleMouseMove}
                  onMouseUp={handleMouseUp}
                  onMouseLeave={handleMouseUp}
                  className={`relative w-full max-w-[520px] select-none overflow-hidden rounded border border-slate-300 bg-white shadow-sm ${
                    mode === 'draw' ? 'cursor-crosshair' : 'cursor-default'
                  }`}
                >
                  <img src={currentThumb.url} alt={`Page ${activePage + 1} preview`} className="block w-full pointer-events-none" draggable={false} />
                  {pageHighlights.map((h) => (
                    <div
                      key={h.id}
                      style={{
                        left: `${h.xPercent}%`,
                        top: `${h.yPercent}%`,
                        width: `${h.widthPercent}%`,
                        height: `${h.heightPercent}%`,
                        backgroundColor: h.colorHex,
                        opacity: h.opacity,
                      }}
                      className="pointer-events-none absolute mix-blend-multiply"
                    />
                  ))}
                  {mode === 'text' &&
                    spans.map((span) => (
                      <button
                        key={span.id}
                        type="button"
                        title={`Highlight: ${span.text}`}
                        onClick={() => highlightSpan(span)}
                        style={{
                          left: `${span.xPercent}%`,
                          top: `${span.yPercent}%`,
                          width: `${span.widthPercent}%`,
                          height: `${span.heightPercent}%`,
                        }}
                        className="absolute border border-transparent hover:border-brand-600 hover:bg-yellow-200/40"
                      />
                    ))}
                  {draftRect && (
                    <div
                      style={{
                        left: `${draftRect.left}%`,
                        top: `${draftRect.top}%`,
                        width: `${draftRect.width}%`,
                        height: `${draftRect.height}%`,
                        backgroundColor: colorHex,
                        opacity,
                      }}
                      className="pointer-events-none absolute border border-dashed border-navy-900"
                    />
                  )}
                </div>
              ) : (
                <div className="py-12 text-xs text-slate-500">Rendering preview…</div>
              )}
            </div>

            <div className="space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Highlights ({highlights.length})</h3>
              <div className="max-h-64 space-y-1.5 overflow-y-auto">
                {highlights.length === 0 ? (
                  <p className="rounded border border-dashed border-slate-200 p-3 text-xs text-slate-400">No highlights placed yet.</p>
                ) : (
                  highlights.map((h, i) => (
                    <div key={h.id} className="flex items-center justify-between rounded border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs">
                      <span className="inline-flex items-center gap-1.5 tabular-nums text-slate-700">
                        <span className="h-3 w-3 rounded-sm border border-slate-300" style={{ backgroundColor: h.colorHex }} />
                        #{i + 1} · p.{h.pageIndex + 1}
                      </span>
                      <button
                        type="button"
                        aria-label={`Delete highlight ${i + 1}`}
                        onClick={() => setHighlights((prev) => prev.filter((item) => item.id !== h.id))}
                        className="text-slate-400 hover:text-red-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>

              <button
                type="button"
                disabled={isProcessing || highlights.length === 0}
                onClick={handleExport}
                className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-navy-950 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-900 disabled:opacity-50"
              >
                <Highlighter className="h-3.5 w-3.5" />
                {isProcessing ? 'Saving…' : 'Save Highlighted PDF'}
              </button>
            </div>
          </div>
        </div>
      )}

      <p className="text-xs text-slate-500">
        Your files stay on your device. Highlight overlays are applied locally inside your browser.
      </p>
    </div>
  );
}
