import type {
  CropPdfOptions,
  EditOverlayItem,
  FormInspectionResult,
  InspectedFormField,
  PageReplaceMapping,
  ResizePdfOptions,
  ShapeOverlayItem,
  SignaturePlacement,
} from './types';
import { hasPdfSignature } from '@/lib/pdf/validation';
import { toWinAnsiSafe } from '@/lib/convert/textPdf';

const PRESET_PT: Record<'a4' | 'a3' | 'letter' | 'legal', [number, number]> = {
  a4: [595.28, 841.89],
  a3: [841.89, 1190.55],
  letter: [612, 792],
  legal: [612, 1008],
};

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return { r: 0.05, g: 0.09, b: 0.16 };
  return {
    r: Number.parseInt(clean.slice(0, 2), 16) / 255,
    g: Number.parseInt(clean.slice(2, 4), 16) / 255,
    b: Number.parseInt(clean.slice(4, 6), 16) / 255,
  };
}

async function loadDoc(bytes: Uint8Array, label = 'PDF') {
  if (!hasPdfSignature(bytes)) {
    throw new Error(`“${label}” does not appear to be a valid PDF document.`);
  }
  const { PDFDocument } = await import('pdf-lib');
  try {
    return await PDFDocument.load(bytes, { ignoreEncryption: false });
  } catch (err) {
    const msg = err instanceof Error ? err.message.toLowerCase() : '';
    if (msg.includes('encrypt') || msg.includes('password')) {
      throw new Error(`“${label}” is password-protected. Unlock it first before editing.`);
    }
    throw new Error(`Could not read “${label}”. The file may be corrupted or unsupported.`);
  }
}

/**
 * Adds new text overlays, translucent highlights, and PDF sticky-note annotations
 * on top of existing content. Never claims to alter original source PDF text.
 */
export async function editPdfOverlaysBytes(
  bytes: Uint8Array,
  items: EditOverlayItem[],
): Promise<{ bytes: Uint8Array; pageCount: number }> {
  if (items.length === 0) {
    throw new Error('Add at least one text overlay, highlight, or note before exporting.');
  }

  const { PDFName, PDFString, StandardFonts, rgb } = await import('pdf-lib');
  const doc = await loadDoc(bytes);
  const pages = doc.getPages();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const boldFont = await doc.embedFont(StandardFonts.HelveticaBold);

  for (const item of items) {
    const page = pages[item.pageIndex];
    if (!page) {
      throw new Error(`Target page ${item.pageIndex + 1} does not exist.`);
    }
    const { width: pageW, height: pageH } = page.getSize();

    if (item.kind === 'text') {
      const safeText = toWinAnsiSafe(item.text);
      if (!safeText.trim()) continue;
      const c = hexToRgb(item.colorHex);
      const size = Math.max(6, Math.min(72, item.fontSize));
      const useFont = item.bold ? boldFont : font;
      const x = Math.max(4, (item.xPercent / 100) * pageW);
      const lines = safeText.split(/\r?\n/);
      let y = pageH - (item.yPercent / 100) * pageH - size;
      for (const line of lines) {
        if (y < 4) break;
        page.drawText(line, {
          x,
          y,
          size,
          font: useFont,
          color: rgb(c.r, c.g, c.b),
        });
        y -= size * 1.25;
      }
    } else if (item.kind === 'highlight') {
      const c = hexToRgb(item.colorHex);
      const w = Math.max(8, (item.widthPercent / 100) * pageW);
      const h = Math.max(6, (item.heightPercent / 100) * pageH);
      const x = (item.xPercent / 100) * pageW;
      const y = pageH - (item.yPercent / 100) * pageH - h;
      page.drawRectangle({
        x,
        y,
        width: w,
        height: h,
        color: rgb(c.r, c.g, c.b),
        opacity: Math.max(0.08, Math.min(0.85, item.opacity)),
      });
    } else if (item.kind === 'note') {
      const c = hexToRgb(item.colorHex);
      const x = Math.max(8, Math.min(pageW - 24, (item.xPercent / 100) * pageW));
      const y = Math.max(24, Math.min(pageH - 8, pageH - (item.yPercent / 100) * pageH));
      const title = toWinAnsiSafe(item.title || 'Note');
      const body = toWinAnsiSafe(item.content || '');

      // Real PDF /Text sticky-note annotation dictionary
      const annotRef = doc.context.register(
        doc.context.obj({
          Type: PDFName.of('Annot'),
          Subtype: PDFName.of('Text'),
          Rect: [x, y - 20, x + 20, y],
          Contents: PDFString.of(body),
          T: PDFString.of(title),
          Name: PDFName.of('Comment'),
          C: [c.r, c.g, c.b],
          Open: false,
        }),
      );
      page.node.addAnnot(annotRef);

      // Subtle visual indicator so viewers without popup icons still spot the note
      page.drawRectangle({
        x,
        y: y - 16,
        width: 16,
        height: 16,
        color: rgb(c.r, c.g, c.b),
        borderColor: rgb(0.15, 0.2, 0.28),
        borderWidth: 0.7,
        opacity: 0.9,
      });
    }
  }

  return { bytes: await doc.save({ useObjectStreams: true }), pageCount: pages.length };
}

