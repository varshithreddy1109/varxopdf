import type {
  ImagesToPdfOptions,
  MarginPreset,
  PageSizePreset,
  ProcessingProgress,
  RotationAngle,
} from './types';
import { hasPdfSignature, normalizeRotation, sanitizeFilename, stripFileExtension } from './validation';

const PAGE_DIMENSIONS_PT: Record<Exclude<PageSizePreset, 'fit'>, [number, number]> = {
  a4: [595.28, 841.89],
  letter: [612, 792],
  legal: [612, 1008],
};

const MARGIN_POINTS: Record<MarginPreset, number> = {
  none: 0,
  small: 24,
  medium: 48,
};

type ProgressCallback = (progress: ProcessingProgress) => void;

function emit(onProgress: ProgressCallback | undefined, progress: ProcessingProgress): void {
  onProgress?.(progress);
}

async function loadPdfLib() {
  return import('pdf-lib');
}

async function loadPdfDocumentOrThrow(
  bytes: Uint8Array,
  label: string,
): Promise<import('pdf-lib').PDFDocument> {
  if (!hasPdfSignature(bytes)) {
    throw new Error(`“${label}” does not appear to be a valid PDF document.`);
  }
  const { PDFDocument } = await loadPdfLib();
  try {
    return await PDFDocument.load(bytes, { ignoreEncryption: false });
  } catch (error) {
    const message = error instanceof Error ? error.message.toLowerCase() : '';
    if (message.includes('encrypted') || message.includes('password')) {
      throw new Error(
        `“${label}” is password-protected. Unlock the PDF before using this tool.`,
      );
    }
    throw new Error(`Could not read “${label}”. The file may be corrupted or unsupported.`);
  }
}

export async function inspectPdfBytes(
  bytes: Uint8Array,
  label: string,
): Promise<{ pageCount: number }> {
  const doc = await loadPdfDocumentOrThrow(bytes, label);
  const pageCount = doc.getPageCount();
  if (pageCount === 0) {
    throw new Error(`“${label}” contains no pages.`);
  }
  return { pageCount };
}

export async function mergePdfBuffers(
  files: Array<{ name: string; bytes: Uint8Array }>,
  onProgress?: ProgressCallback,
): Promise<{ bytes: Uint8Array; pageCount: number }> {
  if (files.length < 2) {
    throw new Error('Select at least two PDF files to merge.');
  }

  emit(onProgress, {
    stage: 'loading',
    percent: 5,
    message: 'Initializing PDF engine…',
  });

  const { PDFDocument } = await loadPdfLib();
  const mergedDoc = await PDFDocument.create();
  let totalPages = 0;

  for (let i = 0; i < files.length; i++) {
    const entry = files[i];
    const pct = Math.round(10 + (i / files.length) * 75);
    emit(onProgress, {
      stage: 'processing',
      percent: pct,
      message: `Merging file ${i + 1} of ${files.length}: ${entry.name}…`,
    });

    const sourceDoc = await loadPdfDocumentOrThrow(entry.bytes, entry.name);
    const copiedPages = await mergedDoc.copyPages(sourceDoc, sourceDoc.getPageIndices());
    for (const page of copiedPages) {
      mergedDoc.addPage(page);
      totalPages += 1;
    }
  }

  emit(onProgress, {
    stage: 'packaging',
    percent: 92,
    message: 'Finalizing merged PDF…',
  });

  const output = await mergedDoc.save({ useObjectStreams: true });
  emit(onProgress, { stage: 'done', percent: 100, message: 'Merge complete.' });
  return { bytes: output, pageCount: totalPages };
}

export async function extractPdfPages(
  bytes: Uint8Array,
  pageIndices: number[],
  onProgress?: ProgressCallback,
): Promise<{ bytes: Uint8Array; pageCount: number }> {
  if (pageIndices.length === 0) {
    throw new Error('Select at least one page to extract.');
  }

  emit(onProgress, { stage: 'loading', percent: 15, message: 'Reading source PDF…' });
  const { PDFDocument } = await loadPdfLib();
  const sourceDoc = await loadPdfDocumentOrThrow(bytes, 'document.pdf');
  const maxIndex = sourceDoc.getPageCount() - 1;

  for (const index of pageIndices) {
    if (index < 0 || index > maxIndex) {
      throw new Error(`Page ${index + 1} is out of bounds.`);
    }
  }

  emit(onProgress, {
    stage: 'processing',
    percent: 55,
    message: `Extracting ${pageIndices.length} page${pageIndices.length === 1 ? '' : 's'}…`,
  });

  const targetDoc = await PDFDocument.create();
  const copiedPages = await targetDoc.copyPages(sourceDoc, pageIndices);
  for (const page of copiedPages) {
    targetDoc.addPage(page);
  }

  emit(onProgress, { stage: 'packaging', percent: 90, message: 'Saving extracted PDF…' });
  const output = await targetDoc.save({ useObjectStreams: true });
  emit(onProgress, { stage: 'done', percent: 100, message: 'Extraction complete.' });
  return { bytes: output, pageCount: copiedPages.length };
}

