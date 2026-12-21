import { useMemo, useRef, useState } from 'react';
import { Info, Printer } from 'lucide-react';
import {
  buildPrintableHtmlDocument,
  type HtmlMargin,
  type HtmlOrientation,
  type HtmlPaperSize,
} from '@/lib/pdf/htmlSanitize';

interface PrintableHtmlPreviewProps {
  htmlBody: string;
  title: string;
  defaultOrientation?: HtmlOrientation;
  limitationNote: string;
}

export function PrintableHtmlPreview({
  htmlBody,
  title,
  defaultOrientation = 'portrait',
  limitationNote,
}: PrintableHtmlPreviewProps) {
  const [paperSize, setPaperSize] = useState<HtmlPaperSize>('a4');
  const [orientation, setOrientation] = useState<HtmlOrientation>(defaultOrientation);
  const [margin, setMargin] = useState<HtmlMargin>('normal');
  const [printBackground, setPrintBackground] = useState(true);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);

  const printableDoc = useMemo(
    () =>
      buildPrintableHtmlDocument({
        html: htmlBody,
        title,
        paperSize,
        orientation,
        margin,
        printBackground,
      }),
    [htmlBody, title, paperSize, orientation, margin, printBackground],
  );

  const handlePrint = () => {
    const iframe = iframeRef.current;
    if (iframe?.contentWindow) {
      try {
        iframe.contentWindow.focus();
        iframe.contentWindow.print();
        setStatusMessage('Print dialog opened. Choose “Save as PDF” to export a crisp vector PDF.');
        return;
      } catch {
        // Fallback below
      }
    }
    const blobUrl = URL.createObjectURL(new Blob([printableDoc], { type: 'text/html' }));
    const win = window.open(blobUrl, '_blank', 'noopener,noreferrer');
    if (win) {
      win.focus();
      window.setTimeout(() => {
        try {
          win.print();
        } catch {
          // User can trigger print manually
        }
        window.setTimeout(() => URL.revokeObjectURL(blobUrl), 10000);
      }, 300);
      setStatusMessage('Print preview opened. Choose “Save as PDF” as your destination.');
    } else {
      URL.revokeObjectURL(blobUrl);
      setStatusMessage('Popup blocked. Use Ctrl+P inside the preview area or allow popups.');
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-md border border-slate-200 bg-white p-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label htmlFor="print-paper" className="mb-1 block text-xs font-semibold text-navy-950">
              Paper size
            </label>
            <select
              id="print-paper"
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
            <label htmlFor="print-orient" className="mb-1 block text-xs font-semibold text-navy-950">
              Orientation
            </label>
            <select
              id="print-orient"
              value={orientation}
              onChange={(e) => setOrientation(e.target.value as HtmlOrientation)}
              className="h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-xs text-navy-950"
            >
              <option value="portrait">Portrait</option>
              <option value="landscape">Landscape</option>
            </select>
          </div>
          <div>
            <label htmlFor="print-margin" className="mb-1 block text-xs font-semibold text-navy-950">
              Margins
            </label>
            <select
              id="print-margin"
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
          <span>Preserve table headers &amp; background shading</span>
        </label>
      </div>

      {statusMessage && (
        <div role="status" aria-live="polite" className="rounded-md border border-accent-200 bg-accent-50 px-3.5 py-2 text-xs text-navy-900">
          {statusMessage}
        </div>
      )}

      <div className="rounded-md border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 px-3.5 py-2 text-xs font-semibold text-navy-950">
          <span>Document Print Preview</span>
          <span className="font-mono text-[10px] font-normal text-slate-500 uppercase">
            {paperSize} · {orientation}
          </span>
        </div>
        <div className="bg-slate-100 p-3">
          <iframe
            ref={iframeRef}
            title={`${title} printable preview`}
            sandbox="allow-same-origin allow-modals"
            srcDoc={printableDoc}
            className="min-h-[380px] w-full rounded border border-slate-300 bg-white shadow-xs"
          />
        </div>
      </div>

      <div className="flex items-start gap-2 rounded-md border border-slate-200 bg-white px-3.5 py-2.5 text-xs text-slate-600">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
        <p className="leading-relaxed">{limitationNote}</p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
        <p className="text-xs text-slate-600">Uses your browser’s local print engine for sharp vector PDF text.</p>
        <button
          type="button"
          onClick={handlePrint}
          className="inline-flex h-10.5 items-center gap-2 rounded-md bg-navy-950 px-5 text-sm font-semibold text-white hover:bg-navy-800"
        >
          <Printer className="h-4 w-4" aria-hidden="true" />
          <span>Save / Print as PDF</span>
        </button>
      </div>
    </div>
  );
}
