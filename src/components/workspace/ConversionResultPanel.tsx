import { useEffect, useRef } from 'react';
import { CheckCircle2, Download, Info, RotateCcw, SlidersHorizontal } from 'lucide-react';
import { PDF_TOOLS } from '@/data/tools';
import { downloadBlob } from '@/lib/pdf/download';
import { recordActivity } from '@/lib/preferences';
import { formatBytes } from '@/lib/utils';

interface ConversionResultPanelProps {
  blob: Blob;
  filename: string;
  formatLabel: string;
  detailLine: string;
  note?: string;
  onAdjust?: () => void;
  onReset: () => void;
}

export function ConversionResultPanel({
  blob,
  filename,
  formatLabel,
  detailLine,
  note,
  onAdjust,
  onReset,
}: ConversionResultPanelProps) {
  const recordedRef = useRef<string | null>(null);

  useEffect(() => {
    const key = `${blob.size}-${formatLabel}-${detailLine}`;
    if (recordedRef.current === key || typeof window === 'undefined') return;
    recordedRef.current = key;
    const path = window.location.pathname;
    const matched = PDF_TOOLS.find((t) => path.startsWith(t.plannedRoute.replace(/\/$/, '')));
    // Privacy: NEVER store filenames or document content
    recordActivity({
      toolId: matched?.id ?? 'convert',
      toolName: matched?.name ?? 'Convert Tool',
      status: 'success',
      summary: `${formatLabel} · ${formatBytes(blob.size)}`,
    });
  }, [blob.size, formatLabel, detailLine]);

  return (
    <div
      role="status"
      aria-live="polite"
      className="rounded-lg border border-accent-200 bg-white p-5 sm:p-6"
    >
      <div className="flex items-start gap-3">
        <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-accent-200 bg-accent-50 text-accent-700">
          <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h2 className="text-base font-bold text-navy-950">Conversion complete</h2>
          <p className="mt-0.5 truncate font-mono text-xs text-slate-700" title={filename}>
            {filename}
          </p>
          <p className="mt-1 text-xs text-slate-600 tabular-nums">
            {formatBytes(blob.size)} · {detailLine} · Generated locally
          </p>
        </div>
      </div>

      {note && (
        <div className="mt-3.5 flex items-start gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
          <p className="leading-relaxed">{note}</p>
        </div>
      )}

      <div className="mt-5 flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={() => downloadBlob(blob, filename)}
          className="inline-flex h-10 items-center gap-2 rounded-md bg-navy-950 px-4.5 text-sm font-semibold text-white transition-colors hover:bg-navy-800"
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          <span>Download {formatLabel}</span>
        </button>

        {onAdjust && (
          <button
            type="button"
            onClick={onAdjust}
            className="inline-flex h-10 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 text-xs font-semibold text-navy-950 transition-colors hover:bg-slate-50"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Change options</span>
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
