import { useState } from 'react';
import { Info, RotateCcw, Table2 } from 'lucide-react';
import { buildXlsxBlobFromPdf, extractPdfStructuredContent } from '@/lib/convert';
import { inspectPdfBytes, sanitizeFilename, stripFileExtension, validatePdfFile } from '@/lib/pdf';
import type { ProcessingProgress } from '@/lib/pdf/types';
import { formatBytes } from '@/lib/utils';
import { ConversionResultPanel } from '@/components/workspace/ConversionResultPanel';
import { ErrorAlert } from '@/components/workspace/ErrorAlert';
import { FileDropzone } from '@/components/workspace/FileDropzone';
import { ProgressBar } from '@/components/workspace/ProgressBar';

export function PdfToExcelWorkspace() {
  const [sourceFile, setSourceFile] = useState<{
    name: string;
    size: number;
    pageCount: number;
    bytes: Uint8Array;
  } | null>(null);
  const [sheetMode, setSheetMode] = useState<'per-page' | 'single-sheet'>('per-page');
  const [previewRows, setPreviewRows] = useState<string[][]>([]);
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
    setPreviewRows([]);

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
    setProgress({ stage: 'loading', percent: 10, message: 'Analyzing PDF rows & columns…' });

    try {
      const pages = await extractPdfStructuredContent(sourceFile.bytes, setProgress);
      const firstNonEmpty = pages.find((p) => p.rows.length > 0);
      setPreviewRows(firstNonEmpty ? firstNonEmpty.rows.slice(0, 8) : []);

      setProgress({ stage: 'packaging', percent: 88, message: 'Generating Excel workbook (.xlsx)…' });
      const { blob, sheetCount, rowCount } = await buildXlsxBlobFromPdf(pages, sheetMode);

      const emptyPages = pages.filter((p) => p.rows.length === 0).length;
      const note =
        emptyPages === pages.length
          ? 'No selectable text was found in this PDF (it may be scanned). Run OCR first or verify the source document.'
          : `Extracted ${rowCount} row${rowCount === 1 ? '' : 's'} across ${sheetCount} worksheet${sheetCount === 1 ? '' : 's'}. Numeric cells are stored as Excel numbers. Complex merged tables or scans may require manual adjustment.`;

      setProgress({ stage: 'done', percent: 100, message: 'Conversion complete.' });
      setResult({
        blob,
        filename: `${sanitizeFilename(stripFileExtension(sourceFile.name))}.xlsx`,
        detailLine: `${sheetCount} sheet${sheetCount === 1 ? '' : 's'} · ${rowCount} rows · XLSX`,
        note,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PDF to Excel conversion failed.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleReset = () => {
    setSourceFile(null);
    setPreviewRows([]);
    setError(null);
    setProgress(null);
    setResult(null);
  };

  return (
    <div className="space-y-4">
      {error && <ErrorAlert message={error} onDismiss={() => setError(null)} />}

      {result ? (
        <div className="space-y-4">
          <ConversionResultPanel
            blob={result.blob}
            filename={result.filename}
            formatLabel="XLSX"
            detailLine={result.detailLine}
            note={result.note}
            onAdjust={() => {
              setResult(null);
              setProgress(null);
            }}
            onReset={handleReset}
          />
          {previewRows.length > 0 && (
            <div className="overflow-x-auto rounded-md border border-slate-200 bg-white p-4">
              <p className="mb-2 text-xs font-semibold text-navy-950">
                Sample extracted rows (first {previewRows.length})
              </p>
              <table className="w-full border-collapse text-left text-xs">
                <tbody>
                  {previewRows.map((row, rIdx) => (
                    <tr key={rIdx} className={rIdx === 0 ? 'bg-slate-50 font-semibold' : ''}>
                      {row.map((cell, cIdx) => (
                        <td key={cIdx} className="border border-slate-200 px-2.5 py-1.5 text-slate-700">
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : !sourceFile ? (
        <FileDropzone
          accept=".pdf,application/pdf"
          disabled={isLoading}
          label={isLoading ? 'Reading PDF…' : 'Drop a PDF file here to convert to Excel (.xlsx)'}
          hint="Detects text rows and column gaps locally to generate a real multi-sheet XLSX workbook."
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
                onClick={handleReset}
                className="inline-flex h-8.5 items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Change PDF
              </button>
            </div>

            <div className="mt-4">
              <p className="mb-1.5 text-xs font-semibold text-navy-950">Worksheet layout</p>
              <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Excel worksheet mode">
                <button
                  type="button"
                  role="radio"
                  aria-checked={sheetMode === 'per-page'}
                  onClick={() => setSheetMode('per-page')}
                  className={`rounded-md border px-3 py-2 text-left text-xs ${
                    sheetMode === 'per-page'
                      ? 'border-navy-950 bg-navy-950 text-white'
                      : 'border-slate-200 bg-slate-50 text-slate-700'
                  }`}
                >
                  <span className="block font-semibold">One sheet per page</span>
                  <span className={`mt-0.5 block text-[11px] ${sheetMode === 'per-page' ? 'text-slate-300' : 'text-slate-500'}`}>
                    Page 1, Page 2, etc.
                  </span>
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={sheetMode === 'single-sheet'}
                  onClick={() => setSheetMode('single-sheet')}
                  className={`rounded-md border px-3 py-2 text-left text-xs ${
                    sheetMode === 'single-sheet'
                      ? 'border-navy-950 bg-navy-950 text-white'
                      : 'border-slate-200 bg-slate-50 text-slate-700'
                  }`}
                >
                  <span className="block font-semibold">Single combined sheet</span>
                  <span className={`mt-0.5 block text-[11px] ${sheetMode === 'single-sheet' ? 'text-slate-300' : 'text-slate-500'}`}>
                    All rows stacked together
                  </span>
                </button>
              </div>
            </div>

            <div className="mt-3 flex items-start gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
              <p>
                Column splits are inferred from horizontal text spacing. Scanned PDFs and complex nested/merged tables may require OCR or light cleanup inside Excel.
              </p>
            </div>
          </div>

          {isProcessing && progress && <ProgressBar progress={progress} />}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
            <p className="text-xs text-slate-600">Generates a real OOXML spreadsheet (.xlsx) locally.</p>
            <button
              type="button"
              disabled={isProcessing}
              onClick={() => void handleConvert()}
              className="inline-flex h-10.5 items-center gap-2 rounded-md bg-navy-950 px-5 text-sm font-semibold text-white hover:bg-navy-800 disabled:opacity-50"
            >
              <Table2 className="h-4 w-4" aria-hidden="true" />
              <span>{isProcessing ? 'Converting…' : 'Convert to Excel (.xlsx)'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