export async function splitPdfToZip(
  bytes: Uint8Array,
  baseName: string,
  pageIndices: number[],
  onProgress?: ProgressCallback,
): Promise<{ bytes: Uint8Array; fileCount: number }> {
  if (pageIndices.length === 0) {
    throw new Error('Select at least one page to split.');
  }

  emit(onProgress, { stage: 'loading', percent: 10, message: 'Reading source PDF…' });
  const { PDFDocument } = await loadPdfLib();
  const { zipSync } = await import('fflate');

  const sourceDoc = await loadPdfDocumentOrThrow(bytes, `${baseName}.pdf`);
  const totalSourcePages = sourceDoc.getPageCount();
  const safeBase = sanitizeFilename(stripFileExtension(baseName));
  const padWidth = String(totalSourcePages).length;

  const archiveEntries: Record<string, Uint8Array> = {};

  for (let i = 0; i < pageIndices.length; i++) {
    const pageIndex = pageIndices[i];
    if (pageIndex < 0 || pageIndex >= totalSourcePages) {
      throw new Error(`Page ${pageIndex + 1} is out of bounds.`);
    }

    const pct = Math.round(15 + (i / pageIndices.length) * 65);
    emit(onProgress, {
      stage: 'processing',
      percent: pct,
      message: `Creating PDF for page ${pageIndex + 1} (${i + 1} of ${pageIndices.length})…`,
    });

    const singleDoc = await PDFDocument.create();
    const [copied] = await singleDoc.copyPages(sourceDoc, [pageIndex]);
    singleDoc.addPage(copied);
    const pageLabel = String(pageIndex + 1).padStart(padWidth, '0');
    archiveEntries[`${safeBase}-page-${pageLabel}.pdf`] = await singleDoc.save({
      useObjectStreams: true,
    });
  }

  emit(onProgress, {
    stage: 'packaging',
    percent: 90,
    message: 'Bundling individual PDFs into ZIP…',
  });

  // PDFs are already compressed internally, so level 0 avoids slow re-compression
  const zipBytes = zipSync(archiveEntries, { level: 0 });
  emit(onProgress, { stage: 'done', percent: 100, message: 'Split complete.' });
  return { bytes: zipBytes, fileCount: pageIndices.length };
}

export async function rotatePdfPages(
  bytes: Uint8Array,
  rotationsByPage: Record<number, RotationAngle>,
  onProgress?: ProgressCallback,
): Promise<{ bytes: Uint8Array; pageCount: number }> {
  emit(onProgress, { stage: 'loading', percent: 15, message: 'Reading source PDF…' });
  const { degrees } = await loadPdfLib();
  const doc = await loadPdfDocumentOrThrow(bytes, 'document.pdf');
  const pages = doc.getPages();

  emit(onProgress, {
    stage: 'processing',
    percent: 55,
    message: `Applying rotations across ${pages.length} page${pages.length === 1 ? '' : 's'}…`,
  });

  for (let i = 0; i < pages.length; i++) {
    const delta = normalizeRotation(rotationsByPage[i] ?? 0);
    if (delta !== 0) {
      const current = pages[i].getRotation().angle;
      const next = normalizeRotation(current + delta);
      pages[i].setRotation(degrees(next));
    }
  }

  emit(onProgress, { stage: 'packaging', percent: 90, message: 'Saving rotated PDF…' });
  const output = await doc.save({ useObjectStreams: true });
  emit(onProgress, { stage: 'done', percent: 100, message: 'Rotation complete.' });
  return { bytes: output, pageCount: pages.length };
}

