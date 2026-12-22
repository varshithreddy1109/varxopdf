import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Layers, RotateCcw } from 'lucide-react';
import {
  countPageAnnotations,
  flattenPdfByRasterizing,
  flattenPdfFormsBytes,
  type FlattenAnnotationsMode,
  type FlattenResult,
} from '@/lib/advanced';
import { inspectPdfFormFields } from '@/lib/edit';
import { bytesToPdfBlob, formatOutputFilename, revokeObjectUrls, validatePdfFile } from '@/lib/pdf';
import type { ProcessingProgress, ProcessingResult } from '@/lib/pdf/types';
import { formatBytes } from '@/lib/utils';
import { ErrorAlert } from '@/components/workspace/ErrorAlert';
import { FileDropzone } from '@/components/workspace/FileDropzone';
import { ProgressBar } from '@/components/workspace/ProgressBar';
import { ResultPanel } from '@/components/workspace/ResultPanel';

export function FlattenPdfWorkspace() {
  const [sourceFile, setSourceFile] = useState<{
    name: string;
    size: number;
    pageCount: number;
    bytes: Uint8Array;
    fieldsCount: number;
    supportedCount: number;
    unsupportedCount: number;
    annotationsCount: number;
    hasXfa: boolean;
  } | null>(null);
  const [flattenForms, setFlattenForms] = useState(true);
  const [annotationsMode, setAnnotationsMode] = useState<FlattenAnnotationsMode>('keep');
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState<ProcessingProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ProcessingResult | null>(null);
  const [stats, setStats] = useState<FlattenResult | null>(null);

  const urlsRef = useRef<string[]>([]);

  useEffect(() => () => revokeObjectUrls(urlsRef.current), []);

  const handleFile = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    setError(null);
    setResult(null);
    setStats(null);

    const check = validatePdfFile(file);
    if (!check.valid) {
      setError(check.error ?? 'Invalid PDF file.');
      return;
    }

    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const info = await inspectPdfFormFields(bytes);
      const { PDFDocument } = await import('pdf-lib');
      const doc = await PDFDocument.load(bytes, { ignoreEncryption: false });
      const annots = await countPageAnnotations(doc);

      setSourceFile({
        name: file.name,
        size: file.size,
        pageCount: info.pageCount,
        bytes,
        fieldsCount: info.fields.length,
        supportedCount: info.supportedCount,
        unsupportedCount: info.unsupportedCount,
        annotationsCount: annots,
        hasXfa: info.hasXfa,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not inspect PDF.');
      setSourceFile(null);
    }
  };

  const handleFlatten = async () => {
    if (!sourceFile) return;
    setError(null);
    setIsProcessing(true);

    try {
      const out =
        annotationsMode === 'rasterize'
          ? await flattenPdfByRasterizing(sourceFile.bytes, { scale: 1.75, quality: 0.88 }, (p) => setProgress(p))
          : await flattenPdfFormsBytes(sourceFile.bytes, { flattenForms, annotationsMode });

      const blob = bytesToPdfBlob(out.bytes);
      setStats(out);
      setResult({
        blob,
        filename: formatOutputFilename(sourceFile.name, 'flattened', 'pdf'),
        mimeType: 'application/pdf',
        size: blob.size,
        outputType: 'pdf',
        pageCount: out.pageCount,
        note: out.rasterized
          ? 'Raster-flattened pages with visible form values & annotations baked into images.'
          : `Vector-flattened AcroForm fields (${out.fieldsBefore} → ${out.fieldsAfter} remaining).`,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Flattening failed.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleReset = () => {
    revokeObjectUrls(urlsRef.current);
    urlsRef.current = [];
    setSourceFile(null);
    setResult(null);
    setStats(null);
    setProgress(null);
    setError(null);
  };

  return (
    <div className="space-y-4">
      {error && <ErrorAlert message={error} onDismiss={() => setError(null)} />}

      {result && stats ? (
        <div className="space-y-3">
          <ResultPanel result={result} onBackToEdit={() => setResult(null)} onReset={handleReset} />
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-950">
            <div className="flex items-center gap-1.5 font-semibold">
              <CheckCircle2 className="h-4 w-4 text-emerald-700" />
              Post-Flatten Verification
            </div>
            {!stats.rasterized && (
              <p className="mt-1 tabular-nums">
                Interactive form fields: <strong>{stats.fieldsBefore} → {stats.fieldsAfter}</strong> · Annotations: <strong>{stats.annotationsBefore} → {stats.annotationsAfter}</strong>
              </p>
            )}
            <ul className="mt-1.5 list-disc space-y-0.5 pl-5">
              {stats.notes.map((n, i) => (
                <li key={i}>{n}</li>
              ))}
            </ul>
          </div>
        </div>
      ) : !sourceFile ? (
        <FileDropzone
          accept="application/pdf,.pdf"
          label="Drop a PDF form or annotated document to flatten"
          hint="Preserves vector form values or optionally rasterizes annotations"
          onFiles={handleFile}
        />
      ) : (
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-navy-950">{sourceFile.name}</p>
              <p className="text-xs text-slate-500 tabular-nums">
                {sourceFile.pageCount} {sourceFile.pageCount === 1 ? 'page' : 'pages'} · {formatBytes(sourceFile.size)}
              </p>
            </div>
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Reset
            </button>
          </div>

          <div className="grid gap-3 rounded-lg bg-slate-50 p-3 text-xs sm:grid-cols-3">
            <div><span className="text-slate-500">AcroForm fields</span><p className="font-mono font-bold text-navy-950 tabular-nums">{sourceFile.fieldsCount}</p></div>
            <div><span className="text-slate-500">Annotations (incl. widgets)</span><p className="font-mono font-bold text-navy-950 tabular-nums">{sourceFile.annotationsCount}</p></div>
            <div><span className="text-slate-500">XFA detected</span><p className={`font-mono font-bold ${sourceFile.hasXfa ? 'text-amber-700' : 'text-navy-950'}`}>{sourceFile.hasXfa ? 'Yes (limited)' : 'No'}</p></div>
          </div>

          {(sourceFile.hasXfa || sourceFile.unsupportedCount > 0) && (
            <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                {sourceFile.hasXfa && 'Adobe XFA form data detected. Standard vector flattening only covers AcroForm fields. '}
                {sourceFile.unsupportedCount > 0 && `${sourceFile.unsupportedCount} unsupported widget(s) detected.`}
              </span>
            </div>
          )}

          <div className="space-y-2.5 text-xs">
            <label className="flex items-start gap-2">
              <input
                type="checkbox"
                checked={flattenForms}
                disabled={annotationsMode === 'rasterize'}
                onChange={(e) => setFlattenForms(e.target.checked)}
                className="mt-0.5 rounded border-slate-300"
              />
              <span>
                <strong className="text-navy-950">Flatten AcroForm fields (Vector)</strong> — preserves selectable text and crispness while baking form values permanently into page content.
              </span>
            </label>

            <div className="space-y-1.5 pt-1">
              <span className="font-semibold text-navy-950">Non-form annotations &amp; visual comments</span>
              <div className="grid gap-2 sm:grid-cols-3">
                {(
                  [
                    { id: 'keep', title: 'Keep interactive', desc: 'Leaves sticky notes & comments intact (recommended for text forms).' },
                    { id: 'remove', title: 'Remove dictionaries', desc: 'Strips remaining annotation objects without baking them visually.' },
                    { id: 'rasterize', title: 'Rasterize pages', desc: 'Bakes visible form values & annotations into images (loses selectable text).' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setAnnotationsMode(opt.id)}
                    className={`rounded-lg border p-2.5 text-left transition ${
                      annotationsMode === opt.id ? 'border-brand-600 bg-blue-50 ring-1 ring-brand-600' : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <p className="font-semibold text-navy-950">{opt.title}</p>
                    <p className="mt-0.5 text-[11px] leading-snug text-slate-600">{opt.desc}</p>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {annotationsMode === 'rasterize' && (
            <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
              Rasterize mode converts every page into a high-resolution JPEG image so visible annotations and comments cannot be moved or edited. Selectable text and vector paths will be lost.
            </div>
          )}

          <button
            type="button"
            disabled={isProcessing}
            onClick={handleFlatten}
            className="inline-flex items-center gap-2 rounded-md bg-navy-950 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-900 disabled:opacity-50"
          >
            <Layers className="h-3.5 w-3.5" />
            {isProcessing ? 'Flattening…' : 'Flatten & Download PDF'}
          </button>

          {progress && isProcessing && <ProgressBar progress={progress} />}
        </div>
      )}

      <p className="text-xs text-slate-500">
        Your files stay on your device. PDF flattening happens directly inside your browser.
      </p>
    </div>
  );
}
