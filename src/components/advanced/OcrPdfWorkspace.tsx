import { useEffect, useMemo, useRef, useState } from 'react';
import { Copy, Check, Download, RotateCcw, ScanText, Square } from 'lucide-react';
import {
  OCR_LANGUAGES,
  buildSearchableOcrPdfBytes,
  formatOcrPlainText,
  runLocalOcrOnPdfPages,
  type OcrPageResult,
} from '@/lib/advanced';
import {
  bytesToPdfBlob,
  formatOutputFilename,
  inspectPdfBytes,
  parsePageRanges,
  downloadBlob,
  validatePdfFile,
} from '@/lib/pdf';
import type { ProcessingProgress } from '@/lib/pdf/types';
import { formatBytes } from '@/lib/utils';
import { ErrorAlert } from '@/components/workspace/ErrorAlert';
import { FileDropzone } from '@/components/workspace/FileDropzone';
import { ProgressBar } from '@/components/workspace/ProgressBar';

export function OcrPdfWorkspace() {
  const [sourceFile, setSourceFile] = useState<{
    name: string;
    size: number;
    pageCount: number;
    bytes: Uint8Array;
  } | null>(null);
  const [lang, setLang] = useState('eng');
  const [scale, setScale] = useState(2.0);
  const [rangeMode, setRangeMode] = useState<'all' | 'custom'>('all');
  const [rangeInput, setRangeInput] = useState('');
  const [isRunning, setIsRunning] = useState(false);
  const [progress, setProgress] = useState<ProcessingProgress | null>(null);
  const [pages, setPages] = useState<OcrPageResult[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [isBuildingPdf, setIsBuildingPdf] = useState(false);
  const [searchablePdfInfo, setSearchablePdfInfo] = useState<{ url: string; filename: string; size: number } | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  const cleanup = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    if (searchablePdfInfo?.url) {
      URL.revokeObjectURL(searchablePdfInfo.url);
    }
  };

  useEffect(() => () => cleanup(), [searchablePdfInfo]);

  const parsedRange = useMemo(() => {
    if (!sourceFile) return { indices: [] as number[], error: undefined as string | undefined };
    if (rangeMode === 'all') {
      return { indices: Array.from({ length: sourceFile.pageCount }, (_, i) => i), error: undefined };
    }
    return parsePageRanges(rangeInput, sourceFile.pageCount);
  }, [sourceFile, rangeMode, rangeInput]);

  const combinedText = useMemo(() => formatOcrPlainText(pages), [pages]);

  const avgConfidence = useMemo(() => {
    if (pages.length === 0) return 0;
    return Math.round(pages.reduce((sum, p) => sum + p.confidence, 0) / pages.length);
  }, [pages]);

  const handleFile = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    if (searchablePdfInfo?.url) URL.revokeObjectURL(searchablePdfInfo.url);
    setSearchablePdfInfo(null);
    setPages([]);
    setError(null);
    setProgress(null);

    const check = validatePdfFile(file);
    if (!check.valid) {
      setError(check.error ?? 'Invalid PDF file.');
      return;
    }

    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const { pageCount } = await inspectPdfBytes(bytes, file.name);
      setSourceFile({ name: file.name, size: file.size, pageCount, bytes });
      setRangeInput(`1-${pageCount}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open PDF.');
      setSourceFile(null);
    }
  };

  const handleRunOcr = async () => {
    if (!sourceFile) return;
    if (parsedRange.error) {
      setError(parsedRange.error);
      return;
    }
    if (parsedRange.indices.length === 0) {
      setError('Select at least one page to recognize.');
      return;
    }

    if (searchablePdfInfo?.url) URL.revokeObjectURL(searchablePdfInfo.url);
    setSearchablePdfInfo(null);
    setPages([]);
    setError(null);
    setIsRunning(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const ocrResults = await runLocalOcrOnPdfPages(
        sourceFile.bytes,
        parsedRange.indices,
        { lang, scale, signal: controller.signal },
        (p) => setProgress(p),
      );
      setPages(ocrResults);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'OCR processing failed.');
    } finally {
      abortRef.current = null;
      setIsRunning(false);
    }
  };

  const handleCancel = () => {
    abortRef.current?.abort();
  };

  const handleDownloadTxt = () => {
    if (!sourceFile || !combinedText) return;
    const blob = new Blob([combinedText], { type: 'text/plain;charset=utf-8' });
    downloadBlob(blob, formatOutputFilename(sourceFile.name, 'ocr', 'pdf').replace(/\.pdf$/, '.txt'));
  };

  const handleCopyTxt = async () => {
    if (!combinedText) return;
    try {
      await navigator.clipboard.writeText(combinedText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setError('Clipboard access was denied. Use Download TXT instead.');
    }
  };

  const handleBuildSearchablePdf = async () => {
    if (!sourceFile || pages.length === 0) return;
    setError(null);
    setIsBuildingPdf(true);
    try {
      const outBytes = await buildSearchableOcrPdfBytes(pages);
      const blob = bytesToPdfBlob(outBytes);
      const filename = formatOutputFilename(sourceFile.name, 'searchable-ocr', 'pdf');
      if (searchablePdfInfo?.url) URL.revokeObjectURL(searchablePdfInfo.url);
      const url = URL.createObjectURL(blob);
      setSearchablePdfInfo({ url, filename, size: blob.size });
      downloadBlob(blob, filename);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to construct searchable PDF.');
    } finally {
      setIsBuildingPdf(false);
    }
  };

  const handleReset = () => {
    cleanup();
    setSourceFile(null);
    setPages([]);
    setProgress(null);
    setSearchablePdfInfo(null);
    setError(null);
    setCopied(false);
  };

  return (
    <div className="space-y-4">
      {error && <ErrorAlert message={error} onDismiss={() => setError(null)} />}

      <div className="rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs leading-relaxed text-navy-900">
        <strong>Local OCR:</strong> Tesseract.js WebAssembly and English language data (~3 MB) load directly from this site with zero uploads. Accuracy depends on scan DPI, contrast, rotation, and layout. Large PDFs may require more browser memory—for smoother processing, we recommend starting with files under 50–100 MB.
      </div>

      {!sourceFile ? (
        <FileDropzone
          accept="application/pdf,.pdf"
          label="Drop a scanned PDF to extract text locally"
          hint="Supports multi-page scans · Local English OCR (WASM)"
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
              disabled={isRunning}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Reset
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <label className="block text-xs">
              <span className="font-medium text-slate-700">Language (local data)</span>
              <select
                value={lang}
                onChange={(e) => setLang(e.target.value)}
                disabled={isRunning}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-navy-950"
              >
                {OCR_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-xs">
              <span className="font-medium text-slate-700">Render resolution</span>
              <select
                value={scale}
                onChange={(e) => setScale(Number(e.target.value))}
                disabled={isRunning}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-navy-950"
              >
                <option value={1.5}>Fast (1.5×)</option>
                <option value={2.0}>Balanced (2.0× — Recommended)</option>
                <option value={2.5}>High detail (2.5× — slower)</option>
              </select>
            </label>

            <div className="text-xs">
              <span className="font-medium text-slate-700">Pages to recognize</span>
              <div className="mt-1 flex items-center gap-2">
                <select
                  value={rangeMode}
                  onChange={(e) => setRangeMode(e.target.value as 'all' | 'custom')}
                  disabled={isRunning}
                  className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-navy-950"
                >
                  <option value="all">All pages</option>
                  <option value="custom">Custom</option>
                </select>
                {rangeMode === 'custom' && (
                  <input
                    type="text"
                    value={rangeInput}
                    onChange={(e) => setRangeInput(e.target.value)}
                    placeholder="e.g. 1-2, 4"
                    disabled={isRunning}
                    className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-xs text-navy-950"
                  />
                )}
              </div>
              {parsedRange.error && <p className="mt-1 text-[11px] text-red-600">{parsedRange.error}</p>}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!isRunning ? (
              <button
                type="button"
                onClick={handleRunOcr}
                disabled={Boolean(parsedRange.error)}
                className="inline-flex items-center gap-2 rounded-md bg-navy-950 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-900 disabled:opacity-50"
              >
                <ScanText className="h-3.5 w-3.5" />
                Run OCR ({parsedRange.indices.length} {parsedRange.indices.length === 1 ? 'page' : 'pages'})
              </button>
            ) : (
              <button
                type="button"
                onClick={handleCancel}
                className="inline-flex items-center gap-2 rounded-md bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700"
              >
                <Square className="h-3 w-3 fill-current" /> Cancel OCR
              </button>
            )}
          </div>

          {progress && (isRunning || progress.stage === 'done') && <ProgressBar progress={progress} />}

          {pages.length > 0 && (
            <div className="space-y-3 border-t border-slate-100 pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs text-slate-600">
                  Recognized <strong className="text-navy-950">{pages.length}</strong> {pages.length === 1 ? 'page' : 'pages'} · Mean confidence:{' '}
                  <strong className="font-mono text-navy-950 tabular-nums">{avgConfidence}%</strong>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopyTxt}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                    {copied ? 'Copied' : 'Copy text'}
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadTxt}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Download className="h-3.5 w-3.5" /> Download TXT
                  </button>
                  <button
                    type="button"
                    onClick={handleBuildSearchablePdf}
                    disabled={isBuildingPdf}
                    className="inline-flex items-center gap-1.5 rounded-md bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
                  >
                    <Download className="h-3.5 w-3.5" />
                    {isBuildingPdf ? 'Building PDF…' : 'Download Searchable PDF'}
                  </button>
                </div>
              </div>

              {searchablePdfInfo && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
                  <span>
                    Searchable PDF ready: <strong>{searchablePdfInfo.filename}</strong> ({formatBytes(searchablePdfInfo.size)}) — recognized words are overlaid as invisible selectable text directly over the page images.
                  </span>
                  <a
                    href={searchablePdfInfo.url}
                    download={searchablePdfInfo.filename}
                    className="font-semibold text-emerald-800 underline"
                  >
                    Save again
                  </a>
                </div>
              )}

              <textarea
                readOnly
                value={combinedText || '(No readable text detected on the selected page(s). Try higher resolution or check scan orientation.)'}
                rows={10}
                className="w-full rounded-md border border-slate-200 bg-slate-50 p-3 font-mono text-xs leading-relaxed text-slate-800"
              />
            </div>
          )}
        </div>
      )}

      <p className="text-xs text-slate-500">
        Your files stay on your device. PDF rendering and OCR recognition run directly in your browser using bundled WebAssembly assets.
      </p>
    </div>
  );
}
