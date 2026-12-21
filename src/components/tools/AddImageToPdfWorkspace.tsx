import { useEffect, useRef, useState } from 'react';
import { ImagePlus, RotateCcw, Trash2 } from 'lucide-react';
import {
  bytesToPdfBlob,
  detectImageMimeFromBytes,
  formatOutputFilename,
  inspectPdfBytes,
  normalizeImageFile,
  renderPdfThumbnails,
  revokeObjectUrls,
  runPdfWorkerTask,
  validateImageFile,
  validatePdfFile,
} from '@/lib/pdf';
import type {
  AddedImagePlacement,
  PdfThumbnail,
  ProcessingProgress,
  ProcessingResult,
} from '@/lib/pdf/types';
import { formatBytes } from '@/lib/utils';
import { ErrorAlert } from '@/components/workspace/ErrorAlert';
import { FileDropzone } from '@/components/workspace/FileDropzone';
import { ProgressBar } from '@/components/workspace/ProgressBar';
import { ResultPanel } from '@/components/workspace/ResultPanel';

interface PlacedImageItem extends AddedImagePlacement {
  previewUrl: string;
}

let placedCounter = 0;

export function AddImageToPdfWorkspace() {
  const [sourceFile, setSourceFile] = useState<{
    name: string;
    size: number;
    pageCount: number;
    bytes: Uint8Array;
  } | null>(null);
  const [thumbnails, setThumbnails] = useState<PdfThumbnail[]>([]);
  const [activePage, setActivePage] = useState(0);
  const [placements, setPlacements] = useState<PlacedImageItem[]>([]);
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

  const selectedPlacement = placements.find((p) => p.id === selectedId) ?? null;
  const activeThumb = thumbnails.find((t) => t.pageIndex === activePage) ?? null;
  const pagePlacements = placements.filter((p) => p.pageIndex === activePage);

  const handlePdf = async (files: File[]) => {
    const file = files[0];
    if (!file) return;

    cleanup();
    setError(null);
    setResult(null);
    setThumbnails([]);
    setPlacements([]);
    setSelectedId(null);
    setActivePage(0);

    const check = validatePdfFile(file);
    if (!check.valid) {
      setError(check.error ?? 'Invalid PDF file.');
      return;
    }

    setIsLoading(true);
    setProgress({ stage: 'loading', percent: 5, message: 'Reading target PDF…' });

    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const { pageCount } = await inspectPdfBytes(bytes, file.name);
      setSourceFile({ name: file.name, size: file.size, pageCount, bytes });

      const controller = new AbortController();
      abortRef.current = controller;
      await renderPdfThumbnails(bytes, {
        targetWidth: 380,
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
      setError(err instanceof Error ? err.message : 'Failed to load PDF.');
      setSourceFile(null);
    } finally {
      setIsLoading(false);
    }
  };

  const handleAddImages = async (files: File[]) => {
    if (!sourceFile) return;
    setError(null);
    const added: PlacedImageItem[] = [];
    const errors: string[] = [];

    for (const file of files) {
      const check = validateImageFile(file);
      if (!check.valid) {
        errors.push(check.error ?? `Invalid image: ${file.name}`);
        continue;
      }
      try {
        const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
        const mime = detectImageMimeFromBytes(head);
        if (!mime) {
          errors.push(`“${file.name}” does not have a valid JPG or PNG header.`);
          continue;
        }
        const norm = await normalizeImageFile(file, mime);
        urlsRef.current.push(norm.previewUrl);
        added.push({
          id: `placed-${++placedCounter}`,
          name: file.name,
          mimeType: norm.mimeType,
          bytes: norm.bytes,
          previewUrl: norm.previewUrl,
          pageIndex: activePage,
          xPercent: 50,
          yPercent: 50 + (added.length % 3) * 8,
          widthPercent: 32,
          opacity: 1,
        });
      } catch (err) {
        errors.push(err instanceof Error ? err.message : `Could not decode “${file.name}”.`);
      }
    }

    if (added.length > 0) {
      setPlacements((prev) => [...prev, ...added]);
      setSelectedId(added[0].id);
    }
    if (errors.length > 0) {
      setError(errors.join(' '));
    }
  };

  const updateSelected = (patch: Partial<PlacedImageItem>) => {
    if (!selectedId) return;
    setPlacements((prev) =>
      prev.map((item) => (item.id === selectedId ? { ...item, ...patch } : item)),
    );
    if (typeof patch.pageIndex === 'number') {
      setActivePage(patch.pageIndex);
    }
  };

  const removePlacement = (id: string) => {
    setPlacements((prev) => {
      const next = prev.filter((item) => item.id !== id);
      if (selectedId === id) setSelectedId(next[0]?.id ?? null);
      return next;
    });
  };

  const handleSave = async () => {
    if (!sourceFile) return;
    if (placements.length === 0) {
      setError('Add at least one JPG or PNG image first.');
      return;
    }

    setError(null);
    setIsProcessing(true);
    setProgress({ stage: 'loading', percent: 5, message: 'Embedding images…' });

    try {
      const output = await runPdfWorkerTask(
        {
          type: 'add-images',
          bytes: sourceFile.bytes,
          placements: placements.map((p) => ({
            name: p.name,
            mimeType: p.mimeType,
            bytes: p.bytes,
            pageIndex: p.pageIndex,
            xPercent: p.xPercent,
            yPercent: p.yPercent,
            widthPercent: p.widthPercent,
            opacity: p.opacity,
          })),
        },
        setProgress,
      );
      const blob = bytesToPdfBlob(output.bytes);
      setResult({
        blob,
        filename: formatOutputFilename(sourceFile.name, 'with-images', 'pdf'),
        mimeType: 'application/pdf',
        size: blob.size,
        outputType: 'pdf',
        pageCount: output.pageCount ?? sourceFile.pageCount,
        note: `Embedded ${placements.length} image${placements.length === 1 ? '' : 's'} into the document.`,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to embed images.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleReset = () => {
    cleanup();
    setSourceFile(null);
    setThumbnails([]);
    setPlacements([]);
    setSelectedId(null);
    setActivePage(0);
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
          disabled={isLoading}
          label={isLoading ? 'Loading PDF…' : 'Drop an existing PDF here to add images'}
          hint="Select a target page, upload one or more JPG/PNG images, adjust size & position, and preview before saving."
          buttonLabel={isLoading ? 'Loading…' : 'Select PDF file'}
          onFiles={(files) => void handlePdf(files)}
        />
      ) : (
        <div className="space-y-4">
          {/* Header Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-slate-200 bg-white px-4 py-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-navy-950" title={sourceFile.name}>
                {sourceFile.name}
              </p>
              <p className="text-xs text-slate-500 tabular-nums">
                {sourceFile.pageCount} page{sourceFile.pageCount === 1 ? '' : 's'} · {formatBytes(sourceFile.size)} ·{' '}
                {placements.length} image{placements.length === 1 ? '' : 's'} placed
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <FileDropzone
                accept=".jpg,.jpeg,.png,image/jpeg,image/png"
                multiple
                compact
                label="Add JPG or PNG images"
                hint=""
                buttonLabel="Add images"
                onFiles={(files) => void handleAddImages(files)}
              />
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Change PDF
              </button>
            </div>
          </div>

          {(isLoading || isProcessing) && progress && <ProgressBar progress={progress} />}

          <div className="grid gap-4 lg:grid-cols-12">
            {/* Live Canvas Preview */}
            <div className="rounded-md border border-slate-200 bg-white p-4 lg:col-span-7">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <label htmlFor="ai-page-select" className="text-xs font-semibold text-navy-950">
                  Previewing page
                </label>
                <select
                  id="ai-page-select"
                  value={activePage}
                  onChange={(e) => setActivePage(Number(e.target.value))}
                  className="h-8 rounded border border-slate-300 bg-white px-2 text-xs font-medium text-navy-950"
                >
                  {Array.from({ length: sourceFile.pageCount }, (_, i) => (
                    <option key={i} value={i}>
                      Page {i + 1} of {sourceFile.pageCount}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-center rounded border border-slate-100 bg-slate-100 p-4">
                <div className="relative inline-flex w-full max-w-[380px] items-center justify-center overflow-hidden border border-slate-300 bg-white shadow-xs">
                  {activeThumb ? (
                    <img
                      src={activeThumb.url}
                      alt={`Page ${activePage + 1} preview`}
                      className="block w-full select-none object-contain"
                    />
                  ) : (
                    <div className="flex h-[320px] w-full items-center justify-center text-xs text-slate-400">
                      Rendering page…
                    </div>
                  )}

                  {pagePlacements.map((item) => (
                    <img
                      key={item.id}
                      src={item.previewUrl}
                      alt={item.name}
                      onClick={() => setSelectedId(item.id)}
                      className={`absolute cursor-pointer object-contain ${
                        selectedId === item.id ? 'ring-2 ring-accent-600' : ''
                      }`}
                      style={{
                        left: `${item.xPercent}%`,
                        top: `${item.yPercent}%`,
                        width: `${item.widthPercent}%`,
                        opacity: item.opacity,
                        transform: 'translate(-50%, -50%)',
                      }}
                    />
                  ))}
                </div>
              </div>
            </div>

            {/* Placement List & Controls */}
            <div className="space-y-4 rounded-md border border-slate-200 bg-white p-4 lg:col-span-5">
              <div>
                <p className="mb-2 text-xs font-semibold text-navy-950">
                  Placed images ({placements.length})
                </p>
                {placements.length === 0 ? (
                  <p className="rounded border border-dashed border-slate-300 bg-slate-50 px-3 py-5 text-center text-xs text-slate-600">
                    Click “Add images” above to insert JPG or PNG files onto page {activePage + 1}.
                  </p>
                ) : (
                  <ul className="max-h-40 space-y-1.5 overflow-y-auto pr-1">
                    {placements.map((item) => (
                      <li
                        key={item.id}
                        className={`flex items-center justify-between gap-2 rounded border px-2.5 py-2 text-xs ${
                          selectedId === item.id
                            ? 'border-accent-500 bg-accent-50/50'
                            : 'border-slate-200 bg-slate-50'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedId(item.id);
                            setActivePage(item.pageIndex);
                          }}
                          className="min-w-0 flex-1 text-left"
                        >
                          <span className="block truncate font-medium text-navy-950">
                            {item.name}
                          </span>
                          <span className="font-mono text-[10px] text-slate-500 tabular-nums">
                            Page {item.pageIndex + 1} · {item.widthPercent}% wide
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => removePlacement(item.id)}
                          aria-label={`Remove ${item.name}`}
                          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded border border-slate-200 bg-white text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-700"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {selectedPlacement && (
                <div className="space-y-3 border-t border-slate-100 pt-3">
                  <div>
                    <label htmlFor="ai-target-page" className="mb-1 block text-xs font-semibold text-navy-950">
                      Target page
                    </label>
                    <select
                      id="ai-target-page"
                      value={selectedPlacement.pageIndex}
                      onChange={(e) => updateSelected({ pageIndex: Number(e.target.value) })}
                      className="h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-xs text-navy-950"
                    >
                      {Array.from({ length: sourceFile.pageCount }, (_, i) => (
                        <option key={i} value={i}>
                          Page {i + 1}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => updateSelected({ xPercent: 22, yPercent: 20 })}
                      className="rounded border border-slate-200 bg-slate-50 py-1 font-medium text-slate-700 hover:bg-slate-100"
                    >
                      Top left
                    </button>
                    <button
                      type="button"
                      onClick={() => updateSelected({ xPercent: 50, yPercent: 50 })}
                      className="rounded border border-slate-200 bg-slate-50 py-1 font-medium text-slate-700 hover:bg-slate-100"
                    >
                      Center
                    </button>
                    <button
                      type="button"
                      onClick={() => updateSelected({ xPercent: 78, yPercent: 82 })}
                      className="rounded border border-slate-200 bg-slate-50 py-1 font-medium text-slate-700 hover:bg-slate-100"
                    >
                      Bottom right
                    </button>
                  </div>

                  <div>
                    <label htmlFor="ai-x" className="mb-0.5 flex justify-between text-xs font-semibold text-navy-950">
                      <span>Horizontal (X)</span>
                      <span className="font-mono font-normal text-slate-600 tabular-nums">{selectedPlacement.xPercent}%</span>
                    </label>
                    <input
                      id="ai-x"
                      type="range"
                      min={5}
                      max={95}
                      value={selectedPlacement.xPercent}
                      onChange={(e) => updateSelected({ xPercent: Number(e.target.value) })}
                      className="w-full accent-accent-600"
                    />
                  </div>

                  <div>
                    <label htmlFor="ai-y" className="mb-0.5 flex justify-between text-xs font-semibold text-navy-950">
                      <span>Vertical (Y from top)</span>
                      <span className="font-mono font-normal text-slate-600 tabular-nums">{selectedPlacement.yPercent}%</span>
                    </label>
                    <input
                      id="ai-y"
                      type="range"
                      min={5}
                      max={95}
                      value={selectedPlacement.yPercent}
                      onChange={(e) => updateSelected({ yPercent: Number(e.target.value) })}
                      className="w-full accent-accent-600"
                    />
                  </div>

                  <div>
                    <label htmlFor="ai-w" className="mb-0.5 flex justify-between text-xs font-semibold text-navy-950">
                      <span>Image width</span>
                      <span className="font-mono font-normal text-slate-600 tabular-nums">{selectedPlacement.widthPercent}%</span>
                    </label>
                    <input
                      id="ai-w"
                      type="range"
                      min={5}
                      max={95}
                      value={selectedPlacement.widthPercent}
                      onChange={(e) => updateSelected({ widthPercent: Number(e.target.value) })}
                      className="w-full accent-accent-600"
                    />
                  </div>

                  <div>
                    <label htmlFor="ai-op" className="mb-0.5 flex justify-between text-xs font-semibold text-navy-950">
                      <span>Opacity</span>
                      <span className="font-mono font-normal text-slate-600 tabular-nums">{Math.round(selectedPlacement.opacity * 100)}%</span>
                    </label>
                    <input
                      id="ai-op"
                      type="range"
                      min={10}
                      max={100}
                      value={Math.round(selectedPlacement.opacity * 100)}
                      onChange={(e) => updateSelected({ opacity: Number(e.target.value) / 100 })}
                      className="w-full accent-accent-600"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
            <p className="text-xs text-slate-600 tabular-nums">
              Existing PDF text and vector graphics are preserved intact.
            </p>
            <button
              type="button"
              disabled={placements.length === 0 || isProcessing}
              onClick={() => void handleSave()}
              className="inline-flex h-10.5 items-center gap-2 rounded-md bg-navy-950 px-5 text-sm font-semibold text-white transition-colors hover:bg-navy-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <ImagePlus className="h-4 w-4" aria-hidden="true" />
              <span>{isProcessing ? 'Saving…' : 'Save PDF with Images'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