/**
 * Crops selected pages by updating PDF /CropBox and /MediaBox cleanly.
 */
export async function cropPdfPagesBytes(
  bytes: Uint8Array,
  options: CropPdfOptions,
): Promise<{ bytes: Uint8Array; pageCount: number }> {
  const doc = await loadDoc(bytes);
  const pages = doc.getPages();
  const { top, right, bottom, left } = options.marginsPt;
  const targets =
    options.pageIndices.length > 0
      ? options.pageIndices.filter((i) => i >= 0 && i < pages.length)
      : pages.map((_, i) => i);

  if (targets.length === 0) {
    throw new Error('Select at least one page to crop.');
  }

  for (const idx of targets) {
    const page = pages[idx];
    const box = page.getMediaBox();
    const newX = box.x + Math.max(0, left);
    const newY = box.y + Math.max(0, bottom);
    const newW = box.width - Math.max(0, left) - Math.max(0, right);
    const newH = box.height - Math.max(0, top) - Math.max(0, bottom);
    if (newW < 36 || newH < 36) {
      throw new Error(
        `Crop margins on page ${idx + 1} leave less than 36×36 pt. Reduce crop margins and try again.`,
      );
    }
    page.setCropBox(newX, newY, newW, newH);
    page.setMediaBox(newX, newY, newW, newH);
  }

  return { bytes: await doc.save({ useObjectStreams: true }), pageCount: pages.length };
}

/**
 * Replaces selected pages of `baseBytes` with exact pages from `replacementBytes`.
 */
export async function replacePdfPagesBytes(
  baseBytes: Uint8Array,
  replacementBytes: Uint8Array,
  mappings: PageReplaceMapping[],
): Promise<{ bytes: Uint8Array; pageCount: number }> {
  if (mappings.length === 0) {
    throw new Error('Specify at least one page to replace.');
  }
  const { PDFDocument } = await import('pdf-lib');
  const baseDoc = await loadDoc(baseBytes, 'base.pdf');
  const replDoc = await loadDoc(replacementBytes, 'replacement.pdf');
  const outDoc = await PDFDocument.create();

  const replaceMap = new Map<number, number>();
  for (const m of mappings) {
    if (m.basePageIndex < 0 || m.basePageIndex >= baseDoc.getPageCount()) {
      throw new Error(`Base page ${m.basePageIndex + 1} is out of bounds.`);
    }
    if (m.replacementPageIndex < 0 || m.replacementPageIndex >= replDoc.getPageCount()) {
      throw new Error(`Replacement page ${m.replacementPageIndex + 1} is out of bounds.`);
    }
    replaceMap.set(m.basePageIndex, m.replacementPageIndex);
  }

  for (let i = 0; i < baseDoc.getPageCount(); i++) {
    if (replaceMap.has(i)) {
      const replIndex = replaceMap.get(i)!;
      const [copied] = await outDoc.copyPages(replDoc, [replIndex]);
      outDoc.addPage(copied);
    } else {
      const [copied] = await outDoc.copyPages(baseDoc, [i]);
      outDoc.addPage(copied);
    }
  }

  return { bytes: await outDoc.save({ useObjectStreams: true }), pageCount: outDoc.getPageCount() };
}

