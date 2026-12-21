import { useEffect, useMemo, useRef, useState } from 'react';
import { RotateCcw, RotateCw } from 'lucide-react';
import {
  bytesToPdfBlob,
  formatOutputFilename,
  inspectPdfBytes,
  normalizeRotation,
  renderPdfThumbnails,
  revokeObjectUrls,
  runPdfWorkerTask,
  validatePdfFile,
} from '@/lib/pdf';
import type {
  PdfThumbnail,
  ProcessingProgress,
  ProcessingResult,
  RotationAngle,
} from '@/lib/pdf/types';
import { formatBytes } from '@/lib/utils';
import { ErrorAlert } from '@/components/workspace/ErrorAlert';
import { FileDropzone } from '@/components/workspace/FileDropzone';
import { ProgressBar } from '@/components/workspace/ProgressBar';
import { ResultPanel } from '@/components/workspace/ResultPanel';

export function RotatePdfWorkspace() {
  const [sourceFile, setSourceFile] = useState<{
    name: string;
    size: number;
    pageCount: number;
    bytes: Uint8Array;
  } | null>(null);
  const [thumbnails, setThumbnails] = useState<PdfThumbnail[]>([]);
  const [rotations, setRotations] = useState<Record<number, RotationAngle>>({});
  const [error, setError] = useState<string | null>(null);
  const [isRendering, setIsRendering] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState<ProcessingProgress | null>(null);
  const [result, setResult] = useState<ProcessingResult | null>(null);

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

  const changedCount = useMemo(
    () => Object.values(rotations).filter((angle) => angle !== 0).length,
    [rotations],
  );

  const handleFile = async (files: File[]) => {
    const file = files[0];
    if (!file) return;

    cleanupThumbs();
    setError(null);
    setResult(null);
    setThumbnails([]);
    setRotations({});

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

  const rotatePage = (pageIndex: number, delta: number) => {
    setRotations((prev) => {
      const nextAngle = normalizeRotation((prev[pageIndex] ?? 0) + delta);
      return { ...prev, [pageIndex]: nextAngle };
    });
    setResult(null);
  };

  const rotateAll = (delta: number) => {
    if (!sourceFile) return;
    setRotations((prev) => {
      const next: Record<number, RotationAngle> = {};
      for (let i = 0; i < sourceFile.pageCount; i++) {
        next[i] = normalizeRotation((prev[i] ?? 0) + delta);
      }
      return next;
    });
    setResult(null);
  };

  const resetAllRotations = () => {
    setRotations({});
    setResult(null);
  };

  const handleApply = async () => {
    if (!sourceFile) return;
    if (changedCount === 0) {
      setError('Rotate at least one page before downloading.');
      return;
    }

    setError(null);
    setIsProcessing(true);
    setProgress({ stage: 'loading', percent: 5, message: 'Preparing rotation job…' });

    try {
      const output = await runPdfWorkerTask(
        {
          type: 'rotate',
          bytes: sourceFile.bytes,
          rotations,
        },
        setProgress,
      );
      const blob = bytesToPdfBlob(output.bytes);
      setResult({
        blob,
        filename: formatOutputFilename(sourceFile.name, 'rotated', 'pdf'),
        mimeType: 'application/pdf',
        size: blob.size,
        outputType: 'pdf',
        pageCount: output.pageCount ?? sourceFile.pageCount,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to rotate PDF.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleReset = () => {
    cleanupThumbs();
    setSourceFile(null);
    setThumbnails([]);
    setRotations({});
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
          label="Drop a PDF file here to rotate pages"
          hint="Preview every page and rotate individual pages or the whole document by 90°, 180°, or 270°."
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
                  {sourceFile.pageCount} page{sourceFile.pageCount === 1 ? '' : 's'} ·{' '}
                  {formatBytes(sourceFile.size)} ·{' '}
                  <span className={changedCount > 0 ? 'font-medium text-accent-700' : ''}>
                    {changedCount} modified
                  </span>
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

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="mr-1 text-xs font-semibold text-slate-600">Rotate all:</span>
              <button
                type="button"
                onClick={() => rotateAll(90)}
                className="inline-flex h-8.5 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-semibold text-navy-950 transition-colors hover:bg-slate-50"
              >
                <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                90° CW
              </button>
              <button
                type="button"
                onClick={() => rotateAll(180)}
                className="inline-flex h-8.5 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-semibold text-navy-950 transition-colors hover:bg-slate-50"
              >
                180°
              </button>
              <button
                type="button"
                onClick={() => rotateAll(270)}
                className="inline-flex h-8.5 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-semibold text-navy-950 transition-colors hover:bg-slate-50"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                90° CCW
              </button>
              {changedCount > 0 && (
                <button
                  type="button"
                  onClick={resetAllRotations}
                  className="ml-auto text-xs font-semibold text-accent-700 hover:underline"
                >
                  Reset rotations
                </button>
              )}
            </div>
          </div>

          {(isRendering || isProcessing) && progress && <ProgressBar progress={progress} />}

          {/* Thumbnail Grid with Live CSS Rotation Preview */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {Array.from({ length: sourceFile.pageCount }, (_, index) => {
              const thumb = thumbnails.find((t) => t.pageIndex === index);
              const angle = rotations[index] ?? 0;
              return (
                <article
                  key={index}
                  className={`flex flex-col rounded-md border bg-white p-2.5 transition-colors ${
                    angle !== 0 ? 'border-accent-400' : 'border-slate-200'
                  }`}
                >
                  <div className="flex aspect-square w-full items-center justify-center overflow-hidden rounded border border-slate-100 bg-slate-50 p-2">
                    {thumb ? (
                      <img
                        src={thumb.url}
                        alt={`Page ${index + 1} preview rotated ${angle} degrees`}
                        className="max-h-full max-w-full object-contain transition-transform duration-200"
                        style={{ transform: `rotate(${angle}deg)` }}
                      />
                    ) : (
                      <span className="font-mono text-[11px] text-slate-400">
                        Rendering…
                      </span>
                    )}
                  </div>

                  <div className="mt-2 flex items-center justify-between gap-1 text-[11px]">
                    <span className="font-mono font-semibold text-navy-950 tabular-nums">
                      P.{index + 1}
                    </span>
                    <span
                      className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-medium tabular-nums ${
                        angle !== 0
                          ? 'bg-accent-50 text-accent-700'
                          : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {angle === 0 ? '0°' : `+${angle}°`}
                    </span>
                  </div>

                  <div className="mt-2 grid grid-cols-3 gap-1">
                    <button
                      type="button"
                      onClick={() => rotatePage(index, 270)}
                      aria-label={`Rotate page ${index + 1} 90 degrees counter-clockwise`}
                      className="inline-flex h-7 items-center justify-center rounded border border-slate-200 text-slate-700 transition-colors hover:bg-slate-50 hover:text-navy-950"
                      title="Rotate 90° CCW"
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => rotatePage(index, 180)}
                      aria-label={`Rotate page ${index + 1} 180 degrees`}
                      className="inline-flex h-7 items-center justify-center rounded border border-slate-200 font-mono text-[10px] font-semibold text-slate-700 transition-colors hover:bg-slate-50 hover:text-navy-950"
                      title="Rotate 180°"
                    >
                      180°
                    </button>
                    <button
                      type="button"
                      onClick={() => rotatePage(index, 90)}
                      aria-label={`Rotate page ${index + 1} 90 degrees clockwise`}
                      className="inline-flex h-7 items-center justify-center rounded border border-slate-200 text-slate-700 transition-colors hover:bg-slate-50 hover:text-navy-950"
                      title="Rotate 90° CW"
                    >
                      <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>

          {/* Primary Action */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
            <p className="text-xs text-slate-600 tabular-nums">
              {changedCount === 0
                ? 'Rotate one or more pages to apply permanent orientation changes.'
                : `${changedCount} page${changedCount === 1 ? '' : 's'} will be permanently rotated in the output PDF.`}
            </p>
            <button
              type="button"
              disabled={changedCount === 0 || isProcessing}
              onClick={() => void handleApply()}
              className="inline-flex h-10.5 items-center gap-2 rounded-md bg-navy-950 px-5 text-sm font-semibold text-white transition-colors hover:bg-navy-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <RotateCw className="h-4 w-4" aria-hidden="true" />
              <span>{isProcessing ? 'Applying…' : 'Apply & Download PDF'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
