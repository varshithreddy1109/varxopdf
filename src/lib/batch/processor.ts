import { flattenPdfFormsBytes } from '@/lib/advanced/flatten';
import { updatePdfMetadataBytes } from '@/lib/advanced/metadata';
import { compressPdfStructuralBytes, rotatePdfPages } from '@/lib/pdf/operations';
import { formatOutputFilename, hasPdfSignature } from '@/lib/pdf/validation';
import { formatBytes } from '@/lib/utils';
import type { BatchConfig, BatchOutput } from './types';

export async function runBatchFile(
  inputBytes: Uint8Array,
  filename: string,
  config: BatchConfig,
): Promise<BatchOutput> {
  if (!hasPdfSignature(inputBytes)) {
    throw new Error('Not a valid PDF file (missing %PDF- signature).');
  }

  if (config.operation === 'rotate') {
    const { PDFDocument } = await import('pdf-lib');
    const doc = await PDFDocument.load(inputBytes, { ignoreEncryption: false });
    const count = doc.getPageCount();
    const rotationsByPage: Record<number, 0 | 90 | 180 | 270> = {};
    for (let i = 0; i < count; i++) {
      rotationsByPage[i] = config.rotateAngle;
    }
    const res = await rotatePdfPages(inputBytes, rotationsByPage);
    return {
      filename: formatOutputFilename(filename, `rotated-${config.rotateAngle}`, 'pdf'),
      bytes: res.bytes,
      mimeType: 'application/pdf',
      size: res.bytes.byteLength,
      note: `${res.pageCount} ${res.pageCount === 1 ? 'page' : 'pages'} · rotated ${config.rotateAngle}°`,
    };
  }

  if (config.operation === 'compress') {
    const res = await compressPdfStructuralBytes(inputBytes, false);
    const delta = inputBytes.byteLength - res.bytes.byteLength;
    const pct = inputBytes.byteLength > 0 ? ((delta / inputBytes.byteLength) * 100).toFixed(1) : '0';
    return {
      filename: formatOutputFilename(filename, 'compressed', 'pdf'),
      bytes: res.bytes,
      mimeType: 'application/pdf',
      size: res.bytes.byteLength,
      note: delta > 0 ? `−${pct}% (${formatBytes(res.bytes.byteLength)})` : `Structural cleanup (${formatBytes(res.bytes.byteLength)})`,
    };
  }

  if (config.operation === 'flatten') {
    const res = await flattenPdfFormsBytes(inputBytes, {
      flattenForms: true,
      annotationsMode: 'keep',
    });
    return {
      filename: formatOutputFilename(filename, 'flattened', 'pdf'),
      bytes: res.bytes,
      mimeType: 'application/pdf',
      size: res.bytes.byteLength,
      note: `Fields ${res.fieldsBefore} → ${res.fieldsAfter} · ${res.pageCount} ${res.pageCount === 1 ? 'page' : 'pages'}`,
    };
  }

  if (config.operation === 'clean-metadata') {
    const empty = {
      title: '',
      author: '',
      subject: '',
      keywords: '',
      creator: '',
      producer: '',
      creationDate: '',
      modificationDate: '',
    };
    const res = await updatePdfMetadataBytes(inputBytes, empty, { clearAll: true, removeXmp: true });
    return {
      filename: formatOutputFilename(filename, 'metadata-cleaned', 'pdf'),
      bytes: res.bytes,
      mimeType: 'application/pdf',
      size: res.bytes.byteLength,
      note: res.removedXmp ? 'Info + XMP stripped' : 'Info stripped',
    };
  }

  // Browser-only PDF to Text via PDF.js
  const { extractPdfStructuredContent } = await import('@/lib/convert/pdfExtract');
  const pages = await extractPdfStructuredContent(inputBytes);
  const text = pages
    .map((p, idx) => `--- Page ${idx + 1} ---\n${p.plainText.trim()}`)
    .join('\n\n')
    .trim();
  const txtBytes = new TextEncoder().encode(text);
  return {
    filename: formatOutputFilename(filename, 'text', 'pdf').replace(/\.pdf$/, '.txt'),
    bytes: txtBytes,
    mimeType: 'text/plain;charset=utf-8',
    size: txtBytes.byteLength,
    note: `${pages.length} ${pages.length === 1 ? 'page' : 'pages'} · ${text.length.toLocaleString()} chars`,
  };
}

/**
 * Packages completed batch outputs into a single ZIP archive using fflate.
 * Deduplicates filenames automatically so identically named files never overwrite each other.
 */
export async function buildBatchZipBytes(outputs: BatchOutput[]): Promise<Uint8Array> {
  if (outputs.length === 0) {
    throw new Error('No completed files to package into ZIP.');
  }
  const { zipSync } = await import('fflate');
  const files: Record<string, Uint8Array> = {};
  const seen = new Map<string, number>();

  for (const out of outputs) {
    const base = out.filename;
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    const uniqueName =
      count === 0
        ? base
        : base.replace(/(\.[^.]+)$/, `-${count + 1}$1`);
    files[uniqueName] = out.bytes;
  }

  return zipSync(files, { level: 6 });
}
