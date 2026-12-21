import { useRef, useState } from 'react';
import { FileText, RotateCcw, Upload } from 'lucide-react';
import { textToPdfBytes } from '@/lib/convert';
import type { PaperOrientation, StandardPaper, TextPdfFont } from '@/lib/convert/types';
import { bytesToPdfBlob, sanitizeFilename } from '@/lib/pdf';
import { ConversionResultPanel } from '@/components/workspace/ConversionResultPanel';
import { ErrorAlert } from '@/components/workspace/ErrorAlert';

export function TextToPdfWorkspace() {
  const [text, setText] = useState(
    'Varxo PDF — Text to PDF\n\nPaste plain text here or upload a local .txt or .md file to generate a clean, selectable-text PDF directly in your browser.\n\n• Word-wrapped automatically\n• Zero uploads to external servers\n• Configurable font, spacing, paper size, and margins',
  );
  const [filenameBase, setFilenameBase] = useState('document');
  const [paperSize, setPaperSize] = useState<StandardPaper>('a4');
  const [orientation, setOrientation] = useState<PaperOrientation>('portrait');
  const [font, setFont] = useState<TextPdfFont>('helvetica');
  const [fontSize, setFontSize] = useState(11);
  const [marginPt, setMarginPt] = useState(48);
  const [error, setError] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [result, setResult] = useState<{ blob: Blob; filename: string; detailLine: string } | null>(
    null,
  );

  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleUpload = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    if (file.size === 0) {
      setError(`“${file.name}” is empty (0 bytes).`);
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError('Text files over 10 MB are not supported in the browser editor.');
      return;
    }
    const content = await file.text();
    setText(content);
    setFilenameBase(file.name.replace(/\.[^.]+$/, ''));
    setResult(null);
  };

  const handleConvert = async () => {
    if (!text.trim()) {
      setError('Enter plain text or upload a .txt file before converting.');
      return;
    }
    setError(null);
    setIsProcessing(true);
    try {
      const output = await textToPdfBytes(text, {
        paperSize,
        orientation,
        font,
        fontSize,
        lineHeight: 1.45,
        marginPt,
      });
      const blob = bytesToPdfBlob(output.bytes);
      setResult({
        blob,
        filename: `${sanitizeFilename(filenameBase)}.pdf`,
        detailLine: `${output.pageCount} page${output.pageCount === 1 ? '' : 's'} · ${output.lineCount} lines · PDF`,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate PDF.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleReset = () => {
    setText('');
    setFilenameBase('document');
    setError(null);
    setResult(null);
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
          note="Output uses standard embedded vector PDF fonts (selectable and searchable text)."
          onAdjust={() => setResult(null)}
          onReset={handleReset}
        />
      ) : (
        <div className="space-y-4">
          <div className="rounded-md border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-xs font-semibold text-navy-950 hover:bg-slate-50"
                >
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  Upload .txt / .md
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".txt,.md,.log,text/plain,text/markdown"
                  className="sr-only"
                  onChange={(e) => {
                    void handleUpload(e.target.files?.[0]);
                    if (fileInputRef.current) fileInputRef.current.value = '';
                  }}
                />
              </div>
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Clear
              </button>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <div>
                <label htmlFor="txt-name" className="mb-1 block text-xs font-semibold text-navy-950">File name</label>
                <input id="txt-name" type="text" value={filenameBase} onChange={(e) => setFilenameBase(e.target.value)} className="h-9 w-full rounded-md border border-slate-300 px-2.5 text-xs text-navy-950" />
              </div>
              <div>
                <label htmlFor="txt-paper" className="mb-1 block text-xs font-semibold text-navy-950">Paper</label>
                <select id="txt-paper" value={paperSize} onChange={(e) => setPaperSize(e.target.value as StandardPaper)} className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-xs text-navy-950">
                  <option value="a4">A4</option>
                  <option value="letter">Letter</option>
                  <option value="legal">Legal</option>
                </select>
              </div>
              <div>
                <label htmlFor="txt-orient" className="mb-1 block text-xs font-semibold text-navy-950">Orientation</label>
                <select id="txt-orient" value={orientation} onChange={(e) => setOrientation(e.target.value as PaperOrientation)} className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-xs text-navy-950">
                  <option value="portrait">Portrait</option>
                  <option value="landscape">Landscape</option>
                </select>
              </div>
              <div>
                <label htmlFor="txt-font" className="mb-1 block text-xs font-semibold text-navy-950">Font</label>
                <select id="txt-font" value={font} onChange={(e) => setFont(e.target.value as TextPdfFont)} className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-xs text-navy-950">
                  <option value="helvetica">Sans (Helvetica)</option>
                  <option value="times">Serif (Times)</option>
                  <option value="courier">Mono (Courier)</option>
                </select>
              </div>
              <div>
                <label htmlFor="txt-size" className="mb-1 block text-xs font-semibold text-navy-950">Size ({fontSize} pt)</label>
                <input id="txt-size" type="range" min={8} max={18} value={fontSize} onChange={(e) => setFontSize(Number(e.target.value))} className="mt-2 w-full accent-accent-600" />
              </div>
            </div>

            <div className="mt-3 max-w-xs">
              <label htmlFor="txt-margin" className="mb-0.5 block text-xs font-semibold text-navy-950">Margin ({marginPt} pt)</label>
              <input id="txt-margin" type="range" min={24} max={84} value={marginPt} onChange={(e) => setMarginPt(Number(e.target.value))} className="w-full accent-accent-600" />
            </div>
          </div>

          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            aria-label="Plain text content to convert to PDF"
            placeholder="Paste plain text here…"
            className="min-h-[280px] w-full resize-y rounded-md border border-slate-300 bg-white p-4 font-mono text-xs leading-relaxed text-navy-950 focus:border-accent-600 focus:ring-2 focus:ring-accent-600/20 focus:outline-none"
          />

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
            <p className="text-xs text-slate-600 tabular-nums">
              {text.trim() ? `${text.trim().split(/\s+/).length.toLocaleString()} words` : '0 words'} · Standard Latin-1 glyphs supported.
            </p>
            <button
              type="button"
              disabled={!text.trim() || isProcessing}
              onClick={() => void handleConvert()}
              className="inline-flex h-10.5 items-center gap-2 rounded-md bg-navy-950 px-5 text-sm font-semibold text-white hover:bg-navy-800 disabled:opacity-50"
            >
              <FileText className="h-4 w-4" aria-hidden="true" />
              <span>{isProcessing ? 'Generating…' : 'Convert to PDF'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
