import { useEffect, useMemo, useRef, useState } from 'react';
import { RotateCcw, Stamp } from 'lucide-react';
import {
  bytesToPdfBlob,
  detectImageMimeFromBytes,
  formatOutputFilename,
  inspectPdfBytes,
  normalizeImageFile,
  parsePageRanges,
  renderPdfThumbnails,
  revokeObjectUrls,
  runPdfWorkerTask,
  validateImageFile,
  validatePdfFile,
} from '@/lib/pdf';
import type {
  PdfThumbnail,
  ProcessingProgress,
  ProcessingResult,
  WatermarkPosition,
} from '@/lib/pdf/types';
import { formatBytes } from '@/lib/utils';
import { ErrorAlert } from '@/components/workspace/ErrorAlert';
import { FileDropzone } from '@/components/workspace/FileDropzone';
import { ProgressBar } from '@/components/workspace/ProgressBar';
import { ResultPanel } from '@/components/workspace/ResultPanel';

const POSITION_OPTIONS: Array<{ id: WatermarkPosition; label: string }> = [
  { id: 'center', label: 'Center' },
  { id: 'tile', label: 'Tiled' },
  { id: 'top-left', label: 'Top left' },
  { id: 'top-right', label: 'Top right' },
  { id: 'bottom-left', label: 'Bottom left' },
  { id: 'bottom-right', label: 'Bottom right' },
];

const COLOR_SWATCHES = ['#0B1526', '#1D4ED8', '#64748B', '#B91C1C'];

