import { useMemo, useRef, useState } from 'react';
import { FileCode2, Info, Printer, RotateCcw, Upload } from 'lucide-react';
import {
  buildPrintableHtmlDocument,
  SAMPLE_HTML_TEMPLATE,
  type HtmlMargin,
  type HtmlOrientation,
  type HtmlPaperSize,
} from '@/lib/pdf/htmlSanitize';
import { ErrorAlert } from '@/components/workspace/ErrorAlert';

export function HtmlToPdfWorkspace() {
  const [htmlInput, setHtmlInput] = useState(SAMPLE_HTML_TEMPLATE);
  const [docTitle, setDocTitle] = useState('varxo-html-document');
  const [paperSize, setPaperSize] = useState<HtmlPaperSize>('a4');
  const [orientation, setOrientation] = useState<HtmlOrientation>('portrait');
  const [margin, setMargin] = useState<HtmlMargin>('normal');
  const [printBackground, setPrintBackground] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const previewFrameRef = useRef<HTMLIFrameElement>(null);

  const printableHtml = useMemo(
    () =>
      buildPrintableHtmlDocument({
        html: htmlInput,
        title: docTitle,
        paperSize,
        orientation,
        margin,
        printBackground,
      }),
    [htmlInput, docTitle, paperSize, orientation, margin, printBackground],
  );

  const handleHtmlUpload = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setStatusMessage(null);
    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.html') && !lower.endsWith('.htm') && file.type !== 'text/html') {
      setError(`“${file.name}” is not an HTML file. Select a .html or .htm file.`);
      return;
    }
    if (file.size === 0) {
      setError(`“${file.name}” is empty (0 bytes).`);
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError('HTML files larger than 10 MB are not supported in the live preview editor.');
      return;
    }
    try {
      const text = await file.text();
      setHtmlInput(text);
      setDocTitle(file.name.replace(/\.[^.]+$/, ''));
      setStatusMessage(`Loaded “${file.name}” locally.`);
    } catch {
      setError(`Could not read “${file.name}”.`);
    }
  };

  const handlePrintToPdf = () => {
    setError(null);
    if (!htmlInput.trim()) {
      setError('Enter HTML markup or upload a .html file before exporting.');
      return;
    }

    const iframe = previewFrameRef.current;
    if (iframe?.contentWindow) {
      try {
        iframe.contentWindow.focus();
        iframe.contentWindow.print();
        setStatusMessage(
          'Print dialog opened. Choose “Save as PDF” as the destination to save a crisp vector PDF.',
        );
        return;
      } catch {
        // Fallback below if sandbox blocks print in a specific browser
      }
    }

    const blobUrl = URL.createObjectURL(new Blob([printableHtml], { type: 'text/html' }));
    const printWindow = window.open(blobUrl, '_blank', 'noopener,noreferrer');
    if (!printWindow) {
      URL.revokeObjectURL(blobUrl);
      setError('Popup blocked. Allow popups or print directly from the preview frame.');
      return;
    }
    printWindow.focus();
    window.setTimeout(() => {
      try {
        printWindow.print();
      } catch {
        // User can print manually from opened tab
      }
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 10000);
    }, 300);
    setStatusMessage(
      'Print preview opened. Select “Save as PDF” as your printer destination.',
    );
  };

  const handleReset = () => {
    setHtmlInput(SAMPLE_HTML_TEMPLATE);
    setDocTitle('varxo-html-document');
    setPaperSize('a4');
    setOrientation('portrait');
    setMargin('normal');
    setPrintBackground(true);
    setError(null);
    setStatusMessage(null);
  };

  return (
    <div className="space-y-4">
      {error && <ErrorAlert message={error} onDismiss={() => setError(null)} />}

      {statusMessage && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-start gap-2 rounded-md border border-accent-200 bg-accent-50 px-3.5 py-2.5 text-xs text-navy-900"
        >
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-accent-700" aria-hidden="true" />
          <p>{statusMessage}</p>
        </div>
      )}

      {/* Controls Bar */}
      <div className="rounded-md border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-xs font-semibold text-navy-950 hover:bg-slate-50"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              Upload .html file
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".html,.htm,text/html"
              className="sr-only"
              onChange={(e) => {
                void handleHtmlUpload(e.target.files?.[0]);
                if (fileInputRef.current) fileInputRef.current.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => {
                setHtmlInput('');
                setStatusMessage(null);
              }}
              className="inline-flex h-9 items-center rounded-md border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              Clear editor
            </button>
          </div>
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Load sample
          </button>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label htmlFor="html-title" className="mb-1 block text-xs font-semibold text-navy-950">
              Document title
            </label>
            <input
              id="html-title"
              type="text"
              value={docTitle}
              onChange={(e) => setDocTitle(e.target.value)}
              className="h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-xs text-navy-950"
            />
          </div>
          <div>
            <label htmlFor="html-paper" className="mb-1 block text-xs font-semibold text-navy-950">
              Paper size
            </label>
            <select
              id="html-paper"
              value={paperSize}
              onChange={(e) => setPaperSize(e.target.value as HtmlPaperSize)}
              className="h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-xs text-navy-950"
            >
              <option value="a4">A4 (210 × 297 mm)</option>
              <option value="letter">US Letter (8.5 × 11 in)</option>
              <option value="legal">US Legal (8.5 × 14 in)</option>
            </select>
          </div>
          <div>
            <label htmlFor="html-orientation" className="mb-1 block text-xs font-semibold text-navy-950">
              Orientation
            </label>
            <select
              id="html-orientation"
              value={orientation}
              onChange={(e) => setOrientation(e.target.value as HtmlOrientation)}
              className="h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-xs text-navy-950"
            >
              <option value="portrait">Portrait</option>
              <option value="landscape">Landscape</option>
            </select>
          </div>
          <div>
            <label htmlFor="html-margin" className="mb-1 block text-xs font-semibold text-navy-950">
              Margins
            </label>
            <select
              id="html-margin"
              value={margin}
              onChange={(e) => setMargin(e.target.value as HtmlMargin)}
              className="h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-xs text-navy-950"
            >
              <option value="none">None (0 mm)</option>
              <option value="compact">Compact (10 mm)</option>
              <option value="normal">Normal (16 mm)</option>
              <option value="wide">Wide (24 mm)</option>
            </select>
          </div>
        </div>

        <label className="mt-3 flex cursor-pointer items-center gap-2 text-xs text-slate-700">
          <input
            type="checkbox"
            checked={printBackground}
            onChange={(e) => setPrintBackground(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-accent-600"
          />
          <span>Preserve background colors &amp; shading (enable “Background graphics” in print dialog if needed)</span>
        </label>
      </div>

      {/* Editor + Sandboxed Preview */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="flex flex-col rounded-md border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-200 px-3.5 py-2 text-xs font-semibold text-navy-950">
            <span className="inline-flex items-center gap-1.5">
              <FileCode2 className="h-3.5 w-3.5 text-accent-700" aria-hidden="true" />
              HTML Source
            </span>
            <span className="font-mono text-[10px] font-normal text-slate-500">
              Scripts sanitized automatically
            </span>
          </div>
          <label htmlFor="html-source-editor" className="sr-only">
            HTML markup input
          </label>
          <textarea
            id="html-source-editor"
            value={htmlInput}
            onChange={(e) => setHtmlInput(e.target.value)}
            spellCheck={false}
            placeholder="Paste HTML markup here or upload an .html file…"
            className="min-h-[340px] w-full flex-1 resize-y rounded-b-md bg-slate-50 p-3 font-mono text-xs leading-relaxed text-navy-950 focus:bg-white focus:outline-none"
          />
        </div>

        <div className="flex flex-col rounded-md border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-200 px-3.5 py-2 text-xs font-semibold text-navy-950">
            <span>Live Print Preview</span>
            <span className="font-mono text-[10px] font-normal text-slate-500 uppercase">
              {paperSize} · {orientation}
            </span>
          </div>
          <div className="flex-1 bg-slate-100 p-3">
            <iframe
              ref={previewFrameRef}
              title="Sanitized HTML to PDF preview"
              sandbox="allow-same-origin allow-modals"
              srcDoc={printableHtml}
              className="min-h-[340px] w-full rounded border border-slate-300 bg-white shadow-xs"
            />
          </div>
        </div>
      </div>

      {/* Honest Browser Limitation Notice */}
      <div className="flex items-start gap-2 rounded-md border border-slate-200 bg-white px-3.5 py-2.5 text-xs text-slate-600">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
        <p className="leading-relaxed">
          <strong className="font-semibold text-navy-950">Browser-native engine:</strong> Clicking export opens your browser’s Print dialog with your chosen <code className="rounded bg-slate-100 px-1 font-mono text-[11px]">@page</code> size and margins. Choose <strong>Save as PDF</strong> for sharp, selectable text. External images or fonts referenced by URL require network access from your browser; inline/data-URI assets work completely offline.
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
        <p className="text-xs text-slate-600">
          Your HTML is never sent to a remote conversion API.
        </p>
        <button
          type="button"
          disabled={!htmlInput.trim()}
          onClick={handlePrintToPdf}
          className="inline-flex h-10.5 items-center gap-2 rounded-md bg-navy-950 px-5 text-sm font-semibold text-white transition-colors hover:bg-navy-800 disabled:opacity-50"
        >
          <Printer className="h-4 w-4" aria-hidden="true" />
          <span>Print / Save as PDF</span>
        </button>
      </div>
    </div>
  );
}
