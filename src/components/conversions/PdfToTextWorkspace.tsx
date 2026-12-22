import { useMemo, useState } from 'react';
import { Check, Copy, Download, FileText, Info, RotateCcw } from 'lucide-react';
import { extractPdfStructuredContent } from '@/lib/convert';
import { downloadBlob, inspectPdfBytes, sanitizeFilename, stripFileExtension, validatePdfFile } from '@/lib/pdf';
import type { ExtractedPageContent } from '@/lib/convert/types';
import type { ProcessingProgress } from '@/lib/pdf/types';
import { formatBytes } from '@/lib/utils';
import { ErrorAlert } from '@/components/workspace/ErrorAlert';
import { FileDropzone } from '@/components/workspace/FileDropzone';
import { ProgressBar } from '@/components/workspace/ProgressBar';

export function PdfToTextWorkspace() {
  const [sourceName, setSourceName] = useState<string | null>(null);
  const [pages, setPages] = useState<ExtractedPageContent[]>([]);
  const [includeMarkers, setIncludeMarkers] = useState(true);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState<ProcessingProgress | null>(null);

  const outputText = useMemo(() => {
    if (pages.length === 0) return '';
    return pages
      .map((p) => {
        const header = includeMarkers && pages.length > 1 ? `--- Page ${p.pageIndex + 1} ---\n` : '';
        return `${header}${p.plainText}`;
      })
      .join('\n\n');
  }, [pages, includeMarkers]);

  const charCount = outputText.length;
  const wordCount = outputText.trim() ? outputText.trim().split(/\s+/).length : 0;

  const handleFile = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    setError(null);
    setPages([]);
    setCopied(false);

    const check = validatePdfFile(file);
    if (!check.valid) {
      setError(check.error ?? 'Invalid PDF file.');
      return;
    }

    setIsProcessing(true);
    setProgress({ stage: 'loading', percent: 5, message: 'Reading PDF…' });

    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      await inspectPdfBytes(bytes, file.name);
      const extracted = await extractPdfStructuredContent(bytes, setProgress);
      setSourceName(file.name);
      setPages(extracted);
      setProgress({ stage: 'done', percent: 100, message: 'Text extracted.' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to extract text.');
      setSourceName(null);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(outputText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError('Clipboard copy was blocked by your browser.');
    }
  };

  const handleDownload = () => {
    if (!sourceName) return;
    const blob = new Blob([outputText], { type: 'text/plain;charset=utf-8' });
    downloadBlob(blob, `${sanitizeFilename(stripFileExtension(sourceName))}.txt`);
  };

  const handleReset = () => {
    setSourceName(null);
    setPages([]);
    setCopied(false);
    setError(null);
    setProgress(null);
  };

  return (
    <div className="space-y-4">
      {error && <ErrorAlert message={error} onDismiss={() => setError(null)} />}

      {!sourceName ? (
        <div className="space-y-4">
          <FileDropzone
            accept=".pdf,application/pdf"
            disabled={isProcessing}
            label={isProcessing ? 'Extracting text…' : 'Drop a PDF file here to extract plain text (.txt)'}
            hint="Extracts selectable text grouped by page and lines locally via PDF.js. Copy or download as UTF-8 TXT."
            buttonLabel={isProcessing ? 'Extracting…' : 'Select PDF file'}
            onFiles={(files) => void handleFile(files)}
          />
          {isProcessing && progress && <ProgressBar progress={progress} />}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-slate-200 bg-white px-4 py-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-navy-950" title={sourceName}>
                {sourceName}
              </p>
              <p className="text-xs text-slate-500 tabular-nums">
                {pages.length} page{pages.length === 1 ? '' : 's'} · {wordCount.toLocaleString()} words · {formatBytes(new Blob([outputText]).size)}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {pages.length > 1 && (
                <label className="mr-2 flex cursor-pointer items-center gap-1.5 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={includeMarkers}
                    onChange={(e) => setIncludeMarkers(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-accent-600"
                  />
                  Page markers
                </label>
              )}
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex h-8.5 items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Change PDF
              </button>
            </div>
          </div>

          {charCount === 0 ? (
            <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
              <p>
                No selectable text was found in this PDF. It appears to contain scanned images—try{' '}
                <a href="/ocr-pdf/" className="font-semibold underline hover:text-amber-950">
                  OCR PDF
                </a>{' '}
                to recognize text locally in your browser.
              </p>
            </div>
          ) : (
            <div className="rounded-md border border-slate-200 bg-white">
              <div className="flex items-center justify-between border-b border-slate-200 px-3.5 py-2 text-xs font-semibold text-navy-950">
                <span className="inline-flex items-center gap-1.5">
                  <FileText className="h-3.5 w-3.5 text-accent-700" aria-hidden="true" />
                  Extracted Text Preview
                </span>
                <span className="font-mono text-[10px] font-normal text-slate-500 tabular-nums">
                  {charCount.toLocaleString()} chars
                </span>
              </div>
              <textarea
                readOnly
                value={outputText}
                aria-label="Extracted plain text from PDF"
                className="min-h-[320px] w-full resize-y rounded-b-md bg-slate-50 p-3.5 font-mono text-xs leading-relaxed text-navy-950 focus:outline-none"
              />
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-slate-200 pt-4">
            <button
              type="button"
              disabled={!outputText}
              onClick={() => void handleCopy()}
              className="inline-flex h-10 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-4 text-xs font-semibold text-navy-950 hover:bg-slate-50 disabled:opacity-50"
            >
              {copied ? <Check className="h-4 w-4 text-emerald-700" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
              <span>{copied ? 'Copied' : 'Copy text'}</span>
            </button>
            <button
              type="button"
              disabled={!outputText}
              onClick={handleDownload}
              className="inline-flex h-10 items-center gap-2 rounded-md bg-navy-950 px-5 text-sm font-semibold text-white hover:bg-navy-800 disabled:opacity-50"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>Download TXT</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
