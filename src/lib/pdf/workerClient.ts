import {
  addImagesToPdfBytes,
  addPageNumbersBytes,
  compressPdfStructuralBytes,
  extractPdfPages,
  imagesToPdfBytes,
  mergePdfBuffers,
  organizePdfPages,
  rotatePdfPages,
  splitPdfToZip,
  watermarkPdfBytes,
} from './operations';
import { protectPdfBytes, unlockPdfBytes } from './security';
import type {
  ProcessingProgress,
  WorkerRequestPayload,
  WorkerResponseMessage,
} from './types';

let requestCounter = 0;

/**
 * Runs a heavy PDF operation inside a dedicated module Web Worker so the main
 * thread remains responsive. Automatically falls back to lazy main-thread
 * execution if Web Workers are unavailable in the current browser context.
 */
export async function runPdfWorkerTask(
  payload: WorkerRequestPayload,
  onProgress?: (progress: ProcessingProgress) => void,
): Promise<{ bytes: Uint8Array; pageCount?: number; fileCount?: number }> {
  if (typeof Worker === 'undefined') {
    return runFallback(payload, onProgress);
  }

  return new Promise((resolve, reject) => {
    let worker: Worker | null = null;
    const id = ++requestCounter;

    const cleanup = () => {
      if (worker) {
        worker.terminate();
        worker = null;
      }
    };

    try {
      worker = new Worker(new URL('./worker.ts', import.meta.url), {
        type: 'module',
      });
    } catch {
      cleanup();
      runFallback(payload, onProgress).then(resolve, reject);
      return;
    }

    worker.onmessage = (event: MessageEvent<WorkerResponseMessage>) => {
      const data = event.data;
      if (data.id !== id) return;
      if (data.kind === 'progress') {
        onProgress?.(data.progress);
      } else if (data.kind === 'result') {
        cleanup();
        resolve({
          bytes: data.bytes,
          pageCount: data.pageCount,
          fileCount: data.fileCount,
        });
      } else if (data.kind === 'error') {
        cleanup();
        reject(new Error(data.message));
      }
    };

    worker.onerror = (event) => {
      cleanup();
      reject(new Error(event.message || 'Background PDF worker encountered an error.'));
    };

    const { clonedPayload, transferables } = clonePayloadForTransfer(payload);
    worker.postMessage({ id, payload: clonedPayload }, transferables);
  });
}

function clonePayloadForTransfer(payload: WorkerRequestPayload): {
  clonedPayload: WorkerRequestPayload;
  transferables: Transferable[];
} {
  const transferables: Transferable[] = [];
  const copy = (bytes: Uint8Array): Uint8Array => {
    const cloned = bytes.slice();
    transferables.push(cloned.buffer);
    return cloned;
  };

  switch (payload.type) {
    case 'merge':
      return {
        clonedPayload: {
          type: 'merge',
          files: payload.files.map((f) => ({ name: f.name, bytes: copy(f.bytes) })),
        },
        transferables,
      };
    case 'extract':
      return {
        clonedPayload: {
          type: 'extract',
          bytes: copy(payload.bytes),
          pageIndices: payload.pageIndices,
        },
        transferables,
      };
    case 'split-zip':
      return {
        clonedPayload: {
          type: 'split-zip',
          bytes: copy(payload.bytes),
          baseName: payload.baseName,
          pageIndices: payload.pageIndices,
        },
        transferables,
      };
    case 'rotate':
      return {
        clonedPayload: {
          type: 'rotate',
          bytes: copy(payload.bytes),
          rotations: payload.rotations,
        },
        transferables,
      };
    case 'organize':
      return {
        clonedPayload: {
          type: 'organize',
          bytes: copy(payload.bytes),
          pageOrder: payload.pageOrder,
        },
        transferables,
      };
    case 'images-to-pdf':
      return {
        clonedPayload: {
          type: 'images-to-pdf',
          images: payload.images.map((img) => ({
            name: img.name,
            mimeType: img.mimeType,
            bytes: copy(img.bytes),
          })),
          options: payload.options,
        },
        transferables,
      };
    case 'compress-structural':
      return {
        clonedPayload: {
          type: 'compress-structural',
          bytes: copy(payload.bytes),
          stripMetadata: payload.stripMetadata,
        },
        transferables,
      };
    case 'protect':
      return {
        clonedPayload: {
          type: 'protect',
          bytes: copy(payload.bytes),
          options: payload.options,
        },
        transferables,
      };
    case 'unlock':
      return {
        clonedPayload: {
          type: 'unlock',
          bytes: copy(payload.bytes),
          password: payload.password,
        },
        transferables,
      };
    case 'page-numbers':
      return {
        clonedPayload: {
          type: 'page-numbers',
          bytes: copy(payload.bytes),
          options: payload.options,
        },
        transferables,
      };
    case 'watermark':
      return {
        clonedPayload: {
          type: 'watermark',
          bytes: copy(payload.bytes),
          options:
            payload.options.mode === 'image'
              ? {
                  ...payload.options,
                  imageBytes: copy(payload.options.imageBytes),
                }
              : payload.options,
        },
        transferables,
      };
    case 'add-images':
      return {
        clonedPayload: {
          type: 'add-images',
          bytes: copy(payload.bytes),
          placements: payload.placements.map((item) => ({
            ...item,
            bytes: copy(item.bytes),
          })),
        },
        transferables,
      };
  }
}

async function runFallback(
  payload: WorkerRequestPayload,
  onProgress?: (progress: ProcessingProgress) => void,
): Promise<{ bytes: Uint8Array; pageCount?: number; fileCount?: number }> {
  switch (payload.type) {
    case 'merge':
      return mergePdfBuffers(payload.files, onProgress);
    case 'extract':
      return extractPdfPages(payload.bytes, payload.pageIndices, onProgress);
    case 'split-zip':
      return splitPdfToZip(payload.bytes, payload.baseName, payload.pageIndices, onProgress);
    case 'rotate':
      return rotatePdfPages(payload.bytes, payload.rotations, onProgress);
    case 'organize':
      return organizePdfPages(payload.bytes, payload.pageOrder, onProgress);
    case 'images-to-pdf':
      return imagesToPdfBytes(payload.images, payload.options, onProgress);
    case 'compress-structural':
      return compressPdfStructuralBytes(payload.bytes, payload.stripMetadata, onProgress);
    case 'protect':
      return protectPdfBytes(payload.bytes, payload.options, onProgress);
    case 'unlock':
      return unlockPdfBytes(payload.bytes, payload.password, onProgress);
    case 'page-numbers':
      return addPageNumbersBytes(payload.bytes, payload.options, onProgress);
    case 'watermark':
      return watermarkPdfBytes(payload.bytes, payload.options, onProgress);
    case 'add-images':
      return addImagesToPdfBytes(payload.bytes, payload.placements, onProgress);
  }
}
