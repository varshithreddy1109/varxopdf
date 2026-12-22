import { useEffect, useRef } from 'react';
import { CheckCircle2, Download, Info, RotateCcw, SlidersHorizontal } from 'lucide-react';
import { PDF_TOOLS } from '@/data/tools';
import { downloadBlob } from '@/lib/pdf/download';
import { recordActivity } from '@/lib/preferences';
import type { ProcessingResult } from '@/lib/pdf/types';
import { formatBytes } from '@/lib/utils';

interface ResultPanelProps {
  result: ProcessingResult;
  onBackToEdit?: () => void;
  onReset: () => void;
}

export function ResultPanel({ result, onBackToEdit, onReset }: ResultPanelProps) {
  const summaryLabel =
    result.outputType === 'zip'
      ? `${result.fileCount ?? 0} file${result.fileCount === 1 ? '' : 's'} in ZIP`
      : `${result.pageCount ?? 0} page${result.pageCount === 1 ? '' : 's'} · PDF`;

  const hasComparison =
    typeof result.originalSize === 'number' && result.originalSize > 0;
  const deltaBytes = hasComparison ? result.originalSize! - result.size : 0;
  const deltaPct = hasComparison
    ? ((deltaBytes / result.originalSize!) * 100).toFixed(1)
    : null;

  const recordedRef = useRef<string | null>(null);

  useEffect(() => {
    const key = `${result.size}-${result.outputType}-${result.pageCount ?? 0}-${result.fileCount ?? 0}`;
    if (recordedRef.current === key || typeof window === 'undefined') return;
    recordedRef.current = key;
    const path = window.location.pathname;
    const matched = PDF_TOOLS.find((t) => path.startsWith(t.plannedRoute.replace(/\/$/, '')));
    // Privacy: record ONLY generic metadata (tool name, size, count) — NEVER filenames
    recordActivity({
      toolId: matched?.id ?? 'unknown',
      toolName: matched?.name ?? 'PDF Tool',
      status: 'success',
      summary: `${formatBytes(result.size)} · ${summaryLabel}`,
    });
  }, [result.size, result.outputType, result.pageCount, result.fileCount, summaryLabel]);

  return (
    <div
      role="status"
      aria-live="polite"
      className="rounded-lg border border-accent-200 bg-white p-5 sm:p-6"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3">
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-accent-200 bg-accent-50 text-accent-700">
            <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 className="text-base font-bold text-navy-950">Your file is ready</h2>
            <p className="mt-0.5 truncate font-mono text-xs text-slate-700" title={result.filename}>
              {result.filename}
            </p>
            <p className="mt-1 text-xs text-slate-600 tabular-nums">
              {formatBytes(result.size)} · {summaryLabel} · Generated locally
            </p>
          </div>
        </div>
      </div>

      {hasComparison && (
        <dl className="mt-4 grid grid-cols-3 gap-3 rounded-md border border-slate-200 bg-slate-50 p-3 text-xs">
          <div>
            <dt className="text-slate-500">Original</dt>
            <dd className="mt-0.5 font-mono font-semibold text-navy-950 tabular-nums">
              {formatBytes(result.originalSize!)}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Output</dt>
            <dd className="mt-0.5 font-mono font-semibold text-navy-950 tabular-nums">
              {formatBytes(result.size)}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Actual change</dt>
            <dd
              className={`mt-0.5 font-mono font-semibold tabular-nums ${
                deltaBytes > 0 ? 'text-emerald-700' : 'text-slate-700'
              }`}
            >
              {deltaBytes > 0
                ? `−${deltaPct}%`
                : deltaBytes === 0
                  ? '0%'
                  : `+${Math.abs(Number(deltaPct)).toFixed(1)}%`}
            </dd>
          </div>
        </dl>
      )}

      {result.note && (
        <div className="mt-3 flex items-start gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
          <p className="leading-relaxed">{result.note}</p>
        </div>
      )}

      <div className="mt-5 flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={() => downloadBlob(result.blob, result.filename)}
          className="inline-flex h-10 items-center gap-2 rounded-md bg-navy-950 px-4.5 text-sm font-semibold text-white transition-colors hover:bg-navy-800"
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          <span>Download {result.outputType === 'zip' ? 'ZIP' : 'PDF'}</span>
        </button>

        {onBackToEdit && (
          <button
            type="button"
            onClick={onBackToEdit}
            className="inline-flex h-10 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 text-xs font-semibold text-navy-950 transition-colors hover:bg-slate-50"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Adjust &amp; re-export</span>
          </button>
        )}

        <button
          type="button"
          onClick={onReset}
          className="inline-flex h-10 items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-3.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 hover:text-navy-950"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Start over</span>
        </button>
      </div>
    </div>
  );
}