/**
 * Resizes selected or all pages cleanly using vector `embedPage` without rasterizing.
 */
export async function resizePdfPagesBytes(
  bytes: Uint8Array,
  options: ResizePdfOptions,
): Promise<{ bytes: Uint8Array; pageCount: number }> {
  const { PDFDocument } = await import('pdf-lib');
  const srcDoc = await loadDoc(bytes);
  const srcPages = srcDoc.getPages();
  const outDoc = await PDFDocument.create();
  const targetSet = new Set(
    options.pageIndices.length > 0
      ? options.pageIndices.filter((i) => i >= 0 && i < srcPages.length)
      : srcPages.map((_, i) => i),
  );

  for (let i = 0; i < srcPages.length; i++) {
    if (!targetSet.has(i)) {
      const [copied] = await outDoc.copyPages(srcDoc, [i]);
      outDoc.addPage(copied);
      continue;
    }

    const srcPage = srcPages[i];
    const { width: srcW, height: srcH } = srcPage.getSize();
    const [baseW, baseH] =
      options.preset === 'custom'
        ? [Math.max(36, options.customWidthPt), Math.max(36, options.customHeightPt)]
        : PRESET_PT[options.preset];

    let targetW = baseW;
    let targetH = baseH;
    const isSrcLandscape = srcW > srcH;
    const isLandscape =
      options.orientation === 'landscape' ||
      (options.orientation === 'match' && isSrcLandscape);

    if (options.preset !== 'custom') {
      const minDim = Math.min(baseW, baseH);
      const maxDim = Math.max(baseW, baseH);
      targetW = isLandscape ? maxDim : minDim;
      targetH = isLandscape ? minDim : maxDim;
    }

    const embedded = await outDoc.embedPage(srcPage);
    const outPage = outDoc.addPage([targetW, targetH]);
    const scale =
      options.scaleMode === 'fit'
        ? Math.min(targetW / srcW, targetH / srcH)
        : 1;
    const drawW = srcW * scale;
    const drawH = srcH * scale;
    outPage.drawPage(embedded, {
      x: (targetW - drawW) / 2,
      y: (targetH - drawH) / 2,
      width: drawW,
      height: drawH,
    });
  }

  return { bytes: await outDoc.save({ useObjectStreams: true }), pageCount: outDoc.getPageCount() };
}

/**
 * Draws crisp vector shapes (rectangle, ellipse, line, arrow) onto target PDF pages.
 */