export async function organizePdfPages(
  bytes: Uint8Array,
  pageOrder: number[],
  onProgress?: ProgressCallback,
): Promise<{ bytes: Uint8Array; pageCount: number }> {
  if (pageOrder.length === 0) {
    throw new Error('Keep at least one page before exporting the document.');
  }

  emit(onProgress, { stage: 'loading', percent: 15, message: 'Reading source PDF…' });
  const { PDFDocument } = await loadPdfLib();
  const sourceDoc = await loadPdfDocumentOrThrow(bytes, 'document.pdf');
  const maxIndex = sourceDoc.getPageCount() - 1;

  for (const index of pageOrder) {
    if (index < 0 || index > maxIndex) {
      throw new Error(`Page ${index + 1} is out of bounds.`);
    }
  }

  emit(onProgress, {
    stage: 'processing',
    percent: 55,
    message: `Rebuilding ${pageOrder.length} page${pageOrder.length === 1 ? '' : 's'} in chosen order…`,
  });

  const outputDoc = await PDFDocument.create();
  const copiedPages = await outputDoc.copyPages(sourceDoc, pageOrder);
  for (const page of copiedPages) {
    outputDoc.addPage(page);
  }

  emit(onProgress, { stage: 'packaging', percent: 90, message: 'Saving organized PDF…' });
  const output = await outputDoc.save({ useObjectStreams: true });
  emit(onProgress, { stage: 'done', percent: 100, message: 'Organization complete.' });
  return { bytes: output, pageCount: copiedPages.length };
}

export async function imagesToPdfBytes(
  images: Array<{
    name: string;
    mimeType: 'image/jpeg' | 'image/png';
    bytes: Uint8Array;
  }>,
  options: ImagesToPdfOptions,
  onProgress?: ProgressCallback,
): Promise<{ bytes: Uint8Array; pageCount: number }> {
  if (images.length === 0) {
    throw new Error('Add at least one JPG or PNG image.');
  }

  emit(onProgress, {
    stage: 'loading',
    percent: 10,
    message: 'Initializing PDF generator…',
  });

  const { PDFDocument } = await loadPdfLib();
  const doc = await PDFDocument.create();
  const marginPt = MARGIN_POINTS[options.margin];

  for (let i = 0; i < images.length; i++) {
    const img = images[i];
    const pct = Math.round(12 + (i / images.length) * 75);
    emit(onProgress, {
      stage: 'processing',
      percent: pct,
      message: `Embedding image ${i + 1} of ${images.length}: ${img.name}…`,
    });

    let embedded;
    try {
      embedded =
        img.mimeType === 'image/png'
          ? await doc.embedPng(img.bytes)
          : await doc.embedJpg(img.bytes);
    } catch {
      throw new Error(`Could not embed “${img.name}”. Verify it is a valid JPG or PNG file.`);
    }

    const imgWidth = embedded.width;
    const imgHeight = embedded.height;

    let pageWidth: number;
    let pageHeight: number;

    if (options.pageSize === 'fit') {
      pageWidth = imgWidth + marginPt * 2;
      pageHeight = imgHeight + marginPt * 2;
    } else {
      const [baseW, baseH] = PAGE_DIMENSIONS_PT[options.pageSize];
      const isLandscape =
        options.orientation === 'landscape' ||
        (options.orientation === 'auto' && imgWidth > imgHeight);
      pageWidth = isLandscape ? baseH : baseW;
      pageHeight = isLandscape ? baseW : baseH;
    }

    const page = doc.addPage([pageWidth, pageHeight]);
    const availableW = Math.max(pageWidth - marginPt * 2, 1);
    const availableH = Math.max(pageHeight - marginPt * 2, 1);

    const scale =
      options.pageSize === 'fit'
        ? 1
        : Math.min(availableW / imgWidth, availableH / imgHeight);

    const drawW = imgWidth * scale;
    const drawH = imgHeight * scale;
    const x = (pageWidth - drawW) / 2;
    const y = (pageHeight - drawH) / 2;

    page.drawImage(embedded, {
      x,
      y,
      width: drawW,
      height: drawH,
    });
  }

  emit(onProgress, { stage: 'packaging', percent: 92, message: 'Saving PDF document…' });
  const output = await doc.save({ useObjectStreams: true });
  emit(onProgress, { stage: 'done', percent: 100, message: 'PDF generated.' });
  return { bytes: output, pageCount: images.length };
}

