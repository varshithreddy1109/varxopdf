import { useState } from 'react';
import { Info, Presentation, RotateCcw } from 'lucide-react';
import { parsePptxBytes, pptxSlidesToPdfBytes } from '@/lib/convert';
import type { ParsedPptxPresentation } from '@/lib/convert/types';
import { bytesToPdfBlob, sanitizeFilename, stripFileExtension } from '@/lib/pdf';
import { formatBytes } from '@/lib/utils';
import { ConversionResultPanel } from '@/components/workspace/ConversionResultPanel';
import { ErrorAlert } from '@/components/workspace/ErrorAlert';
import { FileDropzone } from '@/components/workspace/FileDropzone';

export function PowerPointToPdfWorkspace() {
  const [sourceFile, setSourceFile] = useState<{ name: string; size: number } | null>(null);
  const [presentation, setPresentation] = useState<ParsedPptxPresentation | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [result, setResult] = useState<{ blob: Blob; filename: string; detailLine: string } | null>(
    null,
  );

  const handleFile = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    setError(null);
    setResult(null);
    setPresentation(null);

    if (file.size === 0) {
      setError(`“${file.name}” is empty (0 bytes).`);
      return;
    }
    if (!file.name.toLowerCase().endsWith('.pptx')) {
      setError(
        `“${file.name}” is not a .pptx file. Legacy binary .ppt files are not supported—save as .pptx first.`,
      );
      return;
    }
    if (file.size > 60 * 1024 * 1024) {
      setError('Presentations over 60 MB exceed safe browser limits.');
      return;
    }

    setIsLoading(true);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const parsed = parsePptxBytes(bytes);
      setSourceFile({ name: file.name, size: file.size });
      setPresentation(parsed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not parse PPTX presentation.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleConvert = async () => {
    if (!sourceFile || !presentation) return;
    setError(null);
    setIsProcessing(true);
    try {
      const output = await pptxSlidesToPdfBytes(presentation);
      const blob = bytesToPdfBlob(output.bytes);
      setResult({
        blob,
        filename: `${sanitizeFilename(stripFileExtension(sourceFile.name))}.pdf`,
        detailLine: `${output.pageCount} slide page${output.pageCount === 1 ? '' : 's'} · PDF`,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to export PPTX to PDF.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleReset = () => {
    setSourceFile(null);
    setPresentation(null);
    setResult(null);
    setError(null);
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
          note="Preserved slide order, titles, extracted text, and embedded JPG/PNG slide images. Custom PowerPoint themes, charts, SmartArt, and animations are simplified in browser-only conversion."
          onAdjust={() => setResult(null)}
          onReset={handleReset}
        />
      ) : !sourceFile || !presentation ? (
        <FileDropzone
          accept=".pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation"
          disabled={isLoading}
          label={isLoading ? 'Reading presentation…' : 'Drop a PowerPoint (.pptx) file here'}
          hint="Parses slide XML order, titles, text, and embedded JPG/PNG images locally to build a real multi-page PDF."
          buttonLabel={isLoading ? 'Parsing…' : 'Select PPTX file'}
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
                {presentation.slides.length} slide{presentation.slides.length === 1 ? '' : 's'} · {formatBytes(sourceFile.size)}
              </p>
            </div>
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex h-8.5 items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Change PPTX
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {presentation.slides.map((slide) => (
              <article key={slide.index} className="rounded-md border border-slate-200 bg-white p-4">
                <div className="flex items-center justify-between text-[10px] font-mono text-slate-500">
                  <span>SLIDE {slide.index + 1}</span>
                  {slide.images.length > 0 && <span>{slide.images.length} img</span>}
                </div>
                <h3 className="mt-1.5 line-clamp-2 text-sm font-semibold text-navy-950">
                  {slide.title}
                </h3>
                {slide.paragraphs.length > 0 && (
                  <p className="mt-1 line-clamp-3 text-xs text-slate-600">
                    {slide.paragraphs.join(' · ')}
                  </p>
                )}
              </article>
            ))}
          </div>

          <div className="flex items-start gap-2 rounded-md border border-slate-200 bg-white px-3.5 py-2.5 text-xs text-slate-600">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
            <p className="leading-relaxed">
              Extracts slide titles, body text, and embedded JPG/PNG images in true slide order into a structured PDF. PowerPoint theme backgrounds, transitions, charts, and SmartArt graphics are not reproduced identically in-browser.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
            <p className="text-xs text-slate-600">Generates a downloadable PDF directly in your browser.</p>
            <button
              type="button"
              disabled={isProcessing}
              onClick={() => void handleConvert()}
              className="inline-flex h-10.5 items-center gap-2 rounded-md bg-navy-950 px-5 text-sm font-semibold text-white hover:bg-navy-800 disabled:opacity-50"
            >
              <Presentation className="h-4 w-4" aria-hidden="true" />
              <span>{isProcessing ? 'Generating PDF…' : 'Convert to PDF'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