export async function addShapesToPdfBytes(
  bytes: Uint8Array,
  shapes: ShapeOverlayItem[],
): Promise<{ bytes: Uint8Array; pageCount: number }> {
  if (shapes.length === 0) {
    throw new Error('Add at least one shape before saving.');
  }

  const { rgb } = await import('pdf-lib');
  const doc = await loadDoc(bytes);
  const pages = doc.getPages();

  for (const shape of shapes) {
    const page = pages[shape.pageIndex];
    if (!page) throw new Error(`Target page ${shape.pageIndex + 1} does not exist.`);

    const { width: pageW, height: pageH } = page.getSize();
    const s = hexToRgb(shape.strokeColor);
    const strokeRgb = rgb(s.r, s.g, s.b);
    const fillRgb = shape.fillColor ? (() => { const f = hexToRgb(shape.fillColor); return rgb(f.r, f.g, f.b); })() : undefined;
    const op = Math.max(0.1, Math.min(1, shape.opacity));
    const sw = Math.max(0.5, Math.min(20, shape.strokeWidth));

    const x = (shape.xPercent / 100) * pageW;
    const w = Math.max(8, (shape.widthPercent / 100) * pageW);
    const h = Math.max(4, (shape.heightPercent / 100) * pageH);
    const yTop = pageH - (shape.yPercent / 100) * pageH;
    const yBottom = yTop - h;

    if (shape.kind === 'rectangle') {
      page.drawRectangle({
        x,
        y: yBottom,
        width: w,
        height: h,
        borderColor: strokeRgb,
        borderWidth: sw,
        borderOpacity: op,
        color: fillRgb,
        opacity: fillRgb ? op * 0.85 : undefined,
      });
    } else if (shape.kind === 'ellipse') {
      page.drawEllipse({
        x: x + w / 2,
        y: yBottom + h / 2,
        xScale: w / 2,
        yScale: h / 2,
        borderColor: strokeRgb,
        borderWidth: sw,
        borderOpacity: op,
        color: fillRgb,
        opacity: fillRgb ? op * 0.85 : undefined,
      });
    } else {
      const startX = x;
      const startY = yTop;
      const endX = x + w;
      const endY = yBottom;
      page.drawLine({
        start: { x: startX, y: startY },
        end: { x: endX, y: endY },
        thickness: sw,
        color: strokeRgb,
        opacity: op,
      });

      if (shape.kind === 'arrow') {
        const angle = Math.atan2(endY - startY, endX - startX);
        const headLen = Math.max(10, sw * 4);
        const spread = 0.45;
        page.drawLine({
          start: { x: endX, y: endY },
          end: { x: endX - headLen * Math.cos(angle - spread), y: endY - headLen * Math.sin(angle - spread) },
          thickness: sw,
          color: strokeRgb,
          opacity: op,
        });
        page.drawLine({
          start: { x: endX, y: endY },
          end: { x: endX - headLen * Math.cos(angle + spread), y: endY - headLen * Math.sin(angle + spread) },
          thickness: sw,
          color: strokeRgb,
          opacity: op,
        });
      }
    }
  }

  return { bytes: await doc.save({ useObjectStreams: true }), pageCount: pages.length };
}

/**
 * Stamps one or more drawn, typed, or uploaded signature images onto PDF pages.
 */
export async function signPdfBytes(
  bytes: Uint8Array,
  placements: SignaturePlacement[],
): Promise<{ bytes: Uint8Array; pageCount: number }> {
  if (placements.length === 0) {
    throw new Error('Create and place at least one signature before exporting.');
  }
  const doc = await loadDoc(bytes);
  const pages = doc.getPages();

  for (const sig of placements) {
    const page = pages[sig.pageIndex];
    if (!page) throw new Error(`Target page ${sig.pageIndex + 1} does not exist.`);

    const embedded =
      sig.mimeType === 'image/png'
        ? await doc.embedPng(sig.bytes)
        : await doc.embedJpg(sig.bytes);

    const { width: pageW, height: pageH } = page.getSize();
    const aspect = embedded.height / Math.max(embedded.width, 1);
    const drawW = Math.max(24, (Math.max(5, Math.min(90, sig.widthPercent)) / 100) * pageW);
    const drawH = drawW * aspect;
    const cx = (sig.xPercent / 100) * pageW;
    const cyTop = (sig.yPercent / 100) * pageH;

    page.drawImage(embedded, {
      x: cx - drawW / 2,
      y: pageH - cyTop - drawH / 2,
      width: drawW,
      height: drawH,
      opacity: Math.max(0.2, Math.min(1, sig.opacity)),
    });
  }

  return { bytes: await doc.save({ useObjectStreams: true }), pageCount: pages.length };
}

/**
 * Inspects real interactive AcroForm fields in a PDF and flags unsupported types honestly.
 */
