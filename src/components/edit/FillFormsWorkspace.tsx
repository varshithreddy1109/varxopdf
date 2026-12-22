import { useState } from 'react';
import { AlertTriangle, FileCheck2, Info, RotateCcw } from 'lucide-react';
import { fillPdfFormFieldsBytes, inspectPdfFormFields } from '@/lib/edit';
import type { FormInspectionResult } from '@/lib/edit/types';
import { bytesToPdfBlob, formatOutputFilename, validatePdfFile } from '@/lib/pdf';
import type { ProcessingResult } from '@/lib/pdf/types';
import { formatBytes } from '@/lib/utils';
import { ErrorAlert } from '@/components/workspace/ErrorAlert';
import { FileDropzone } from '@/components/workspace/FileDropzone';
import { ResultPanel } from '@/components/workspace/ResultPanel';

export function FillFormsWorkspace() {
  const [sourceFile, setSourceFile] = useState<{ name: string; size: number; bytes: Uint8Array } | null>(null);
  const [inspection, setInspection] = useState<FormInspectionResult | null>(null);
  const [values, setValues] = useState<Record<string, string | boolean | string[]>>({});
  const [flatten, setFlatten] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [result, setResult] = useState<ProcessingResult | null>(null);

  const handleFile = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    setError(null);
    setResult(null);
    setInspection(null);

    const check = validatePdfFile(file);
    if (!check.valid) {
      setError(check.error ?? 'Invalid PDF file.');
      return;
    }

    setIsLoading(true);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const info = await inspectPdfFormFields(bytes);
      const initialValues: Record<string, string | boolean | string[]> = {};
      for (const field of info.fields) {
        if (field.type !== 'unsupported') {
          initialValues[field.name] = field.value;
        }
      }
      setSourceFile({ name: file.name, size: file.size, bytes });
      setInspection(info);
      setValues(initialValues);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to inspect PDF form fields.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleSave = async () => {
    if (!sourceFile || !inspection) return;
    setError(null);
    setIsProcessing(true);
    try {
      const out = await fillPdfFormFieldsBytes(sourceFile.bytes, values, flatten);
      const blob = bytesToPdfBlob(out.bytes);
      setResult({
        blob,
        filename: formatOutputFilename(sourceFile.name, flatten ? 'filled-flat' : 'filled', 'pdf'),
        mimeType: 'application/pdf',
        size: blob.size,
        outputType: 'pdf',
        pageCount: out.pageCount,
        note: `Updated ${out.updatedCount} interactive form field${out.updatedCount === 1 ? '' : 's'}${flatten ? ' and flattened fields into static page content' : ''}.`,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save filled PDF.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleReset = () => {
    setSourceFile(null);
    setInspection(null);
    setValues({});
    setResult(null);
    setError(null);
  };

  return (
    <div className="space-y-4">
      {error && <ErrorAlert message={error} onDismiss={() => setError(null)} />}

      {result ? (
        <ResultPanel result={result} onBackToEdit={() => setResult(null)} onReset={handleReset} />
      ) : !sourceFile || !inspection ? (
        <FileDropzone
          accept=".pdf,application/pdf"
          disabled={isLoading}
          label={isLoading ? 'Inspecting form fields…' : 'Drop a fillable PDF form here'}
          hint="Detects interactive AcroForm text fields, checkboxes, radio groups, dropdowns, and option lists locally."
          buttonLabel={isLoading ? 'Inspecting…' : 'Select PDF form'}
          onFiles={(files) => void handleFile(files)}
        />
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-white px-4 py-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-navy-950" title={sourceFile.name}>{sourceFile.name}</p>
              <p className="text-xs text-slate-500 tabular-nums">
                {inspection.pageCount} pages · {formatBytes(sourceFile.size)} · {inspection.supportedCount} fillable field{inspection.supportedCount === 1 ? '' : 's'}
                {inspection.unsupportedCount > 0 ? ` · ${inspection.unsupportedCount} unsupported` : ''}
              </p>
            </div>
            <button type="button" onClick={handleReset} className="inline-flex h-8.5 items-center gap-1.5 rounded border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700"><RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />Change PDF</button>
          </div>

          {inspection.hasXfa && (
            <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
              <p>This PDF contains <strong>XFA</strong> dynamic form data. Standard AcroForm fields can be updated below, but dynamic XFA scripts and layouts are not supported in browser-only tools.</p>
            </div>
          )}

          {inspection.fields.length === 0 ? (
            <div className="flex items-start gap-2 rounded-md border border-slate-200 bg-white px-4 py-5 text-xs text-slate-700">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
              <p>No interactive AcroForm fields were detected in this PDF. To place text over a flat non-fillable form, use <a href="/edit-pdf/" className="font-semibold text-accent-700 underline">Edit PDF</a> instead.</p>
            </div>
          ) : (
            <div className="space-y-3 rounded-md border border-slate-200 bg-white p-4">
              {inspection.fields.map((field) => {
                if (field.type === 'unsupported') {
                  return (
                    <div key={field.name} className="rounded border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-900">
                      <span className="font-semibold">{field.name}</span> — Unsupported field type (<code className="font-mono">{field.rawType}</code>)
                    </div>
                  );
                }

                const val = values[field.name];
                return (
                  <div key={field.name} className="rounded border border-slate-200 bg-slate-50/60 p-3 text-xs">
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <label htmlFor={`form-${field.name}`} className="font-semibold text-navy-950">{field.name}</label>
                      <span className="font-mono text-[10px] text-slate-500">
                        {field.rawType}{field.readOnly ? ' · read-only' : ''}
                      </span>
                    </div>

                    {field.type === 'text' && (
                      field.multiline ? (
                        <textarea
                          id={`form-${field.name}`}
                          rows={2}
                          disabled={field.readOnly}
                          value={String(val ?? '')}
                          onChange={(e) => setValues((p) => ({ ...p, [field.name]: e.target.value }))}
                          className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 disabled:bg-slate-100"
                        />
                      ) : (
                        <input
                          id={`form-${field.name}`}
                          type="text"
                          disabled={field.readOnly}
                          value={String(val ?? '')}
                          onChange={(e) => setValues((p) => ({ ...p, [field.name]: e.target.value }))}
                          className="h-9 w-full rounded border border-slate-300 bg-white px-2.5 disabled:bg-slate-100"
                        />
                      )
                    )}

                    {field.type === 'checkbox' && (
                      <label className="flex cursor-pointer items-center gap-2 text-slate-700">
                        <input
                          id={`form-${field.name}`}
                          type="checkbox"
                          disabled={field.readOnly}
                          checked={Boolean(val)}
                          onChange={(e) => setValues((p) => ({ ...p, [field.name]: e.target.checked }))}
                          className="h-4 w-4 rounded border-slate-300 text-accent-600"
                        />
                        <span>{val ? 'Checked' : 'Unchecked'}</span>
                      </label>
                    )}

                    {(field.type === 'dropdown' || field.type === 'radio') && (
                      <select
                        id={`form-${field.name}`}
                        disabled={field.readOnly}
                        value={String(val ?? '')}
                        onChange={(e) => setValues((p) => ({ ...p, [field.name]: e.target.value }))}
                        className="h-9 w-full rounded border border-slate-300 bg-white px-2.5 disabled:bg-slate-100"
                      >
                        <option value="">— Select —</option>
                        {(field.options ?? []).map((opt) => (
                          <option key={opt} value={opt}>{opt}</option>
                        ))}
                      </select>
                    )}

                    {field.type === 'option-list' && (
                      <select
                        id={`form-${field.name}`}
                        multiple
                        disabled={field.readOnly}
                        value={Array.isArray(val) ? val : []}
                        onChange={(e) =>
                          setValues((p) => ({
                            ...p,
                            [field.name]: Array.from(e.target.selectedOptions, (o) => o.value),
                          }))
                        }
                        className="w-full rounded border border-slate-300 bg-white p-1.5"
                      >
                        {(field.options ?? []).map((opt) => (
                          <option key={opt} value={opt}>{opt}</option>
                        ))}
                      </select>
                    )}
                  </div>
                );
              })}

              <label className="flex cursor-pointer items-center gap-2 border-t border-slate-100 pt-3 text-xs text-slate-700">
                <input type="checkbox" checked={flatten} onChange={(e) => setFlatten(e.target.checked)} className="h-4 w-4 rounded border-slate-300 text-accent-600" />
                <span>Flatten form fields into static content (locks filled values across all PDF viewers)</span>
              </label>
            </div>
          )}

          {inspection.supportedCount > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
              <p className="text-xs text-slate-600">Filled locally with <code className="font-mono">pdf-lib</code>—zero form data leaves your device.</p>
              <button type="button" disabled={isProcessing} onClick={() => void handleSave()} className="inline-flex h-10.5 items-center gap-2 rounded-md bg-navy-950 px-5 text-sm font-semibold text-white hover:bg-navy-800 disabled:opacity-50">
                <FileCheck2 className="h-4 w-4" aria-hidden="true" />
                <span>{isProcessing ? 'Saving…' : 'Save Filled PDF'}</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
