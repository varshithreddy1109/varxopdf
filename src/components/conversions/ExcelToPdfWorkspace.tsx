import { useMemo, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { parseXlsxFileToSheets, sheetsToPrintableHtml, type ParsedXlsxSheet } from '@/lib/convert';
import { stripFileExtension } from '@/lib/pdf';
import { formatBytes } from '@/lib/utils';
import { ErrorAlert } from '@/components/workspace/ErrorAlert';
import { FileDropzone } from '@/components/workspace/FileDropzone';
import { PrintableHtmlPreview } from '@/components/workspace/PrintableHtmlPreview';

export function ExcelToPdfWorkspace() {
  const [sourceFile, setSourceFile] = useState<{ name: string; size: number } | null>(null);
  const [sheets, setSheets] = useState<ParsedXlsxSheet[]>([]);
  const [selectedSheet, setSelectedSheet] = useState<'all' | string>('all');
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const htmlBody = useMemo(
    () => (sheets.length > 0 ? sheetsToPrintableHtml(sheets, selectedSheet) : ''),
    [sheets, selectedSheet],
  );

  const handleFile = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    setError(null);
    setSheets([]);

    if (file.size === 0) {
      setError(`“${file.name}” is empty (0 bytes).`);
      return;
    }
    if (!file.name.toLowerCase().endsWith('.xlsx')) {
      setError(
        `“${file.name}” is not an .xlsx file. Legacy binary .xls files are not supported—save as .xlsx first.`,
      );
      return;
    }
    if (file.size > 50 * 1024 * 1024) {
      setError('Files over 50 MB exceed safe browser conversion limits.');
      return;
    }

    setIsLoading(true);
    try {
      const parsed = await parseXlsxFileToSheets(file);
      setSourceFile({ name: file.name, size: file.size });
      setSheets(parsed);
      setSelectedSheet('all');
    } catch {
      setError(`Could not parse “${file.name}”. Verify it is a valid, unencrypted .xlsx workbook.`);
    } finally {
      setIsLoading(false);
    }
  };

  const handleReset = () => {
    setSourceFile(null);
    setSheets([]);
    setSelectedSheet('all');
    setError(null);
  };

  return (
    <div className="space-y-4">
      {error && <ErrorAlert message={error} onDismiss={() => setError(null)} />}

      {!sourceFile ? (
        <FileDropzone
          accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          disabled={isLoading}
          label={isLoading ? 'Reading Excel workbook…' : 'Drop an Excel (.xlsx) file here'}
          hint="Reads multiple worksheets locally and renders clean printable tables ready to save as a vector PDF."
          buttonLabel={isLoading ? 'Loading…' : 'Select XLSX file'}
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
                {sheets.length} sheet{sheets.length === 1 ? '' : 's'} · {formatBytes(sourceFile.size)}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {sheets.length > 1 && (
                <select
                  aria-label="Select worksheet to export"
                  value={selectedSheet}
                  onChange={(e) => setSelectedSheet(e.target.value)}
                  className="h-8.5 rounded border border-slate-300 bg-white px-2.5 text-xs font-medium text-navy-950"
                >
                  <option value="all">All worksheets ({sheets.length})</option>
                  {sheets.map((s) => (
                    <option key={s.name} value={s.name}>
                      {s.name}
                    </option>
                  ))}
                </select>
              )}
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex h-8.5 items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Change XLSX
              </button>
            </div>
          </div>

          <PrintableHtmlPreview
            htmlBody={htmlBody}
            title={stripFileExtension(sourceFile.name)}
            defaultOrientation="landscape"
            limitationNote="Extracts worksheet cell values, dates, and multiple sheets locally with read-excel-file. Choose “Save as PDF” in your browser’s print dialog. Embedded Excel charts, macros, and custom cell colors are not replicated."
          />
        </div>
      )}
    </div>
  );
}
