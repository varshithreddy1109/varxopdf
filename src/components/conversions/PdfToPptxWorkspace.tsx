import { useState } from 'react';
import { Info, Presentation, RotateCcw } from 'lucide-react';
import {
  buildPptxBlobFromSlides,
  extractPdfStructuredContent,
  renderPdfPagesToJpegBytes,
} from '@/lib/convert';
import { inspectPdfBytes, sanitizeFilename, stripFileExtension, validatePdfFile } from '@/lib/pdf';
import type { ProcessingProgress } from '@/lib/pdf/types';
import { formatBytes } from '@/lib/utils';
import { ConversionResultPanel } from '@/components/workspace/ConversionResultPanel';
import { ErrorAlert } from '@/components/workspace/ErrorAlert';
import { FileDropzone } from '@/components/workspace/FileDropzone';
import { ProgressBar } from '@/components/workspace/ProgressBar';

export function PdfToPptxWorkspace() {
  const [sourceFile, setSourceFile] = useState<{
    name: string;
    size: number;
    pageCount: number;
    bytes: Uint8Array;
  } | null>(null);
  const [slideScale, setSlideScale] = useState<1.5 | 2>(1.5);
  const [includeSpeakerNotes, setIncludeSpeakerNotes] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState<ProcessingProgress | null>(null);
  const [result, setResult] = useState<{
    blob: Blob;
    filename: string;
    detailLine: string;
    note: string;
  } | null>(null);

  const handleFile = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    setError(null);
    setResult(null);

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
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read PDF file.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleConvert = async () => {
    if (!sourceFile) return;
    setError(null);
    setIsProcessing(true);
    setProgress({ stage: 'loading', percent: 5, message: 'Preparing slides…' });

    try {
      const renderedSlides = await renderPdfPagesToJpegBytes(
        sourceFile.bytes,
        slideScale,
        0.86,
        setProgress,
      );

      let notesByPage = new Map<number, string>();
      if (includeSpeakerNotes) {
        setProgress({ stage: 'processing', percent: 84, message: 'Extracting text for speaker notes…' });
        const extracted = await extractPdfStructuredContent(sourceFile.bytes);
        notesByPage = new Map(extracted.map((p) => [p.pageIndex, p.plainText]));
      }

      setProgress({ stage: 'packaging', percent: 92, message: 'Building PPTX presentation…' });
      const blob = await buildPptxBlobFromSlides(
        renderedSlides.map((s) => ({
          pageIndex: s.pageIndex,
          width: s.width,
          height: s.height,
          dataUrl: s.dataUrl,
          notesText: includeSpeakerNotes ? notesByPage.get(s.pageIndex) : undefined,
        })),
        stripFileExtension(sourceFile.name),
      );

      setProgress({ stage: 'done', percent: 100, message: 'Presentation ready.' });
      setResult({
        blob,
        filename: `${sanitizeFilename(stripFileExtension(sourceFile.name))}.pptx`,
        detailLine: `${renderedSlides.length} slide${renderedSlides.length === 1 ? '' : 's'} · PPTX`,
        note: `Slides are rendered as high-resolution visual images to preserve exact PDF layout${includeSpeakerNotes ? ', with extracted selectable text placed in each slide’s speaker notes' : ''}.`,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PDF to PowerPoint conversion failed.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleReset = () => {
    setSourceFile(null);
    setError(null);
    setProgress(null);
    setResult(null);
  };

  return (
    <div className="space-y-4">
      {error && <ErrorAlert message={error} onDismiss={() => setError(null)} />}

      {result ? (
        <ConversionResultPanel
          blob={result.blob}
          filename={result.filename}
          formatLabel="PPTX"
          detailLine={result.detailLine}
          note={result.note}
          onAdjust={() => {
            setResult(null);
            setProgress(null);
          }}
          onReset={handleReset}
        />
      ) : !sourceFile ? (
        <FileDropzone
          accept=".pdf,application/pdf"
          disabled={isLoading}
          label={isLoading ? 'Reading PDF…' : 'Drop a PDF file here to convert to PowerPoint (.pptx)'}
          hint="Turns each PDF page into a crisp PowerPoint slide matching original aspect ratio, with extracted text added to speaker notes."
          buttonLabel={isLoading ? 'Loading…' : 'Select PDF file'}
          onFiles={(files) => void handleFile(files)}
        />
      ) : (
        <div className="space-y-4">
          <div className="rounded-md border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-navy-950" title={sourceFile.name}>
                  {sourceFile.name}
                </p>
                <p className="text-xs text-slate-500 tabular-nums">
                  {sourceFile.pageCount} page{sourceFile.pageCount === 1 ? '' : 's'} → {sourceFile.pageCount} slide{sourceFile.pageCount === 1 ? '' : 's'} · {formatBytes(sourceFile.size)}
                </p>
              </div>
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex h-8.5 items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Change PDF
              </button>
            </div>

            <div className="mt-4 space-y-3">
              <div>
                <p className="mb-1.5 text-xs font-semibold text-navy-950">Slide visual resolution</p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setSlideScale(1.5)}
                    className={`rounded-md border px-3 py-2 text-left text-xs ${
                      slideScale === 1.5
                        ? 'border-navy-950 bg-navy-950 text-white'
                        : 'border-slate-200 bg-slate-50 text-slate-700'
                    }`}
                  >
                    <span className="block font-semibold">Balanced (1.5×)</span>
                    <span className={`mt-0.5 block text-[11px] ${slideScale === 1.5 ? 'text-slate-300' : 'text-slate-500'}`}>
                      Smaller PPTX file
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSlideScale(2)}
                    className={`rounded-md border px-3 py-2 text-left text-xs ${
                      slideScale === 2
                        ? 'border-navy-950 bg-navy-950 text-white'
                        : 'border-slate-200 bg-slate-50 text-slate-700'
                    }`}
                  >
                    <span className="block font-semibold">Sharp (2×)</span>
                    <span className={`mt-0.5 block text-[11px] ${slideScale === 2 ? 'text-slate-300' : 'text-slate-500'}`}>
                      Crisper projection detail
                    </span>
                  </button>
                </div>
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={includeSpeakerNotes}
                  onChange={(e) => setIncludeSpeakerNotes(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-accent-600"
                />
                <span>Include extracted PDF text in each slide’s speaker notes</span>
              </label>

              <div className="flex items-start gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
                <p>
                  Slides are primarily <strong>image-based</strong> to preserve exact visual appearance. Individual PDF text boxes are not converted into editable PowerPoint shapes.
                </p>
              </div>
            </div>
          </div>

          {isProcessing && progress && <ProgressBar progress={progress} />}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
            <p className="text-xs text-slate-600">Generates a real PowerPoint presentation (.pptx) locally.</p>
            <button
              type="button"
              disabled={isProcessing}
              onClick={() => void handleConvert()}
              className="inline-flex h-10.5 items-center gap-2 rounded-md bg-navy-950 px-5 text-sm font-semibold text-white hover:bg-navy-800 disabled:opacity-50"
            >
              <Presentation className="h-4 w-4" aria-hidden="true" />
              <span>{isProcessing ? 'Building PPTX…' : 'Convert to PowerPoint (.pptx)'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
