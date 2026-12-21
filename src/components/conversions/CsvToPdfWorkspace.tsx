import { useMemo, useRef, useState } from 'react';
import { RotateCcw, Table2, Upload } from 'lucide-react';
import { csvRowsToPdfBytes, detectCsvDelimiter, parseCsv, type CsvDelimiter } from '@/lib/convert';
import type { PaperOrientation, StandardPaper } from '@/lib/convert/types';
import { bytesToPdfBlob, sanitizeFilename } from '@/lib/pdf';
import { ConversionResultPanel } from '@/components/workspace/ConversionResultPanel';
import { ErrorAlert } from '@/components/workspace/ErrorAlert';

const SAMPLE_CSV = `Item,Category,Quantity,Unit Price,Total
Laptop Stand,Hardware,2,45.00,90.00
USB-C Hub,Accessories,4,28.50,114.00
Wireless Keyboard,Hardware,1,79.00,79.00
Monitor Cable,Accessories,6,12.00,72.00`;

export function CsvToPdfWorkspace() {
  const [rawCsv, setRawCsv] = useState(SAMPLE_CSV);
  const [filenameBase, setFilenameBase] = useState('table-export');
  const [delimiterMode, setDelimiterMode] = useState<'auto' | CsvDelimiter>('auto');
  const [paperSize, setPaperSize] = useState<StandardPaper>('a4');
  const [orientation, setOrientation] = useState<PaperOrientation>('landscape');
  const [fontSize, setFontSize] = useState(9);
  const [hasHeader, setHasHeader] = useState(true);
  const [striped, setStriped] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [result, setResult] = useState<{ blob: Blob; filename: string; detailLine: string } | null>(
    null,
  );

  const fileInputRef = useRef<HTMLInputElement>(null);

  const effectiveDelimiter: CsvDelimiter = useMemo(
    () => (delimiterMode === 'auto' ? detectCsvDelimiter(rawCsv) : delimiterMode),
    [rawCsv, delimiterMode],
  );

  const rows = useMemo(() => (rawCsv.trim() ? parseCsv(rawCsv, effectiveDelimiter) : []), [rawCsv, effectiveDelimiter]);
  const colCount = useMemo(() => (rows.length > 0 ? Math.max(...rows.map((r) => r.length)) : 0), [rows]);

  const handleUpload = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    if (file.size === 0) {
      setError(`“${file.name}” is empty (0 bytes).`);
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setError('CSV files over 15 MB exceed safe browser table rendering limits.');
      return;
    }
    const text = await file.text();
    setRawCsv(text);
    setFilenameBase(file.name.replace(/\.[^.]+$/, ''));
    setResult(null);
  };

  const handleConvert = async () => {
    if (rows.length === 0) {
      setError('Enter CSV data or upload a .csv file first.');
      return;
    }
    setError(null);
    setIsProcessing(true);
    try {
      const output = await csvRowsToPdfBytes(rows, {
        paperSize,
        orientation,
        marginPt: 32,
        fontSize,
        hasHeader,
        striped,
      });
      const blob = bytesToPdfBlob(output.bytes);
      setResult({
        blob,
        filename: `${sanitizeFilename(filenameBase)}.pdf`,
        detailLine: `${output.pageCount} page${output.pageCount === 1 ? '' : 's'} · ${rows.length} rows · ${colCount} cols`,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'CSV to PDF conversion failed.');
    } finally {
      setIsProcessing(false);
    }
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
          note="Table headers repeat cleanly at the top of each page. Wide text values are truncated to fit column widths."
          onAdjust={() => setResult(null)}
          onReset={() => {
            setRawCsv(SAMPLE_CSV);
            setFilenameBase('table-export');
            setResult(null);
            setError(null);
          }}
        />
      ) : (
        <div className="space-y-4">
          <div className="rounded-md border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-xs font-semibold text-navy-950 hover:bg-slate-50"
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                Upload .csv / .tsv
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.tsv,text/csv,text/tab-separated-values"
                className="sr-only"
                onChange={(e) => {
                  void handleUpload(e.target.files?.[0]);
                  if (fileInputRef.current) fileInputRef.current.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => setRawCsv('')}
                className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Clear
              </button>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <div>
                <label htmlFor="csv-name" className="mb-1 block text-xs font-semibold text-navy-950">File name</label>
                <input id="csv-name" type="text" value={filenameBase} onChange={(e) => setFilenameBase(e.target.value)} className="h-9 w-full rounded-md border border-slate-300 px-2.5 text-xs text-navy-950" />
              </div>
              <div>
                <label htmlFor="csv-delim" className="mb-1 block text-xs font-semibold text-navy-950">Delimiter</label>
                <select id="csv-delim" value={delimiterMode} onChange={(e) => setDelimiterMode(e.target.value as 'auto' | CsvDelimiter)} className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-xs text-navy-950">
                  <option value="auto">Auto-detect ({effectiveDelimiter === '\t' ? 'Tab' : effectiveDelimiter})</option>
                  <option value=",">Comma (,)</option>
                  <option value=";">Semicolon (;)</option>
                  <option value={'\t'}>Tab</option>
                </select>
              </div>
              <div>
                <label htmlFor="csv-paper" className="mb-1 block text-xs font-semibold text-navy-950">Paper</label>
                <select id="csv-paper" value={paperSize} onChange={(e) => setPaperSize(e.target.value as StandardPaper)} className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-xs text-navy-950">
                  <option value="a4">A4</option>
                  <option value="letter">Letter</option>
                  <option value="legal">Legal</option>
                </select>
              </div>
              <div>
                <label htmlFor="csv-orient" className="mb-1 block text-xs font-semibold text-navy-950">Orientation</label>
                <select id="csv-orient" value={orientation} onChange={(e) => setOrientation(e.target.value as PaperOrientation)} className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-xs text-navy-950">
                  <option value="landscape">Landscape</option>
                  <option value="portrait">Portrait</option>
                </select>
              </div>
              <div>
                <label htmlFor="csv-font" className="mb-1 block text-xs font-semibold text-navy-950">Font ({fontSize} pt)</label>
                <input id="csv-font" type="range" min={6} max={12} value={fontSize} onChange={(e) => setFontSize(Number(e.target.value))} className="mt-2 w-full accent-accent-600" />
              </div>
            </div>

            <div className="mt-3 flex flex-wrap gap-5 text-xs text-slate-700">
              <label className="flex cursor-pointer items-center gap-1.5">
                <input type="checkbox" checked={hasHeader} onChange={(e) => setHasHeader(e.target.checked)} className="h-4 w-4 rounded border-slate-300 text-accent-600" />
                First row is header (repeats across pages)
              </label>
              <label className="flex cursor-pointer items-center gap-1.5">
                <input type="checkbox" checked={striped} onChange={(e) => setStriped(e.target.checked)} className="h-4 w-4 rounded border-slate-300 text-accent-600" />
                Alternating row shading
              </label>
            </div>
          </div>

          <textarea
            value={rawCsv}
            onChange={(e) => setRawCsv(e.target.value)}
            aria-label="CSV input data"
            placeholder="Paste CSV rows here…"
            className="min-h-[160px] w-full resize-y rounded-md border border-slate-300 bg-white p-3.5 font-mono text-xs text-navy-950 focus:border-accent-600 focus:ring-2 focus:ring-accent-600/20 focus:outline-none"
          />

          {rows.length > 0 && (
            <div className="overflow-x-auto rounded-md border border-slate-200 bg-white p-4">
              <p className="mb-2 text-xs font-semibold text-navy-950 tabular-nums">
                Table preview (showing {Math.min(rows.length, 6)} of {rows.length} rows · {colCount} columns)
              </p>
              <table className="w-full border-collapse text-left text-xs">
                <tbody>
                  {rows.slice(0, 6).map((r, rIdx) => (
                    <tr key={rIdx} className={hasHeader && rIdx === 0 ? 'bg-navy-950 font-semibold text-white' : striped && rIdx % 2 === 1 ? 'bg-slate-50' : ''}>
                      {Array.from({ length: colCount }, (_, cIdx) => (
                        <td key={cIdx} className="border border-slate-200 px-2.5 py-1.5">
                          {r[cIdx] ?? ''}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
            <p className="text-xs text-slate-600 tabular-nums">
              {rows.length} data row{rows.length === 1 ? '' : 's'} detected locally.
            </p>
            <button
              type="button"
              disabled={rows.length === 0 || isProcessing}
              onClick={() => void handleConvert()}
              className="inline-flex h-10.5 items-center gap-2 rounded-md bg-navy-950 px-5 text-sm font-semibold text-white hover:bg-navy-800 disabled:opacity-50"
            >
              <Table2 className="h-4 w-4" aria-hidden="true" />
              <span>{isProcessing ? 'Generating PDF…' : 'Convert CSV to PDF'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
