import type { FlattenAnnotationsMode, FlattenResult } from './types';
import { hasPdfSignature } from '@/lib/pdf/validation';
import { inspectPdfFormFields } from '@/lib/edit/operations';

export async function countPageAnnotations(doc: import('pdf-lib').PDFDocument): Promise<number> {
  const { PDFArray, PDFName } = await import('pdf-lib');
  let total = 0;
  for (const page of doc.getPages()) {
    const annots = page.node.lookup(PDFName.of('Annots'));
    if (annots instanceof PDFArray) {
      total += annots.size();
    }
  }
  return total;
}

/**
 * Vector-flattens supported AcroForm fields via pdf-lib and optionally removes
 * non-form annotations. For rasterizing visible annotations into pixels, use
 * `flattenPdfByRasterizing` from `browserOps.ts`.
 */
export async function flattenPdfFormsBytes(
  bytes: Uint8Array,
  options: { flattenForms: boolean; annotationsMode: Exclude<FlattenAnnotationsMode, 'rasterize'> },
): Promise<FlattenResult> {
  if (!hasPdfSignature(bytes)) {
    throw new Error('This file does not appear to be a valid PDF document.');
  }

  const { PDFDocument, PDFName } = await import('pdf-lib');
  const notes: string[] = [];

  const inspection = await inspectPdfFormFields(bytes);
  const fieldsBefore = inspection.fields.length;

  let doc: import('pdf-lib').PDFDocument;
  try {
    doc = await PDFDocument.load(bytes, { ignoreEncryption: false });
  } catch (err) {
    const msg = err instanceof Error ? err.message.toLowerCase() : '';
    if (msg.includes('encrypt') || msg.includes('password')) {
      throw new Error('This PDF is password-protected. Unlock it first before flattening.');
    }
    throw new Error('Could not load this PDF for flattening.');
  }

  const annotationsBefore = await countPageAnnotations(doc);

  if (inspection.hasXfa) {
    notes.push('Adobe XFA form data detected. Standard pdf-lib flattening only covers AcroForm fields—consider Rasterize mode to bake visible XFA rendering if supported by your browser.');
  }
  if (inspection.unsupportedCount > 0) {
    notes.push(`${inspection.unsupportedCount} unsupported form widget(s) were detected and may not flatten cleanly.`);
  }

  if (options.flattenForms && fieldsBefore > 0) {
    const form = doc.getForm();
    try {
      form.updateFieldAppearances();
    } catch {
      notes.push('Some field appearances could not be regenerated before flattening; existing appearances were used.');
    }
    form.flatten();
    notes.push(`Flattened ${inspection.supportedCount} supported AcroForm field(s) into static page content.`);
  } else if (options.flattenForms && fieldsBefore === 0) {
    notes.push('No interactive AcroForm fields were found in this document.');
  }

  if (options.annotationsMode === 'remove') {
    for (const page of doc.getPages()) {
      page.node.delete(PDFName.of('Annots'));
    }
    notes.push('Removed remaining annotation dictionaries from all pages (not baked visually).');
  } else if (options.annotationsMode === 'keep' && annotationsBefore > 0) {
    notes.push('Non-form annotations (such as sticky notes or comments) were kept interactive. Choose Rasterize pages to bake them visually into static images.');
  }

  const outBytes = await doc.save({ useObjectStreams: true });

  // Verify post-save field & annotation counts
  const afterDoc = await PDFDocument.load(outBytes, { ignoreEncryption: true });
  const afterInspect = await inspectPdfFormFields(outBytes);
  const annotationsAfter = await countPageAnnotations(afterDoc);

  return {
    bytes: outBytes,
    pageCount: afterDoc.getPageCount(),
    fieldsBefore,
    fieldsAfter: afterInspect.fields.length,
    annotationsBefore,
    annotationsAfter,
    hasXfa: inspection.hasXfa,
    unsupportedWidgets: inspection.unsupportedCount,
    rasterized: false,
    notes,
  };
}
