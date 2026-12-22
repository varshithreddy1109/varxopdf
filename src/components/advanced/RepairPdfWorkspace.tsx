import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, RotateCcw, Wrench, XCircle } from 'lucide-react';
import { repairPdfBytes, repairPdfViaPdfJs, type RepairReport } from '@/lib/advanced';
import { bytesToPdfBlob, downloadBlob, formatOutputFilename } from '@/lib/pdf';
import type { ProcessingProgress } from '@/lib/pdf/types';
import { formatBytes } from '@/lib/utils';
import { ErrorAlert } from '@/components/workspace/ErrorAlert';
import { FileDropzone } from '@/components/workspace/FileDropzone';
import { ProgressBar } from '@/components/workspace/ProgressBar';

export function RepairPdfWorkspace() {
  const [fileInfo, setFileInfo] = useState<{ name: string; size: number } | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState<ProcessingProgress | null>(null);
  const [report, setReport] = useState<RepairReport | null>(null);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const urlRef = useRef<string | null>(null);

  const clearUrl = () => {
    if (urlRef.current) {
      URL.revokeObjectURL(urlRef.current);
      urlRef.current = null;
    }
    setDownloadUrl(null);
  };

  useEffect(() => () => clearUrl(), []);

  const handleFile = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    clearUrl();
    setError(null);
    setReport(null);
    setFileInfo({ name: file.name, size: file.size });
    setIsProcessing(true);
    setProgress({ stage: 'loading', percent: 10, message: 'Inspecting PDF bytes locally…' });

    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      let rep = await repairPdfBytes(bytes);

      // If strict/lenient pdf-lib recovery failed and it's not empty/encrypted/missing header, try PDF.js fallback
      const canTryFallback =
        !rep.success &&
        bytes.byteLength > 0 &&
        !/password|encrypted/i.test(rep.error ?? '') &&
        !/Missing PDF header/i.test(rep.error ?? '');

      if (canTryFallback) {
        setProgress({ stage: 'processing', percent: 35, message: 'Structural rebuild failed — trying PDF.js tolerant recovery…' });
        rep = await repairPdfViaPdfJs(bytes, rep, (p) => setProgress(p));
      }

      setReport(rep);
      if (rep.success && rep.bytes) {
        const blob = bytesToPdfBlob(rep.bytes);
        const url = URL.createObjectURL(blob);
        urlRef.current = url;
        setDownloadUrl(url);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unexpected error during PDF inspection.');
    } finally {
      setProgress(null);
      setIsProcessing(false);
    }
  };

  const handleDownload = () => {
    if (!report?.bytes || !fileInfo) return;
    downloadBlob(bytesToPdfBlob(report.bytes), formatOutputFilename(fileInfo.name, 'repaired', 'pdf'));
  };

  const handleReset = () => {
    clearUrl();
    setFileInfo(null);
    setReport(null);
    setProgress(null);
    setError(null);
  };

  return (
    <div className="space-y-4">
      {error && <ErrorAlert message={error} onDismiss={() => setError(null)} />}

      <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs leading-relaxed text-slate-700">
        <strong>Best-effort local recovery:</strong> Attempts header cleanup, strict/lenient <code>pdf-lib</code> cross-reference rebuilding, page-by-page extraction, and PDF.js tolerant rendering fallback. Severely truncated or overwritten files cannot always be recovered.
      </div>

      {!fileInfo ? (
        <FileDropzone
          accept="application/pdf,.pdf"
          label="Drop a damaged, truncated, or malformed PDF"
          hint="Runs local structural recovery & diagnostics · Zero uploads"
          onFiles={handleFile}
        />
      ) : (
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-navy-950">{fileInfo.name}</p>
              <p className="text-xs text-slate-500 tabular-nums">{formatBytes(fileInfo.size)}</p>
            </div>
            <button
              type="button"
              onClick={handleReset}
              disabled={isProcessing}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Test another file
            </button>
          </div>

          {progress && isProcessing && <ProgressBar progress={progress} />}

          {report && (
            <div className="space-y-4">
              <div
                className={`flex items-start gap-2.5 rounded-lg border p-3.5 text-xs ${
                  report.success
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
                    : 'border-red-200 bg-red-50 text-red-950'
                }`}
              >
                {report.success ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                ) : (
                  <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" />
                )}
                <div className="space-y-1">
                  <p className="font-semibold">
                    {report.success
                      ? `Recovery succeeded — ${report.recoveredPageCount} ${report.recoveredPageCount === 1 ? 'page' : 'pages'} rebuilt (${report.method})`
                      : `Recovery unsuccessful — ${report.error ?? 'Unable to reconstruct readable pages'}`}
                  </p>
                  {report.success && report.bytes && (
                    <p className="text-emerald-800">Output size: {formatBytes(report.bytes.byteLength)}</p>
                  )}
                </div>
              </div>

              {report.detectedIssues.length > 0 && (
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Detected Issues</h3>
                  <ul className="mt-1.5 list-disc space-y-1 pl-5 text-xs text-slate-700">
                    {report.detectedIssues.map((issue, idx) => (
                      <li key={idx}>{issue}</li>
                    ))}
                  </ul>
                </div>
              )}

              {report.actionsTaken.length > 0 && (
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Actions Taken</h3>
                  <ul className="mt-1.5 list-disc space-y-1 pl-5 text-xs text-slate-700">
                    {report.actionsTaken.map((action, idx) => (
                      <li key={idx}>{action}</li>
                    ))}
                  </ul>
                </div>
              )}

              {report.warnings.length > 0 && (
                <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                  <div className="flex items-center gap-1.5 font-semibold">
                    <AlertTriangle className="h-3.5 w-3.5" /> Warnings
                  </div>
                  <ul className="mt-1 list-disc space-y-0.5 pl-5">
                    {report.warnings.map((w, idx) => (
                      <li key={idx}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}

              {report.success && downloadUrl && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleDownload}
                    className="inline-flex items-center gap-2 rounded-md bg-navy-950 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-900"
                  >
                    <Download className="h-3.5 w-3.5" /> Download Repaired PDF
                  </button>
                  <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                    <Wrench className="h-3 w-3" /> Always inspect the recovered PDF before replacing your original file.
                  </span>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <p className="text-xs text-slate-500">
        Your files stay on your device. PDF diagnostics and recovery happen strictly inside your browser.
      </p>
    </div>
  );
}