function parseHexColor(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) {
    return { r: 0.04, g: 0.08, b: 0.15 }; // navy fallback
  }
  return {
    r: Number.parseInt(clean.slice(0, 2), 16) / 255,
    g: Number.parseInt(clean.slice(2, 4), 16) / 255,
    b: Number.parseInt(clean.slice(4, 6), 16) / 255,
  };
}

function formatNumberLabel(
  displayNumber: number,
  totalDisplay: number,
  format: import('./types').PageNumberFormat,
): string {
  switch (format) {
    case 'page-n':
      return `Page ${displayNumber}`;
    case 'n-of-total':
      return `${displayNumber} / ${totalDisplay}`;
    case 'page-n-of-total':
      return `Page ${displayNumber} of ${totalDisplay}`;
    case 'number':
    default:
      return `${displayNumber}`;
  }
}

/**
 * Performs genuine lossless structural PDF optimization (object-stream compression,
 * optional metadata stripping). Never fakes size reduction; returns actual saved bytes.
 */
export async function compressPdfStructuralBytes(
  bytes: Uint8Array,
  stripMetadata: boolean,
  onProgress?: ProgressCallback,
): Promise<{ bytes: Uint8Array; pageCount: number }> {
  emit(onProgress, { stage: 'loading', percent: 20, message: 'Analyzing PDF structure…' });
  const doc = await loadPdfDocumentOrThrow(bytes, 'document.pdf');
  const pageCount = doc.getPageCount();

  if (stripMetadata) {
    emit(onProgress, {
      stage: 'processing',
      percent: 50,
      message: 'Stripping document metadata…',
    });
    doc.setTitle('');
    doc.setAuthor('');
    doc.setSubject('');
    doc.setKeywords([]);
    doc.setProducer('');
    doc.setCreator('');
  } else {
    emit(onProgress, {
      stage: 'processing',
      percent: 50,
      message: 'Repacking objects with compressed streams…',
    });
  }

  emit(onProgress, { stage: 'packaging', percent: 85, message: 'Writing optimized PDF…' });
  const output = await doc.save({
    useObjectStreams: true,
    addDefaultPage: false,
  });

  emit(onProgress, { stage: 'done', percent: 100, message: 'Optimization complete.' });
  return { bytes: output, pageCount };
}

/**
 * Stamps formatted page numbers across selected pages while preserving source content.
 */
export async function addPageNumbersBytes(
  bytes: Uint8Array,
  options: import('./types').PageNumberOptions,
  onProgress?: ProgressCallback,
): Promise<{ bytes: Uint8Array; pageCount: number }> {
  emit(onProgress, { stage: 'loading', percent: 15, message: 'Reading source PDF…' });
  const { StandardFonts, rgb } = await loadPdfLib();
  const doc = await loadPdfDocumentOrThrow(bytes, 'document.pdf');
  const pages = doc.getPages();
  const totalPages = pages.length;

  const targetIndices =
    options.pageIndices.length > 0
      ? options.pageIndices.filter((idx) => idx >= 0 && idx < totalPages)
      : pages.map((_, i) => i);

  if (targetIndices.length === 0) {
    throw new Error('Select at least one valid page to number.');
  }

  const font = await doc.embedFont(StandardFonts.Helvetica);
  const fontSize = Math.max(6, Math.min(72, options.fontSize));
  const margin = Math.max(4, Math.min(144, options.margin));
  const totalDisplay = options.startNumber + targetIndices.length - 1;

  emit(onProgress, {
    stage: 'processing',
    percent: 50,
    message: `Numbering ${targetIndices.length} page${targetIndices.length === 1 ? '' : 's'}…`,
  });

  for (let i = 0; i < targetIndices.length; i++) {
    const pageIndex = targetIndices[i];
    const page = pages[pageIndex];
    const { width, height } = page.getSize();
    const displayNum = options.startNumber + i;
    const text = formatNumberLabel(displayNum, totalDisplay, options.format);
    const textWidth = font.widthOfTextAtSize(text, fontSize);

    let x = (width - textWidth) / 2;
    if (options.position.endsWith('left')) {
      x = margin;
    } else if (options.position.endsWith('right')) {
      x = width - textWidth - margin;
    }

    const y = options.position.startsWith('top') ? height - margin - fontSize : margin;

    page.drawText(text, {
      x: Math.max(4, Math.min(x, width - textWidth - 4)),
      y: Math.max(4, Math.min(y, height - fontSize - 4)),
      size: fontSize,
      font,
      color: rgb(0.07, 0.13, 0.24),
    });
  }

  emit(onProgress, { stage: 'packaging', percent: 90, message: 'Saving numbered PDF…' });
  const output = await doc.save({ useObjectStreams: true });
  emit(onProgress, { stage: 'done', percent: 100, message: 'Page numbers applied.' });
  return { bytes: output, pageCount: totalPages };
}

