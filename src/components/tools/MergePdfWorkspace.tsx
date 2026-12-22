import { useEffect, useRef, useState } from 'react';
import { consumeHandoffFile } from '@/lib/pdf/handoff';
import {
  ArrowDown,
  ArrowUp,
  FileText,
  GripVertical,
  Layers,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import {
  bytesToPdfBlob,
  formatOutputFilename,
  inspectPdfBytes,
  runPdfWorkerTask,
  validatePdfFile,
} from '@/lib/pdf';
import type { ProcessingProgress, ProcessingResult } from '@/lib/pdf/types';
import { formatBytes } from '@/lib/utils';
import { ErrorAlert } from '@/components/workspace/ErrorAlert';
import { FileDropzone } from '@/components/workspace/FileDropzone';
import { ProgressBar } from '@/components/workspace/ProgressBar';
import { ResultPanel } from '@/components/workspace/ResultPanel';

interface MergeItem {
  id: string;
  name: string;
  size: number;
  pageCount: number;
  bytes: Uint8Array;
}

let itemCounter = 0;

export function MergePdfWorkspace() {
  const [items, setItems] = useState<MergeItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState<ProcessingProgress | null>(null);
  const [result, setResult] = useState<ProcessingResult | null>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const handoffCheckedRef = useRef(false);

  useEffect(() => {
    if (handoffCheckedRef.current) return;
    handoffCheckedRef.current = true;
    void consumeHandoffFile().then((file) => {
      if (file) void addFiles([file]);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const totalPages = items.reduce((sum, item) => sum + item.pageCount, 0);
  const totalBytes = items.reduce((sum, item) => sum + item.size, 0);

  const addFiles = async (files: File[]) => {
    setError(null);
    setResult(null);
    setIsLoading(true);

    const added: MergeItem[] = [];
    const errors: string[] = [];

    for (const file of files) {
      const check = validatePdfFile(file);
      if (!check.valid) {
        errors.push(check.error ?? `Invalid file: ${file.name}`);
        continue;
      }
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const { pageCount } = await inspectPdfBytes(bytes, file.name);
        added.push({
          id: `pdf-${++itemCounter}`,
          name: file.name,
          size: file.size,
          pageCount,
          bytes,
        });
      } catch (err) {
        errors.push(err instanceof Error ? err.message : `Failed to load “${file.name}”.`);
      }
    }

    if (added.length > 0) {
      setItems((prev) => [...prev, ...added]);
    }
    if (errors.length > 0) {
      setError(errors.join(' '));
    }
    setIsLoading(false);
  };

  const moveItem = (fromIndex: number, toIndex: number) => {
    if (toIndex < 0 || toIndex >= items.length || fromIndex === toIndex) return;
    setItems((prev) => {
      const next = [...prev];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return next;
    });
    setResult(null);
  };

  const removeItem = (id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
    setResult(null);
  };

  const handleMerge = async () => {
    if (items.length < 2) {
      setError('Add at least two PDF files before merging.');
      return;
    }
    setError(null);
    setIsProcessing(true);
    setProgress({ stage: 'loading', percent: 5, message: 'Preparing files…' });

    try {
      const output = await runPdfWorkerTask(
        {
          type: 'merge',
          files: items.map((item) => ({ name: item.name, bytes: item.bytes })),
        },
        setProgress,
      );

      const filename = formatOutputFilename(items[0].name, 'merged', 'pdf');
      const blob = bytesToPdfBlob(output.bytes);
      setResult({
        blob,
        filename,
        mimeType: 'application/pdf',
        size: blob.size,
        outputType: 'pdf',
        pageCount: output.pageCount ?? totalPages,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to merge PDF files.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleReset = () => {
    setItems([]);
    setError(null);
    setProgress(null);
    setResult(null);
    setDragIndex(null);
    setDragOverIndex(null);
  };

  return (
    <div className="space-y-4">
      {error && <ErrorAlert message={error} onDismiss={() => setError(null)} />}

      {result ? (
        <ResultPanel
          result={result}
          onBackToEdit={() => {
            setResult(null);
            setProgress(null);
          }}
          onReset={handleReset}
        />
      ) : items.length === 0 ? (
        <FileDropzone
          accept=".pdf,application/pdf"
          multiple
          disabled={isLoading}
          label={isLoading ? 'Reading PDF documents…' : 'Drop PDF files here to merge'}
          hint="Select two or more PDF documents. Drag to reorder them before combining into a single PDF."
          buttonLabel={isLoading ? 'Loading…' : 'Select PDF files'}
          onFiles={(files) => void addFiles(files)}
        />
      ) : (
        <div className="space-y-4">
          {/* Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-slate-200 bg-white px-4 py-3">
            <div className="text-xs text-slate-600 tabular-nums">
              <strong className="font-semibold text-navy-950">{items.length}</strong>{' '}
              file{items.length === 1 ? '' : 's'} ·{' '}
              <strong className="font-semibold text-navy-950">{totalPages}</strong>{' '}
              page{totalPages === 1 ? '' : 's'} · {formatBytes(totalBytes)}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <FileDropzone
                accept=".pdf,application/pdf"
                multiple
                compact
                disabled={isLoading || isProcessing}
                label="Add more PDF files"
                hint=""
                buttonLabel={isLoading ? 'Loading…' : 'Add PDFs'}
                onFiles={(files) => void addFiles(files)}
              />
              <button
                type="button"
                disabled={isProcessing}
                onClick={handleReset}
                className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 hover:text-navy-950 disabled:opacity-60"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Clear all</span>
              </button>
            </div>
          </div>

          {/* Reorderable File List */}
          <ul aria-label="PDF files in merge order" className="space-y-2">
            {items.map((item, index) => {
              const isDropTarget = dragOverIndex === index && dragIndex !== index;
              return (
                <li
                  key={item.id}
                  draggable={!isProcessing}
                  onDragStart={() => setDragIndex(index)}
                  onDragEnd={() => {
                    setDragIndex(null);
                    setDragOverIndex(null);
                  }}
                  onDragOver={(event) => {
                    event.preventDefault();
                    if (dragIndex !== null && dragIndex !== index) {
                      setDragOverIndex(index);
                    }
                  }}
                  onDrop={(event) => {
                    event.preventDefault();
                    if (dragIndex !== null) {
                      moveItem(dragIndex, index);
                    }
                    setDragIndex(null);
                    setDragOverIndex(null);
                  }}
                  className={`flex items-center justify-between gap-3 rounded-md border bg-white px-3.5 py-3 transition-colors ${
                    isDropTarget
                      ? 'border-accent-600 bg-accent-50/60'
                      : dragIndex === index
                        ? 'border-slate-300 opacity-60'
                        : 'border-slate-200'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className="cursor-grab text-slate-400 active:cursor-grabbing"
                      aria-hidden="true"
                    >
                      <GripVertical className="h-4 w-4" />
                    </span>
                    <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded border border-slate-200 bg-slate-50 font-mono text-xs font-semibold text-navy-900 tabular-nums">
                      {index + 1}
                    </span>
                    <span className="hidden h-8 w-8 shrink-0 items-center justify-center rounded border border-accent-200 bg-accent-50 text-accent-700 sm:inline-flex">
                      <FileText className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p
                        className="truncate text-sm font-medium text-navy-950"
                        title={item.name}
                      >
                        {item.name}
                      </p>
                      <p className="text-xs text-slate-500 tabular-nums">
                        {item.pageCount} page{item.pageCount === 1 ? '' : 's'} ·{' '}
                        {formatBytes(item.size)}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      disabled={index === 0 || isProcessing}
                      onClick={() => moveItem(index, index - 1)}
                      aria-label={`Move ${item.name} up`}
                      className="inline-flex h-8 w-8 items-center justify-center rounded border border-slate-200 text-slate-600 transition-colors hover:bg-slate-50 hover:text-navy-950 disabled:cursor-not-allowed disabled:opacity-35"
                    >
                      <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      disabled={index === items.length - 1 || isProcessing}
                      onClick={() => moveItem(index, index + 1)}
                      aria-label={`Move ${item.name} down`}
                      className="inline-flex h-8 w-8 items-center justify-center rounded border border-slate-200 text-slate-600 transition-colors hover:bg-slate-50 hover:text-navy-950 disabled:cursor-not-allowed disabled:opacity-35"
                    >
                      <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      disabled={isProcessing}
                      onClick={() => removeItem(item.id)}
                      aria-label={`Remove ${item.name}`}
                      className="inline-flex h-8 w-8 items-center justify-center rounded border border-slate-200 text-slate-500 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700 disabled:opacity-35"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>

          {isProcessing && progress && <ProgressBar progress={progress} />}

          {/* Primary Action */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
            <p className="text-xs text-slate-600">
              {items.length < 2
                ? 'Add at least one more PDF file to enable merging.'
                : 'Drag rows or use arrows to adjust final document order.'}
            </p>
            <button
              type="button"
              disabled={items.length < 2 || isProcessing || isLoading}
              onClick={() => void handleMerge()}
              className="inline-flex h-10.5 items-center gap-2 rounded-md bg-navy-950 px-5 text-sm font-semibold text-white transition-colors hover:bg-navy-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Layers className="h-4 w-4" aria-hidden="true" />
              <span>{isProcessing ? 'Merging…' : `Merge ${items.length} PDFs`}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
