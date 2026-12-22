import type { ProcessingProgress } from '@/lib/pdf/types';
import type {
  FlattenResult,
  OcrPageResult,
  RedactRegion,
  RedactionVerification,
  RepairReport,
} from './types';
import { buildRedactedPdfFromImages } from './redact';
import { extractWordBoxes } from './ocr';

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

/**
 * Genuine permanent redaction via browser raster reconstruction:
 * renders every page to canvas, paints opaque solid rectangles over pixels in each
 * redaction region, encodes fresh PNGs, and constructs a brand-new PDF containing
 * ONLY those images (no original streams, fonts, annotations, forms, or metadata).
 */
export async function redactPdfPagesInBrowser(
  bytes: Uint8Array,
  regions: RedactRegion[],
  options: { scale?: number } = {},
  onProgress?: (progress: ProcessingProgress) => void,
): Promise<{ bytes: Uint8Array; verification: RedactionVerification }> {
  if (regions.length === 0) {
    throw new Error('Add at least one redaction region before applying permanent redaction.');
  }

  const scale = options.scale ?? 2.0;
  onProgress?.({ stage: 'loading', percent: 5, message: 'Loading PDF rendering engine for redaction…' });

  const pdfjs = await getPdfJs();
  const loadingTask = pdfjs.getDocument({ data: bytes.slice(), useSystemFonts: true });
  const reconstructedPages: Array<{ pngBytes: Uint8Array; widthPt: number; heightPt: number }> = [];

  try {
    const doc = await loadingTask.promise;
    const total = doc.numPages;

    for (let pageNumber = 1; pageNumber <= total; pageNumber++) {
      const pageIndex = pageNumber - 1;
      onProgress?.({
        stage: 'processing',
        percent: Math.round(10 + (pageIndex / total) * 75),
        message: `Rasterizing & scrubbing page ${pageNumber} of ${total}…`,
      });

      const page = await doc.getPage(pageNumber);
      const baseVp = page.getViewport({ scale: 1 });
      const vp = page.getViewport({ scale });

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(vp.width));
      canvas.height = Math.max(1, Math.round(vp.height));
      const ctx = canvas.getContext('2d', { alpha: false });
      if (!ctx) {
        page.cleanup();
        throw new Error('Canvas context unavailable for redaction.');
      }

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Render visible annotations too so nothing gets unexpectedly missed before redaction
      await page.render({ canvas, canvasContext: ctx, viewport: vp, annotationMode: 2 }).promise;

      // Overwrite redacted pixels permanently with opaque color
      const pageRegions = regions.filter((r) => r.pageIndex === pageIndex);
      for (const region of pageRegions) {
        const rx = Math.floor((region.xPercent / 100) * canvas.width);
        const ry = Math.floor((region.yPercent / 100) * canvas.height);
        const rw = Math.ceil((region.widthPercent / 100) * canvas.width);
        const rh = Math.ceil((region.heightPercent / 100) * canvas.height);
        ctx.globalAlpha = 1.0;
        ctx.fillStyle = region.colorHex || '#000000';
        ctx.fillRect(rx, ry, rw, rh);
      }

      const pngBlob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error('Failed to encode redacted page image.'))),
          'image/png',
        );
      });

      canvas.width = 0;
      canvas.height = 0;
      page.cleanup();

      reconstructedPages.push({
        pngBytes: new Uint8Array(await pngBlob.arrayBuffer()),
        widthPt: baseVp.width,
        heightPt: baseVp.height,
      });
    }

    onProgress?.({ stage: 'packaging', percent: 90, message: 'Rebuilding clean PDF & verifying removal…' });
    const result = await buildRedactedPdfFromImages(reconstructedPages);
    onProgress?.({ stage: 'done', percent: 100, message: 'Permanent redaction complete.' });
    return result;
  } finally {
    try {
      await loadingTask.destroy();
    } catch {
      // ignore teardown errors
    }
  }
}

