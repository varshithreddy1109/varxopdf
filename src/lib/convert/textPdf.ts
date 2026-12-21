import type { StandardPaper, TextPdfFont, TextToPdfOptions } from './types';

const PAPER_PT: Record<StandardPaper, [number, number]> = {
  a4: [595.28, 841.89],
  letter: [612, 792],
  legal: [612, 1008],
};

/**
 * Normalizes common Unicode punctuation and strips glyphs unsupported by PDF
 * Standard 14 WinAnsi fonts so pdf-lib never throws encoding errors.
 */
export function toWinAnsiSafe(input: string): string {
  return input
    .replace(/[\u2018\u2019\u201A]/g, "'")
    .replace(/[\u201C\u201D\u201E]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u2022/g, '* ')
    .replace(/\u00A0/g, ' ')
    .replace(/\t/g, '    ')
    // Retain printable ASCII + Latin-1 range supported by WinAnsiEncoding
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '');
}

function wrapLine(
  text: string,
  font: import('pdf-lib').PDFFont,
  fontSize: number,
  maxWidth: number,
): string[] {
  if (!text) return [''];
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
      current = candidate;
      continue;
    }

    if (current) {
      lines.push(current);
      current = '';
    }

    // Break single overly long word cleanly
    if (font.widthOfTextAtSize(word, fontSize) > maxWidth) {
      let chunk = '';
      for (const ch of word) {
        if (font.widthOfTextAtSize(chunk + ch, fontSize) > maxWidth && chunk) {
          lines.push(chunk);
          chunk = ch;
        } else {
          chunk += ch;
        }
      }
      current = chunk;
    } else {
      current = word;
    }
  }

  if (current) lines.push(current);
  return lines.length > 0 ? lines : [''];
}

export async function textToPdfBytes(
  rawText: string,
  options: TextToPdfOptions,
): Promise<{ bytes: Uint8Array; pageCount: number; lineCount: number }> {
  if (!rawText.trim()) {
    throw new Error('Enter or upload plain text before generating a PDF.');
  }

  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const doc = await PDFDocument.create();

  const fontMap: Record<TextPdfFont, (typeof StandardFonts)[keyof typeof StandardFonts]> = {
    helvetica: StandardFonts.Helvetica,
    times: StandardFonts.TimesRoman,
    courier: StandardFonts.Courier,
  };
  const font = await doc.embedFont(fontMap[options.font]);

  const [baseW, baseH] = PAPER_PT[options.paperSize];
  const pageW = options.orientation === 'landscape' ? baseH : baseW;
  const pageH = options.orientation === 'landscape' ? baseW : baseH;
  const margin = Math.max(18, Math.min(96, options.marginPt));
  const maxWidth = pageW - margin * 2;
  const fontSize = Math.max(7, Math.min(24, options.fontSize));
  const lineStep = fontSize * Math.max(1.1, Math.min(2.2, options.lineHeight));

  const rawLines = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const wrapped: string[] = [];
  for (const line of rawLines) {
    const safe = toWinAnsiSafe(line);
    if (safe.trim().length === 0) {
      wrapped.push('');
    } else {
      wrapped.push(...wrapLine(safe, font, fontSize, maxWidth));
    }
  }

  let page = doc.addPage([pageW, pageH]);
  let pageCount = 1;
  let y = pageH - margin - fontSize;

  for (const line of wrapped) {
    if (y < margin) {
      page = doc.addPage([pageW, pageH]);
      pageCount += 1;
      y = pageH - margin - fontSize;
    }
    if (line.length > 0) {
      page.drawText(line, {
        x: margin,
        y,
        size: fontSize,
        font,
        color: rgb(0.06, 0.09, 0.16),
      });
    }
    y -= lineStep;
  }

  const bytes = await doc.save({ useObjectStreams: true });
  return { bytes, pageCount, lineCount: wrapped.length };
}
