import type { ProcessingProgress } from '@/lib/pdf/types';

interface ProgressBarProps {
  progress: ProcessingProgress;
}

export function ProgressBar({ progress }: ProgressBarProps) {
  const clamped = Math.max(0, Math.min(100, Math.round(progress.percent)));
  return (
    <div
      className="rounded-md border border-slate-200 bg-white p-4"
      role="status"
      aria-live="polite"
    >
      <div className="mb-2 flex items-center justify-between gap-2 text-xs">
        <span className="font-medium text-navy-950">{progress.message}</span>
        <span className="font-mono font-semibold text-accent-700 tabular-nums">
          {clamped}%
        </span>
      </div>
      <div
        className="h-2 w-full overflow-hidden rounded-full bg-slate-100"
        role="progressbar"
        aria-valuenow={clamped}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={progress.message}
      >
        <div
          className="h-full rounded-full bg-accent-600 transition-all duration-150"
          style={{ width: `${clamped}%` }}
        />
      </div>
    </div>
  );
}
