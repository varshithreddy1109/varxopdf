import { useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  FileUp,
  Lock,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import { saveHandoffFile } from '@/lib/pdf/handoff';
import { formatBytes } from '@/lib/utils';

interface InspectedFile {
  file: File;
  name: string;
  size: number;
  mimeType: string;
  isValidPdfSignature: boolean;
  pdfVersion: string | null;
}

const QUICK_ROUTES = [
  { label: 'Compress PDF', href: '/compress-pdf/' },
  { label: 'Merge PDF', href: '/merge-pdf/' },
  { label: 'Split PDF', href: '/split-pdf/' },
  { label: 'Sign PDF', href: '/sign-pdf/' },
] as const;

async function inspectLocalFile(file: File): Promise<InspectedFile> {
  let isValidPdfSignature = false;
  let pdfVersion: string | null = null;

  try {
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
    file,
    name: file.name,
    size: file.size,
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
  const [routingError, setRoutingError] = useState<string | null>(null);
  const [routingHref, setRoutingHref] = useState<string | null>(null);

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setRoutingError(null);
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

  const handleQuickAction = async (href: string) => {
    if (!inspected || !inspected.isValidPdfSignature) return;
    setRoutingError(null);
    setRoutingHref(href);
    const ok = await saveHandoffFile(inspected.file);
    if (!ok) {
      setRoutingHref(null);
      setRoutingError('Your browser blocked temporary local file handoff. Open the tool directly and select your file there.');
      return;
    }
    window.location.href = href;
  };

  const handleReset = () => {
    setInspected(null);
    setRoutingError(null);
    setRoutingHref(null);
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
            Quick Start
          </span>
        </div>
        <span className="shrink-0 whitespace-nowrap rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] font-medium text-slate-600">
          Processed locally
        </span>
      </div>

      {!inspected ? (
        <div
          role="button"
          tabIndex={0}
          aria-label="Drop or select a PDF file to choose a tool"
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
              ? 'Checking file locally…'
              : isDragging
                ? 'Release to open options'
                : 'Drop a PDF to get started'}
          </p>
          <p className="mt-1 max-w-xs text-xs leading-relaxed text-slate-600">
            Select a PDF to jump straight into Compress, Merge, Split, or Sign—with your file ready inside your browser.
          </p>

          <span className="mt-4 inline-flex items-center gap-1.5 rounded-md border border-navy-900 bg-navy-950 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-navy-800">
            Choose a PDF
          </span>

          <input
            ref={inputRef}
            type="file"
            accept=".pdf,application/pdf"
            aria-label="Choose a local PDF file"
            className="sr-only"
            onChange={(event) => void handleFile(event.target.files?.[0])}
          />
        </div>
      ) : (
        <div className="min-h-[212px] rounded-md border border-slate-200 bg-slate-50 p-4" role="status" aria-live="polite">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-start gap-2.5">
              {inspected.isValidPdfSignature ? (
                <CheckCircle2
                  className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600"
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
                <p className="mt-0.5 text-xs text-slate-600 tabular-nums">
                  {inspected.isValidPdfSignature
                    ? `${formatBytes(inspected.size)}${inspected.pdfVersion ? ` · PDF ${inspected.pdfVersion}` : ''} · Ready locally`
                    : 'Not a valid PDF file (missing %PDF- header).'}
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

          {routingError && (
            <p role="alert" className="mt-3 rounded border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs text-red-800">
              {routingError}
            </p>
          )}

          {inspected.isValidPdfSignature ? (
            <div className="mt-4 border-t border-slate-200 pt-3">
              <p className="text-xs font-semibold text-navy-950">
                Open this file in:
              </p>
              <div className="mt-2.5 grid grid-cols-2 gap-2">
                {QUICK_ROUTES.map((action) => (
                  <button
                    key={action.href}
                    type="button"
                    disabled={routingHref !== null}
                    onClick={() => void handleQuickAction(action.href)}
                    className="inline-flex items-center justify-between gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-navy-950 transition-colors hover:border-accent-500 hover:bg-accent-50 hover:text-accent-700 disabled:opacity-60"
                  >
                    <span>{routingHref === action.href ? 'Opening…' : action.label}</span>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="mt-4 border-t border-slate-200 pt-3 text-xs text-slate-600">
              Choose a standard PDF file to route it directly into a tool, or browse{' '}
              <a href="#tools" className="font-semibold text-accent-700 hover:underline">
                all 40 tools
              </a>{' '}
              for image, Office, and text conversion options.
            </div>
          )}
        </div>
      )}

      <div className="mt-3 flex items-center gap-1.5 text-[11px] text-slate-600">
        <Lock className="h-3.5 w-3.5 shrink-0 text-navy-800" aria-hidden="true" />
        <span>
          Files stay on your device. Handed off temporarily in your browser—never uploaded or saved to storage.
        </span>
      </div>
    </div>
  );
}