/**
 * Adds a text or image watermark onto selected pages while preserving existing content.
 */
export async function watermarkPdfBytes(
  bytes: Uint8Array,
  options: import('./types').WatermarkOptions,
  onProgress?: ProgressCallback,
): Promise<{ bytes: Uint8Array; pageCount: number }> {
  emit(onProgress, { stage: 'loading', percent: 15, message: 'Reading source PDF…' });
  const { StandardFonts, degrees, rgb } = await loadPdfLib();
  const doc = await loadPdfDocumentOrThrow(bytes, 'document.pdf');
  const pages = doc.getPages();
  const totalPages = pages.length;

  const targetIndices =
    options.pageIndices.length > 0
      ? options.pageIndices.filter((idx) => idx >= 0 && idx < totalPages)
      : pages.map((_, i) => i);

  if (targetIndices.length === 0) {
    throw new Error('Select at least one valid page to watermark.');
  }

  const opacity = Math.max(0.05, Math.min(1, options.opacity));
  const rotate = degrees(options.rotation);

  if (options.mode === 'text') {
    const label = options.text.trim();
    if (!label) {
      throw new Error('Enter watermark text before applying.');
    }
    const font = await doc.embedFont(StandardFonts.HelveticaBold);
    const color = parseHexColor(options.colorHex);
    const pdfColor = rgb(color.r, color.g, color.b);

    emit(onProgress, {
      stage: 'processing',
      percent: 50,
      message: `Applying text watermark to ${targetIndices.length} page${targetIndices.length === 1 ? '' : 's'}…`,
    });

    for (const pageIndex of targetIndices) {
      const page = pages[pageIndex];
      const { width, height } = page.getSize();
      const size = Math.max(8, Math.min(160, options.fontSize));
      const textWidth = font.widthOfTextAtSize(label, size);
      const rad = (options.rotation * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);

      const drawCenteredAt = (cx: number, cy: number) => {
        // Compute bottom-left origin so rotated text pivots cleanly around (cx, cy)
        const halfW = textWidth / 2;
        const halfH = size * 0.35;
        const x = cx - halfW * cos + halfH * sin;
        const y = cy - halfW * sin - halfH * cos;
        page.drawText(label, { x, y, size, font, color: pdfColor, opacity, rotate });
      };

      if (options.position === 'tile') {
        const stepX = Math.max(textWidth + 70, width / 2.2);
        const stepY = Math.max(size + 90, height / 3.2);
        for (let cy = stepY * 0.5; cy < height; cy += stepY) {
          for (let cx = stepX * 0.5; cx < width; cx += stepX) {
            drawCenteredAt(cx, cy);
          }
        }
      } else {
        const pad = 42;
        const cx =
          options.position === 'top-left' || options.position === 'bottom-left'
            ? pad + textWidth * 0.45
            : options.position === 'top-right' || options.position === 'bottom-right'
              ? width - pad - textWidth * 0.45
              : width / 2;
        const cy =
          options.position === 'top-left' || options.position === 'top-right'
            ? height - pad - size * 0.5
            : options.position === 'bottom-left' || options.position === 'bottom-right'
              ? pad + size * 0.5
              : height / 2;
        drawCenteredAt(cx, cy);
      }
    }
  } else {
    emit(onProgress, {
      stage: 'processing',
      percent: 45,
      message: 'Embedding watermark image…',
    });
    const embedded =
      options.mimeType === 'image/png'
        ? await doc.embedPng(options.imageBytes)
        : await doc.embedJpg(options.imageBytes);

    const aspect = embedded.height / Math.max(embedded.width, 1);

    for (const pageIndex of targetIndices) {
      const page = pages[pageIndex];
      const { width, height } = page.getSize();
      const targetW = Math.max(24, width * Math.max(0.05, Math.min(0.95, options.scale)));
      const targetH = targetW * aspect;

      const drawAtCenter = (cx: number, cy: number) => {
        const rad = (options.rotation * Math.PI) / 180;
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);
        const halfW = targetW / 2;
        const halfH = targetH / 2;
        page.drawImage(embedded, {
          x: cx - halfW * cos + halfH * sin,
          y: cy - halfW * sin - halfH * cos,
          width: targetW,
          height: targetH,
          opacity,
          rotate,
        });
      };

      if (options.position === 'tile') {
        const stepX = Math.max(targetW + 48, width / 2.1);
        const stepY = Math.max(targetH + 48, height / 2.8);
        for (let cy = stepY * 0.5; cy < height; cy += stepY) {
          for (let cx = stepX * 0.5; cx < width; cx += stepX) {
            drawAtCenter(cx, cy);
          }
        }
      } else {
        const pad = 32;
        const cx =
          options.position === 'top-left' || options.position === 'bottom-left'
            ? pad + targetW / 2
            : options.position === 'top-right' || options.position === 'bottom-right'
              ? width - pad - targetW / 2
              : width / 2;
        const cy =
          options.position === 'top-left' || options.position === 'top-right'
            ? height - pad - targetH / 2
            : options.position === 'bottom-left' || options.position === 'bottom-right'
              ? pad + targetH / 2
              : height / 2;
        drawAtCenter(cx, cy);
      }
    }
  }

  emit(onProgress, { stage: 'packaging', percent: 90, message: 'Saving watermarked PDF…' });
  const output = await doc.save({ useObjectStreams: true });
  emit(onProgress, { stage: 'done', percent: 100, message: 'Watermark applied.' });
  return { bytes: output, pageCount: totalPages };
}

