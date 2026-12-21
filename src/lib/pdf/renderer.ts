import type { PdfThumbnail, ProcessingProgress } from './types';
import { normalizeRotation } from './validation';

let pdfjsPromise: Promise<typeof import('pdfjs-dist')> | null = null;

async function getPdfJs() {
  if (!pdfjsPromise) {
    pdfjsPromise = (async () => {
      const [pdfjs, workerModule] = await Promise.all([
        import('pdfjs-dist'),
        import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
      ]);
      pdfjs.GlobalWorkerOptions.workerSrc = workerModule.default;
      return pdfjs;
    })();
  }
  return pdfjsPromise;
}

export interface RenderThumbnailsOptions {
  /** Target thumbnail width in CSS pixels (default 240px for crisp Retina preview) */
  targetWidth?: number;
  signal?: AbortSignal;
  onProgress?: (progress: ProcessingProgress) => void;
  onThumbnail?: (thumb: PdfThumbnail) => void;
}

/**
 * Lazily renders PDF page thumbnails via PDF.js inside the browser.
 * Caller is responsible for revoking returned blob URLs via `revokeObjectUrls`.
 */
export async function renderPdfThumbnails(
  bytes: Uint8Array,
  options: RenderThumbnailsOptions = {},
): Promise<{ thumbnails: PdfThumbnail[]; pageCount: number }> {
  const { targetWidth = 240, signal, onProgress, onThumbnail } = options;

  onProgress?.({
    stage: 'loading',
    percent: 5,
    message: 'Loading local PDF preview engine…',
  });

  const pdfjs = await getPdfJs();
  // Clone bytes because PDF.js transfers the underlying buffer to its worker
  const bufferCopy = bytes.slice();
  const loadingTask = pdfjs.getDocument({
    data: bufferCopy,
    useSystemFonts: true,
  });

  let pdfDoc: import('pdfjs-dist').PDFDocumentProxy | null = null;
  const thumbnails: PdfThumbnail[] = [];

  try {
    pdfDoc = await loadingTask.promise;
    const pageCount = pdfDoc.numPages;

    for (let pageNumber = 1; pageNumber <= pageCount; pageNumber++) {
      if (signal?.aborted) {
        break;
      }

      const page = await pdfDoc.getPage(pageNumber);
      const baseViewport = page.getViewport({ scale: 1 });
      const scale = Math.min(targetWidth / baseViewport.width, 1.5);
      const viewport = page.getViewport({ scale });

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));

      const context = canvas.getContext('2d', { alpha: false });
      if (!context) {
        page.cleanup();
        throw new Error('Could not initialize canvas context for PDF preview.');
      }

      context.fillStyle = '#FFFFFF';
      context.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({
        canvas,
        canvasContext: context,
        viewport,
      }).promise;

      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (result) => {
            if (result) resolve(result);
            else reject(new Error('Failed to encode PDF page thumbnail.'));
          },
          'image/jpeg',
          0.82,
        );
      });

      // Immediately release canvas backing memory
      canvas.width = 0;
      canvas.height = 0;
      page.cleanup();

      const thumb: PdfThumbnail = {
        pageIndex: pageNumber - 1,
        url: URL.createObjectURL(blob),
        width: Math.round(viewport.width),
        height: Math.round(viewport.height),
        rotation: normalizeRotation(page.rotate),
      };

      thumbnails.push(thumb);
      onThumbnail?.(thumb);

      onProgress?.({
        stage: 'rendering',
        percent: Math.round((pageNumber / pageCount) * 100),
        message: `Rendered page ${pageNumber} of ${pageCount}…`,
      });
    }

    return { thumbnails, pageCount };
  } catch (error) {
    const message = error instanceof Error ? error.message.toLowerCase() : '';
    const name = error instanceof Error ? error.name : '';
    if (name === 'PasswordException' || message.includes('password')) {
      throw new Error('This PDF is password-protected. Unlock it before using this tool.');
    }
    if (error instanceof Error) {
      throw error;
    }
    throw new Error('Failed to render PDF preview.');
  } finally {
    try {
      await loadingTask.destroy();
    } catch {
      // Ignore teardown errors
    }
  }
}

/**
 * Normalizes JPG/PNG image bytes in the browser so EXIF orientation metadata
 * is baked upright into pixel data before embedding into a PDF.
 */
