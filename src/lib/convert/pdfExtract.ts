import type {
  ExtractedLine,
  ExtractedPageContent,
  ExtractedTextRun,
  PngResolutionScale,
  RenderedPngPage,
} from './types';
import type { ProcessingProgress } from '@/lib/pdf/types';

let pdfjsPromise: Promise<typeof import('pdfjs-dist')> | null = null;

async function getPdfJs() {
  if (!pdfjsPromise) {
    pdfjsPromise = (async () => {
      const [pdfjs, workerMod] = await Promise.all([
        import('pdfjs-dist'),
        import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
      ]);
      pdfjs.GlobalWorkerOptions.workerSrc = workerMod.default;
      return pdfjs;
    })();
  }
  return pdfjsPromise;
}

function median(values: number[]): number {
  if (values.length === 0) return 11;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

/**
 * Extracts structured text lines, inferred headings, paragraphs, and table-like
 * rows from every selected page of a PDF using PDF.js coordinate positions.
 */
export async function extractPdfStructuredContent(
  bytes: Uint8Array,
  onProgress?: (progress: ProcessingProgress) => void,
): Promise<ExtractedPageContent[]> {
  onProgress?.({ stage: 'loading', percent: 10, message: 'Loading PDF text extractor…' });
  const pdfjs = await getPdfJs();
  const loadingTask = pdfjs.getDocument({
    data: bytes.slice(),
    useSystemFonts: true,
  });

  try {
    const doc = await loadingTask.promise;
    const totalPages = doc.numPages;
    const pages: ExtractedPageContent[] = [];

    for (let pageNumber = 1; pageNumber <= totalPages; pageNumber++) {
      onProgress?.({
        stage: 'processing',
        percent: Math.round(15 + (pageNumber / totalPages) * 65),
        message: `Extracting text from page ${pageNumber} of ${totalPages}…`,
      });

      const page = await doc.getPage(pageNumber);
      const viewport = page.getViewport({ scale: 1 });
      const textContent = await page.getTextContent();

      const runs: ExtractedTextRun[] = [];
      for (const item of textContent.items) {
        if (!('str' in item)) continue;
        const str = item.str;
        if (!str || !str.trim()) continue;
        const tx = item.transform;
        const fontSize = Math.max(4, Math.hypot(tx[0], tx[1]) || item.height || 10);
        runs.push({
          text: str,
          x: tx[4],
          y: tx[5],
          width: item.width || 0,
          height: item.height || fontSize,
          fontSize,
        });
      }

      const bodySize = median(runs.map((r) => r.fontSize));

      // Group runs into horizontal lines by Y tolerance
      const sorted = [...runs].sort((a, b) => (Math.abs(b.y - a.y) > 3 ? b.y - a.y : a.x - b.x));
      const grouped: ExtractedTextRun[][] = [];
      for (const run of sorted) {
        const last = grouped[grouped.length - 1];
        if (last && Math.abs(last[0].y - run.y) <= Math.max(3, run.fontSize * 0.45)) {
          last.push(run);
        } else {
          grouped.push([run]);
        }
      }

      const lines: ExtractedLine[] = [];
      for (let i = 0; i < grouped.length; i++) {
        const lineRuns = grouped[i].sort((a, b) => a.x - b.x);
        const avgFont = lineRuns.reduce((s, r) => s + r.fontSize, 0) / lineRuns.length;
        const y = lineRuns[0].y;
        const gapBefore = i === 0 ? 0 : Math.abs(grouped[i - 1][0].y - y);

        // Split into table cells when horizontal gaps are noticeably wide
        const cells: string[] = [];
        let currentCell = lineRuns[0].text;
        let fullText = lineRuns[0].text;

        for (let r = 1; r < lineRuns.length; r++) {
          const prev = lineRuns[r - 1];
          const curr = lineRuns[r];
          const gap = curr.x - (prev.x + prev.width);
          if (gap > Math.max(18, avgFont * 1.6)) {
            cells.push(currentCell.trim());
            currentCell = curr.text;
            fullText += `   ${curr.text}`;
          } else if (gap > Math.max(1.5, avgFont * 0.16)) {
            currentCell += ` ${curr.text}`;
            fullText += ` ${curr.text}`;
          } else {
            currentCell += curr.text;
            fullText += curr.text;
          }
        }
        if (currentCell.trim()) cells.push(currentCell.trim());

        lines.push({
          y,
          text: fullText.replace(/\s+/g, ' ').trim(),
          cells,
          fontSize: avgFont,
          isHeading: avgFont >= bodySize * 1.28 && fullText.trim().length <= 120,
          gapBefore,
        });
      }

      // Group consecutive body lines into paragraphs
      const paragraphs: Array<{ text: string; isHeading: boolean }> = [];
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (!line.text) continue;
        if (line.isHeading) {
          paragraphs.push({ text: line.text, isHeading: true });
          continue;
        }
        const prevPara = paragraphs[paragraphs.length - 1];
        const prevLine = i > 0 ? lines[i - 1] : null;
        const shouldJoin =
          prevPara &&
          !prevPara.isHeading &&
          prevLine &&
          !prevLine.isHeading &&
          line.gapBefore < Math.max(18, bodySize * 1.85) &&
          line.cells.length === 1 &&
          prevLine.cells.length === 1;

        if (shouldJoin) {
          prevPara.text = `${prevPara.text} ${line.text}`;
        } else {
          paragraphs.push({ text: line.text, isHeading: false });
        }
      }

      const rows = lines.map((l) => (l.cells.length > 0 ? l.cells : [l.text]));
      const plainText = lines.map((l) => l.text).join('\n');

      page.cleanup();
      pages.push({
        pageIndex: pageNumber - 1,
        width: viewport.width,
        height: viewport.height,
        lines,
        paragraphs,
        rows,
        plainText,
      });
    }

    return pages;
  } finally {
    try {
      await loadingTask.destroy();
    } catch {
      // Ignore teardown errors
    }
  }
}

