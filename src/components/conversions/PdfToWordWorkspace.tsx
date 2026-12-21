import { useState } from 'react';
import { FileText, Info, RotateCcw } from 'lucide-react';
import {
  buildDocxBlobFromPdf,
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

export function PdfToWordWorkspace() {
  const [sourceFile, setSourceFile] = useState<{
    name: string;
    size: number;
    pageCount: number;
    bytes: Uint8Array;
  } | null>(null);
  const [embedScannedImages, setEmbedScannedImages] = useState(true);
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
    setProgress({ stage: 'loading', percent: 8, message: 'Reading PDF structure…' });

    try {
      const pages = await extractPdfStructuredContent(sourceFile.bytes, setProgress);
      const scannedPages = pages.filter((p) => p.paragraphs.length === 0);

      let pageImages: Map<number, { bytes: Uint8Array; width: number; height: number }> | undefined;
      if (embedScannedImages && scannedPages.length > 0) {
        setProgress({
          stage: 'rendering',
          percent: 82,
          message: `Embedding ${scannedPages.length} image-only page${scannedPages.length === 1 ? '' : 's'}…`,
        });
        const rendered = await renderPdfPagesToJpegBytes(sourceFile.bytes, 1.35, 0.8);
        pageImages = new Map();
        for (const r of rendered) {
          if (scannedPages.some((sp) => sp.pageIndex === r.pageIndex)) {
            pageImages.set(r.pageIndex, { bytes: r.bytes, width: r.width, height: r.height });
          }
        }
      }

      setProgress({ stage: 'packaging', percent: 92, message: 'Building DOCX file…' });
      const blob = await buildDocxBlobFromPdf(pages, {
        title: stripFileExtension(sourceFile.name),
        pageImages,
      });

      const tableCount = pages.reduce(
        (sum, p) => sum + p.lines.filter((l) => l.cells.length >= 2).length,
        0,
      );
      const note =
        scannedPages.length > 0
          ? `Converted ${pages.length} page${pages.length === 1 ? '' : 's'}. ${scannedPages.length} page${scannedPages.length === 1 ? ' had' : 's had'} no selectable text${embedScannedImages ? ' and were embedded as images' : ''}. Complex multi-column layouts may need light formatting adjustments in Word.`
          : `Reconstructed headings, paragraphs${tableCount > 0 ? ', and detected tabular rows' : ''} from ${pages.length} page${pages.length === 1 ? '' : 's'}. Complex visual layouts, fonts, and overlapping graphics may differ from the source PDF.`;

      setProgress({ stage: 'done', percent: 100, message: 'Conversion complete.' });
      setResult({
        blob,
        filename: `${sanitizeFilename(stripFileExtension(sourceFile.name))}.docx`,
        detailLine: `${pages.length} page${pages.length === 1 ? '' : 's'} · DOCX`,
        note,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PDF to Word conversion failed.');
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
          formatLabel="DOCX"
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
          label={isLoading ? 'Reading PDF…' : 'Drop a PDF file here to convert to Word (.docx)'}
          hint="Extracts selectable text, headings, paragraphs, and table-like rows into a real editable DOCX file locally."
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
                  {sourceFile.pageCount} page{sourceFile.pageCount === 1 ? '' : 's'} · {formatBytes(sourceFile.size)}
                </p>
              </div>
              <button
                type="button"
                disabled={isProcessing}
                onClick={handleReset}
                className="inline-flex h-8.5 items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Change PDF
              </button>
            </div>

            <label className="mt-4 flex cursor-pointer items-center gap-2 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={embedScannedImages}
                onChange={(e) => setEmbedScannedImages(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-accent-600"
              />
              <span>Embed page image fallback when a page contains no selectable text (scanned PDFs)</span>
            </label>

            <div className="mt-3 flex items-start gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
              <p>
                Generates a genuine editable <code className="font-mono">.docx</code> document from extracted text structure. Complex magazines, custom fonts, and vector diagrams may require layout adjustments in Word.
              </p>
            </div>
          </div>

          {isProcessing && progress && <ProgressBar progress={progress} />}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
            <p className="text-xs text-slate-600">Outputs a standards-compliant OOXML Word document (.docx).</p>
            <button
              type="button"
              disabled={isProcessing}
              onClick={() => void handleConvert()}
              className="inline-flex h-10.5 items-center gap-2 rounded-md bg-navy-950 px-5 text-sm font-semibold text-white hover:bg-navy-800 disabled:opacity-50"
            >
              <FileText className="h-4 w-4" aria-hidden="true" />
              <span>{isProcessing ? 'Converting…' : 'Convert to Word (.docx)'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