/**
 * Browser-only raster flatten: renders pages INCLUDING interactive form appearances
 * and visible annotations (`annotationMode: 2`) into static page images, then builds
 * a clean flat PDF. Clearly loses selectable text and vectors.
 */
export async function flattenPdfByRasterizing(
  bytes: Uint8Array,
  options: { scale?: number; quality?: number } = {},
  onProgress?: (progress: ProcessingProgress) => void,
): Promise<FlattenResult> {
  const scale = options.scale ?? 1.75;
  const quality = options.quality ?? 0.88;

  onProgress?.({ stage: 'loading', percent: 5, message: 'Loading PDF rendering engine for raster flattening…' });

  const [pdfjs, { PDFDocument }] = await Promise.all([getPdfJs(), import('pdf-lib')]);
  const loadingTask = pdfjs.getDocument({ data: bytes.slice(), useSystemFonts: true });

  try {
    const src = await loadingTask.promise;
    const total = src.numPages;
    const outDoc = await PDFDocument.create();

    for (let pageNumber = 1; pageNumber <= total; pageNumber++) {
      onProgress?.({
        stage: 'processing',
        percent: Math.round(10 + ((pageNumber - 1) / total) * 80),
        message: `Flattening page ${pageNumber} of ${total} into static image…`,
      });
      const page = await src.getPage(pageNumber);
      const baseVp = page.getViewport({ scale: 1 });
      const vp = page.getViewport({ scale });

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(vp.width));
      canvas.height = Math.max(1, Math.round(vp.height));
      const ctx = canvas.getContext('2d', { alpha: false });
      if (!ctx) {
        page.cleanup();
        throw new Error('Could not initialize canvas for raster flattening.');
      }

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas, canvasContext: ctx, viewport: vp, annotationMode: 2 }).promise;

      const jpgBlob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error('Failed to encode flattened page.'))),
          'image/jpeg',
          quality,
        );
      });
      canvas.width = 0;
      canvas.height = 0;
      page.cleanup();

      const img = await outDoc.embedJpg(new Uint8Array(await jpgBlob.arrayBuffer()));
      const outPage = outDoc.addPage([baseVp.width, baseVp.height]);
      outPage.drawImage(img, { x: 0, y: 0, width: baseVp.width, height: baseVp.height });
    }

    const outBytes = await outDoc.save({ useObjectStreams: true });
    onProgress?.({ stage: 'done', percent: 100, message: 'Raster flattening complete.' });
    return {
      bytes: outBytes,
      pageCount: total,
      fieldsBefore: 0,
      fieldsAfter: 0,
      annotationsBefore: 0,
      annotationsAfter: 0,
      hasXfa: false,
      unsupportedWidgets: 0,
      rasterized: true,
      notes: [
        'All pages were rasterized with visible form values and annotations baked into static images.',
        'Selectable text, vector sharpness, and interactive objects were removed by rasterization.',
      ],
    };
  } finally {
    try {
      await loadingTask.destroy();
    } catch {
      // ignore
    }
  }
}

/**
 * Fallback repair attempt using PDF.js tolerant rendering when pdf-lib cannot parse
 * corrupted xref/object tables directly. Reconstructs readable pages as images.
 */