export async function normalizeImageFile(
  file: File,
  detectedMime: 'image/jpeg' | 'image/png',
): Promise<{
  bytes: Uint8Array;
  width: number;
  height: number;
  mimeType: 'image/jpeg' | 'image/png';
  previewUrl: string;
}> {
  const previewUrl = URL.createObjectURL(file);

  if (typeof createImageBitmap === 'undefined') {
    const buffer = new Uint8Array(await file.arrayBuffer());
    return {
      bytes: buffer,
      width: 0,
      height: 0,
      mimeType: detectedMime,
      previewUrl,
    };
  }

  let bitmap: ImageBitmap | null = null;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const width = bitmap.width;
    const height = bitmap.height;

    // For JPEGs, re-encode via canvas only when needed or to guarantee EXIF-upright output
    // For PNGs, keep original lossless bytes directly (PNG doesn't use EXIF camera orientation)
    if (detectedMime === 'image/png') {
      const bytes = new Uint8Array(await file.arrayBuffer());
      return { bytes, width, height, mimeType: 'image/png', previewUrl };
    }

    // Check raw JPEG bytes for EXIF Orientation tag (0x0112) before re-encoding
    const rawBytes = new Uint8Array(await file.arrayBuffer());
    if (!hasNonDefaultExifOrientation(rawBytes)) {
      return { bytes: rawBytes, width, height, mimeType: 'image/jpeg', previewUrl };
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { bytes: rawBytes, width, height, mimeType: 'image/jpeg', previewUrl };
    }
    ctx.drawImage(bitmap, 0, 0);
    const uprightBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.92),
    );
    canvas.width = 0;
    canvas.height = 0;

    if (!uprightBlob) {
      return { bytes: rawBytes, width, height, mimeType: 'image/jpeg', previewUrl };
    }
    return {
      bytes: new Uint8Array(await uprightBlob.arrayBuffer()),
      width,
      height,
      mimeType: 'image/jpeg',
      previewUrl,
    };
  } finally {
    bitmap?.close();
  }
}

/**
 * Lightweight parser checking JPEG APP1/EXIF Orientation tag (0x0112).
 * Returns true if orientation is present and !== 1 (Top-Left).
 */
function hasNonDefaultExifOrientation(bytes: Uint8Array): boolean {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return false;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 2;

  while (offset + 4 < bytes.length) {
    const marker = view.getUint16(offset, false);
    offset += 2;
    if (marker === 0xffda || marker === 0xffd9) break;
    const segmentLength = view.getUint16(offset, false);
    if (marker === 0xffe1 && offset + 10 < bytes.length) {
      // Check "Exif\0\0"
      if (
        bytes[offset + 2] === 0x45 &&
        bytes[offset + 3] === 0x78 &&
        bytes[offset + 4] === 0x69 &&
        bytes[offset + 5] === 0x66 &&
        bytes[offset + 6] === 0x00 &&
        bytes[offset + 7] === 0x00
      ) {
        const tiffStart = offset + 8;
        const littleEndian = view.getUint16(tiffStart, false) === 0x4949;
        const firstIfdOffset = view.getUint32(tiffStart + 4, littleEndian);
        const ifdStart = tiffStart + firstIfdOffset;
        if (ifdStart + 2 <= bytes.length) {
          const entryCount = view.getUint16(ifdStart, littleEndian);
          for (let i = 0; i < entryCount; i++) {
            const entryOffset = ifdStart + 2 + i * 12;
            if (entryOffset + 10 > bytes.length) break;
            const tag = view.getUint16(entryOffset, littleEndian);
            if (tag === 0x0112) {
              const orientation = view.getUint16(entryOffset + 8, littleEndian);
              return orientation !== 1;
            }
          }
        }
      }
      return false;
    }
    offset += segmentLength;
  }
  return false;
}

export interface RenderJpgOptions {
  pageIndices: number[];
  baseName: string;
  quality: import('./types').PdfToJpgQuality;
  signal?: AbortSignal;
  onProgress?: (progress: ProcessingProgress) => void;
  onPage?: (page: import('./types').RenderedJpgPage) => void;
}

const JPG_PRESETS: Record<import('./types').PdfToJpgQuality, { scale: number; jpegQuality: number }> = {
  low: { scale: 1.0, jpegQuality: 0.62 },
  balanced: { scale: 1.5, jpegQuality: 0.82 },
  high: { scale: 2.0, jpegQuality: 0.92 },
};

/**
 * Renders selected PDF pages to real downloadable JPG image Blobs via PDF.js.
 * Caller must revoke returned URLs with `revokeObjectUrls`.
 */
