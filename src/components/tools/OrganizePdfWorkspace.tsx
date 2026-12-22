import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  GripVertical,
  Layers,
  RotateCcw,
  Trash2,
  Undo2,
} from 'lucide-react';
import {
  bytesToPdfBlob,
  formatOutputFilename,
  inspectPdfBytes,
  parsePageRanges,
  renderPdfThumbnails,
  revokeObjectUrls,
  runPdfWorkerTask,
  validatePdfFile,
} from '@/lib/pdf';
import type { PdfThumbnail, ProcessingProgress, ProcessingResult } from '@/lib/pdf/types';
import { formatBytes } from '@/lib/utils';
import { ErrorAlert } from '@/components/workspace/ErrorAlert';
import { FileDropzone } from '@/components/workspace/FileDropzone';
import { ProgressBar } from '@/components/workspace/ProgressBar';
import { ResultPanel } from '@/components/workspace/ResultPanel';

export function OrganizePdfWorkspace() {
  const [sourceFile, setSourceFile] = useState<{
    name: string;
    size: number;
    pageCount: number;
    bytes: Uint8Array;
  } | null>(null);
  const [thumbnails, setThumbnails] = useState<PdfThumbnail[]>([]);
  /** Ordered list of original 0-based page indices currently kept */
  const [pageOrder, setPageOrder] = useState<number[]>([]);
  /** Multi-select set of original 0-based page indices */
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [deleteRangeInput, setDeleteRangeInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isRendering, setIsRendering] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState<ProcessingProgress | null>(null);
  const [result, setResult] = useState<ProcessingResult | null>(null);
  const [dragPos, setDragPos] = useState<number | null>(null);
  const [dragOverPos, setDragOverPos] = useState<number | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const thumbUrlsRef = useRef<string[]>([]);

  const cleanupThumbs = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    revokeObjectUrls(thumbUrlsRef.current);
    thumbUrlsRef.current = [];
  };

  useEffect(() => {
    return () => cleanupThumbs();
  }, []);

  const deletedCount = sourceFile ? sourceFile.pageCount - pageOrder.length : 0;

  const isOrderModified = sourceFile
    ? pageOrder.length !== sourceFile.pageCount ||
      pageOrder.some((orig, idx) => orig !== idx)
    : false;

  const handleFile = async (files: File[]) => {
    const file = files[0];
    if (!file) return;

    cleanupThumbs();
    setError(null);
    setResult(null);
    setThumbnails([]);
    setSelected(new Set());
    setPageOrder([]);

    const check = validatePdfFile(file);
    if (!check.valid) {
      setError(check.error ?? 'Invalid PDF file.');
      return;
    }

    setIsRendering(true);
    setProgress({ stage: 'loading', percent: 5, message: 'Reading PDF file…' });

    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const { pageCount } = await inspectPdfBytes(bytes, file.name);
      setSourceFile({ name: file.name, size: file.size, pageCount, bytes });
      setPageOrder(Array.from({ length: pageCount }, (_, i) => i));

      const controller = new AbortController();
      abortRef.current = controller;

      await renderPdfThumbnails(bytes, {
        targetWidth: 220,
        signal: controller.signal,
        onProgress: setProgress,
        onThumbnail: (thumb) => {
          if (controller.signal.aborted) {
            revokeObjectUrls([thumb.url]);
            return;
          }
          thumbUrlsRef.current.push(thumb.url);
          setThumbnails((prev) => [...prev, thumb]);
        },
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load PDF.');
      setSourceFile(null);
    } finally {
      setIsRendering(false);
    }
  };

  const toggleSelect = (origIndex: number) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(origIndex)) next.delete(origIndex);
      else next.add(origIndex);
      return next;
    });
  };

  const movePage = (fromPos: number, toPos: number) => {
    if (toPos < 0 || toPos >= pageOrder.length || fromPos === toPos) return;
    setPageOrder((prev) => {
      const next = [...prev];
      const [moved] = next.splice(fromPos, 1);
      next.splice(toPos, 0, moved);
      return next;
    });
    setResult(null);
  };

  const deleteSingle = (origIndex: number) => {
    if (pageOrder.length <= 1) {
      setError('A PDF must keep at least one page.');
      return;
    }
    setPageOrder((prev) => prev.filter((item) => item !== origIndex));
    setSelected((prev) => {
      const next = new Set(prev);
      next.delete(origIndex);
      return next;
    });
    setResult(null);
    setError(null);
  };

  const deleteSelected = () => {
    if (selected.size === 0) return;
    const remaining = pageOrder.filter((item) => !selected.has(item));
    if (remaining.length === 0) {
      setError('You must keep at least one page in the document.');
      return;
    }
    setPageOrder(remaining);
    setSelected(new Set());
    setResult(null);
    setError(null);
  };

  const deleteByRange = () => {
    if (!sourceFile) return;
    const parsed = parsePageRanges(deleteRangeInput, sourceFile.pageCount);
    if (parsed.error) {
      setError(parsed.error);
      return;
    }
    const toRemove = new Set(parsed.indices);
    const remaining = pageOrder.filter((idx) => !toRemove.has(idx));
    if (remaining.length === 0) {
      setError('You must keep at least one page in the document.');
      return;
    }
    setPageOrder(remaining);
    setSelected(new Set());
    setDeleteRangeInput('');
    setResult(null);
    setError(null);
  };

  const restoreOriginalOrder = () => {
    if (!sourceFile) return;
    setPageOrder(Array.from({ length: sourceFile.pageCount }, (_, i) => i));
    setSelected(new Set());
    setError(null);
    setResult(null);
  };

  const selectAll = () => setSelected(new Set(pageOrder));
  const clearSelection = () => setSelected(new Set());

  const handleExport = async () => {
    if (!sourceFile) return;
    if (pageOrder.length === 0) {
      setError('Keep at least one page before exporting.');
      return;
    }
    setError(null);
    setIsProcessing(true);
    setProgress({ stage: 'loading', percent: 5, message: 'Preparing organized PDF…' });

    try {
      const output = await runPdfWorkerTask(
        {
          type: 'organize',
          bytes: sourceFile.bytes,
          pageOrder,
        },
        setProgress,
      );
      const blob = bytesToPdfBlob(output.bytes);
      setResult({
        blob,
        filename: formatOutputFilename(sourceFile.name, 'organized', 'pdf'),
        mimeType: 'application/pdf',
        size: blob.size,
        outputType: 'pdf',
        pageCount: output.pageCount ?? pageOrder.length,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to organize PDF.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleReset = () => {
    cleanupThumbs();
    setSourceFile(null);
    setThumbnails([]);
    setPageOrder([]);
    setSelected(new Set());
    setError(null);
    setProgress(null);
    setResult(null);
  };

  return (
    <div className="space-y-4">
      {error && <ErrorAlert message={error} onDismiss={() => setError(null)} />}

      {result ? (
        <ResultPanel
          result={result}
          onBackToEdit={() => {
            setResult(null);
            setProgress(null);
          }}
          onReset={handleReset}
        />
      ) : !sourceFile ? (
        <FileDropzone
          accept=".pdf,application/pdf"
          disabled={isRendering}
          label="Drop a PDF file here to reorder or delete pages"
          hint="Drag thumbnails to rearrange pages, select multiple pages to delete in bulk, and export the updated PDF."
          buttonLabel="Select PDF file"
          onFiles={(files) => void handleFile(files)}
        />
      ) : (
        <div className="space-y-4">
          {/* Toolbar */}
          <div className="rounded-md border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div className="min-w-0">
                <p
                  className="truncate text-sm font-semibold text-navy-950"
                  title={sourceFile.name}
                >
                  {sourceFile.name}
                </p>
                <p className="text-xs text-slate-500 tabular-nums">
                  {pageOrder.length} of {sourceFile.pageCount} pages kept ·{' '}
                  {formatBytes(sourceFile.size)}
                  {deletedCount > 0 ? ` · ${deletedCount} removed` : ''}
                </p>
              </div>
              <button
                type="button"
                disabled={isProcessing}
                onClick={handleReset}
                className="inline-flex h-8.5 items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 hover:text-navy-950"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Choose different PDF</span>
              </button>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={selectAll}
                  className="inline-flex h-8 items-center rounded border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-navy-950"
                >
                  Select all
                </button>
                {selected.size > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={clearSelection}
                      className="inline-flex h-8 items-center rounded border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                    >
                      Clear ({selected.size})
                    </button>
                    <button
                      type="button"
                      onClick={deleteSelected}
                      className="inline-flex h-8 items-center gap-1 rounded border border-red-200 bg-red-50 px-2.5 text-xs font-semibold text-red-700 hover:bg-red-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Delete selected
                    </button>
                  </>
                )}
              </div>

              {isOrderModified && (
                <button
                  type="button"
                  onClick={restoreOriginalOrder}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-accent-700 hover:underline"
                >
                  <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Restore original order
                </button>
              )}
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
              <label htmlFor="org-delete-range" className="text-[11px] font-semibold text-slate-600">
                Delete range:
              </label>
              <input
                id="org-delete-range"
                type="text"
                value={deleteRangeInput}
                onChange={(e) => setDeleteRangeInput(e.target.value)}
                placeholder={`e.g. 2-${sourceFile.pageCount}`}
                className="h-7.5 w-32 rounded border border-slate-300 bg-white px-2 font-mono text-[11px] text-navy-950"
              />
              <button
                type="button"
                disabled={!deleteRangeInput.trim() || isProcessing}
                onClick={deleteByRange}
                className="inline-flex h-7.5 items-center rounded border border-red-200 bg-red-50 px-2.5 text-[11px] font-semibold text-red-700 hover:bg-red-100 disabled:opacity-45"
              >
                Remove range
              </button>
            </div>
          </div>

          {(isRendering || isProcessing) && progress && <ProgressBar progress={progress} />}

          {/* Resulting Order Preview Strip */}
          {pageOrder.length > 0 && (
            <div className="rounded-md border border-slate-200 bg-white px-3.5 py-2 text-[11px] text-slate-600">
              <span className="font-semibold text-navy-950">Output order: </span>
              <span className="font-mono">
                {pageOrder.slice(0, 18).map((orig) => `p.${orig + 1}`).join(' → ')}
                {pageOrder.length > 18 ? ` → … (${pageOrder.length} pages total)` : ''}
              </span>
            </div>
          )}

          {/* Reorderable Thumbnail Grid */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {pageOrder.map((origIndex, position) => {
              const thumb = thumbnails.find((t) => t.pageIndex === origIndex);
              const isSelected = selected.has(origIndex);
              const isDropTarget = dragOverPos === position && dragPos !== position;

              return (
                <article
                  key={origIndex}
                  draggable={!isProcessing}
                  onDragStart={() => setDragPos(position)}
                  onDragEnd={() => {
                    setDragPos(null);
                    setDragOverPos(null);
                  }}
                  onDragOver={(event) => {
                    event.preventDefault();
                    if (dragPos !== null && dragPos !== position) {
                      setDragOverPos(position);
                    }
                  }}
                  onDrop={(event) => {
                    event.preventDefault();
                    if (dragPos !== null) {
                      movePage(dragPos, position);
                    }
                    setDragPos(null);
                    setDragOverPos(null);
                  }}
                  className={`flex flex-col rounded-md border bg-white p-2 transition-colors ${
                    isDropTarget
                      ? 'border-accent-600 bg-accent-50/60 ring-1 ring-accent-600'
                      : isSelected
                        ? 'border-accent-500 ring-1 ring-accent-500'
                        : dragPos === position
                          ? 'border-slate-300 opacity-50'
                          : 'border-slate-200'
                  }`}
                >
                  <div className="mb-1.5 flex items-center justify-between gap-1">
                    <span
                      className="inline-flex cursor-grab items-center gap-0.5 font-mono text-[10px] font-semibold text-navy-950 active:cursor-grabbing tabular-nums"
                      title="Drag to reorder"
                    >
                      <GripVertical className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                      #{position + 1}
                    </span>

                    <button
                      type="button"
                      onClick={() => toggleSelect(origIndex)}
                      aria-pressed={isSelected}
                      aria-label={`Select original page ${origIndex + 1}`}
                      className={`inline-flex h-5 w-5 items-center justify-center rounded border transition-colors ${
                        isSelected
                          ? 'border-accent-600 bg-accent-600 text-white'
                          : 'border-slate-300 bg-white text-transparent hover:border-slate-400'
                      }`}
                    >
                      <Check className="h-3 w-3" strokeWidth={2.5} aria-hidden="true" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => toggleSelect(origIndex)}
                    className="flex aspect-[3/4] w-full items-center justify-center overflow-hidden rounded border border-slate-100 bg-slate-50"
                  >
                    {thumb ? (
                      <img
                        src={thumb.url}
                        alt={`Original page ${origIndex + 1} (position ${position + 1})`}
                        draggable={false}
                        className="h-full w-full object-contain"
                      />
                    ) : (
                      <span className="font-mono text-[11px] text-slate-400">
                        Rendering…
                      </span>
                    )}
                  </button>

                  <p className="mt-1.5 text-center font-mono text-[10px] text-slate-500 tabular-nums">
                    Orig p.{origIndex + 1}
                  </p>

                  <div className="mt-1.5 grid grid-cols-3 gap-1">
                    <button
                      type="button"
                      disabled={position === 0 || isProcessing}
                      onClick={() => movePage(position, position - 1)}
                      aria-label={`Move page ${origIndex + 1} left`}
                      className="inline-flex h-7 items-center justify-center rounded border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-navy-950 disabled:opacity-35"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      disabled={position === pageOrder.length - 1 || isProcessing}
                      onClick={() => movePage(position, position + 1)}
                      aria-label={`Move page ${origIndex + 1} right`}
                      className="inline-flex h-7 items-center justify-center rounded border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-navy-950 disabled:opacity-35"
                    >
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      disabled={pageOrder.length <= 1 || isProcessing}
                      onClick={() => deleteSingle(origIndex)}
                      aria-label={`Delete page ${origIndex + 1}`}
                      className="inline-flex h-7 items-center justify-center rounded border border-slate-200 text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-700 disabled:opacity-35"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>

          {/* Primary Action */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
            <p className="text-xs text-slate-600 tabular-nums">
              {pageOrder.length} page{pageOrder.length === 1 ? '' : 's'} will be saved in the order shown above.
            </p>
            <button
              type="button"
              disabled={pageOrder.length === 0 || isProcessing}
              onClick={() => void handleExport()}
              className="inline-flex h-10.5 items-center gap-2 rounded-md bg-navy-950 px-5 text-sm font-semibold text-white transition-colors hover:bg-navy-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Layers className="h-4 w-4" aria-hidden="true" />
              <span>{isProcessing ? 'Exporting…' : 'Save Organized PDF'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