export async function inspectPdfFormFields(bytes: Uint8Array): Promise<FormInspectionResult> {
  const {
    PDFCheckBox,
    PDFDropdown,
    PDFOptionList,
    PDFRadioGroup,
    PDFTextField,
    PDFName,
  } = await import('pdf-lib');

  const doc = await loadDoc(bytes);
  const form = doc.getForm();
  const hasXfa = Boolean(form.acroForm.dict.has(PDFName.of('XFA')));
  const rawFields = form.getFields();

  const fields: InspectedFormField[] = rawFields.map((field) => {
    const name = field.getName();
    const readOnly = field.isReadOnly();
    const rawType = field.constructor?.name ?? 'UnknownField';

    if (field instanceof PDFTextField) {
      return {
        name,
        type: 'text',
        rawType: 'Text field',
        readOnly,
        value: field.getText() ?? '',
        multiline: field.isMultiline(),
      };
    }
    if (field instanceof PDFCheckBox) {
      return {
        name,
        type: 'checkbox',
        rawType: 'Checkbox',
        readOnly,
        value: field.isChecked(),
      };
    }
    if (field instanceof PDFRadioGroup) {
      return {
        name,
        type: 'radio',
        rawType: 'Radio group',
        readOnly,
        value: field.getSelected() ?? '',
        options: field.getOptions(),
      };
    }
    if (field instanceof PDFDropdown) {
      return {
        name,
        type: 'dropdown',
        rawType: 'Dropdown',
        readOnly,
        value: field.getSelected()[0] ?? '',
        options: field.getOptions(),
      };
    }
    if (field instanceof PDFOptionList) {
      return {
        name,
        type: 'option-list',
        rawType: 'Option list',
        readOnly,
        value: field.getSelected(),
        options: field.getOptions(),
      };
    }

    return {
      name,
      type: 'unsupported',
      rawType,
      readOnly: true,
      value: '',
    };
  });

  const supportedCount = fields.filter((f) => f.type !== 'unsupported').length;
  const unsupportedCount = fields.length - supportedCount;

  return {
    pageCount: doc.getPageCount(),
    fields,
    supportedCount,
    unsupportedCount,
    hasXfa,
  };
}

/**
 * Fills supported interactive PDF form fields and optionally flattens them.
 */
export async function fillPdfFormFieldsBytes(
  bytes: Uint8Array,
  values: Record<string, string | boolean | string[]>,
  flatten: boolean,
): Promise<{ bytes: Uint8Array; pageCount: number; updatedCount: number }> {
  const { PDFCheckBox, PDFDropdown, PDFOptionList, PDFRadioGroup, PDFTextField } = await import(
    'pdf-lib'
  );
  const doc = await loadDoc(bytes);
  const form = doc.getForm();
  let updatedCount = 0;

  for (const field of form.getFields()) {
    const name = field.getName();
    if (!(name in values) || field.isReadOnly()) continue;
    const val = values[name];

    if (field instanceof PDFTextField && typeof val === 'string') {
      field.setText(val);
      updatedCount++;
    } else if (field instanceof PDFCheckBox && typeof val === 'boolean') {
      if (val) field.check();
      else field.uncheck();
      updatedCount++;
    } else if (field instanceof PDFRadioGroup && typeof val === 'string' && val) {
      if (field.getOptions().includes(val)) {
        field.select(val);
        updatedCount++;
      }
    } else if (field instanceof PDFDropdown && typeof val === 'string') {
      if (val && field.getOptions().includes(val)) {
        field.select(val);
        updatedCount++;
      } else if (!val) {
        field.clear();
        updatedCount++;
      }
    } else if (field instanceof PDFOptionList && Array.isArray(val)) {
      const valid = val.filter((v) => field.getOptions().includes(v));
      if (valid.length > 0) field.select(valid);
      else field.clear();
      updatedCount++;
    }
  }

  if (flatten) {
    form.flatten();
  }

  return {
    bytes: await doc.save({ useObjectStreams: true }),
    pageCount: doc.getPageCount(),
    updatedCount,
  };
}
