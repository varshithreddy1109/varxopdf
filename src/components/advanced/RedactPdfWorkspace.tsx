import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { AlertTriangle, CheckCircle2, EyeOff, RotateCcw, Trash2, Undo2 } from 'lucide-react';
import { redactPdfPagesInBrowser, type RedactRegion, type RedactionVerification } from '@/lib/advanced';
import {
  bytesToPdfBlob,
  formatOutputFilename,
  inspectPdfBytes,
  renderPdfThumbnails,
  revokeObjectUrls,
  validatePdfFile,
} from '@/lib/pdf';
import type { PdfThumbnail, ProcessingProgress, ProcessingResult } from '@/lib/pdf/types';
import { formatBytes } from '@/lib/utils';
import { ErrorAlert } from '@/components/workspace/ErrorAlert';
import { FileDropzone } from '@/components/workspace/FileDropzone';
import { ProgressBar } from '@/components/workspace/ProgressBar';
import { ResultPanel } from '@/components/workspace/ResultPanel';

export function RedactPdfWorkspace() {
  const [sourceFile, setSourceFile] = useState<{
    name: string;
    size: number;
    pageCount: number;
    bytes: Uint8Array;
  } | null>(null);
  const [thumbs, setThumbs] = useState<PdfThumbnail[]>([]);
  const [activePage, setActivePage] = useState(0);
  const [regions, setRegions] = useState<RedactRegion[]>([]);
  const [colorHex, setColorHex] = useState('#000000');
  const [scale, setScale] = useState(2.0);
  const [confirmedIrreversible, setConfirmedIrreversible] = useState(false);
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null);
  const [dragCurrent, setDragCurrent] = useState<{ x: number; y: number } | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState<ProcessingProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ProcessingResult | null>(null);
  const [verification, setVerification] = useState<RedactionVerification | null>(null);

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

  const handleFile = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    cleanup();
    setError(null);
    setResult(null);
    setVerification(null);
    setRegions([]);
    setThumbs([]);
    setActivePage(0);
    setConfirmedIrreversible(false);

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
    const pt = getPctCoords(e);
    setDragStart(pt);
    setDragCurrent(pt);
  };

  const handleMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    if (!dragStart) return;
    setDragCurrent(getPctCoords(e));
  };

  const handleMouseUp = () => {
    if (!dragStart || !dragCurrent) {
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
    if (w < 1.2 || h < 1.2) return;

    setRegions((prev) => [
      ...prev,
      {
        id: `red-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        pageIndex: activePage,
        xPercent: x,
        yPercent: y,
        widthPercent: w,
        heightPercent: h,
        colorHex,
      },
    ]);
  };

  const addQuickBox = () => {
    setRegions((prev) => [
      ...prev,
      {
        id: `red-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        pageIndex: activePage,
        xPercent: 10,
        yPercent: 20,
        widthPercent: 40,
        heightPercent: 8,
        colorHex,
      },
    ]);
  };

  const handleApplyRedaction = async () => {
    if (!sourceFile) return;
    if (regions.length === 0) {
      setError('Draw or add at least one redaction region first.');
      return;
    }
    if (!confirmedIrreversible) {
      setError('Confirm that permanent redaction is irreversible before exporting.');
      return;
    }

    setError(null);
    setIsProcessing(true);
    setVerification(null);

    try {
      const { bytes: outBytes, verification: ver } = await redactPdfPagesInBrowser(
        sourceFile.bytes,
        regions,
        { scale },
        (p) => setProgress(p),
      );
      const blob = bytesToPdfBlob(outBytes);
      setVerification(ver);
      setResult({
        blob,
        filename: formatOutputFilename(sourceFile.name, 'redacted', 'pdf'),
        mimeType: 'application/pdf',
        size: blob.size,
        outputType: 'pdf',
        pageCount: ver.pageCount,
        note: `Permanently blacked out ${regions.length} ${regions.length === 1 ? 'region' : 'regions'} with original text streams removed.`,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Redaction failed.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleReset = () => {
    cleanup();
    setSourceFile(null);
    setThumbs([]);
    setRegions([]);
    setResult(null);
    setVerification(null);
    setProgress(null);
    setError(null);
    setConfirmedIrreversible(false);
  };

  const currentThumb = thumbs.find((t) => t.pageIndex === activePage);
  const pageRegions = regions.filter((r) => r.pageIndex === activePage);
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

      <div className="flex items-start gap-2.5 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs leading-relaxed text-amber-950">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
        <div>
          <strong>Permanent raster redaction (irreversible):</strong> Every page is rendered to pixels, redacted regions are overwritten solidly, and a <strong>brand-new PDF is built from only those images</strong>. Original text streams, fonts, annotations, form fields, attachments, and metadata are discarded. Selectable text and vector crispness are intentionally lost so hidden source text cannot be recovered.
        </div>
      </div>

      {result && verification ? (
        <div className="space-y-3">
          <ResultPanel result={result} onBackToEdit={() => setResult(null)} onReset={handleReset} />
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-950">
            <div className="flex items-center gap-1.5 font-semibold">
              <CheckCircle2 className="h-4 w-4 text-emerald-700" />
              Post-Redaction Cleanliness Verification
            </div>
            <dl className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
              <div><dt className="text-emerald-800/80">Annotations retained</dt><dd className="font-mono font-bold">{verification.annotationsRemaining}</dd></div>
              <div><dt className="text-emerald-800/80">Form fields retained</dt><dd className="font-mono font-bold">{verification.formFieldsRemaining}</dd></div>
              <div><dt className="text-emerald-800/80">Embedded fonts retained</dt><dd className="font-mono font-bold">{verification.fontsRemaining}</dd></div>
              <div><dt className="text-emerald-800/80">XMP metadata present</dt><dd className="font-mono font-bold">{verification.xmpPresent ? 'Yes' : 'No'}</dd></div>
              <div><dt className="text-emerald-800/80">Attachments / Names</dt><dd className="font-mono font-bold">{verification.attachmentsPresent ? 'Yes' : 'No'}</dd></div>
              <div><dt className="text-emerald-800/80">Only image objects</dt><dd className="font-mono font-bold">{verification.onlyImageObjects ? 'Verified' : 'Check'}</dd></div>
            </dl>
          </div>
        </div>
      ) : !sourceFile ? (
        <FileDropzone
          accept="application/pdf,.pdf"
          label="Drop a PDF to permanently redact sensitive regions"
          hint="Click and drag rectangles over content to scrub · Zero uploads"
          onFiles={handleFile}
        />
      ) : (
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-navy-950">{sourceFile.name}</p>
              <p className="text-xs text-slate-500 tabular-nums">
                {sourceFile.pageCount} {sourceFile.pageCount === 1 ? 'page' : 'pages'} · {formatBytes(sourceFile.size)} · {regions.length} redaction {regions.length === 1 ? 'box' : 'boxes'}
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
                    Page {i + 1} ({regions.filter((r) => r.pageIndex === i).length})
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
            <label className="inline-flex items-center gap-1.5">
              <span className="font-medium text-slate-700">Box color</span>
              <input type="color" value={colorHex} onChange={(e) => setColorHex(e.target.value)} className="h-7 w-9 cursor-pointer rounded border border-slate-300" />
            </label>
            <label className="inline-flex items-center gap-1.5">
              <span className="font-medium text-slate-700">Output DPI</span>
              <select value={scale} onChange={(e) => setScale(Number(e.target.value))} className="rounded border border-slate-300 bg-white px-2 py-1 text-xs">
                <option value={1.5}>Standard (1.5×)</option>
                <option value={2.0}>Sharp (2.0×)</option>
                <option value={2.5}>High (2.5×)</option>
              </select>
            </label>
            <button
              type="button"
              onClick={addQuickBox}
              className="rounded-md border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              + Add box
            </button>
            <button
              type="button"
              disabled={regions.length === 0}
              onClick={() => setRegions((prev) => prev.slice(0, -1))}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              <Undo2 className="h-3.5 w-3.5" /> Undo
            </button>
          </div>

          <div className="grid gap-4 lg:grid-cols-[1fr_260px]">
            <div className="flex flex-col items-center rounded-lg border border-slate-200 bg-slate-100 p-3">
              <p className="mb-2 text-[11px] text-slate-500">Click and drag on the page below to mark permanent redaction boxes.</p>
              {currentThumb ? (
                <div
                  ref={stageRef}
                  onMouseDown={handleMouseDown}
                  onMouseMove={handleMouseMove}
                  onMouseUp={handleMouseUp}
                  onMouseLeave={handleMouseUp}
                  className="relative w-full max-w-[520px] cursor-crosshair select-none overflow-hidden rounded border border-slate-300 bg-white shadow-sm"
                >
                  <img src={currentThumb.url} alt={`Page ${activePage + 1} preview`} className="block w-full pointer-events-none" draggable={false} />
                  {pageRegions.map((r, idx) => (
                    <div
                      key={r.id}
                      style={{
                        left: `${r.xPercent}%`,
                        top: `${r.yPercent}%`,
                        width: `${r.widthPercent}%`,
                        height: `${r.heightPercent}%`,
                        backgroundColor: r.colorHex,
                      }}
                      className="pointer-events-none absolute border border-red-500"
                    >
                      <span className="inline-block bg-red-600 px-1 text-[9px] font-bold text-white">#{idx + 1}</span>
                    </div>
                  ))}
                  {draftRect && (
                    <div
                      style={{
                        left: `${draftRect.left}%`,
                        top: `${draftRect.top}%`,
                        width: `${draftRect.width}%`,
                        height: `${draftRect.height}%`,
                      }}
                      className="pointer-events-none absolute border-2 border-dashed border-red-600 bg-black/50"
                    />
                  )}
                </div>
              ) : (
                <div className="py-12 text-xs text-slate-500">Rendering preview…</div>
              )}
            </div>

            <div className="space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Marked Regions ({regions.length})</h3>
              <div className="max-h-64 space-y-1.5 overflow-y-auto">
                {regions.length === 0 ? (
                  <p className="rounded border border-dashed border-slate-200 p-3 text-xs text-slate-400">No regions marked yet.</p>
                ) : (
                  regions.map((r, i) => (
                    <div key={r.id} className="flex items-center justify-between rounded border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs">
                      <span className="tabular-nums text-slate-700">
                        #{i + 1} · p.{r.pageIndex + 1} ({Math.round(r.widthPercent)}×{Math.round(r.heightPercent)}%)
                      </span>
                      <button
                        type="button"
                        aria-label={`Remove region ${i + 1}`}
                        onClick={() => setRegions((prev) => prev.filter((item) => item.id !== r.id))}
                        className="text-slate-400 hover:text-red-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>

              <label className="flex items-start gap-2 rounded-md border border-slate-200 bg-slate-50 p-2.5 text-[11px] leading-relaxed text-slate-700">
                <input
                  type="checkbox"
                  checked={confirmedIrreversible}
                  onChange={(e) => setConfirmedIrreversible(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300"
                />
                <span>I understand permanent redaction is irreversible and will rasterize pages into images (losing selectable text &amp; vectors).</span>
              </label>

              <button
                type="button"
                disabled={isProcessing || regions.length === 0 || !confirmedIrreversible}
                onClick={handleApplyRedaction}
                className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-navy-950 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-900 disabled:opacity-50"
              >
                <EyeOff className="h-3.5 w-3.5" />
                {isProcessing ? 'Redacting…' : 'Apply Permanent Redaction'}
              </button>
              {progress && isProcessing && <ProgressBar progress={progress} />}
            </div>
          </div>
        </div>
      )}

      <p className="text-xs text-slate-500">
        Your files stay on your device. Redaction reconstructs fresh pixel-only PDFs directly inside your browser.
      </p>
    </div>
  );
}