export async function repairPdfViaPdfJs(
  bytes: Uint8Array,
  priorReport: RepairReport,
  onProgress?: (progress: ProcessingProgress) => void,
): Promise<RepairReport> {
  const [pdfjs, { PDFDocument }] = await Promise.all([getPdfJs(), import('pdf-lib')]);
  const loadingTask = pdfjs.getDocument({ data: bytes.slice(), useSystemFonts: true, stopAtErrors: false });

  try {
    const src = await loadingTask.promise;
    const total = src.numPages;
    if (total === 0) {
      return priorReport;
    }

    const outDoc = await PDFDocument.create();
    let recovered = 0;
    const warnings = [...priorReport.warnings];

    for (let pageNumber = 1; pageNumber <= total; pageNumber++) {
      onProgress?.({
        stage: 'processing',
        percent: Math.round(15 + ((pageNumber - 1) / total) * 75),
        message: `Attempting tolerant recovery of page ${pageNumber} of ${total}…`,
      });
      try {
        const page = await src.getPage(pageNumber);
        const baseVp = page.getViewport({ scale: 1 });
        const vp = page.getViewport({ scale: 1.5 });
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(vp.width));
        canvas.height = Math.max(1, Math.round(vp.height));
        const ctx = canvas.getContext('2d', { alpha: false });
        if (!ctx) throw new Error('Canvas unavailable');
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvas, canvasContext: ctx, viewport: vp }).promise;
        const blob = await new Promise<Blob>((resolve, reject) => {
          canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Image encode failed'))), 'image/jpeg', 0.85);
        });
        canvas.width = 0;
        canvas.height = 0;
        page.cleanup();
        const img = await outDoc.embedJpg(new Uint8Array(await blob.arrayBuffer()));
        const outPage = outDoc.addPage([baseVp.width, baseVp.height]);
        outPage.drawImage(img, { x: 0, y: 0, width: baseVp.width, height: baseVp.height });
        recovered++;
      } catch {
        warnings.push(`Page ${pageNumber} could not be rendered during fallback recovery.`);
      }
    }

    if (recovered === 0) {
      return priorReport;
    }

    warnings.push('Recovered pages were rasterized via PDF.js tolerant rendering (selectable text/vectors could not be preserved).');
    const outBytes = await outDoc.save({ useObjectStreams: true });
    return {
      success: true,
      method: 'pdfjs-raster',
      detectedIssues: priorReport.detectedIssues,
      actionsTaken: [
        ...priorReport.actionsTaken,
        `Recovered ${recovered} of ${total} page(s) using PDF.js tolerant rendering fallback.`,
      ],
      warnings,
      originalPageCount: total,
      recoveredPageCount: recovered,
      bytes: outBytes,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ...priorReport,
      detectedIssues: [...priorReport.detectedIssues, `PDF.js fallback failed: ${msg.slice(0, 140)}`],
    };
  } finally {
    try {
      await loadingTask.destroy();
    } catch {
      // ignore
    }
  }
}

/**
 * Runs 100% local Tesseract.js OCR against selected PDF pages using bundled local
 * worker/core/language assets under `/ocr/` — ZERO external CDN requests.
 */
