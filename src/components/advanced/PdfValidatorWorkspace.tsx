import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  HelpCircle,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import { validatePdfStructure, type PdfValidationReport, type ValidationStatus } from '@/lib/advanced';
import { downloadBlob, formatOutputFilename } from '@/lib/pdf';
import { formatBytes } from '@/lib/utils';
import { ErrorAlert } from '@/components/workspace/ErrorAlert';
import { FileDropzone } from '@/components/workspace/FileDropzone';

function StatusBadge({ status }: { status: ValidationStatus }) {
  if (status === 'pass') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
        <CheckCircle2 className="h-3 w-3" /> Pass
      </span>
    );
  }
  if (status === 'warning') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
        <AlertTriangle className="h-3 w-3" /> Warning
      </span>
    );
  }
  if (status === 'error') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-semibold text-red-800">
        <XCircle className="h-3 w-3" /> Error
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
      <HelpCircle className="h-3 w-3" /> Not checked
    </span>
  );
}

export function PdfValidatorWorkspace() {
  const [report, setReport] = useState<PdfValidationReport | null>(null);
  const [isChecking, setIsChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFile = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    setError(null);
    setReport(null);
    setIsChecking(true);

    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const res = await validatePdfStructure(bytes, file.name);
      setReport(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unexpected validation error.');
    } finally {
      setIsChecking(false);
    }
  };

  const downloadJson = () => {
    if (!report) return;
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json;charset=utf-8' });
    downloadBlob(blob, formatOutputFilename(report.fileName, 'validation-report', 'pdf').replace(/\.pdf$/, '.json'));
  };

  const downloadTxt = () => {
    if (!report) return;
    const lines = [
      `Varxo PDF — Structural Inspection Report`,
      `File: ${report.fileName} (${report.fileSize.toLocaleString()} bytes)`,
      `Header version: ${report.headerVersion ?? 'Unknown'}`,
      `Encrypted: ${report.isEncrypted ? 'Yes' : 'No'}`,
      `Parsed cleanly: ${report.canParse ? 'Yes' : 'No'}`,
      `Page count: ${report.pageCount ?? 'N/A'}`,
      `Summary: ${report.summary.passed} pass, ${report.summary.warnings} warnings, ${report.summary.errors} errors, ${report.summary.unavailable} not checked`,
      '',
      '--- Checks ---',
      ...report.checks.map((c) => `[${c.status.toUpperCase()}] (${c.category}) ${c.label}: ${c.detail}`),
      '',
      `Disclaimer: ${report.disclaimer}`,
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    downloadBlob(blob, formatOutputFilename(report.fileName, 'validation-report', 'pdf').replace(/\.pdf$/, '.txt'));
  };

  return (
    <div className="space-y-4">
      {error && <ErrorAlert message={error} onDismiss={() => setError(null)} />}

      {!report ? (
        <div className="space-y-3">
          <FileDropzone
            accept="application/pdf,.pdf"
            label="Drop a PDF to inspect its structure and diagnostics"
            hint="Accepts valid, encrypted, or malformed PDFs · Zero uploads"
            onFiles={handleFile}
          />
          {isChecking && <p className="text-center text-xs text-slate-500">Inspecting PDF structure locally…</p>}
        </div>
      ) : (
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-navy-950">{report.fileName}</p>
              <p className="text-xs text-slate-500 tabular-nums">
                {formatBytes(report.fileSize)} · PDF {report.headerVersion ?? 'unknown'} ·{' '}
                {report.pageCount !== null ? `${report.pageCount} ${report.pageCount === 1 ? 'page' : 'pages'}` : 'Page count unavailable'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={downloadTxt}
                className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" /> TXT Report
              </button>
              <button
                type="button"
                onClick={downloadJson}
                className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" /> JSON Report
              </button>
              <button
                type="button"
                onClick={() => setReport(null)}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Check another
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-2.5">
              <p className="text-emerald-800">Passed</p>
              <p className="mt-0.5 font-mono text-base font-bold text-emerald-950 tabular-nums">{report.summary.passed}</p>
            </div>
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5">
              <p className="text-amber-800">Warnings</p>
              <p className="mt-0.5 font-mono text-base font-bold text-amber-950 tabular-nums">{report.summary.warnings}</p>
            </div>
            <div className="rounded-lg border border-red-200 bg-red-50 p-2.5">
              <p className="text-red-800">Errors</p>
              <p className="mt-0.5 font-mono text-base font-bold text-red-950 tabular-nums">{report.summary.errors}</p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
              <p className="text-slate-600">Not checked</p>
              <p className="mt-0.5 font-mono text-base font-bold text-navy-950 tabular-nums">{report.summary.unavailable}</p>
            </div>
          </div>

          <div className="rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-[11px] leading-relaxed text-navy-900">
            <strong>Disclaimer:</strong> {report.disclaimer}
          </div>

          <div className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Diagnostic Checks</h3>
            <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
              {report.checks.map((c) => (
                <div key={c.id} className="flex flex-col gap-1 p-3 text-xs sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                  <div className="min-w-0">
                    <p className="font-semibold text-navy-950">
                      {c.label} <span className="font-normal text-slate-400">· {c.category}</span>
                    </p>
                    <p className="mt-0.5 text-slate-600">{c.detail}</p>
                  </div>
                  <div className="shrink-0">
                    <StatusBadge status={c.status} />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {report.pages.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Page Dimensions &amp; Annotations</h3>
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-[11px] uppercase text-slate-500">
                    <tr>
                      <th className="px-3 py-2">Page</th>
                      <th className="px-3 py-2">Width (pt)</th>
                      <th className="px-3 py-2">Height (pt)</th>
                      <th className="px-3 py-2">Rotation</th>
                      <th className="px-3 py-2">Annotations</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono text-[11px] text-slate-700 tabular-nums">
                    {report.pages.map((p) => (
                      <tr key={p.pageNumber}>
                        <td className="px-3 py-1.5">{p.pageNumber}</td>
                        <td className="px-3 py-1.5">{p.widthPt}</td>
                        <td className="px-3 py-1.5">{p.heightPt}</td>
                        <td className="px-3 py-1.5">{p.rotation}°</td>
                        <td className="px-3 py-1.5">{p.annotationCount}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      <p className="text-xs text-slate-500">
        Your files stay on your device. Structural inspection executes strictly inside browser memory.
      </p>
    </div>
  );
}
