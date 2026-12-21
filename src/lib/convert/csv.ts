import type { CsvToPdfOptions, StandardPaper } from './types';
import { toWinAnsiSafe } from './textPdf';

const PAPER_PT: Record<StandardPaper, [number, number]> = {
  a4: [595.28, 841.89],
  letter: [612, 792],
  legal: [612, 1008],
};

export type CsvDelimiter = ',' | ';' | '\t';

export function detectCsvDelimiter(sample: string): CsvDelimiter {
  const firstLines = sample.split(/\r?\n/).slice(0, 5).filter((l) => l.trim().length > 0);
  if (firstLines.length === 0) return ',';
  const count = (char: string) =>
    firstLines.reduce((sum, line) => sum + (line.split(char).length - 1), 0);
  const commas = count(',');
  const semis = count(';');
  const tabs = count('\t');
  if (tabs > commas && tabs > semis) return '\t';
  if (semis > commas) return ';';
  return ',';
}

/**
 * RFC-4180 compliant CSV/TSV parser supporting quoted fields, embedded commas,
 * escaped double quotes (`""`), and multiline quoted cells.
 */
export function parseCsv(input: string, delimiter: CsvDelimiter): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    const next = input[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell.trim());
      rows.push(row);
      row = [];
      cell = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell.trim());
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell.trim());
    rows.push(row);
  }

  return rows.filter((r) => r.some((c) => c.length > 0));
}

function truncateToWidth(
  text: string,
  font: import('pdf-lib').PDFFont,
  fontSize: number,
  maxWidth: number,
): string {
  const safe = toWinAnsiSafe(text);
  if (font.widthOfTextAtSize(safe, fontSize) <= maxWidth) return safe;
  const ellipsis = '...';
  let trimmed = safe;
  while (trimmed.length > 1 && font.widthOfTextAtSize(trimmed + ellipsis, fontSize) > maxWidth) {
    trimmed = trimmed.slice(0, -1);
  }
  return trimmed.trimEnd() + ellipsis;
}

export async function csvRowsToPdfBytes(
  rows: string[][],
  options: CsvToPdfOptions,
): Promise<{ bytes: Uint8Array; pageCount: number }> {
  if (rows.length === 0) {
    throw new Error('The CSV contains no data rows to convert.');
  }

  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const boldFont = await doc.embedFont(StandardFonts.HelveticaBold);

  const [baseW, baseH] = PAPER_PT[options.paperSize];
  const pageW = options.orientation === 'landscape' ? baseH : baseW;
  const pageH = options.orientation === 'landscape' ? baseW : baseH;
  const margin = Math.max(16, Math.min(72, options.marginPt));
  const tableW = pageW - margin * 2;
  const fontSize = Math.max(6, Math.min(14, options.fontSize));
  const rowH = fontSize * 1.9 + 4;
  const cellPad = 5;

  const colCount = Math.max(...rows.map((r) => r.length));
  if (colCount === 0) {
    throw new Error('No columns detected in CSV data.');
  }

  // Estimate column widths proportionally to content lengths, clamped sensibly
  const rawWeights = Array.from({ length: colCount }, (_, col) => {
    const sampleLens = rows.slice(0, 60).map((r) => (r[col] ?? '').length);
    return Math.min(Math.max(Math.max(...sampleLens, 4), 4), 38);
  });
  const totalWeight = rawWeights.reduce((a, b) => a + b, 0);
  const colWidths = rawWeights.map((w) => (w / totalWeight) * tableW);

  const headerRow = options.hasHeader ? rows[0] : null;
  const bodyRows = options.hasHeader ? rows.slice(1) : rows;

  const drawRow = (
    page: import('pdf-lib').PDFPage,
    yTop: number,
    cells: string[],
    isHeader: boolean,
    rowIndex: number,
  ) => {
    const bgColor = isHeader
      ? rgb(0.043, 0.082, 0.149) // navy-950
      : options.striped && rowIndex % 2 === 1
        ? rgb(0.953, 0.965, 0.98)
        : rgb(1, 1, 1);

    page.drawRectangle({
      x: margin,
      y: yTop - rowH,
      width: tableW,
      height: rowH,
      color: bgColor,
      borderColor: rgb(0.82, 0.85, 0.9),
      borderWidth: 0.4,
    });

    let x = margin;
    const useFont = isHeader ? boldFont : font;
    const textColor = isHeader ? rgb(1, 1, 1) : rgb(0.09, 0.13, 0.2);

    for (let c = 0; c < colCount; c++) {
      const colW = colWidths[c];
      if (c > 0) {
        page.drawLine({
          start: { x, y: yTop },
          end: { x, y: yTop - rowH },
          thickness: 0.35,
          color: isHeader ? rgb(0.18, 0.26, 0.38) : rgb(0.86, 0.89, 0.93),
        });
      }
      const val = truncateToWidth(cells[c] ?? '', useFont, fontSize, Math.max(colW - cellPad * 2, 8));
      if (val) {
        page.drawText(val, {
          x: x + cellPad,
          y: yTop - rowH + (rowH - fontSize) / 2 + 1.5,
          size: fontSize,
          font: useFont,
          color: textColor,
        });
      }
      x += colW;
    }
  };

  let page = doc.addPage([pageW, pageH]);
  let cursorY = pageH - margin;
  let pageCount = 1;

  if (headerRow) {
    drawRow(page, cursorY, headerRow, true, 0);
    cursorY -= rowH;
  }

  for (let i = 0; i < bodyRows.length; i++) {
    if (cursorY - rowH < margin) {
      page = doc.addPage([pageW, pageH]);
      pageCount += 1;
      cursorY = pageH - margin;
      if (headerRow) {
        drawRow(page, cursorY, headerRow, true, 0);
        cursorY -= rowH;
      }
    }
    drawRow(page, cursorY, bodyRows[i], false, i);
    cursorY -= rowH;
  }

  const bytes = await doc.save({ useObjectStreams: true });
  return { bytes, pageCount };
}
