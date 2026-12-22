import { useEffect, useRef, useState } from 'react';
import { PenTool, RotateCcw, Trash2 } from 'lucide-react';
import { consumeHandoffFile } from '@/lib/pdf/handoff';
import { signPdfBytes } from '@/lib/edit';
import {
  bytesToPdfBlob,
  detectImageMimeFromBytes,
  formatOutputFilename,
  inspectPdfBytes,
  normalizeImageFile,
  renderPdfThumbnails,
  revokeObjectUrls,
  validateImageFile,
  validatePdfFile,
} from '@/lib/pdf';
import type { PdfThumbnail, ProcessingResult } from '@/lib/pdf/types';
import { formatBytes } from '@/lib/utils';
import { ErrorAlert } from '@/components/workspace/ErrorAlert';
import { FileDropzone } from '@/components/workspace/FileDropzone';
import { ResultPanel } from '@/components/workspace/ResultPanel';

interface PlacedSig {
  id: string;
  label: string;
  mimeType: 'image/png' | 'image/jpeg';
  bytes: Uint8Array;
  previewUrl: string;
  pageIndex: number;
  xPercent: number;
  yPercent: number;
  widthPercent: number;
  opacity: number;
}

let sigCounter = 0;

export function SignPdfWorkspace() {
  const [sourceFile, setSourceFile] = useState<{
    name: string;
    size: number;
    pageCount: number;
    bytes: Uint8Array;
  } | null>(null);
  const [thumbnails, setThumbnails] = useState<PdfThumbnail[]>([]);
  const [activePage, setActivePage] = useState(0);
  const [sigMode, setSigMode] = useState<'draw' | 'type' | 'upload'>('draw');
  const [typedName, setTypedName] = useState('');
  const [sigColor, setSigColor] = useState('#0B1526');
  const [hasDrawn, setHasDrawn] = useState(false);
  const [placements, setPlacements] = useState<PlacedSig[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [result, setResult] = useState<ProcessingResult | null>(null);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const urlsRef = useRef<string[]>([]);
  const handoffCheckedRef = useRef(false);

  useEffect(() => {
    if (handoffCheckedRef.current) return;
    handoffCheckedRef.current = true;
    void consumeHandoffFile().then((file) => {
      if (file) void handleFile([file]);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const cleanup = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    revokeObjectUrls(urlsRef.current);
    urlsRef.current = [];
  };

  useEffect(() => () => cleanup(), []);

  const selected = placements.find((p) => p.id === selectedId) ?? null;
  const activeThumb = thumbnails.find((t) => t.pageIndex === activePage) ?? null;
  const pageSigs = placements.filter((p) => p.pageIndex === activePage);

  const handleFile = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    cleanup();
    setError(null);
    setResult(null);
    setThumbnails([]);
    setPlacements([]);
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
        targetWidth: 380,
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

  const getPointerPos = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * event.currentTarget.width,
      y: ((event.clientY - rect.top) / rect.height) * event.currentTarget.height,
    };
  };

  const startStroke = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const { x, y } = getPointerPos(event);
    ctx.strokeStyle = sigColor;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    drawingRef.current = true;
  };

  const moveStroke = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const { x, y } = getPointerPos(event);
    ctx.lineTo(x, y);
    ctx.stroke();
    setHasDrawn(true);
  };

  const endStroke = () => {
    drawingRef.current = false;
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx?.clearRect(0, 0, canvas.width, canvas.height);
    setHasDrawn(false);
  };

  const addDrawnSignature = async () => {
    const canvas = canvasRef.current;
    if (!canvas || !hasDrawn) {
      setError('Draw your signature inside the pad first.');
      return;
    }
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/png'));
    if (!blob) return;
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const url = URL.createObjectURL(blob);
    urlsRef.current.push(url);
    const id = `sig-${++sigCounter}`;
    setPlacements((p) => [...p, { id, label: 'Drawn signature', mimeType: 'image/png', bytes, previewUrl: url, pageIndex: activePage, xPercent: 72, yPercent: 80, widthPercent: 28, opacity: 1 }]);
    setSelectedId(id);
    setError(null);
  };

  const addTypedSignature = async () => {
    if (!typedName.trim()) {
      setError('Type your name or initials first.');
      return;
    }
    const c = document.createElement('canvas');
    c.width = 520;
    c.height = 140;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = sigColor;
    ctx.font = 'italic 64px Georgia, "Times New Roman", serif';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.fillText(typedName.trim(), c.width / 2, c.height / 2);
    const blob = await new Promise<Blob | null>((res) => c.toBlob(res, 'image/png'));
    c.width = 0; c.height = 0;
    if (!blob) return;
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const url = URL.createObjectURL(blob);
    urlsRef.current.push(url);
    const id = `sig-${++sigCounter}`;
    setPlacements((p) => [...p, { id, label: `Typed: ${typedName.trim()}`, mimeType: 'image/png', bytes, previewUrl: url, pageIndex: activePage, xPercent: 72, yPercent: 80, widthPercent: 30, opacity: 1 }]);
    setSelectedId(id);
    setError(null);
  };

  const addUploadedSignature = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    const check = validateImageFile(file);
    if (!check.valid) { setError(check.error ?? 'Invalid image.'); return; }
    const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    const mime = detectImageMimeFromBytes(head);
    if (!mime) { setError('Unsupported signature image format. Use JPG or PNG.'); return; }
    const norm = await normalizeImageFile(file, mime);
    urlsRef.current.push(norm.previewUrl);
    const id = `sig-${++sigCounter}`;
    setPlacements((p) => [...p, { id, label: file.name, mimeType: norm.mimeType, bytes: norm.bytes, previewUrl: norm.previewUrl, pageIndex: activePage, xPercent: 72, yPercent: 80, widthPercent: 28, opacity: 1 }]);
    setSelectedId(id);
    setError(null);
  };

  const updateSelected = (patch: Partial<PlacedSig>) => {
    if (!selectedId) return;
    setPlacements((prev) => prev.map((p) => (p.id === selectedId ? { ...p, ...patch } : p)));
    if (typeof patch.pageIndex === 'number') setActivePage(patch.pageIndex);
  };

  const handleSave = async () => {
    if (!sourceFile || placements.length === 0) return;
    setError(null);
    setIsProcessing(true);
    try {
      const out = await signPdfBytes(sourceFile.bytes, placements);
      const blob = bytesToPdfBlob(out.bytes);
      setResult({
        blob,
        filename: formatOutputFilename(sourceFile.name, 'signed', 'pdf'),
        mimeType: 'application/pdf',
        size: blob.size,
        outputType: 'pdf',
        pageCount: out.pageCount,
        note: `Applied ${placements.length} visual signature${placements.length === 1 ? '' : 's'} locally. Visual signatures are not cryptographic certificate-based PKI digital signatures.`,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to sign PDF.');
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="space-y-4">
      {error && <ErrorAlert message={error} onDismiss={() => setError(null)} />}

      {result ? (
        <ResultPanel result={result} onBackToEdit={() => setResult(null)} onReset={() => { cleanup(); setSourceFile(null); setPlacements([]); setResult(null); }} />
      ) : !sourceFile ? (
        <FileDropzone
          accept=".pdf,application/pdf"
          disabled={isLoading}
          label={isLoading ? 'Loading PDF…' : 'Drop a PDF file here to sign locally'}
          hint="Draw, type, or upload a signature image and place it on any page. Your signature never leaves your device."
          buttonLabel={isLoading ? 'Loading…' : 'Select PDF file'}
          onFiles={(files) => void handleFile(files)}
        />
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-white px-4 py-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-navy-950" title={sourceFile.name}>{sourceFile.name}</p>
              <p className="text-xs text-slate-500 tabular-nums">{sourceFile.pageCount} pages · {formatBytes(sourceFile.size)} · {placements.length} placed</p>
            </div>
            <button type="button" onClick={() => { cleanup(); setSourceFile(null); setPlacements([]); }} className="inline-flex h-8 items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold text-slate-700"><RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />Change PDF</button>
          </div>

          <div className="grid gap-4 lg:grid-cols-12">
            {/* Signature Builder */}
            <div className="space-y-4 rounded-md border border-slate-200 bg-white p-4 lg:col-span-5 text-xs">
              <div className="grid grid-cols-3 gap-1.5" role="tablist">
                {(['draw', 'type', 'upload'] as const).map((m) => (
                  <button key={m} type="button" role="tab" aria-selected={sigMode === m} onClick={() => setSigMode(m)} className={`rounded border py-1.5 font-semibold capitalize ${sigMode === m ? 'border-navy-950 bg-navy-950 text-white' : 'border-slate-200 bg-slate-50 text-slate-700'}`}>
                    {m}
                  </button>
                ))}
              </div>

              {sigMode !== 'upload' && (
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-slate-600">Ink:</span>
                  {['#0B1526', '#1D4ED8', '#334155'].map((c) => (
                    <button key={c} type="button" onClick={() => setSigColor(c)} aria-label={`Ink color ${c}`} className={`h-6 w-6 rounded-full border-2 ${sigColor === c ? 'border-accent-600 scale-110' : 'border-slate-200'}`} style={{ backgroundColor: c }} />
                  ))}
                </div>
              )}

              {sigMode === 'draw' && (
                <div className="space-y-2">
                  <canvas
                    ref={canvasRef}
                    width={420}
                    height={140}
                    onPointerDown={startStroke}
                    onPointerMove={moveStroke}
                    onPointerUp={endStroke}
                    onPointerLeave={endStroke}
                    className="w-full cursor-crosshair touch-none rounded border-2 border-dashed border-slate-300 bg-slate-50"
                  />
                  <div className="flex gap-2">
                    <button type="button" onClick={() => void addDrawnSignature()} className="flex-1 rounded bg-navy-950 py-2 font-semibold text-white hover:bg-navy-800">Place signature</button>
                    <button type="button" onClick={clearCanvas} className="rounded border border-slate-300 px-3 py-2 font-medium text-slate-700">Clear</button>
                  </div>
                </div>
              )}

              {sigMode === 'type' && (
                <div className="space-y-2">
                  <input type="text" value={typedName} onChange={(e) => setTypedName(e.target.value)} placeholder="Type your full name" className="h-9.5 w-full rounded border border-slate-300 px-3 text-sm" />
                  <div className="flex h-20 items-center justify-center rounded border border-slate-200 bg-slate-50 font-serif text-3xl italic" style={{ color: sigColor }}>
                    {typedName || 'Your Signature'}
                  </div>
                  <button type="button" onClick={() => void addTypedSignature()} className="w-full rounded bg-navy-950 py-2 font-semibold text-white hover:bg-navy-800">Place typed signature</button>
                </div>
              )}

              {sigMode === 'upload' && (
                <FileDropzone accept=".jpg,.jpeg,.png,image/jpeg,image/png" compact label="Upload signature image" hint="" buttonLabel="Select JPG / PNG signature" onFiles={(files) => void addUploadedSignature(files)} />
              )}

              {placements.length > 0 && (
                <div className="space-y-2 border-t border-slate-100 pt-3">
                  <p className="font-semibold text-navy-950">Placed ({placements.length})</p>
                  <ul className="max-h-28 space-y-1 overflow-y-auto">
                    {placements.map((p) => (
                      <li key={p.id} className={`flex items-center justify-between rounded border px-2 py-1 ${selectedId === p.id ? 'border-accent-500 bg-accent-50/40' : 'border-slate-200 bg-slate-50'}`}>
                        <button type="button" onClick={() => { setSelectedId(p.id); setActivePage(p.pageIndex); }} className="truncate text-left flex-1">{p.label} · P.{p.pageIndex + 1}</button>
                        <button type="button" onClick={() => setPlacements((prev) => prev.filter((x) => x.id !== p.id))} aria-label="Remove signature" className="text-slate-500 hover:text-red-700"><Trash2 className="h-3.5 w-3.5" aria-hidden="true" /></button>
                      </li>
                    ))}
                  </ul>
                  {selected && (
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <div><label className="block font-semibold">X ({selected.xPercent}%)</label><input type="range" min={10} max={90} value={selected.xPercent} onChange={(e) => updateSelected({ xPercent: Number(e.target.value) })} className="w-full accent-accent-600" /></div>
                      <div><label className="block font-semibold">Y ({selected.yPercent}%)</label><input type="range" min={10} max={90} value={selected.yPercent} onChange={(e) => updateSelected({ yPercent: Number(e.target.value) })} className="w-full accent-accent-600" /></div>
                      <div><label className="block font-semibold">Size ({selected.widthPercent}%)</label><input type="range" min={10} max={60} value={selected.widthPercent} onChange={(e) => updateSelected({ widthPercent: Number(e.target.value) })} className="w-full accent-accent-600" /></div>
                      <div><label className="block font-semibold">Page</label><select value={selected.pageIndex} onChange={(e) => updateSelected({ pageIndex: Number(e.target.value) })} className="h-7 w-full rounded border border-slate-300 bg-white px-1">{Array.from({ length: sourceFile.pageCount }, (_, i) => <option key={i} value={i}>P.{i + 1}</option>)}</select></div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Live Page Preview */}
            <div className="rounded-md border border-slate-200 bg-white p-4 lg:col-span-7">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-xs font-semibold text-navy-950">Preview</span>
                <select aria-label="Preview page" value={activePage} onChange={(e) => setActivePage(Number(e.target.value))} className="h-8 rounded border border-slate-300 bg-white px-2 text-xs">
                  {Array.from({ length: sourceFile.pageCount }, (_, i) => <option key={i} value={i}>Page {i + 1}</option>)}
                </select>
              </div>
              <div className="flex justify-center rounded bg-slate-100 p-4">
                <div className="relative w-full max-w-[380px] overflow-hidden border border-slate-300 bg-white shadow-xs">
                  {activeThumb ? <img src={activeThumb.url} alt={`Page ${activePage + 1}`} className="block w-full" /> : <div className="flex h-[320px] items-center justify-center text-xs text-slate-400">Rendering…</div>}
                  {pageSigs.map((s) => (
                    <img
                      key={s.id}
                      src={s.previewUrl}
                      alt={s.label}
                      onClick={() => setSelectedId(s.id)}
                      className={`absolute cursor-pointer object-contain ${selectedId === s.id ? 'ring-2 ring-accent-600' : ''}`}
                      style={{ left: `${s.xPercent}%`, top: `${s.yPercent}%`, width: `${s.widthPercent}%`, opacity: s.opacity, transform: 'translate(-50%, -50%)' }}
                    />
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
            <p className="text-xs text-slate-600">Signatures stay strictly inside your browser memory.</p>
            <button type="button" disabled={placements.length === 0 || isProcessing} onClick={() => void handleSave()} className="inline-flex h-10.5 items-center gap-2 rounded-md bg-navy-950 px-5 text-sm font-semibold text-white hover:bg-navy-800 disabled:opacity-50">
              <PenTool className="h-4 w-4" aria-hidden="true" />
              <span>{isProcessing ? 'Signing…' : 'Sign & Download PDF'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