export function WatermarkPdfWorkspace() {
  const [sourceFile, setSourceFile] = useState<{
    name: string;
    size: number;
    pageCount: number;
    bytes: Uint8Array;
  } | null>(null);
  const [previewThumb, setPreviewThumb] = useState<PdfThumbnail | null>(null);
  const [mode, setMode] = useState<'text' | 'image'>('text');
  const [text, setText] = useState('CONFIDENTIAL');
  const [fontSize, setFontSize] = useState(42);
  const [colorHex, setColorHex] = useState('#0B1526');
  const [imageWm, setImageWm] = useState<{
    name: string;
    mimeType: 'image/jpeg' | 'image/png';
    bytes: Uint8Array;
    previewUrl: string;
  } | null>(null);
  const [imageScale, setImageScale] = useState(35);
  const [opacity, setOpacity] = useState(28);
  const [rotation, setRotation] = useState(35);
  const [position, setPosition] = useState<WatermarkPosition>('center');
  const [rangeMode, setRangeMode] = useState<'all' | 'custom'>('all');
  const [rangeInput, setRangeInput] = useState('');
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

  const parsedRange = useMemo(() => {
    if (!sourceFile) return { indices: [] as number[], error: undefined as string | undefined };
    if (rangeMode === 'all') {
      return {
        indices: Array.from({ length: sourceFile.pageCount }, (_, i) => i),
        error: undefined,
      };
    }
    return parsePageRanges(rangeInput, sourceFile.pageCount);
  }, [sourceFile, rangeMode, rangeInput]);

  const handlePdf = async (files: File[]) => {
    const file = files[0];
    if (!file) return;

    abortRef.current?.abort();
    setError(null);
    setResult(null);
    setPreviewThumb(null);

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
      setRangeInput(`1-${pageCount}`);

      const controller = new AbortController();
      abortRef.current = controller;
      await renderPdfThumbnails(bytes, {
        targetWidth: 360,
        signal: controller.signal,
        onThumbnail: (thumb) => {
          if (thumb.pageIndex === 0 && !controller.signal.aborted) {
            urlsRef.current.push(thumb.url);
            setPreviewThumb(thumb);
            controller.abort();
          } else {
            revokeObjectUrls([thumb.url]);
          }
        },
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load PDF.');
      setSourceFile(null);
    } finally {
      setIsLoading(false);
    }
  };

  const handleWatermarkImage = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    setError(null);
    const check = validateImageFile(file);
    if (!check.valid) {
      setError(check.error ?? 'Invalid watermark image.');
      return;
    }
    try {
      const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
      const mime = detectImageMimeFromBytes(head);
      if (!mime) {
        setError(`“${file.name}” does not have a valid JPG or PNG header.`);
        return;
      }
      const norm = await normalizeImageFile(file, mime);
      urlsRef.current.push(norm.previewUrl);
      setImageWm({
        name: file.name,
        mimeType: norm.mimeType,
        bytes: norm.bytes,
        previewUrl: norm.previewUrl,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not decode image.');
    }
  };

  const handleApply = async () => {
    if (!sourceFile) return;
    if (parsedRange.error || parsedRange.indices.length === 0) {
      setError(parsedRange.error ?? 'Select at least one page.');
      return;
    }
    if (mode === 'text' && !text.trim()) {
      setError('Enter watermark text.');
      return;
    }
    if (mode === 'image' && !imageWm) {
      setError('Choose a JPG or PNG image for the watermark.');
      return;
    }

    setError(null);
    setIsProcessing(true);
    setProgress({ stage: 'loading', percent: 5, message: 'Preparing watermark job…' });

    try {
      const output = await runPdfWorkerTask(
        {
          type: 'watermark',
          bytes: sourceFile.bytes,
          options:
            mode === 'text'
              ? {
                  mode: 'text',
                  text: text.trim(),
                  opacity: opacity / 100,
                  rotation,
                  fontSize,
                  colorHex,
                  position,
                  pageIndices: parsedRange.indices,
                }
              : {
                  mode: 'image',
                  mimeType: imageWm!.mimeType,
                  imageBytes: imageWm!.bytes,
                  opacity: opacity / 100,
                  scale: imageScale / 100,
                  rotation,
                  position,
                  pageIndices: parsedRange.indices,
                },
        },
        setProgress,
      );
      const blob = bytesToPdfBlob(output.bytes);
      setResult({
        blob,
        filename: formatOutputFilename(sourceFile.name, 'watermarked', 'pdf'),
        mimeType: 'application/pdf',
        size: blob.size,
        outputType: 'pdf',
        pageCount: output.pageCount ?? sourceFile.pageCount,
        note: `Applied ${mode} watermark to ${parsedRange.indices.length} page${parsedRange.indices.length === 1 ? '' : 's'}.`,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to apply watermark.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleReset = () => {
    cleanup();
    setSourceFile(null);
    setPreviewThumb(null);
    setImageWm(null);
    setError(null);
    setProgress(null);
    setResult(null);
  };

  const previewPosStyle = (() => {
    switch (position) {
      case 'top-left':
        return { top: '14%', left: '16%' };
      case 'top-right':
        return { top: '14%', right: '16%' };
      case 'bottom-left':
        return { bottom: '14%', left: '16%' };
      case 'bottom-right':
        return { bottom: '14%', right: '16%' };
      default:
        return { top: '50%', left: '50%' };
    }
  })();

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
          label={isLoading ? 'Loading PDF preview…' : 'Drop a PDF file here to watermark'}
          hint="Stamp customizable text or JPG/PNG image watermarks across all pages or a specific range."
          buttonLabel={isLoading ? 'Loading…' : 'Select PDF file'}
          onFiles={(files) => void handlePdf(files)}
        />
      ) : (
        <div className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-12">
            <div className="space-y-4 rounded-md border border-slate-200 bg-white p-4 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-navy-950" title={sourceFile.name}>
                    {sourceFile.name}
                  </p>
                  <p className="text-xs text-slate-500 tabular-nums">
                    {sourceFile.pageCount} page{sourceFile.pageCount === 1 ? '' : 's'} · {formatBytes(sourceFile.size)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleReset}
                  className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Change PDF
                </button>
              </div>

              {/* Mode Switch */}
              <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Watermark type">
                <button
                  type="button"
                  role="radio"
                  aria-checked={mode === 'text'}
                  onClick={() => setMode('text')}
                  className={`rounded-md border py-2 text-xs font-semibold ${
                    mode === 'text'
                      ? 'border-navy-950 bg-navy-950 text-white'
                      : 'border-slate-200 bg-slate-50 text-slate-700'
                  }`}
                >
                  Text watermark
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={mode === 'image'}
                  onClick={() => setMode('image')}
                  className={`rounded-md border py-2 text-xs font-semibold ${
                    mode === 'image'
                      ? 'border-navy-950 bg-navy-950 text-white'
                      : 'border-slate-200 bg-slate-50 text-slate-700'
                  }`}
                >
                  Image watermark
                </button>
              </div>

              {mode === 'text' ? (
                <div className="space-y-3">
                  <div>
                    <label htmlFor="wm-text" className="mb-1 block text-xs font-semibold text-navy-950">
                      Watermark text
                    </label>
                    <input
                      id="wm-text"
                      type="text"
                      value={text}
                      onChange={(e) => setText(e.target.value)}
                      maxLength={80}
                      placeholder="e.g. CONFIDENTIAL or DRAFT"
                      className="h-9.5 w-full rounded-md border border-slate-300 bg-white px-3 text-xs text-navy-950"
                    />
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label htmlFor="wm-size" className="mb-1 block text-xs font-semibold text-navy-950">
                        Font size ({fontSize} pt)
                      </label>
                      <input
                        id="wm-size"
                        type="range"
                        min={14}
                        max={96}
                        value={fontSize}
                        onChange={(e) => setFontSize(Number(e.target.value))}
                        className="w-full accent-accent-600"
                      />
                    </div>
                    <div>
                      <p className="mb-1 text-xs font-semibold text-navy-950">Color</p>
                      <div className="flex items-center gap-2">
                        {COLOR_SWATCHES.map((hex) => (
                          <button
                            key={hex}
                            type="button"
                            onClick={() => setColorHex(hex)}
                            aria-label={`Set watermark color ${hex}`}
                            className={`h-7 w-7 rounded border-2 ${
                              colorHex === hex ? 'border-accent-600 scale-105' : 'border-slate-200'
                            }`}
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2.5">
                    <span className="truncate text-xs text-slate-700">
                      {imageWm ? imageWm.name : 'No watermark image selected'}
                    </span>
                    <FileDropzone
                      accept=".jpg,.jpeg,.png,image/jpeg,image/png"
                      compact
                      label="Choose watermark image"
                      hint=""
                      buttonLabel={imageWm ? 'Replace image' : 'Select JPG / PNG'}
                      onFiles={(files) => void handleWatermarkImage(files)}
                    />
                  </div>
                  <div>
                    <label htmlFor="wm-scale" className="mb-1 block text-xs font-semibold text-navy-950">
                      Width scale ({imageScale}% of page width)
                    </label>
                    <input
                      id="wm-scale"
                      type="range"
                      min={10}
                      max={85}
                      value={imageScale}
                      onChange={(e) => setImageScale(Number(e.target.value))}
                      className="w-full accent-accent-600"
                    />
                  </div>
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="wm-opacity" className="mb-1 block text-xs font-semibold text-navy-950">
                    Opacity ({opacity}%)
                  </label>
                  <input
                    id="wm-opacity"
                    type="range"
                    min={5}
                    max={100}
                    value={opacity}
                    onChange={(e) => setOpacity(Number(e.target.value))}
                    className="w-full accent-accent-600"
                  />
                </div>
                <div>
                  <label htmlFor="wm-rotation" className="mb-1 block text-xs font-semibold text-navy-950">
                    Rotation ({rotation}°)
                  </label>
                  <input
                    id="wm-rotation"
                    type="range"
                    min={-90}
                    max={90}
                    value={rotation}
                    onChange={(e) => setRotation(Number(e.target.value))}
                    className="w-full accent-accent-600"
                  />
                </div>
              </div>

              <div>
                <p className="mb-1.5 text-xs font-semibold text-navy-950">Position</p>
                <div className="grid grid-cols-3 gap-1.5">
                  {POSITION_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setPosition(opt.id)}
                      className={`rounded-md border px-2 py-1.5 text-[11px] font-semibold ${
                        position === opt.id
                          ? 'border-navy-950 bg-navy-950 text-white'
                          : 'border-slate-200 bg-slate-50 text-slate-700'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="border-t border-slate-100 pt-3">
                <p className="mb-1.5 text-xs font-semibold text-navy-950">Target pages</p>
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <label className="flex cursor-pointer items-center gap-1.5">
                    <input
                      type="radio"
                      name="wm-range-mode"
                      checked={rangeMode === 'all'}
                      onChange={() => setRangeMode('all')}
                    />
                    All pages
                  </label>
                  <label className="flex cursor-pointer items-center gap-1.5">
                    <input
                      type="radio"
                      name="wm-range-mode"
                      checked={rangeMode === 'custom'}
                      onChange={() => setRangeMode('custom')}
                    />
                    Selected range
                  </label>
                </div>
                {rangeMode === 'custom' && (
                  <div className="mt-2">
                    <input
                      type="text"
                      value={rangeInput}
                      onChange={(e) => setRangeInput(e.target.value)}
                      aria-label="Pages to watermark"
                      className="h-9 w-full rounded-md border border-slate-300 bg-white px-3 font-mono text-xs text-navy-950"
                    />
                    {parsedRange.error && (
                      <p className="mt-1 text-[11px] text-red-700">{parsedRange.error}</p>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Live Overlay Preview */}
            <div className="flex flex-col rounded-md border border-slate-200 bg-white p-4 lg:col-span-5">
              <p className="mb-2 text-xs font-semibold text-navy-950">Preview (page 1)</p>
              <div className="flex flex-1 items-center justify-center rounded border border-slate-100 bg-slate-100 p-4">
                <div className="relative inline-flex max-h-[340px] w-full max-w-[260px] items-center justify-center overflow-hidden border border-slate-300 bg-white shadow-xs">
                  {previewThumb ? (
                    <img
                      src={previewThumb.url}
                      alt="PDF page preview with watermark overlay"
                      className="max-h-[340px] w-full object-contain"
                    />
                  ) : (
                    <div className="flex h-[280px] w-full items-center justify-center text-xs text-slate-400">
                      Rendering preview…
                    </div>
                  )}

                  {mode === 'text' && text.trim() && (
                    <div
                      className="pointer-events-none absolute inset-0 overflow-hidden"
                      aria-hidden="true"
                    >
                      {position === 'tile' ? (
                        <div className="grid h-full w-full grid-cols-2 grid-rows-3 place-items-center">
                          {Array.from({ length: 6 }, (_, i) => (
                            <span
                              key={i}
                              className="whitespace-nowrap font-bold"
                              style={{
                                color: colorHex,
                                opacity: opacity / 100,
                                fontSize: `${Math.max(9, Math.round(fontSize * 0.28))}px`,
                                transform: `rotate(${-rotation}deg)`,
                              }}
                            >
                              {text}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span
                          className="absolute whitespace-nowrap font-bold"
                          style={{
                            ...previewPosStyle,
                            color: colorHex,
                            opacity: opacity / 100,
                            fontSize: `${Math.max(10, Math.round(fontSize * 0.42))}px`,
                            transform: `translate(-50%, -50%) rotate(${-rotation}deg)`,
                          }}
                        >
                          {text}
                        </span>
                      )}
                    </div>
                  )}

                  {mode === 'image' && imageWm && (
                    <img
                      src={imageWm.previewUrl}
                      alt=""
                      aria-hidden="true"
                      className="pointer-events-none absolute object-contain"
                      style={{
                        ...previewPosStyle,
                        width: `${imageScale}%`,
                        opacity: opacity / 100,
                        transform: `translate(-50%, -50%) rotate(${-rotation}deg)`,
                      }}
                    />
                  )}
                </div>
              </div>
            </div>
          </div>

          {isProcessing && progress && <ProgressBar progress={progress} />}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
            <p className="text-xs text-slate-600 tabular-nums">
              Preserves existing page content underneath the watermark layer.
            </p>
            <button
              type="button"
              disabled={isProcessing || Boolean(parsedRange.error) || parsedRange.indices.length === 0}
              onClick={() => void handleApply()}
              className="inline-flex h-10.5 items-center gap-2 rounded-md bg-navy-950 px-5 text-sm font-semibold text-white transition-colors hover:bg-navy-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Stamp className="h-4 w-4" aria-hidden="true" />
              <span>{isProcessing ? 'Applying…' : 'Apply Watermark'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