/**
 * Renders selected PDF pages to lossless PNG Blobs via PDF.js canvas rendering.
 */
export async function renderPdfToPngPages(
  bytes: Uint8Array,
  options: {
    pageIndices: number[];
    baseName: string;
    scale: PngResolutionScale;
    signal?: AbortSignal;
    onProgress?: (progress: ProcessingProgress) => void;
    onPage?: (page: RenderedPngPage) => void;
  },
): Promise<RenderedPngPage[]> {
  const { pageIndices, baseName, scale, signal, onProgress, onPage } = options;
  const pdfjs = await getPdfJs();
  const safeBase = baseName.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9._-]+/g, '-') || 'page';

  const loadingTask = pdfjs.getDocument({
    data: bytes.slice(),
    useSystemFonts: true,
  });

  const results: RenderedPngPage[] = [];

  try {
    const doc = await loadingTask.promise;
    const totalPages = doc.numPages;
    const targets = pageIndices.filter((i) => i >= 0 && i < totalPages);
    const padWidth = String(totalPages).length;

    for (let i = 0; i < targets.length; i++) {
      if (signal?.aborted) break;
      const pageIndex = targets[i];
      const pageNumber = pageIndex + 1;
      const page = await doc.getPage(pageNumber);
      const viewport = page.getViewport({ scale });

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));
      const ctx = canvas.getContext('2d', { alpha: false });
      if (!ctx) {
        page.cleanup();
        throw new Error('Could not create canvas context for PNG rendering.');
      }

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas, canvasContext: ctx, viewport }).promise;

      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error('Failed to encode PNG image.'))),
          'image/png',
        );
      });

      const width = canvas.width;
      const height = canvas.height;
      canvas.width = 0;
      canvas.height = 0;
      page.cleanup();

      const pageOut: RenderedPngPage = {
        pageIndex,
        blob,
        url: URL.createObjectURL(blob),
        width,
        height,
        size: blob.size,
        filename: `${safeBase}-page-${String(pageNumber).padStart(padWidth, '0')}.png`,
      };

      results.push(pageOut);
      onPage?.(pageOut);

      onProgress?.({
        stage: 'rendering',
        percent: Math.round(((i + 1) / targets.length) * 100),
        message: `Rendered page ${i + 1} of ${targets.length} to PNG…`,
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
 * Renders PDF pages as JPEG Uint8Arrays (used by PDF → PowerPoint and
 * scanned-page fallback inside PDF → Word).
 */
export async function renderPdfPagesToJpegBytes(
  bytes: Uint8Array,
  scale: number,
  jpegQuality: number,
  onProgress?: (progress: ProcessingProgress) => void,
): Promise<Array<{ pageIndex: number; width: number; height: number; bytes: Uint8Array; dataUrl: string }>> {
  const pdfjs = await getPdfJs();
  const loadingTask = pdfjs.getDocument({
    data: bytes.slice(),
    useSystemFonts: true,
  });

  try {
    const doc = await loadingTask.promise;
    const totalPages = doc.numPages;
    const out: Array<{ pageIndex: number; width: number; height: number; bytes: Uint8Array; dataUrl: string }> = [];

    for (let pageNumber = 1; pageNumber <= totalPages; pageNumber++) {
      onProgress?.({
        stage: 'rendering',
        percent: Math.round(10 + (pageNumber / totalPages) * 70),
        message: `Rendering slide image ${pageNumber} of ${totalPages}…`,
      });

      const page = await doc.getPage(pageNumber);
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));
      const ctx = canvas.getContext('2d', { alpha: false });
      if (!ctx) {
        page.cleanup();
        throw new Error('Could not initialize canvas for PDF rendering.');
      }

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas, canvasContext: ctx, viewport }).promise;

      const dataUrl = canvas.toDataURL('image/jpeg', jpegQuality);
      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error('Failed to encode slide image.'))),
          'image/jpeg',
          jpegQuality,
        );
      });
      const bytesOut = new Uint8Array(await blob.arrayBuffer());
      const width = canvas.width;
      const height = canvas.height;
      canvas.width = 0;
      canvas.height = 0;
      page.cleanup();

      out.push({ pageIndex: pageNumber - 1, width, height, bytes: bytesOut, dataUrl });
    }

    return out;
  } finally {
    try {
      await loadingTask.destroy();
    } catch {
      // Ignore teardown errors
    }
  }
}
