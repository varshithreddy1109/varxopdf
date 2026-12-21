import { useMemo, useState } from 'react';
import { Check, Copy, Download, FileCode2, RotateCcw } from 'lucide-react';
import { buildHtmlFromPdfContent, extractPdfStructuredContent } from '@/lib/convert';
import type { ExtractedPageContent } from '@/lib/convert/types';
import { downloadBlob, inspectPdfBytes, sanitizeFilename, stripFileExtension, validatePdfFile } from '@/lib/pdf';
import type { ProcessingProgress } from '@/lib/pdf/types';
import { formatBytes } from '@/lib/utils';
import { ErrorAlert } from '@/components/workspace/ErrorAlert';
import { FileDropzone } from '@/components/workspace/FileDropzone';
import { ProgressBar } from '@/components/workspace/ProgressBar';

export function PdfToHtmlWorkspace() {
  const [sourceName, setSourceName] = useState<string | null>(null);
  const [pages, setPages] = useState<ExtractedPageContent[]>([]);
  const [includeStyles, setIncludeStyles] = useState(true);
  const [viewMode, setViewMode] = useState<'preview' | 'source'>('preview');
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState<ProcessingProgress | null>(null);

  const htmlOutput = useMemo(() => {
    if (!sourceName || pages.length === 0) return '';
    return buildHtmlFromPdfContent(pages, stripFileExtension(sourceName), includeStyles);
  }, [sourceName, pages, includeStyles]);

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
      setProgress({ stage: 'done', percent: 100, message: 'HTML generated.' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PDF to HTML conversion failed.');
      setSourceName(null);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(htmlOutput);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError('Clipboard copy was blocked by your browser.');
    }
  };

  const handleDownload = () => {
    if (!sourceName) return;
    const blob = new Blob([htmlOutput], { type: 'text/html;charset=utf-8' });
    downloadBlob(blob, `${sanitizeFilename(stripFileExtension(sourceName))}.html`);
  };

  const handleReset = () => {
    setSourceName(null);
    setPages([]);
    setError(null);
    setProgress(null);
    setCopied(false);
  };

  return (
    <div className="space-y-4">
      {error && <ErrorAlert message={error} onDismiss={() => setError(null)} />}

      {!sourceName ? (
        <div className="space-y-4">
          <FileDropzone
            accept=".pdf,application/pdf"
            disabled={isProcessing}
            label={isProcessing ? 'Converting to HTML…' : 'Drop a PDF file here to convert to HTML'}
            hint="Reconstructs semantic, escaped HTML sections, headings, paragraphs, and tables locally with zero script execution."
            buttonLabel={isProcessing ? 'Converting…' : 'Select PDF file'}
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
                {pages.length} page section{pages.length === 1 ? '' : 's'} · {formatBytes(new Blob([htmlOutput]).size)} HTML
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex cursor-pointer items-center gap-1.5 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={includeStyles}
                  onChange={(e) => setIncludeStyles(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-slate-300 text-accent-600"
                />
                Include clean CSS
              </label>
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

          <div className="rounded-md border border-slate-200 bg-white">
            <div className="flex items-center justify-between border-b border-slate-200 px-3.5 py-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-navy-950">
                <FileCode2 className="h-3.5 w-3.5 text-accent-700" aria-hidden="true" />
                Output
              </span>
              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={() => setViewMode('preview')}
                  className={`rounded px-2.5 py-1 text-[11px] font-semibold ${
                    viewMode === 'preview' ? 'bg-navy-950 text-white' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  Preview
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('source')}
                  className={`rounded px-2.5 py-1 text-[11px] font-semibold ${
                    viewMode === 'source' ? 'bg-navy-950 text-white' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  HTML Source
                </button>
              </div>
            </div>

            {viewMode === 'preview' ? (
              <div className="bg-slate-100 p-3">
                <iframe
                  title="Sanitized converted HTML preview"
                  sandbox=""
                  srcDoc={htmlOutput}
                  className="min-h-[340px] w-full rounded border border-slate-300 bg-white"
                />
              </div>
            ) : (
              <textarea
                readOnly
                value={htmlOutput}
                aria-label="Generated HTML source code"
                className="min-h-[340px] w-full resize-y rounded-b-md bg-slate-50 p-3.5 font-mono text-xs leading-relaxed text-navy-950 focus:outline-none"
              />
            )}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex h-10 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-4 text-xs font-semibold text-navy-950 hover:bg-slate-50"
            >
              {copied ? <Check className="h-4 w-4 text-emerald-700" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
              <span>{copied ? 'Copied' : 'Copy HTML'}</span>
            </button>
            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex h-10 items-center gap-2 rounded-md bg-navy-950 px-5 text-sm font-semibold text-white hover:bg-navy-800"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>Download HTML</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
