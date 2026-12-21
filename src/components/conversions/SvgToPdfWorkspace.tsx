import { useEffect, useRef, useState } from 'react';
import { FileImage, RotateCcw, Trash2 } from 'lucide-react';
import { extractSvgDimensions, renderSvgToPngBytes, sanitizeSvgMarkup } from '@/lib/convert';
import { bytesToPdfBlob, runPdfWorkerTask, sanitizeFilename, stripFileExtension } from '@/lib/pdf';
import type { MarginPreset, PageOrientation, PageSizePreset, ProcessingProgress } from '@/lib/pdf/types';
import { formatBytes } from '@/lib/utils';
import { ConversionResultPanel } from '@/components/workspace/ConversionResultPanel';
import { ErrorAlert } from '@/components/workspace/ErrorAlert';
import { FileDropzone } from '@/components/workspace/FileDropzone';
import { ProgressBar } from '@/components/workspace/ProgressBar';

interface SvgItem {
  id: string;
  name: string;
  size: number;
  rawSvg: string;
  width: number;
  height: number;
  previewUrl: string;
}

let svgCounter = 0;

export function SvgToPdfWorkspace() {
  const [items, setItems] = useState<SvgItem[]>([]);
  const [scale, setScale] = useState<1 | 2 | 3>(2);
  const [pageSize, setPageSize] = useState<PageSizePreset>('fit');
  const [orientation, setOrientation] = useState<PageOrientation>('auto');
  const [margin, setMargin] = useState<MarginPreset>('none');
  const [background, setBackground] = useState<'white' | 'transparent'>('white');
  const [error, setError] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState<ProcessingProgress | null>(null);
  const [result, setResult] = useState<{ blob: Blob; filename: string; detailLine: string } | null>(
    null,
  );

  const urlsRef = useRef<string[]>([]);

  useEffect(() => {
    return () => {
      urlsRef.current.forEach((u) => URL.revokeObjectURL(u));
      urlsRef.current = [];
    };
  }, []);

  const addSvgs = async (files: File[]) => {
    setError(null);
    setResult(null);
    const added: SvgItem[] = [];
    const errors: string[] = [];

    for (const file of files) {
      if (file.size === 0) {
        errors.push(`“${file.name}” is empty.`);
        continue;
      }
      if (!file.name.toLowerCase().endsWith('.svg') && file.type !== 'image/svg+xml') {
        errors.push(`“${file.name}” is not an SVG file.`);
        continue;
      }
      const raw = await file.text();
      if (!/<svg\b/i.test(raw)) {
        errors.push(`“${file.name}” does not contain a valid <svg> root element.`);
        continue;
      }
      const clean = sanitizeSvgMarkup(raw);
      const { width, height } = extractSvgDimensions(clean);
      const previewUrl = URL.createObjectURL(new Blob([clean], { type: 'image/svg+xml;charset=utf-8' }));
      urlsRef.current.push(previewUrl);
      added.push({
        id: `svg-${++svgCounter}`,
        name: file.name,
        size: file.size,
        rawSvg: clean,
        width,
        height,
        previewUrl,
      });
    }

    if (added.length > 0) setItems((prev) => [...prev, ...added]);
    if (errors.length > 0) setError(errors.join(' '));
  };

  const removeItem = (id: string) => {
    setItems((prev) => {
      const target = prev.find((i) => i.id === id);
      if (target) {
        URL.revokeObjectURL(target.previewUrl);
        urlsRef.current = urlsRef.current.filter((u) => u !== target.previewUrl);
      }
      return prev.filter((i) => i.id !== id);
    });
  };

  const handleConvert = async () => {
    if (items.length === 0) return;
    setError(null);
    setIsProcessing(true);
    setProgress({ stage: 'rendering', percent: 10, message: 'Rendering SVG graphics…' });

    try {
      const renderedImages = [];
      for (let i = 0; i < items.length; i++) {
        setProgress({
          stage: 'rendering',
          percent: Math.round(10 + (i / items.length) * 60),
          message: `Rendering ${items[i].name} at ${scale}×…`,
        });
        const png = await renderSvgToPngBytes(items[i].rawSvg, scale, background);
        renderedImages.push({
          name: items[i].name,
          mimeType: 'image/png' as const,
          bytes: png.pngBytes,
        });
      }

      const output = await runPdfWorkerTask(
        {
          type: 'images-to-pdf',
          images: renderedImages,
          options: { pageSize, orientation, margin },
        },
        setProgress,
      );

      const blob = bytesToPdfBlob(output.bytes);
      const base = items.length === 1 ? stripFileExtension(items[0].name) : 'svg-collection';
      setResult({
        blob,
        filename: `${sanitizeFilename(base)}.pdf`,
        detailLine: `${output.pageCount ?? items.length} page${items.length === 1 ? '' : 's'} · ${scale}× PNG-embedded PDF`,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'SVG to PDF conversion failed.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleReset = () => {
    urlsRef.current.forEach((u) => URL.revokeObjectURL(u));
    urlsRef.current = [];
    setItems([]);
    setResult(null);
    setError(null);
    setProgress(null);
  };

  return (
    <div className="space-y-4">
      {error && <ErrorAlert message={error} onDismiss={() => setError(null)} />}

      {result ? (
        <ConversionResultPanel
          blob={result.blob}
          filename={result.filename}
          formatLabel="PDF"
          detailLine={result.detailLine}
          note="SVGs are sanitized and rasterized at your chosen resolution via browser canvas so gradients, filters, and masks render accurately."
          onAdjust={() => setResult(null)}
          onReset={handleReset}
        />
      ) : items.length === 0 ? (
        <FileDropzone
          accept=".svg,image/svg+xml"
          multiple
          label="Drop SVG file(s) here to convert to PDF"
          hint="Sanitizes SVG markup, renders accurately via browser canvas at 1×–3× resolution, and packs into a multi-page PDF."
          buttonLabel="Select SVG files"
          onFiles={(files) => void addSvgs(files)}
        />
      ) : (
        <div className="space-y-4">
          <div className="rounded-md border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <span className="text-xs text-slate-600 tabular-nums">
                <strong className="font-semibold text-navy-950">{items.length}</strong> SVG{items.length === 1 ? '' : 's'} ·{' '}
                {formatBytes(items.reduce((s, i) => s + i.size, 0))}
              </span>
              <div className="flex gap-2">
                <FileDropzone accept=".svg,image/svg+xml" multiple compact label="Add SVGs" hint="" buttonLabel="Add SVGs" onFiles={(files) => void addSvgs(files)} />
                <button type="button" onClick={handleReset} className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100">
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Clear
                </button>
              </div>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label htmlFor="svg-scale" className="mb-1 block text-xs font-semibold text-navy-950">Render scale</label>
                <select id="svg-scale" value={scale} onChange={(e) => setScale(Number(e.target.value) as 1 | 2 | 3)} className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-xs text-navy-950">
                  <option value={1}>1× (standard)</option>
                  <option value={2}>2× (crisp)</option>
                  <option value={3}>3× (high DPI)</option>
                </select>
              </div>
              <div>
                <label htmlFor="svg-page" className="mb-1 block text-xs font-semibold text-navy-950">Page size</label>
                <select id="svg-page" value={pageSize} onChange={(e) => setPageSize(e.target.value as PageSizePreset)} className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-xs text-navy-950">
                  <option value="fit">Fit to SVG</option>
                  <option value="a4">A4</option>
                  <option value="letter">US Letter</option>
                  <option value="legal">US Legal</option>
                </select>
              </div>
              <div>
                <label htmlFor="svg-margin" className="mb-1 block text-xs font-semibold text-navy-950">Margins</label>
                <select id="svg-margin" value={margin} onChange={(e) => setMargin(e.target.value as MarginPreset)} className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-xs text-navy-950">
                  <option value="none">None</option>
                  <option value="small">Small</option>
                  <option value="medium">Medium</option>
                </select>
              </div>
              <div>
                <label htmlFor="svg-bg" className="mb-1 block text-xs font-semibold text-navy-950">Background</label>
                <select id="svg-bg" value={background} onChange={(e) => setBackground(e.target.value as 'white' | 'transparent')} className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-xs text-navy-950">
                  <option value="white">White</option>
                  <option value="transparent">Transparent</option>
                </select>
              </div>
            </div>
            {pageSize !== 'fit' && (
              <div className="mt-3 max-w-xs">
                <label htmlFor="svg-orient" className="mb-1 block text-xs font-semibold text-navy-950">Orientation</label>
                <select id="svg-orient" value={orientation} onChange={(e) => setOrientation(e.target.value as PageOrientation)} className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-xs text-navy-950">
                  <option value="auto">Auto</option>
                  <option value="portrait">Portrait</option>
                  <option value="landscape">Landscape</option>
                </select>
              </div>
            )}
          </div>

          {isProcessing && progress && <ProgressBar progress={progress} />}

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
            {items.map((item) => (
              <article key={item.id} className="flex flex-col rounded-md border border-slate-200 bg-white p-2.5">
                <div className="flex aspect-square items-center justify-center overflow-hidden rounded border border-slate-100 bg-slate-50 p-2">
                  <img src={item.previewUrl} alt={item.name} className="max-h-full max-w-full object-contain" />
                </div>
                <p className="mt-2 truncate text-[11px] font-medium text-navy-950" title={item.name}>{item.name}</p>
                <p className="font-mono text-[10px] text-slate-500 tabular-nums">{item.width} × {item.height} px</p>
                <button
                  type="button"
                  onClick={() => removeItem(item.id)}
                  className="mt-2 inline-flex h-7 w-full items-center justify-center gap-1 rounded border border-slate-200 text-[11px] text-slate-600 hover:border-red-200 hover:bg-red-50 hover:text-red-700"
                >
                  <Trash2 className="h-3 w-3" aria-hidden="true" />
                  Remove
                </button>
              </article>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
            <p className="text-xs text-slate-600">Scripts and unsafe handlers are stripped automatically before rendering.</p>
            <button
              type="button"
              disabled={isProcessing}
              onClick={() => void handleConvert()}
              className="inline-flex h-10.5 items-center gap-2 rounded-md bg-navy-950 px-5 text-sm font-semibold text-white hover:bg-navy-800 disabled:opacity-50"
            >
              <FileImage className="h-4 w-4" aria-hidden="true" />
              <span>{isProcessing ? 'Converting…' : 'Convert to PDF'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