export async function renderPdfToJpgPages(
  bytes: Uint8Array,
  options: RenderJpgOptions,
): Promise<import('./types').RenderedJpgPage[]> {
  const { pageIndices, baseName, quality, signal, onProgress, onPage } = options;
  const preset = JPG_PRESETS[quality];
  const pdfjs = await getPdfJs();
  const safeBase = baseName.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9._-]+/g, '-') || 'page';

  const loadingTask = pdfjs.getDocument({
    data: bytes.slice(),
    useSystemFonts: true,
  });

  const results: import('./types').RenderedJpgPage[] = [];

  try {
    const pdfDoc = await loadingTask.promise;
    const totalPages = pdfDoc.numPages;
    const targets = pageIndices.filter((i) => i >= 0 && i < totalPages);
    const padWidth = String(totalPages).length;

    for (let i = 0; i < targets.length; i++) {
      if (signal?.aborted) break;
      const pageIndex = targets[i];
      const pageNumber = pageIndex + 1;

      const page = await pdfDoc.getPage(pageNumber);
      const viewport = page.getViewport({ scale: preset.scale });

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));
      const ctx = canvas.getContext('2d', { alpha: false });
      if (!ctx) {
        page.cleanup();
        throw new Error('Could not create canvas context for JPG rendering.');
      }

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({ canvas, canvasContext: ctx, viewport }).promise;

      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error('Failed to encode JPG image.'))),
          'image/jpeg',
          preset.jpegQuality,
        );
      });

      const width = canvas.width;
      const height = canvas.height;
      canvas.width = 0;
      canvas.height = 0;
      page.cleanup();

      const pageResult: import('./types').RenderedJpgPage = {
        pageIndex,
        blob,
        url: URL.createObjectURL(blob),
        width,
        height,
        size: blob.size,
        filename: `${safeBase}-page-${String(pageNumber).padStart(padWidth, '0')}.jpg`,
      };

      results.push(pageResult);
      onPage?.(pageResult);

      onProgress?.({
        stage: 'rendering',
        percent: Math.round(((i + 1) / targets.length) * 100),
        message: `Rendered page ${i + 1} of ${targets.length} to JPG…`,
      });
    }

    return results;
  } finally {
    try {
      await loadingTask.destroy();
    } catch {
      // Ignore teardown errors
    }
  }
}

/**
 * Genuine browser-side raster compression for image-heavy / scanned PDFs.
 * Re-renders pages via PDF.js at reduced resolution/JPEG quality and rebuilds
 * the PDF with pdf-lib. Clearly communicated in UI as image-based output.
 */
export async function compressPdfByRasterizing(
  bytes: Uint8Array,
  preset: 'balanced' | 'strong',
  onProgress?: (progress: ProcessingProgress) => void,
): Promise<{ bytes: Uint8Array; pageCount: number }> {
  const scale = preset === 'strong' ? 1.0 : 1.35;
  const jpegQuality = preset === 'strong' ? 0.55 : 0.72;

  onProgress?.({
    stage: 'loading',
    percent: 5,
    message: 'Loading PDF rendering engine for image optimization…',
  });

  const [pdfjs, { PDFDocument }] = await Promise.all([getPdfJs(), import('pdf-lib')]);
  const loadingTask = pdfjs.getDocument({
    data: bytes.slice(),
    useSystemFonts: true,
  });

  try {
    const srcDoc = await loadingTask.promise;
    const totalPages = srcDoc.numPages;
    const outDoc = await PDFDocument.create();

    for (let pageNumber = 1; pageNumber <= totalPages; pageNumber++) {
      const pct = Math.round(10 + ((pageNumber - 1) / totalPages) * 78);
      onProgress?.({
        stage: 'processing',
        percent: pct,
        message: `Optimizing page ${pageNumber} of ${totalPages}…`,
      });

      const page = await srcDoc.getPage(pageNumber);
      const baseViewport = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale });

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));
      const ctx = canvas.getContext('2d', { alpha: false });
      if (!ctx) {
        page.cleanup();
        throw new Error('Could not initialize canvas for PDF compression.');
      }

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({ canvas, canvasContext: ctx, viewport }).promise;

      const jpgBlob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error('Failed to encode compressed page image.'))),
          'image/jpeg',
          jpegQuality,
        );
      });

      canvas.width = 0;
      canvas.height = 0;
      page.cleanup();

      const jpgBytes = new Uint8Array(await jpgBlob.arrayBuffer());
      const embedded = await outDoc.embedJpg(jpgBytes);
      const outPage = outDoc.addPage([baseViewport.width, baseViewport.height]);
      outPage.drawImage(embedded, {
        x: 0,
        y: 0,
        width: baseViewport.width,
        height: baseViewport.height,
      });
    }

    onProgress?.({
      stage: 'packaging',
      percent: 93,
      message: 'Saving optimized PDF…',
    });

    const outBytes = await outDoc.save({ useObjectStreams: true });
    onProgress?.({ stage: 'done', percent: 100, message: 'Compression complete.' });
    return { bytes: outBytes, pageCount: totalPages };
  } finally {
    try {
      await loadingTask.destroy();
    } catch {
      // Ignore teardown errors
    }
  }
}
