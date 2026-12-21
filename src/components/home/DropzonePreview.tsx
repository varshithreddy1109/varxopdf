import { useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileUp,
  Lock,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import { formatBytes, formatShortDate } from '@/lib/utils';

interface InspectedFile {
  name: string;
  size: number;
  lastModified: number;
  mimeType: string;
  isValidPdfSignature: boolean;
  pdfVersion: string | null;
}

const PLANNED_QUICK_ACTIONS = ['Merge', 'Split', 'Compress', 'Rotate', 'Protect'];

async function inspectLocalFile(file: File): Promise<InspectedFile> {
  let isValidPdfSignature = false;
  let pdfVersion: string | null = null;

  try {
    // Read only the first 12 bytes locally in browser memory — zero upload.
    const buffer = await file.slice(0, 12).arrayBuffer();
    const header = new TextDecoder('ascii').decode(new Uint8Array(buffer));
    if (header.startsWith('%PDF-')) {
      isValidPdfSignature = true;
      const match = header.match(/^%PDF-(\d\.\d)/);
      pdfVersion = match ? match[1] : null;
    }
  } catch {
    isValidPdfSignature = false;
    pdfVersion = null;
  }

  return {
    name: file.name,
    size: file.size,
    lastModified: file.lastModified,
    mimeType: file.type || 'Unknown',
    isValidPdfSignature,
    pdfVersion,
  };
}

export function DropzonePreview() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [inspected, setInspected] = useState<InspectedFile | null>(null);
  const [isInspecting, setIsInspecting] = useState(false);

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setIsInspecting(true);
    const result = await inspectLocalFile(file);
    setInspected(result);
    setIsInspecting(false);
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    const file = event.dataTransfer.files?.[0];
    void handleFile(file);
  };

  const handleReset = () => {
    setInspected(null);
    if (inputRef.current) {
      inputRef.current.value = '';
    }
  };

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded bg-navy-950 text-white">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
          <span className="text-xs font-semibold tracking-wide text-navy-950 uppercase">
            Local Dropzone Preview
          </span>
        </div>
        <span className="shrink-0 whitespace-nowrap rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] font-medium text-slate-600">
          0 bytes uploaded
        </span>
      </div>

      {!inspected ? (
        <div
          role="button"
          tabIndex={0}
          aria-label="Select or drop a PDF file to test local browser inspection"
          onClick={() => inputRef.current?.click()}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              inputRef.current?.click();
            }
          }}
          onDragOver={(event) => {
            event.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`flex min-h-[212px] cursor-pointer flex-col items-center justify-center rounded-md border-2 border-dashed px-4 py-7 text-center transition-colors ${
            isDragging
              ? 'border-accent-600 bg-accent-50'
              : 'border-slate-300 bg-slate-50 hover:border-navy-800 hover:bg-slate-50/80'
          }`}
        >
          <span
            className={`mb-3 inline-flex h-11 w-11 items-center justify-center rounded-md border transition-colors ${
              isDragging
                ? 'border-accent-200 bg-white text-accent-700'
                : 'border-slate-200 bg-white text-navy-900'
            }`}
          >
            <FileUp className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
          </span>

          <p className="text-sm font-semibold text-navy-950">
            {isInspecting
              ? 'Inspecting file header locally…'
              : isDragging
                ? 'Release to inspect locally'
                : 'Drop a PDF here to test local inspection'}
          </p>
          <p className="mt-1 max-w-xs text-xs leading-relaxed text-slate-600">
            Verifies your file header in browser memory only. Editing and conversion tools arrive in Phase 2.
          </p>

          <span className="mt-4 inline-flex items-center gap-1.5 rounded-md border border-navy-900 bg-navy-950 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-navy-800">
            Choose a local file
          </span>

          <input
            ref={inputRef}
            type="file"
            accept=".pdf,application/pdf"
            className="sr-only"
            onChange={(event) => void handleFile(event.target.files?.[0])}
          />
        </div>
      ) : (
        <div className="min-h-[212px] rounded-md border border-slate-200 bg-slate-50 p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-start gap-2.5">
              {inspected.isValidPdfSignature ? (
                <CheckCircle2
                  className="mt-0.5 h-5 w-5 shrink-0 text-accent-700"
                  aria-hidden="true"
                />
              ) : (
                <AlertCircle
                  className="mt-0.5 h-5 w-5 shrink-0 text-amber-600"
                  aria-hidden="true"
                />
              )}
              <div className="min-w-0">
                <p
                  className="truncate text-sm font-semibold text-navy-950"
                  title={inspected.name}
                >
                  {inspected.name}
                </p>
                <p className="mt-0.5 text-xs text-slate-600">
                  {inspected.isValidPdfSignature
                    ? `Valid PDF signature detected${inspected.pdfVersion ? ` (PDF ${inspected.pdfVersion})` : ''}`
                    : 'No %PDF- header detected at start of file'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleReset}
              className="inline-flex shrink-0 items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-navy-950"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              Clear
            </button>
          </div>

          <dl className="mt-4 grid grid-cols-2 gap-2 rounded-md border border-slate-200 bg-white p-3 text-xs sm:grid-cols-3">
            <div>
              <dt className="text-slate-500">File size</dt>
              <dd className="mt-0.5 font-mono font-medium text-navy-950 tabular-nums">
                {formatBytes(inspected.size)}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Modified</dt>
              <dd className="mt-0.5 font-medium text-navy-950 tabular-nums">
                {formatShortDate(inspected.lastModified)}
              </dd>
            </div>
            <div className="col-span-2 sm:col-span-1">
              <dt className="text-slate-500">Network sent</dt>
              <dd className="mt-0.5 font-mono font-semibold text-accent-700">0 B (local)</dd>
            </div>
          </dl>

          <div className="mt-3.5 border-t border-slate-200 pt-3">
            <p className="text-[11px] font-medium text-slate-600">
              Planned browser actions for Phase 2+:
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {PLANNED_QUICK_ACTIONS.map((action) => (
                <span
                  key={action}
                  className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-500"
                >
                  {action}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}

      <div className="mt-3 flex items-center gap-1.5 text-[11px] text-slate-600">
        <Lock className="h-3.5 w-3.5 shrink-0 text-navy-800" aria-hidden="true" />
        <span>
          Your files stay on your device. Only the first 12 bytes are read locally for signature preview.
        </span>
      </div>
    </div>
  );
}