export async function runLocalOcrOnPdfPages(
  bytes: Uint8Array,
  pageIndices: number[],
  options: { lang?: string; scale?: number; signal?: AbortSignal } = {},
  onProgress?: (progress: ProcessingProgress) => void,
): Promise<OcrPageResult[]> {
  if (pageIndices.length === 0) {
    throw new Error('Select at least one page to run OCR.');
  }

  const lang = options.lang || 'eng';
  const scale = options.scale ?? 2.0;

  onProgress?.({ stage: 'loading', percent: 5, message: 'Initializing local OCR engine (WebAssembly)…' });

  const [pdfjs, { createWorker }] = await Promise.all([getPdfJs(), import('tesseract.js')]);

  const loadingTask = pdfjs.getDocument({ data: bytes.slice(), useSystemFonts: true });
  const worker = await createWorker(lang, 1, {
    workerPath: '/ocr/worker.min.js',
    corePath: '/ocr/',
    langPath: '/ocr/lang',
    gzip: true,
    workerBlobURL: false,
    cacheMethod: 'none',
    logger: () => {
      // Quiet internal logger; progress is emitted cleanly per page below
    },
  });

  const results: OcrPageResult[] = [];

  try {
    const doc = await loadingTask.promise;

    for (let i = 0; i < pageIndices.length; i++) {
      if (options.signal?.aborted) {
        throw new Error('OCR cancelled by user.');
      }

      const pageIndex = pageIndices[i];
      const pageNumber = pageIndex + 1;
      onProgress?.({
        stage: 'processing',
        percent: Math.round(10 + (i / pageIndices.length) * 85),
        message: `Running local OCR on page ${pageNumber} (${i + 1} of ${pageIndices.length})…`,
      });

      const page = await doc.getPage(pageNumber);
      const baseVp = page.getViewport({ scale: 1 });
      const vp = page.getViewport({ scale });

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(vp.width));
      canvas.height = Math.max(1, Math.round(vp.height));
      const ctx = canvas.getContext('2d', { alpha: false });
      if (!ctx) {
        page.cleanup();
        throw new Error('Could not initialize canvas for OCR rendering.');
      }

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas, canvasContext: ctx, viewport: vp }).promise;

      const pngBlob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Failed to snapshot page for OCR.'))), 'image/png');
      });
      const imageBytes = new Uint8Array(await pngBlob.arrayBuffer());

      const recognized = await worker.recognize(canvas, {}, { blocks: true });
      const text = recognized.data.text ?? '';
      const confidence = recognized.data.confidence ?? 0;
      const words = extractWordBoxes(recognized.data as Parameters<typeof extractWordBoxes>[0]);

      const imageWidth = canvas.width;
      const imageHeight = canvas.height;
      canvas.width = 0;
      canvas.height = 0;
      page.cleanup();

      results.push({
        pageIndex,
        pageNumber,
        text,
        confidence,
        words,
        imageWidth,
        imageHeight,
        pageWidthPt: baseVp.width,
        pageHeightPt: baseVp.height,
        imageBytes,
      });
    }

    onProgress?.({ stage: 'done', percent: 100, message: `OCR complete across ${results.length} page(s).` });
    return results;
  } finally {
    try {
      await worker.terminate();
    } catch {
      // ignore
    }
    try {
      await loadingTask.destroy();
    } catch {
      // ignore
    }
  }
}

export interface TextSpanBox {
  id: string;
  text: string;
  xPercent: number;
  yPercent: number;
  widthPercent: number;
  heightPercent: number;
}

/**
 * Extracts clickable PDF.js selectable text line/span bounding boxes for a single page
 * so Highlight PDF can highlight real text regions using the shared Edit PDF highlight engine.
 */
export async function extractPdfTextSpanBoxes(
  bytes: Uint8Array,
  pageIndex: number,
): Promise<TextSpanBox[]> {
  const pdfjs = await getPdfJs();
  const loadingTask = pdfjs.getDocument({ data: bytes.slice(), useSystemFonts: true });
  try {
    const doc = await loadingTask.promise;
    const page = await doc.getPage(pageIndex + 1);
    const vp = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    const boxes: TextSpanBox[] = [];

    for (let i = 0; i < content.items.length; i++) {
      const item = content.items[i];
      if (!('str' in item) || !item.str.trim()) continue;
      const tx = item.transform;
      const xPt = tx[4];
      const hPt = Math.max(8, Math.abs(tx[3]) || item.height || 10);
      const yBottomPt = tx[5];
      const wPt = Math.max(4, item.width || 10);

      boxes.push({
        id: `span-${pageIndex}-${i}`,
        text: item.str.trim(),
        xPercent: Math.max(0, Math.min(99, (xPt / vp.width) * 100)),
        yPercent: Math.max(0, Math.min(99, ((vp.height - yBottomPt - hPt) / vp.height) * 100)),
        widthPercent: Math.max(1, Math.min(100, (wPt / vp.width) * 100)),
        heightPercent: Math.max(1, Math.min(20, (hPt / vp.height) * 100)),
      });
    }
    page.cleanup();
    return boxes;
  } finally {
    try {
      await loadingTask.destroy();
    } catch {
      // ignore
    }
  }
}