/**
 * Places one or more JPG/PNG images onto chosen pages of an existing PDF.
 */
export async function addImagesToPdfBytes(
  bytes: Uint8Array,
  placements: Array<{
    name: string;
    mimeType: 'image/jpeg' | 'image/png';
    bytes: Uint8Array;
    pageIndex: number;
    xPercent: number;
    yPercent: number;
    widthPercent: number;
    opacity: number;
  }>,
  onProgress?: ProgressCallback,
): Promise<{ bytes: Uint8Array; pageCount: number }> {
  if (placements.length === 0) {
    throw new Error('Add at least one image to place on the PDF.');
  }

  emit(onProgress, { stage: 'loading', percent: 15, message: 'Reading target PDF…' });
  const doc = await loadPdfDocumentOrThrow(bytes, 'document.pdf');
  const pages = doc.getPages();
  const totalPages = pages.length;

  for (let i = 0; i < placements.length; i++) {
    const item = placements[i];
    if (item.pageIndex < 0 || item.pageIndex >= totalPages) {
      throw new Error(`Target page ${item.pageIndex + 1} for “${item.name}” is out of bounds.`);
    }

    const pct = Math.round(20 + (i / placements.length) * 65);
    emit(onProgress, {
      stage: 'processing',
      percent: pct,
      message: `Placing image ${i + 1} of ${placements.length}: ${item.name}…`,
    });

    let embedded;
    try {
      embedded =
        item.mimeType === 'image/png'
          ? await doc.embedPng(item.bytes)
          : await doc.embedJpg(item.bytes);
    } catch {
      throw new Error(`Could not embed “${item.name}”. Verify it is a valid JPG or PNG file.`);
    }

    const page = pages[item.pageIndex];
    const { width: pageW, height: pageH } = page.getSize();
    const aspect = embedded.height / Math.max(embedded.width, 1);

    const drawW = Math.max(8, pageW * (Math.max(5, Math.min(100, item.widthPercent)) / 100));
    const drawH = drawW * aspect;

    // UI coordinates use center (xPercent, yPercent from TOP); PDF origin is bottom-left
    const centerX = pageW * (Math.max(0, Math.min(100, item.xPercent)) / 100);
    const centerYFromTop = pageH * (Math.max(0, Math.min(100, item.yPercent)) / 100);
    const x = centerX - drawW / 2;
    const y = pageH - centerYFromTop - drawH / 2;

    page.drawImage(embedded, {
      x,
      y,
      width: drawW,
      height: drawH,
      opacity: Math.max(0.1, Math.min(1, item.opacity)),
    });
  }

  emit(onProgress, { stage: 'packaging', percent: 92, message: 'Saving updated PDF…' });
  const output = await doc.save({ useObjectStreams: true });
  emit(onProgress, { stage: 'done', percent: 100, message: 'Images added to PDF.' });
  return { bytes: output, pageCount: totalPages };
}
