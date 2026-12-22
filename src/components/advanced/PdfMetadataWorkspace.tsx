import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, FileCode, RotateCcw, Trash2 } from 'lucide-react';
import {
  inspectPdfMetadata,
  updatePdfMetadataBytes,
  type MetadataInspectionResult,
  type PdfMetadataFields,
} from '@/lib/advanced';
import { bytesToPdfBlob, formatOutputFilename, revokeObjectUrls, validatePdfFile } from '@/lib/pdf';
import type { ProcessingResult } from '@/lib/pdf/types';
import { formatBytes } from '@/lib/utils';
import { ErrorAlert } from '@/components/workspace/ErrorAlert';
import { FileDropzone } from '@/components/workspace/FileDropzone';
import { ResultPanel } from '@/components/workspace/ResultPanel';

const EMPTY_FIELDS: PdfMetadataFields = {
  title: '',
  author: '',
  subject: '',
  keywords: '',
  creator: '',
  producer: '',
  creationDate: '',
  modificationDate: '',
};

const FIELD_LABELS: Array<{ key: keyof PdfMetadataFields; label: string; placeholder: string }> = [
  { key: 'title', label: 'Title', placeholder: 'Document title' },
  { key: 'author', label: 'Author', placeholder: 'Author name' },
  { key: 'subject', label: 'Subject', placeholder: 'Brief subject or description' },
  { key: 'keywords', label: 'Keywords (comma-separated)', placeholder: 'invoice, finance, 2026' },
  { key: 'creator', label: 'Creator application', placeholder: 'Creator tool' },
  { key: 'producer', label: 'PDF producer', placeholder: 'Producer software' },
  { key: 'creationDate', label: 'Creation date (ISO-8601)', placeholder: '2026-01-15T10:30:00.000Z' },
  { key: 'modificationDate', label: 'Modification date (ISO-8601)', placeholder: '2026-01-16T12:00:00.000Z' },
];

