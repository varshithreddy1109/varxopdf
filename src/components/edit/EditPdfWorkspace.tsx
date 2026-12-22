import { useEffect, useRef, useState } from 'react';
import { Highlighter, Info, MessageSquare, RotateCcw, Trash2, Type, Undo2 } from 'lucide-react';
import { editPdfOverlaysBytes } from '@/lib/edit';
import type { EditOverlayItem } from '@/lib/edit/types';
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

let overlayCounter = 0;

export function EditPdfWorkspace() {
  const [sourceFile, setSourceFile] = useState<{
    name: string;
    size: number;
    pageCount: number;
    bytes: Uint8Array;
  } | null>(null);
  const [thumbnails, setThumbnails] = useState<PdfThumbnail[]>([]);
  const [activePage, setActivePage] = useState(0);
  const [items, setItems] = useState<EditOverlayItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState<ProcessingProgress | null>(null);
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

  const selected = items.find((i) => i.id === selectedId) ?? null;
  const activeThumb = thumbnails.find((t) => t.pageIndex === activePage) ?? null;
  const pageItems = items.filter((i) => i.pageIndex === activePage);

  const handleFile = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    cleanup();
    setError(null);
    setResult(null);
    setThumbnails([]);
    setItems([]);
    setSelectedId(null);
    setActivePage(0);

    const check = validatePdfFile(file);
    if (!check.valid) {
      setError(check.error ?? 'Invalid PDF file.');
      return;
    }

    setIsLoading(true);
    setProgress({ stage: 'loading', percent: 5, message: 'Reading PDF…' });
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const { pageCount } = await inspectPdfBytes(bytes, file.name);
      setSourceFile({ name: file.name, size: file.size, pageCount, bytes });

      const controller = new AbortController();
      abortRef.current = controller;
      await renderPdfThumbnails(bytes, {
        targetWidth: 420,
        signal: controller.signal,
        onProgress: setProgress,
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
      setError(err instanceof Error ? err.message : 'Failed to open PDF.');
      setSourceFile(null);
    } finally {
      setIsLoading(false);
    }
  };

  const addItem = (kind: EditOverlayItem['kind']) => {
    const id = `edit-${++overlayCounter}`;
    let newItem: EditOverlayItem;
    if (kind === 'text') {
      newItem = {
        id,
        kind: 'text',
        pageIndex: activePage,
        xPercent: 18,
        yPercent: 22,
        text: 'Added text',
        fontSize: 14,
        colorHex: '#0B1526',
        bold: false,
      };
    } else if (kind === 'highlight') {
      newItem = {
        id,
        kind: 'highlight',
        pageIndex: activePage,
        xPercent: 15,
        yPercent: 35,
        widthPercent: 45,
        heightPercent: 6,
        colorHex: '#FACC15',
        opacity: 0.4,
      };
    } else {
      newItem = {
        id,
        kind: 'note',
        pageIndex: activePage,
        xPercent: 82,
        yPercent: 16,
        title: 'Review note',
        content: 'Check this section before finalizing.',
        colorHex: '#FDE047',
      };
    }
    setItems((prev) => [...prev, newItem]);
    setSelectedId(id);
  };

  const updateSelected = (patch: Record<string, unknown>) => {
    if (!selectedId) return;
    setItems((prev) =>
      prev.map((item) => (item.id === selectedId ? ({ ...item, ...patch } as EditOverlayItem) : item)),
    );
  };

  const undoLast = () => {
    setItems((prev) => {
      const next = prev.slice(0, -1);
      if (selectedId && !next.some((i) => i.id === selectedId)) {
        setSelectedId(next[next.length - 1]?.id ?? null);
      }
      return next;
    });
  };

  const handleSave = async () => {
    if (!sourceFile) return;
    if (items.length === 0) {
      setError('Add at least one text overlay, highlight, or note before saving.');
      return;
    }
    setError(null);
    setIsProcessing(true);
    try {
      const out = await editPdfOverlaysBytes(sourceFile.bytes, items);
      const blob = bytesToPdfBlob(out.bytes);
      setResult({
        blob,
        filename: formatOutputFilename(sourceFile.name, 'edited', 'pdf'),
        mimeType: 'application/pdf',
        size: blob.size,
        outputType: 'pdf',
        pageCount: out.pageCount,
        note: `Applied ${items.length} overlay addition${items.length === 1 ? '' : 's'}/annotation${items.length === 1 ? '' : 's'}. Original source PDF text remains unchanged underneath.`,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save edited PDF.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleReset = () => {
    cleanup();
    setSourceFile(null);
    setThumbnails([]);
    setItems([]);
    setSelectedId(null);
    setResult(null);
    setError(null);
  };

  return (
    <div className="space-y-4">
      {/* Honest editing scope notice */}
      <div className="flex items-start gap-2 rounded-md border border-slate-200 bg-white px-3.5 py-2.5 text-xs text-slate-700">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-accent-700" aria-hidden="true" />
        <p className="leading-relaxed">
          <strong className="font-semibold text-navy-950">Overlay &amp; annotation editor:</strong> Add new selectable text boxes, translucent highlights, and PDF sticky-note annotations <em>on top of</em> existing pages. Original source text inside the PDF is preserved—not rewritten.
        </p>
      </div>

      {error && <ErrorAlert message={error} onDismiss={() => setError(null)} />}

      {result ? (
        <ResultPanel
          result={result}
          onBackToEdit={() => setResult(null)}
          onReset={handleReset}
        />
      ) : !sourceFile ? (
        <FileDropzone
          accept=".pdf,application/pdf"
          disabled={isLoading}
          label={isLoading ? 'Loading PDF…' : 'Drop a PDF file here to add text & annotations'}
          hint="Place text overlays, highlights, and comment notes over any page locally in your browser."
          buttonLabel={isLoading ? 'Loading…' : 'Select PDF file'}
          onFiles={(files) => void handleFile(files)}
        />
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-slate-200 bg-white px-4 py-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-navy-950" title={sourceFile.name}>
                {sourceFile.name}
              </p>
              <p className="text-xs text-slate-500 tabular-nums">
                {sourceFile.pageCount} page{sourceFile.pageCount === 1 ? '' : 's'} · {formatBytes(sourceFile.size)} · {items.length} addition{items.length === 1 ? '' : 's'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button type="button" onClick={() => addItem('text')} className="inline-flex h-8.5 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-semibold text-navy-950 hover:bg-slate-50">
                <Type className="h-3.5 w-3.5" aria-hidden="true" />
                Add text
              </button>
              <button type="button" onClick={() => addItem('highlight')} className="inline-flex h-8.5 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-semibold text-navy-950 hover:bg-slate-50">
                <Highlighter className="h-3.5 w-3.5" aria-hidden="true" />
                Highlight
              </button>
              <button type="button" onClick={() => addItem('note')} className="inline-flex h-8.5 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-semibold text-navy-950 hover:bg-slate-50">
                <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                Note
              </button>
              {items.length > 0 && (
                <button type="button" onClick={undoLast} className="inline-flex h-8.5 items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100" title="Undo last addition">
                  <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Undo
                </button>
              )}
              <button type="button" onClick={handleReset} className="inline-flex h-8.5 items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100">
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Reset
              </button>
            </div>
          </div>

          {isLoading && progress && <ProgressBar progress={progress} />}

          <div className="grid gap-4 lg:grid-cols-12">
            {/* Live Page Preview */}
            <div className="rounded-md border border-slate-200 bg-white p-4 lg:col-span-7">
              <div className="mb-3 flex items-center justify-between gap-2">
                <label htmlFor="edit-page-select" className="text-xs font-semibold text-navy-950">Page preview</label>
                <select
                  id="edit-page-select"
                  value={activePage}
                  onChange={(e) => setActivePage(Number(e.target.value))}
                  className="h-8 rounded border border-slate-300 bg-white px-2 text-xs text-navy-950"
                >
                  {Array.from({ length: sourceFile.pageCount }, (_, i) => (
                    <option key={i} value={i}>Page {i + 1} of {sourceFile.pageCount}</option>
                  ))}
                </select>
              </div>
              <div className="flex items-center justify-center rounded border border-slate-100 bg-slate-100 p-4">
                <div className="relative w-full max-w-[400px] overflow-hidden border border-slate-300 bg-white shadow-xs">
                  {activeThumb ? (
                    <img src={activeThumb.url} alt={`Page ${activePage + 1} preview`} className="block w-full select-none" />
                  ) : (
                    <div className="flex h-[320px] items-center justify-center text-xs text-slate-400">Rendering page…</div>
                  )}

                  {pageItems.map((item) => {
                    const isSel = item.id === selectedId;
                    if (item.kind === 'text') {
                      return (
                        <div
                          key={item.id}
                          onClick={() => setSelectedId(item.id)}
                          className={`absolute cursor-pointer whitespace-pre-wrap leading-tight ${isSel ? 'ring-1 ring-accent-600' : ''}`}
                          style={{
                            left: `${item.xPercent}%`,
                            top: `${item.yPercent}%`,
                            fontSize: `${Math.max(8, Math.round(item.fontSize * 0.72))}px`,
                            color: item.colorHex,
                            fontWeight: item.bold ? 700 : 400,
                          }}
                        >
                          {item.text}
                        </div>
                      );
                    }
                    if (item.kind === 'highlight') {
                      return (
                        <div
                          key={item.id}
                          onClick={() => setSelectedId(item.id)}
                          className={`absolute cursor-pointer ${isSel ? 'ring-2 ring-accent-600' : ''}`}
                          style={{
                            left: `${item.xPercent}%`,
                            top: `${item.yPercent}%`,
                            width: `${item.widthPercent}%`,
                            height: `${item.heightPercent}%`,
                            backgroundColor: item.colorHex,
                            opacity: item.opacity,
                          }}
                        />
                      );
                    }
                    return (
                      <div
                        key={item.id}
                        onClick={() => setSelectedId(item.id)}
                        title={`${item.title}: ${item.content}`}
                        className={`absolute flex h-5 w-5 cursor-pointer items-center justify-center rounded-sm border border-slate-700 text-[10px] font-bold text-navy-950 ${isSel ? 'ring-2 ring-accent-600' : ''}`}
                        style={{ left: `${item.xPercent}%`, top: `${item.yPercent}%`, backgroundColor: item.colorHex }}
                      >
                        !
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Inspector */}
            <div className="space-y-4 rounded-md border border-slate-200 bg-white p-4 lg:col-span-5">
              <div>
                <p className="mb-2 text-xs font-semibold text-navy-950">Additions ({items.length})</p>
                {items.length === 0 ? (
                  <p className="rounded border border-dashed border-slate-300 bg-slate-50 px-3 py-5 text-center text-xs text-slate-600">
                    Click “Add text”, “Highlight”, or “Note” above to place items on page {activePage + 1}.
                  </p>
                ) : (
                  <ul className="max-h-36 space-y-1.5 overflow-y-auto pr-1">
                    {items.map((item) => (
                      <li
                        key={item.id}
                        className={`flex items-center justify-between gap-2 rounded border px-2.5 py-1.5 text-xs ${selectedId === item.id ? 'border-accent-500 bg-accent-50/50' : 'border-slate-200 bg-slate-50'}`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedId(item.id);
                            setActivePage(item.pageIndex);
                          }}
                          className="min-w-0 flex-1 truncate text-left"
                        >
                          <span className="font-semibold uppercase text-[10px] text-accent-700 mr-1.5">{item.kind}</span>
                          <span className="text-navy-950">
                            {item.kind === 'text' ? item.text : item.kind === 'note' ? item.title : `Page ${item.pageIndex + 1} highlight`}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setItems((prev) => prev.filter((x) => x.id !== item.id))}
                          aria-label="Remove item"
                          className="text-slate-500 hover:text-red-700"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {selected && (
                <div className="space-y-3 border-t border-slate-100 pt-3 text-xs">
                  {selected.kind === 'text' && (
                    <>
                      <div>
                        <label htmlFor="ed-text" className="mb-1 block font-semibold text-navy-950">Text content</label>
                        <textarea id="ed-text" rows={2} value={selected.text} onChange={(e) => updateSelected({ text: e.target.value })} className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs text-navy-950" />
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label htmlFor="ed-size" className="mb-1 block font-semibold text-navy-950">Size ({selected.fontSize} pt)</label>
                          <input id="ed-size" type="range" min={8} max={42} value={selected.fontSize} onChange={(e) => updateSelected({ fontSize: Number(e.target.value) })} className="w-full accent-accent-600" />
                        </div>
                        <div>
                          <label htmlFor="ed-color" className="mb-1 block font-semibold text-navy-950">Color</label>
                          <input id="ed-color" type="color" value={selected.colorHex} onChange={(e) => updateSelected({ colorHex: e.target.value })} className="h-7 w-full rounded border border-slate-300" />
                        </div>
                      </div>
                      <label className="flex cursor-pointer items-center gap-2">
                        <input type="checkbox" checked={Boolean(selected.bold)} onChange={(e) => updateSelected({ bold: e.target.checked })} />
                        Bold text
                      </label>
                    </>
                  )}

                  {selected.kind === 'highlight' && (
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="mb-1 block font-semibold text-navy-950">Width ({selected.widthPercent}%)</label>
                        <input type="range" min={5} max={90} value={selected.widthPercent} onChange={(e) => updateSelected({ widthPercent: Number(e.target.value) })} className="w-full accent-accent-600" />
                      </div>
                      <div>
                        <label className="mb-1 block font-semibold text-navy-950">Height ({selected.heightPercent}%)</label>
                        <input type="range" min={2} max={40} value={selected.heightPercent} onChange={(e) => updateSelected({ heightPercent: Number(e.target.value) })} className="w-full accent-accent-600" />
                      </div>
                      <div>
                        <label className="mb-1 block font-semibold text-navy-950">Color</label>
                        <input type="color" value={selected.colorHex} onChange={(e) => updateSelected({ colorHex: e.target.value })} className="h-7 w-full rounded border border-slate-300" />
                      </div>
                      <div>
                        <label className="mb-1 block font-semibold text-navy-950">Opacity ({Math.round(selected.opacity * 100)}%)</label>
                        <input type="range" min={15} max={75} value={Math.round(selected.opacity * 100)} onChange={(e) => updateSelected({ opacity: Number(e.target.value) / 100 })} className="w-full accent-accent-600" />
                      </div>
                    </div>
                  )}

                  {selected.kind === 'note' && (
                    <>
                      <div>
                        <label htmlFor="ed-nt" className="mb-1 block font-semibold text-navy-950">Note title</label>
                        <input id="ed-nt" type="text" value={selected.title} onChange={(e) => updateSelected({ title: e.target.value })} className="h-8.5 w-full rounded border border-slate-300 px-2.5 text-xs" />
                      </div>
                      <div>
                        <label htmlFor="ed-nb" className="mb-1 block font-semibold text-navy-950">Annotation text</label>
                        <textarea id="ed-nb" rows={2} value={selected.content} onChange={(e) => updateSelected({ content: e.target.value })} className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs" />
                      </div>
                    </>
                  )}

                  <div className="grid grid-cols-2 gap-2 border-t border-slate-100 pt-2">
                    <div>
                      <label className="mb-0.5 block font-semibold text-navy-950">X ({selected.xPercent}%)</label>
                      <input type="range" min={2} max={92} value={selected.xPercent} onChange={(e) => updateSelected({ xPercent: Number(e.target.value) })} className="w-full accent-accent-600" />
                    </div>
                    <div>
                      <label className="mb-0.5 block font-semibold text-navy-950">Y ({selected.yPercent}%)</label>
                      <input type="range" min={2} max={92} value={selected.yPercent} onChange={(e) => updateSelected({ yPercent: Number(e.target.value) })} className="w-full accent-accent-600" />
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
            <p className="text-xs text-slate-600">Notes are written as real PDF <code className="font-mono">/Text</code> annotations.</p>
            <button
              type="button"
              disabled={items.length === 0 || isProcessing}
              onClick={() => void handleSave()}
              className="inline-flex h-10.5 items-center gap-2 rounded-md bg-navy-950 px-5 text-sm font-semibold text-white hover:bg-navy-800 disabled:opacity-50"
            >
              <span>{isProcessing ? 'Saving…' : 'Save Edited PDF'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
