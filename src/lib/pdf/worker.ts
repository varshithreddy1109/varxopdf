/// <reference lib="webworker" />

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
import type { WorkerRequestMessage, WorkerResponseMessage } from './types';

function post(message: WorkerResponseMessage, transfer?: Transferable[]): void {
  if (transfer && transfer.length > 0) {
    self.postMessage(message, transfer);
  } else {
    self.postMessage(message);
  }
}

self.addEventListener('message', async (event: MessageEvent<WorkerRequestMessage>) => {
  const { id, payload } = event.data;
  const onProgress = (progress: Extract<WorkerResponseMessage, { kind: 'progress' }>['progress']) => {
    post({ id, kind: 'progress', progress });
  };

  try {
    switch (payload.type) {
      case 'merge': {
        const result = await mergePdfBuffers(payload.files, onProgress);
        post({ id, kind: 'result', bytes: result.bytes, pageCount: result.pageCount }, [
          result.bytes.buffer as ArrayBuffer,
        ]);
        break;
      }
      case 'extract': {
        const result = await extractPdfPages(payload.bytes, payload.pageIndices, onProgress);
        post({ id, kind: 'result', bytes: result.bytes, pageCount: result.pageCount }, [
          result.bytes.buffer as ArrayBuffer,
        ]);
        break;
      }
      case 'split-zip': {
        const result = await splitPdfToZip(
          payload.bytes,
          payload.baseName,
          payload.pageIndices,
          onProgress,
        );
        post({ id, kind: 'result', bytes: result.bytes, fileCount: result.fileCount }, [
          result.bytes.buffer as ArrayBuffer,
        ]);
        break;
      }
      case 'rotate': {
        const result = await rotatePdfPages(payload.bytes, payload.rotations, onProgress);
        post({ id, kind: 'result', bytes: result.bytes, pageCount: result.pageCount }, [
          result.bytes.buffer as ArrayBuffer,
        ]);
        break;
      }
      case 'organize': {
        const result = await organizePdfPages(payload.bytes, payload.pageOrder, onProgress);
        post({ id, kind: 'result', bytes: result.bytes, pageCount: result.pageCount }, [
          result.bytes.buffer as ArrayBuffer,
        ]);
        break;
      }
      case 'images-to-pdf': {
        const result = await imagesToPdfBytes(payload.images, payload.options, onProgress);
        post({ id, kind: 'result', bytes: result.bytes, pageCount: result.pageCount }, [
          result.bytes.buffer as ArrayBuffer,
        ]);
        break;
      }
      case 'compress-structural': {
        const result = await compressPdfStructuralBytes(
          payload.bytes,
          payload.stripMetadata,
          onProgress,
        );
        post({ id, kind: 'result', bytes: result.bytes, pageCount: result.pageCount }, [
          result.bytes.buffer as ArrayBuffer,
        ]);
        break;
      }
      case 'protect': {
        const result = await protectPdfBytes(payload.bytes, payload.options, onProgress);
        post({ id, kind: 'result', bytes: result.bytes, pageCount: result.pageCount }, [
          result.bytes.buffer as ArrayBuffer,
        ]);
        break;
      }
      case 'unlock': {
        const result = await unlockPdfBytes(payload.bytes, payload.password, onProgress);
        post({ id, kind: 'result', bytes: result.bytes, pageCount: result.pageCount }, [
          result.bytes.buffer as ArrayBuffer,
        ]);
        break;
      }
      case 'page-numbers': {
        const result = await addPageNumbersBytes(payload.bytes, payload.options, onProgress);
        post({ id, kind: 'result', bytes: result.bytes, pageCount: result.pageCount }, [
          result.bytes.buffer as ArrayBuffer,
        ]);
        break;
      }
      case 'watermark': {
        const result = await watermarkPdfBytes(payload.bytes, payload.options, onProgress);
        post({ id, kind: 'result', bytes: result.bytes, pageCount: result.pageCount }, [
          result.bytes.buffer as ArrayBuffer,
        ]);
        break;
      }
      case 'add-images': {
        const result = await addImagesToPdfBytes(payload.bytes, payload.placements, onProgress);
        post({ id, kind: 'result', bytes: result.bytes, pageCount: result.pageCount }, [
          result.bytes.buffer as ArrayBuffer,
        ]);
        break;
      }
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'PDF processing failed.';
    post({ id, kind: 'error', message });
  }
});