export function PdfMetadataWorkspace() {
  const [sourceFile, setSourceFile] = useState<{
    name: string;
    size: number;
    bytes: Uint8Array;
  } | null>(null);
  const [inspected, setInspected] = useState<MetadataInspectionResult | null>(null);
  const [fields, setFields] = useState<PdfMetadataFields>(EMPTY_FIELDS);
  const [removeXmp, setRemoveXmp] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ProcessingResult | null>(null);
  const [verified, setVerified] = useState<{ info: MetadataInspectionResult; removedXmp: boolean; clearedAll: boolean } | null>(null);

  const urlsRef = useRef<string[]>([]);

  useEffect(() => () => revokeObjectUrls(urlsRef.current), []);

  const handleFile = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    setError(null);
    setResult(null);
    setVerified(null);

    const check = validatePdfFile(file);
    if (!check.valid) {
      setError(check.error ?? 'Invalid PDF file.');
      return;
    }

    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const info = await inspectPdfMetadata(bytes);
      setSourceFile({ name: file.name, size: file.size, bytes });
      setInspected(info);
      setFields({ ...info.fields });
      setRemoveXmp(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not inspect metadata.');
      setSourceFile(null);
      setInspected(null);
    }
  };

  const applyUpdate = async (clearAll: boolean) => {
    if (!sourceFile) return;
    setError(null);
    setIsProcessing(true);

    try {
      const res = await updatePdfMetadataBytes(sourceFile.bytes, fields, {
        removeXmp: clearAll || removeXmp,
        clearAll,
      });
      const blob = bytesToPdfBlob(res.bytes);
      setVerified({ info: res.verified, removedXmp: res.removedXmp, clearedAll: clearAll });
      setResult({
        blob,
        filename: formatOutputFilename(sourceFile.name, clearAll ? 'metadata-cleaned' : 'metadata-updated', 'pdf'),
        mimeType: 'application/pdf',
        size: blob.size,
        outputType: 'pdf',
        pageCount: res.verified.pageCount,
        note: clearAll
          ? 'Cleared standard Info dictionary fields and XMP metadata stream.'
          : `Updated PDF metadata${res.removedXmp ? ' and removed XMP stream' : ''}.`,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update metadata.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleReset = () => {
    revokeObjectUrls(urlsRef.current);
    urlsRef.current = [];
    setSourceFile(null);
    setInspected(null);
    setFields(EMPTY_FIELDS);
    setRemoveXmp(false);
    setResult(null);
    setVerified(null);
    setError(null);
  };

  return (
    <div className="space-y-4">
      {error && <ErrorAlert message={error} onDismiss={() => setError(null)} />}

      {result && verified ? (
        <div className="space-y-3">
          <ResultPanel result={result} onBackToEdit={() => setResult(null)} onReset={handleReset} />
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-950">
            <div className="flex items-center gap-1.5 font-semibold">
              <CheckCircle2 className="h-4 w-4 text-emerald-700" />
              Post-Save Verified Metadata Readout
            </div>
            <dl className="mt-2 grid gap-2 sm:grid-cols-2">
              {FIELD_LABELS.map(({ key, label }) => (
                <div key={key}>
                  <dt className="text-emerald-800/80">{label}</dt>
                  <dd className="font-mono text-emerald-950 break-words">
                    {verified.info.fields[key] || '(empty / removed)'}
                  </dd>
                </div>
              ))}
              <div>
                <dt className="text-emerald-800/80">XMP /Metadata stream</dt>
                <dd className="font-mono font-semibold text-emerald-950">
                  {verified.info.hasXmp ? `Present (${verified.info.xmpByteLength} bytes)` : 'Absent (removed / none)'}
                </dd>
              </div>
            </dl>
            <p className="mt-3 border-t border-emerald-200 pt-2 text-[11px] text-emerald-900">
              Note: Metadata cleaning removes standard Info dictionary fields and the catalog XMP stream. It does <strong>not</strong> guarantee removal of embedded image EXIF data, comments, annotations, attachments, or arbitrary hidden streams inside page objects.
            </p>
          </div>
        </div>
      ) : !sourceFile || !inspected ? (
        <FileDropzone
          accept="application/pdf,.pdf"
          label="Drop a PDF to inspect, edit, or strip metadata"
          hint="Reads standard Info dictionary & XMP metadata stream locally"
          onFiles={handleFile}
        />
      ) : (
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-navy-950">{sourceFile.name}</p>
              <p className="text-xs text-slate-500 tabular-nums">
                {inspected.pageCount} {inspected.pageCount === 1 ? 'page' : 'pages'} · {formatBytes(sourceFile.size)}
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

          <div className="grid gap-3 sm:grid-cols-2">
            {FIELD_LABELS.map(({ key, label, placeholder }) => (
              <label key={key} className="block text-xs">
                <span className="font-medium text-slate-700">{label}</span>
                <input
                  type="text"
                  value={fields[key]}
                  placeholder={placeholder}
                  onChange={(e) => setFields((prev) => ({ ...prev, [key]: e.target.value }))}
                  className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs text-navy-950"
                />
              </label>
            ))}
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-navy-950">
                XMP Metadata Stream:{' '}
                <span className="font-mono font-normal text-slate-600">
                  {inspected.hasXmp ? `Present (${inspected.xmpByteLength.toLocaleString()} bytes)` : 'Not present'}
                </span>
              </span>
              {inspected.hasXmp && (
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={removeXmp}
                    onChange={(e) => setRemoveXmp(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  Remove XMP stream on save
                </label>
              )}
            </div>
            {inspected.hasXmp && inspected.xmpPreview && (
              <pre className="mt-2 max-h-36 overflow-auto rounded border border-slate-200 bg-white p-2 font-mono text-[10px] leading-relaxed text-slate-700">
                {inspected.xmpPreview}
              </pre>
            )}
          </div>

          <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] leading-relaxed text-amber-900">
            <strong>Scope note:</strong> Clearing metadata strips the standard Info dictionary and catalog XMP stream. It does not remove comments, form values, attachments, embedded image EXIF data, or hidden content inside page streams.
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isProcessing}
              onClick={() => applyUpdate(false)}
              className="inline-flex items-center gap-2 rounded-md bg-navy-950 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-900 disabled:opacity-50"
            >
              <FileCode className="h-3.5 w-3.5" />
              {isProcessing ? 'Saving…' : 'Save Updated Metadata'}
            </button>
            <button
              type="button"
              disabled={isProcessing}
              onClick={() => applyUpdate(true)}
              className="inline-flex items-center gap-2 rounded-md border border-red-300 bg-white px-4 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" /> Remove All Supported Metadata
            </button>
          </div>
        </div>
      )}

      <p className="text-xs text-slate-500">
        Your files stay on your device. Metadata inspection, editing, and verification run locally in your browser.
      </p>
    </div>
  );
}
