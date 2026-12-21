import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  FileImage,
  GripVertical,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import {
  bytesToPdfBlob,
  detectImageMimeFromBytes,
  formatOutputFilename,
  normalizeImageFile,
  revokeObjectUrls,
  runPdfWorkerTask,
  validateImageFile,
} from '@/lib/pdf';
import type {
  MarginPreset,
  PageOrientation,
  PageSizePreset,
  ProcessingProgress,
  ProcessingResult,
} from '@/lib/pdf/types';
import { formatBytes } from '@/lib/utils';
import { ErrorAlert } from '@/components/workspace/ErrorAlert';
import { FileDropzone } from '@/components/workspace/FileDropzone';
import { ProgressBar } from '@/components/workspace/ProgressBar';
import { ResultPanel } from '@/components/workspace/ResultPanel';

interface ImageEntry {
  id: string;
  name: string;
  size: number;
  mimeType: 'image/jpeg' | 'image/png';
  bytes: Uint8Array;
  width: number;
  height: number;
  previewUrl: string;
}

let imgCounter = 0;

export function ImagesToPdfWorkspace() {
  const [images, setImages] = useState<ImageEntry[]>([]);
  const [pageSize, setPageSize] = useState<PageSizePreset>('a4');
  const [orientation, setOrientation] = useState<PageOrientation>('auto');
  const [margin, setMargin] = useState<MarginPreset>('small');
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState<ProcessingProgress | null>(null);
  const [result, setResult] = useState<ProcessingResult | null>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  const previewUrlsRef = useRef<string[]>([]);

  useEffect(() => {
    return () => {
      revokeObjectUrls(previewUrlsRef.current);
      previewUrlsRef.current = [];
    };
  }, []);

  const addImages = async (files: File[]) => {
    setError(null);
    setResult(null);
    setIsLoading(true);

    const added: ImageEntry[] = [];
    const errors: string[] = [];

    for (const file of files) {
      const check = validateImageFile(file);
      if (!check.valid) {
        errors.push(check.error ?? `Invalid image: ${file.name}`);
        continue;
      }
      try {
        const headerBytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
        const detectedMime = detectImageMimeFromBytes(headerBytes);
        if (!detectedMime) {
          errors.push(
            `“${file.name}” does not have a valid JPG or PNG header.`,
          );
          continue;
        }
        const normalized = await normalizeImageFile(file, detectedMime);
        previewUrlsRef.current.push(normalized.previewUrl);
        added.push({
          id: `img-${++imgCounter}`,
          name: file.name,
          size: file.size,
          mimeType: normalized.mimeType,
          bytes: normalized.bytes,
          width: normalized.width,
          height: normalized.height,
          previewUrl: normalized.previewUrl,
        });
      } catch (err) {
        errors.push(err instanceof Error ? err.message : `Could not read “${file.name}”.`);
      }
    }

    if (added.length > 0) {
      setImages((prev) => [...prev, ...added]);
    }
    if (errors.length > 0) {
      setError(errors.join(' '));
    }
    setIsLoading(false);
  };

  const moveImage = (fromIndex: number, toIndex: number) => {
    if (toIndex < 0 || toIndex >= images.length || fromIndex === toIndex) return;
    setImages((prev) => {
      const next = [...prev];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return next;
    });
    setResult(null);
  };

  const removeImage = (id: string) => {
    setImages((prev) => {
      const target = prev.find((img) => img.id === id);
      if (target) {
        revokeObjectUrls([target.previewUrl]);
        previewUrlsRef.current = previewUrlsRef.current.filter((u) => u !== target.previewUrl);
      }
      return prev.filter((img) => img.id !== id);
    });
    setResult(null);
  };

  const handleGenerate = async () => {
    if (images.length === 0) {
      setError('Add at least one JPG or PNG image first.');
      return;
    }
    setError(null);
    setIsProcessing(true);
    setProgress({ stage: 'loading', percent: 5, message: 'Preparing images…' });

    try {
      const output = await runPdfWorkerTask(
        {
          type: 'images-to-pdf',
          images: images.map((img) => ({
            name: img.name,
            mimeType: img.mimeType,
            bytes: img.bytes,
          })),
          options: { pageSize, orientation, margin },
        },
        setProgress,
      );
      const blob = bytesToPdfBlob(output.bytes);
      const baseName = images.length === 1 ? images[0].name : 'images-combined';
      setResult({
        blob,
        filename: formatOutputFilename(baseName, 'pdf', 'pdf'),
        mimeType: 'application/pdf',
        size: blob.size,
        outputType: 'pdf',
        pageCount: output.pageCount ?? images.length,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate PDF.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleReset = () => {
    revokeObjectUrls(previewUrlsRef.current);
    previewUrlsRef.current = [];
    setImages([]);
    setError(null);
    setProgress(null);
    setResult(null);
  };

  const getFramePaddingClass = () => {
    if (margin === 'none') return 'p-0';
    if (margin === 'small') return 'p-2.5';
    return 'p-5';
  };

  const getFrameAspectClass = (img: ImageEntry) => {
    if (pageSize === 'fit') return 'aspect-auto min-h-[140px]';
    if (orientation === 'landscape') return 'aspect-[4/3]';
    if (orientation === 'portrait') return 'aspect-[3/4]';
    if (img.width > 0 && img.height > 0) {
      return img.width > img.height ? 'aspect-[4/3]' : 'aspect-[3/4]';
    }
    return 'aspect-[3/4]';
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
      ) : images.length === 0 ? (
        <FileDropzone
          accept=".jpg,.jpeg,.png,image/jpeg,image/png"
          multiple
          disabled={isLoading}
          label={isLoading ? 'Reading images…' : 'Drop JPG, JPEG, or PNG images here'}
          hint="Combine photos, receipts, or scans into a clean PDF with configurable page size, orientation, and margins."
          buttonLabel={isLoading ? 'Loading…' : 'Select images'}
          onFiles={(files) => void addImages(files)}
        />
      ) : (
        <div className="space-y-4">
          {/* Controls & Layout Settings */}
          <div className="rounded-md border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div className="text-xs text-slate-600 tabular-nums">
                <strong className="font-semibold text-navy-950">{images.length}</strong>{' '}
                image{images.length === 1 ? '' : 's'} ready ·{' '}
                {formatBytes(images.reduce((sum, img) => sum + img.size, 0))}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <FileDropzone
                  accept=".jpg,.jpeg,.png,image/jpeg,image/png"
                  multiple
                  compact
                  disabled={isLoading || isProcessing}
                  label="Add more images"
                  hint=""
                  buttonLabel={isLoading ? 'Loading…' : 'Add images'}
                  onFiles={(files) => void addImages(files)}
                />
                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={handleReset}
                  className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 hover:text-navy-950"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Clear all</span>
                </button>
              </div>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <div>
                <label htmlFor="img-page-size" className="mb-1 block text-xs font-semibold text-navy-950">
                  Page size
                </label>
                <select
                  id="img-page-size"
                  value={pageSize}
                  onChange={(event) => setPageSize(event.target.value as PageSizePreset)}
                  className="h-9.5 w-full rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-navy-950 focus:border-accent-600 focus:ring-2 focus:ring-accent-600/20 focus:outline-none"
                >
                  <option value="a4">A4 (210 × 297 mm)</option>
                  <option value="letter">US Letter (8.5 × 11 in)</option>
                  <option value="legal">US Legal (8.5 × 14 in)</option>
                  <option value="fit">Fit to image size</option>
                </select>
              </div>

              <div>
                <label htmlFor="img-orientation" className="mb-1 block text-xs font-semibold text-navy-950">
                  Orientation
                </label>
                <select
                  id="img-orientation"
                  value={orientation}
                  disabled={pageSize === 'fit'}
                  onChange={(event) => setOrientation(event.target.value as PageOrientation)}
                  className="h-9.5 w-full rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-navy-950 focus:border-accent-600 focus:ring-2 focus:ring-accent-600/20 focus:outline-none disabled:bg-slate-100 disabled:text-slate-400"
                >
                  <option value="auto">Auto (match image)</option>
                  <option value="portrait">Portrait</option>
                  <option value="landscape">Landscape</option>
                </select>
              </div>

              <div>
                <label htmlFor="img-margin" className="mb-1 block text-xs font-semibold text-navy-950">
                  Margins
                </label>
                <select
                  id="img-margin"
                  value={margin}
                  onChange={(event) => setMargin(event.target.value as MarginPreset)}
                  className="h-9.5 w-full rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-navy-950 focus:border-accent-600 focus:ring-2 focus:ring-accent-600/20 focus:outline-none"
                >
                  <option value="none">No margin (0 pt)</option>
                  <option value="small">Small (24 pt)</option>
                  <option value="medium">Medium (48 pt)</option>
                </select>
              </div>
            </div>
          </div>

          {isProcessing && progress && <ProgressBar progress={progress} />}

          {/* Image Page Preview Grid */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
            {images.map((img, index) => {
              const isDropTarget = dragOverIndex === index && dragIndex !== index;
              return (
                <article
                  key={img.id}
                  draggable={!isProcessing}
                  onDragStart={() => setDragIndex(index)}
                  onDragEnd={() => {
                    setDragIndex(null);
                    setDragOverIndex(null);
                  }}
                  onDragOver={(event) => {
                    event.preventDefault();
                    if (dragIndex !== null && dragIndex !== index) {
                      setDragOverIndex(index);
                    }
                  }}
                  onDrop={(event) => {
                    event.preventDefault();
                    if (dragIndex !== null) {
                      moveImage(dragIndex, index);
                    }
                    setDragIndex(null);
                    setDragOverIndex(null);
                  }}
                  className={`flex flex-col rounded-md border bg-white p-2.5 transition-colors ${
                    isDropTarget
                      ? 'border-accent-600 bg-accent-50/50 ring-1 ring-accent-600'
                      : dragIndex === index
                        ? 'border-slate-300 opacity-50'
                        : 'border-slate-200'
                  }`}
                >
                  <div className="mb-1.5 flex items-center justify-between gap-1 text-[10px]">
                    <span className="inline-flex cursor-grab items-center gap-0.5 font-mono font-semibold text-navy-950 active:cursor-grabbing tabular-nums">
                      <GripVertical className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                      Page {index + 1}
                    </span>
                    <span className="font-mono text-slate-500 uppercase">
                      {img.mimeType === 'image/png' ? 'PNG' : 'JPG'}
                    </span>
                  </div>

                  {/* Live simulated PDF sheet frame */}
                  <div className="flex flex-1 items-center justify-center rounded bg-slate-100 p-2">
                    <div
                      className={`flex w-full max-h-[210px] items-center justify-center overflow-hidden border border-slate-300 bg-white shadow-xs ${getFrameAspectClass(img)} ${getFramePaddingClass()}`}
                    >
                      <img
                        src={img.previewUrl}
                        alt={`${img.name} page ${index + 1} preview`}
                        draggable={false}
                        className="max-h-full max-w-full object-contain"
                      />
                    </div>
                  </div>

                  <p className="mt-2 truncate text-[11px] font-medium text-navy-950" title={img.name}>
                    {img.name}
                  </p>
                  {img.width > 0 && img.height > 0 && (
                    <p className="font-mono text-[10px] text-slate-500 tabular-nums">
                      {img.width} × {img.height} px
                    </p>
                  )}

                  <div className="mt-2 grid grid-cols-3 gap-1">
                    <button
                      type="button"
                      disabled={index === 0 || isProcessing}
                      onClick={() => moveImage(index, index - 1)}
                      aria-label={`Move ${img.name} left`}
                      className="inline-flex h-7 items-center justify-center rounded border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-navy-950 disabled:opacity-35"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      disabled={index === images.length - 1 || isProcessing}
                      onClick={() => moveImage(index, index + 1)}
                      aria-label={`Move ${img.name} right`}
                      className="inline-flex h-7 items-center justify-center rounded border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-navy-950 disabled:opacity-35"
                    >
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      disabled={isProcessing}
                      onClick={() => removeImage(img.id)}
                      aria-label={`Remove ${img.name}`}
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
              Generates a {images.length}-page PDF with {pageSize === 'fit' ? 'native image' : pageSize.toUpperCase()} sizing.
            </p>
            <button
              type="button"
              disabled={images.length === 0 || isProcessing || isLoading}
              onClick={() => void handleGenerate()}
              className="inline-flex h-10.5 items-center gap-2 rounded-md bg-navy-950 px-5 text-sm font-semibold text-white transition-colors hover:bg-navy-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <FileImage className="h-4 w-4" aria-hidden="true" />
              <span>{isProcessing ? 'Generating…' : 'Create PDF'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
