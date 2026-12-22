import { useState } from 'react';
import {
  CheckCircle2,
  Download,
  Layers,
  Loader2,
  Play,
  RefreshCw,
  RotateCcw,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  BATCH_OPERATIONS,
  buildBatchZipBytes,
  runBatchFile,
  type BatchConfig,
  type BatchItemStatus,
  type BatchOperationId,
  type BatchOutput,
} from '@/lib/batch';
import { bytesToZipBlob, downloadBlob, validatePdfFile } from '@/lib/pdf';
import { recordActivity } from '@/lib/preferences';
import { formatBytes } from '@/lib/utils';
import { ErrorAlert } from '@/components/workspace/ErrorAlert';
import { FileDropzone } from '@/components/workspace/FileDropzone';
import { ProgressBar } from '@/components/workspace/ProgressBar';

interface QueueRow {
  id: string;
  file: File;
  status: BatchItemStatus;
  error?: string;
  output?: BatchOutput;
}

export function BatchProcessorWorkspace() {
  const [operation, setOperation] = useState<BatchOperationId>('rotate');
  const [rotateAngle, setRotateAngle] = useState<90 | 180 | 270>(90);
  const [queue, setQueue] = useState<QueueRow[]>([]);
  const [isRunning, setIsRunning] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [progressMsg, setProgressMsg] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isZipping, setIsZipping] = useState(false);

  const activeMeta = BATCH_OPERATIONS.find((o) => o.id === operation)!;
  const doneRows = queue.filter((r) => r.status === 'done' && r.output);
  const failedRows = queue.filter((r) => r.status === 'failed');

  const handleAddFiles = (files: File[]) => {
    setError(null);
    const additions: QueueRow[] = [];
    for (const file of files) {
      const check = validatePdfFile(file);
      additions.push({
        id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        file,
        status: check.valid ? 'queued' : 'failed',
        error: check.valid ? undefined : check.error,
      });
    }
    setQueue((prev) => [...prev, ...additions]);
  };

  const processTargets = async (targetIds: Set<string>) => {
    if (targetIds.size === 0 || isRunning) return;
    setError(null);
    setIsRunning(true);

    const config: BatchConfig = { operation, rotateAngle };
    const orderedIds = queue.filter((r) => targetIds.has(r.id)).map((r) => r.id);
    let completed = 0;
    let succeeded = 0;

    for (let i = 0; i < orderedIds.length; i++) {
      const id = orderedIds[i];
      const row = queue.find((r) => r.id === id);
      if (!row) continue;

      setProgressPct(Math.round((i / orderedIds.length) * 100));
      setProgressMsg(`Processing file ${i + 1} of ${orderedIds.length}…`);
      setQueue((prev) =>
        prev.map((item) =>
          item.id === id ? { ...item, status: 'processing', error: undefined } : item,
        ),
      );

      try {
        // Read bytes inside loop so buffer can be GC'd after each file finishes
        const bytes = new Uint8Array(await row.file.arrayBuffer());
        const output = await runBatchFile(bytes, row.file.name, config);
        succeeded++;
        setQueue((prev) =>
          prev.map((item) =>
            item.id === id ? { ...item, status: 'done', output, error: undefined } : item,
          ),
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Processing failed.';
        setQueue((prev) =>
          prev.map((item) =>
            item.id === id ? { ...item, status: 'failed', error: msg } : item,
          ),
        );
      }
      completed++;
      setProgressPct(Math.round((completed / orderedIds.length) * 100));
    }

    setProgressMsg(`Finished: ${succeeded} succeeded, ${completed - succeeded} failed.`);
    setIsRunning(false);
    recordActivity({
      toolId: 'batch-pdf',
      toolName: `Batch: ${activeMeta.label}`,
      status: succeeded > 0 ? 'success' : 'error',
      summary: `${succeeded}/${completed} files completed`,
    });
  };

  const handleRunAll = () => {
    const ids = new Set(queue.filter((r) => r.status === 'queued').map((r) => r.id));
    void processTargets(ids);
  };

  const handleRetryFailed = () => {
    const ids = new Set(queue.filter((r) => r.status === 'failed').map((r) => r.id));
    void processTargets(ids);
  };

  const handleRetryOne = (id: string) => {
    void processTargets(new Set([id]));
  };

  const handleDownloadOne = (row: QueueRow) => {
    if (!row.output) return;
    const copy = new Uint8Array(row.output.bytes.byteLength);
    copy.set(row.output.bytes);
    downloadBlob(new Blob([copy], { type: row.output.mimeType }), row.output.filename);
  };

  const handleDownloadZip = async () => {
    const outputs = doneRows.map((r) => r.output!).filter(Boolean);
    if (outputs.length === 0) return;
    setIsZipping(true);
    setError(null);
    try {
      const zipBytes = await buildBatchZipBytes(outputs);
      downloadBlob(bytesToZipBlob(zipBytes), `varxo-batch-${operation}.zip`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to build ZIP archive.');
    } finally {
      setIsZipping(false);
    }
  };

  const handleReset = () => {
    setQueue([]);
    setProgressPct(0);
    setProgressMsg('');
    setError(null);
  };

  return (
    <div className="space-y-4">
      {error && <ErrorAlert message={error} onDismiss={() => setError(null)} />}

      <div className="rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs leading-relaxed text-navy-900">
        <strong>Safe batch processing:</strong> Runs sequentially inside your browser with memory released between files. If one PDF fails (for example, encrypted or corrupted), remaining files continue normally.
      </div>

      {/* Operation selector */}
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-xs">
            <span className="font-semibold text-navy-950">Batch operation</span>
            <select
              value={operation}
              disabled={isRunning}
              onChange={(e) => {
                setOperation(e.target.value as BatchOperationId);
                // Re-queue completed items so new operation can run cleanly
                setQueue((prev) =>
                  prev.map((r) => ({ ...r, status: 'queued', output: undefined, error: undefined })),
                );
                setProgressPct(0);
                setProgressMsg('');
              }}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs text-navy-950"
            >
              {BATCH_OPERATIONS.map((op) => (
                <option key={op.id} value={op.id}>
                  {op.label}
                </option>
              ))}
            </select>
            <span className="mt-1 block text-[11px] text-slate-500">{activeMeta.description}</span>
          </label>

          {operation === 'rotate' && (
            <label className="block text-xs">
              <span className="font-semibold text-navy-950">Rotation angle (all pages)</span>
              <select
                value={rotateAngle}
                disabled={isRunning}
                onChange={(e) => setRotateAngle(Number(e.target.value) as 90 | 180 | 270)}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs text-navy-950"
              >
                <option value={90}>90° clockwise</option>
                <option value={180}>180° upside down</option>
                <option value={270}>270° counter-clockwise</option>
              </select>
            </label>
          )}
        </div>
      </div>

      {/* Add files dropzone */}
      <FileDropzone
        accept="application/pdf,.pdf"
        multiple
        disabled={isRunning}
        label="Add PDF files to the batch queue"
        hint="Select multiple PDFs · Processed sequentially in browser memory"
        onFiles={handleAddFiles}
      />

      {/* Queue review & actions */}
      {queue.length > 0 && (
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-navy-950">
              <Layers className="h-4 w-4 text-accent-700" aria-hidden="true" />
              <span>
                Queue ({queue.length} {queue.length === 1 ? 'file' : 'files'}) · {doneRows.length} done · {failedRows.length} failed
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {queue.some((r) => r.status === 'queued') && (
                <button
                  type="button"
                  disabled={isRunning}
                  onClick={handleRunAll}
                  className="inline-flex h-8.5 items-center gap-1.5 rounded-md bg-navy-950 px-3 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-50"
                >
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  {isRunning ? 'Processing…' : 'Run batch'}
                </button>
              )}
              {failedRows.length > 0 && (
                <button
                  type="button"
                  disabled={isRunning}
                  onClick={handleRetryFailed}
                  className="inline-flex h-8.5 items-center gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-3 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Retry failed
                </button>
              )}
              {doneRows.length > 0 && (
                <button
                  type="button"
                  disabled={isZipping}
                  onClick={handleDownloadZip}
                  className="inline-flex h-8.5 items-center gap-1.5 rounded-md bg-accent-600 px-3 text-xs font-semibold text-white hover:bg-accent-700 disabled:opacity-50"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  {isZipping ? 'Zipping…' : `Download ZIP (${doneRows.length})`}
                </button>
              )}
              <button
                type="button"
                disabled={isRunning}
                onClick={handleReset}
                className="inline-flex h-8.5 items-center gap-1.5 rounded-md border border-slate-200 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> Clear
              </button>
            </div>
          </div>

          {progressMsg && (
            <ProgressBar
              progress={{
                stage: isRunning ? 'processing' : 'done',
                percent: progressPct,
                message: progressMsg,
              }}
            />
          )}

          <ul className="divide-y divide-slate-100 text-xs">
            {queue.map((row) => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    {row.status === 'done' && <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />}
                    {row.status === 'failed' && <XCircle className="h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />}
                    {row.status === 'processing' && <Loader2 className="h-4 w-4 shrink-0 animate-spin text-accent-600" aria-hidden="true" />}
                    <span className="truncate font-semibold text-navy-950">{row.file.name}</span>
                    <span className="shrink-0 text-[11px] text-slate-500 tabular-nums">
                      ({formatBytes(row.file.size)})
                    </span>
                  </div>
                  {row.output && <p className="mt-0.5 pl-6 text-[11px] text-emerald-700">{row.output.note}</p>}
                  {row.error && <p className="mt-0.5 pl-6 text-[11px] text-red-700">{row.error}</p>}
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  {row.status === 'done' && row.output && (
                    <button
                      type="button"
                      onClick={() => handleDownloadOne(row)}
                      className="inline-flex h-7 items-center gap-1 rounded border border-slate-300 px-2 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Download className="h-3 w-3" aria-hidden="true" /> Download
                    </button>
                  )}
                  {row.status === 'failed' && (
                    <button
                      type="button"
                      disabled={isRunning}
                      onClick={() => handleRetryOne(row.id)}
                      className="inline-flex h-7 items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2 text-[11px] font-medium text-amber-900 hover:bg-amber-100 disabled:opacity-50"
                    >
                      <RefreshCw className="h-3 w-3" aria-hidden="true" /> Retry
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={isRunning}
                    aria-label={`Remove ${row.file.name} from queue`}
                    onClick={() => setQueue((prev) => prev.filter((item) => item.id !== row.id))}
                    className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-400 hover:bg-slate-100 hover:text-red-600 disabled:opacity-40"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
