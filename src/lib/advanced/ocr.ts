import type { OcrPageResult, OcrWordBox } from './types';
import { toWinAnsiSafe } from '@/lib/convert/textPdf';

export interface OcrLanguageOption {
  code: string;
  label: string;
  availableLocally: boolean;
}

export const OCR_LANGUAGES: OcrLanguageOption[] = [
  { code: 'eng', label: 'English (local bundled)', availableLocally: true },
];

export function formatOcrPlainText(pages: OcrPageResult[]): string {
  return pages
    .map((p) => `--- Page ${p.pageNumber} ---\n${p.text.trim()}`)
    .join('\n\n')
    .trim();
}

/**
 * Builds a genuine searchable PDF by placing each scanned page image as the background
 * layer and overlaying recognized OCR words as invisible (opacity: 0) selectable text
 * positioned directly over their detected bounding boxes.
 */
export async function buildSearchableOcrPdfBytes(pages: OcrPageResult[]): Promise<Uint8Array> {
  if (pages.length === 0) {
    throw new Error('Run OCR on at least one page before exporting a searchable PDF.');
  }
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);

  for (const p of pages) {
    const outPage = doc.addPage([p.pageWidthPt, p.pageHeightPt]);
    const embedded = await doc.embedPng(p.imageBytes);
    outPage.drawImage(embedded, {
      x: 0,
      y: 0,
      width: p.pageWidthPt,
      height: p.pageHeightPt,
    });

    const scaleX = p.pageWidthPt / Math.max(1, p.imageWidth);
    const scaleY = p.pageHeightPt / Math.max(1, p.imageHeight);

    for (const word of p.words) {
      const safe = toWinAnsiSafe(word.text).trim();
      if (!safe) continue;
      const boxW = (word.x1 - word.x0) * scaleX;
      const boxH = (word.y1 - word.y0) * scaleY;
      if (boxW <= 0.5 || boxH <= 0.5) continue;

      const fontSize = Math.max(4, Math.min(72, boxH * 0.9));
      const x = word.x0 * scaleX;
      const y = p.pageHeightPt - word.y1 * scaleY;
      try {
        outPage.drawText(safe, {
          x,
          y,
          size: fontSize,
          font,
          color: rgb(0, 0, 0),
          opacity: 0, // Invisible selectable text layer aligned over scan image
        });
      } catch {
        // Skip unsupported glyph chunks rather than aborting full document export
      }
    }
  }

  return doc.save({ useObjectStreams: true });
}

interface RawTesseractWord {
  text?: string;
  confidence?: number;
  bbox?: { x0: number; y0: number; x1: number; y1: number };
}

interface RawTesseractLine {
  words?: RawTesseractWord[];
}

interface RawTesseractBlock {
  paragraphs?: Array<{ lines?: RawTesseractLine[] }>;
}

/**
 * Extracts word bounding boxes across Tesseract.js v5–v7 result structures cleanly.
 */
export function extractWordBoxes(data: {
  words?: RawTesseractWord[];
  blocks?: RawTesseractBlock[] | null;
}): OcrWordBox[] {
  const collected: RawTesseractWord[] = [];
  if (Array.isArray(data.words) && data.words.length > 0) {
    collected.push(...data.words);
  } else if (Array.isArray(data.blocks)) {
    for (const block of data.blocks) {
      for (const para of block.paragraphs ?? []) {
        for (const line of para.lines ?? []) {
          for (const word of line.words ?? []) {
            collected.push(word);
          }
        }
      }
    }
  }

  return collected
    .filter((w) => w.text && w.bbox && w.bbox.x1 > w.bbox.x0 && w.bbox.y1 > w.bbox.y0)
    .map((w) => ({
      text: String(w.text),
      x0: w.bbox!.x0,
      y0: w.bbox!.y0,
      x1: w.bbox!.x1,
      y1: w.bbox!.y1,
      confidence: typeof w.confidence === 'number' ? w.confidence : 0,
    }));
}
