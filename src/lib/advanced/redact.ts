import type { RedactionVerification } from './types';

export interface RedactedPageImage {
  pngBytes: Uint8Array;
  widthPt: number;
  heightPt: number;
}

/**
 * Reconstructs a brand-new PDF document from opaque, already-redacted page PNG images.
 * Zero original PDF objects, content streams, fonts, annotations, forms, attachments,
 * or metadata streams are copied into the output file.
 */
export async function buildRedactedPdfFromImages(
  pages: RedactedPageImage[],
): Promise<{ bytes: Uint8Array; verification: RedactionVerification }> {
  if (pages.length === 0) {
    throw new Error('No pages provided to reconstruct redacted PDF.');
  }

  const { PDFDocument, PDFName } = await import('pdf-lib');
  const outDoc = await PDFDocument.create();

  // Strip default producer/creator metadata as well
  outDoc.setProducer('');
  outDoc.setCreator('');
  delete outDoc.context.trailerInfo.Info;

  for (const p of pages) {
    const img = await outDoc.embedPng(p.pngBytes);
    const outPage = outDoc.addPage([p.widthPt, p.heightPt]);
    outPage.drawImage(img, {
      x: 0,
      y: 0,
      width: p.widthPt,
      height: p.heightPt,
    });
  }

  // Ensure no catalog metadata exists
  outDoc.catalog.delete(PDFName.of('Metadata'));
  const bytes = await outDoc.save({ useObjectStreams: false });
  const verification = await verifyRedactedPdfClean(bytes);
  return { bytes, verification };
}

/**
 * Verifies the reconstructed redacted PDF contains only page image XObjects
 * and zero retained annotations, form fields, embedded fonts, XMP, or attachments.
 */
export async function verifyRedactedPdfClean(bytes: Uint8Array): Promise<RedactionVerification> {
  const { PDFArray, PDFDict, PDFDocument, PDFName } = await import('pdf-lib');
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: false, updateMetadata: false });
  const pages = doc.getPages();

  let annotationsRemaining = 0;
  let fontsRemaining = 0;
  let onlyImageObjects = true;

  for (const page of pages) {
    const annots = page.node.lookup(PDFName.of('Annots'));
    if (annots instanceof PDFArray) {
      annotationsRemaining += annots.size();
    }
    const resources = page.node.lookup(PDFName.of('Resources'));
    if (resources instanceof PDFDict) {
      const fonts = resources.lookup(PDFName.of('Font'));
      if (fonts instanceof PDFDict && fonts.keys().length > 0) {
        fontsRemaining += fonts.keys().length;
        onlyImageObjects = false;
      }
      const xObjs = resources.lookup(PDFName.of('XObject'));
      if (xObjs instanceof PDFDict) {
        for (const key of xObjs.keys()) {
          const obj = xObjs.lookup(key);
          if (obj && 'dict' in obj && obj.dict instanceof PDFDict) {
            const sub = obj.dict.get(PDFName.of('Subtype'));
            if (sub?.toString() !== '/Image') {
              onlyImageObjects = false;
            }
          }
        }
      }
    }
  }

  let formFieldsRemaining = 0;
  try {
    formFieldsRemaining = doc.getForm().getFields().length;
  } catch {
    formFieldsRemaining = 0;
  }

  return {
    pageCount: pages.length,
    annotationsRemaining,
    formFieldsRemaining,
    fontsRemaining,
    xmpPresent: doc.catalog.has(PDFName.of('Metadata')),
    attachmentsPresent: doc.catalog.has(PDFName.of('Names')),
    onlyImageObjects,
  };
}
