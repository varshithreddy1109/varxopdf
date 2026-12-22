import type { MetadataInspectionResult, MetadataUpdateResult, PdfMetadataFields } from './types';
import { hasPdfSignature } from '@/lib/pdf/validation';

function formatDateIso(d: Date | undefined): string {
  if (!d || Number.isNaN(d.getTime())) return '';
  return d.toISOString();
}

function parseDateOptional(value: string): Date | undefined {
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

async function readXmpInfo(doc: import('pdf-lib').PDFDocument): Promise<{ hasXmp: boolean; byteLength: number; preview: string }> {
  const { PDFName, PDFRawStream } = await import('pdf-lib');
  const metaRef = doc.catalog.get(PDFName.of('Metadata'));
  if (!metaRef) {
    return { hasXmp: false, byteLength: 0, preview: '' };
  }
  try {
    const resolved = doc.catalog.lookup(PDFName.of('Metadata'));
    if (resolved instanceof PDFRawStream) {
      const raw = resolved.contents;
      const decoded = new TextDecoder('utf-8', { fatal: false }).decode(raw);
      return {
        hasXmp: true,
        byteLength: raw.byteLength,
        preview: decoded.slice(0, 1800),
      };
    }
    return { hasXmp: true, byteLength: 0, preview: '(XMP metadata stream present but unreadable as raw XML)' };
  } catch {
    return { hasXmp: true, byteLength: 0, preview: '(XMP metadata stream present but could not be decoded)' };
  }
}

export async function inspectPdfMetadata(bytes: Uint8Array): Promise<MetadataInspectionResult> {
  if (!hasPdfSignature(bytes)) {
    throw new Error('This file does not appear to be a valid PDF document.');
  }
  const { PDFDocument } = await import('pdf-lib');
  let doc: import('pdf-lib').PDFDocument;
  try {
    doc = await PDFDocument.load(bytes, { ignoreEncryption: false, updateMetadata: false });
  } catch (err) {
    const msg = err instanceof Error ? err.message.toLowerCase() : '';
    if (msg.includes('encrypt') || msg.includes('password')) {
      throw new Error('This PDF is password-protected. Unlock it first before inspecting metadata.');
    }
    throw new Error('Could not parse this PDF to inspect metadata.');
  }

  const xmp = await readXmpInfo(doc);
  const fields: PdfMetadataFields = {
    title: doc.getTitle() ?? '',
    author: doc.getAuthor() ?? '',
    subject: doc.getSubject() ?? '',
    keywords: doc.getKeywords() ?? '',
    creator: doc.getCreator() ?? '',
    producer: doc.getProducer() ?? '',
    creationDate: formatDateIso(doc.getCreationDate()),
    modificationDate: formatDateIso(doc.getModificationDate()),
  };

  return {
    pageCount: doc.getPageCount(),
    fields,
    hasXmp: xmp.hasXmp,
    xmpByteLength: xmp.byteLength,
    xmpPreview: xmp.preview,
  };
}

export async function updatePdfMetadataBytes(
  bytes: Uint8Array,
  fields: PdfMetadataFields,
  options: { removeXmp?: boolean; clearAll?: boolean } = {},
): Promise<MetadataUpdateResult> {
  if (!hasPdfSignature(bytes)) {
    throw new Error('This file does not appear to be a valid PDF document.');
  }
  const { PDFDocument, PDFName } = await import('pdf-lib');
  let doc: import('pdf-lib').PDFDocument;
  try {
    doc = await PDFDocument.load(bytes, { ignoreEncryption: false, updateMetadata: false });
  } catch (err) {
    const msg = err instanceof Error ? err.message.toLowerCase() : '';
    if (msg.includes('encrypt') || msg.includes('password')) {
      throw new Error('This PDF is password-protected. Unlock it first before editing metadata.');
    }
    throw new Error('Could not parse this PDF to update metadata.');
  }

  const clearAll = Boolean(options.clearAll);
  const removeXmp = Boolean(options.removeXmp) || clearAll;

  if (clearAll) {
    // Delete the Info dictionary entries cleanly and unlink trailer Info
    const infoRef = doc.context.trailerInfo.Info;
    if (infoRef) {
      const infoDict = doc.context.lookup(infoRef);
      if (infoDict && 'delete' in infoDict && typeof infoDict.delete === 'function') {
        const keys = ['Title', 'Author', 'Subject', 'Keywords', 'Creator', 'Producer', 'CreationDate', 'ModDate'];
        for (const k of keys) {
          infoDict.delete(PDFName.of(k));
        }
      }
      delete doc.context.trailerInfo.Info;
    }
  } else {
    doc.setTitle(fields.title);
    doc.setAuthor(fields.author);
    doc.setSubject(fields.subject);
    const kw = fields.keywords
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    doc.setKeywords(kw);
    doc.setCreator(fields.creator);
    doc.setProducer(fields.producer);

    const created = parseDateOptional(fields.creationDate);
    if (created) doc.setCreationDate(created);
    const modified = parseDateOptional(fields.modificationDate);
    if (modified) doc.setModificationDate(modified);
  }

  let removedXmp = false;
  if (removeXmp && doc.catalog.has(PDFName.of('Metadata'))) {
    doc.catalog.delete(PDFName.of('Metadata'));
    removedXmp = true;
  }

  const outBytes = await doc.save({ useObjectStreams: true, updateFieldAppearances: false });
  const verified = await inspectPdfMetadata(outBytes);

  return {
    bytes: outBytes,
    verified,
    removedXmp,
  };
}
