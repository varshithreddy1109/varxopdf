import type { ExtractedPageContent } from './types';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function parseExcelCellValue(raw: string): string | number | boolean {
  const trimmed = raw.trim();
  if (/^(true|false)$/i.test(trimmed)) {
    return trimmed.toLowerCase() === 'true';
  }
  const normalizedNum = trimmed.replace(/,/g, '');
  if (/^-?\d+(\.\d+)?$/.test(normalizedNum) && normalizedNum.length <= 15) {
    const num = Number(normalizedNum);
    if (Number.isFinite(num)) return num;
  }
  return raw;
}

/**
 * Generates a real valid OOXML `.docx` Blob from extracted PDF structure.
 * For scanned pages with zero extractable text, embeds the rendered page image
 * when supplied so no pages are silently lost.
 */
export async function buildDocxBlobFromPdf(
  pages: ExtractedPageContent[],
  options: {
    title: string;
    pageImages?: Map<number, { bytes: Uint8Array; width: number; height: number }>;
  },
): Promise<Blob> {
  const {
    Document,
    HeadingLevel,
    ImageRun,
    Packer,
    PageBreak,
    Paragraph,
    Table,
    TableCell,
    TableRow,
    TextRun,
    WidthType,
  } = await import('docx');

  const children: Array<InstanceType<typeof Paragraph> | InstanceType<typeof Table>> = [];

  for (let p = 0; p < pages.length; p++) {
    const page = pages[p];
    if (p > 0) {
      children.push(new Paragraph({ children: [new PageBreak()] }));
    }

    const hasText = page.paragraphs.length > 0;
    const fallbackImg = options.pageImages?.get(page.pageIndex);

    if (!hasText && fallbackImg) {
      const maxW = 540;
      const ratio = fallbackImg.height / Math.max(fallbackImg.width, 1);
      children.push(
        new Paragraph({
          children: [
            new TextRun({
              text: `Page ${page.pageIndex + 1} (embedded image — no selectable text detected)`,
              italics: true,
              size: 18,
              color: '64748B',
            }),
          ],
        }),
        new Paragraph({
          children: [
            new ImageRun({
              data: fallbackImg.bytes,
              type: 'jpg',
              transformation: {
                width: maxW,
                height: Math.round(maxW * ratio),
              },
            }),
          ],
        }),
      );
      continue;
    }

    // Group consecutive multi-column lines into real Word tables
    let i = 0;
    while (i < page.lines.length) {
      const line = page.lines[i];
      if (line.cells.length >= 2) {
        const tableLines = [];
        while (i < page.lines.length && page.lines[i].cells.length >= 2) {
          tableLines.push(page.lines[i].cells);
          i++;
        }
        const maxCols = Math.max(...tableLines.map((r) => r.length));
        children.push(
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: tableLines.map(
              (cells, rowIdx) =>
                new TableRow({
                  children: Array.from({ length: maxCols }, (_, colIdx) => {
                    const value = cells[colIdx] ?? '';
                    return new TableCell({
                      children: [
                        new Paragraph({
                          children: [
                            new TextRun({
                              text: value,
                              bold: rowIdx === 0,
                              size: 20,
                            }),
                          ],
                        }),
                      ],
                    });
                  }),
                }),
            ),
          }),
          new Paragraph({ text: '' }),
        );
        continue;
      }

      if (line.isHeading) {
        children.push(
          new Paragraph({
            heading: line.fontSize >= 20 ? HeadingLevel.HEADING_1 : HeadingLevel.HEADING_2,
            spacing: { before: 160, after: 80 },
            children: [new TextRun({ text: line.text, bold: true })],
          }),
        );
      } else {
        // Combine contiguous single-column body lines when line gap is tight
        let text = line.text;
        while (
          i + 1 < page.lines.length &&
          page.lines[i + 1].cells.length === 1 &&
          !page.lines[i + 1].isHeading &&
          page.lines[i + 1].gapBefore < Math.max(18, line.fontSize * 1.85)
        ) {
          i++;
          text += ` ${page.lines[i].text}`;
        }
        children.push(
          new Paragraph({
            spacing: { after: 100 },
            children: [new TextRun({ text, size: 22 })],
          }),
        );
      }
      i++;
    }

    if (children.length === 0) {
      children.push(new Paragraph({ text: `(Page ${page.pageIndex + 1} contains no extractable text.)` }));
    }
  }

  const doc = new Document({
    title: options.title,
    creator: 'Varxo PDF',
    sections: [{ children }],
  });

  return Packer.toBlob(doc);
}

/**
 * Generates a real valid OOXML `.xlsx` Blob using `write-excel-file/browser`.
 */
export async function buildXlsxBlobFromPdf(
  pages: ExtractedPageContent[],
  mode: 'per-page' | 'single-sheet',
): Promise<{ blob: Blob; sheetCount: number; rowCount: number }> {
  const { default: writeXlsxFile } = await import('write-excel-file/browser');

  const toSheetRow = (cells: string[], isHeader: boolean) =>
    cells.map((cellText) => {
      const value = parseExcelCellValue(cellText);
      if (typeof value === 'number') {
        return { value, type: Number, fontWeight: isHeader ? ('bold' as const) : undefined };
      }
      if (typeof value === 'boolean') {
        return { value, type: Boolean };
      }
      return {
        value: String(value),
        type: String,
        fontWeight: isHeader ? ('bold' as const) : undefined,
      };
    });

  if (mode === 'single-sheet') {
    const combined: ReturnType<typeof toSheetRow>[] = [];
    for (const page of pages) {
      if (pages.length > 1) {
        combined.push([{ value: `--- Page ${page.pageIndex + 1} ---`, type: String, fontWeight: 'bold' }]);
      }
      for (let r = 0; r < page.rows.length; r++) {
        combined.push(toSheetRow(page.rows[r], r === 0 && page.rows[r].length >= 2));
      }
    }
    if (combined.length === 0) {
      combined.push([{ value: 'No selectable text detected in PDF.', type: String, fontWeight: undefined }]);
    }
    const ab = await writeXlsxFile(combined, { sheet: 'Extracted Data' }).toArrayBuffer();
    const blob = new Blob([ab], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    return { blob, sheetCount: 1, rowCount: combined.length };
  }

  let totalRows = 0;
  const sheets = pages.map((page) => {
    const data =
      page.rows.length > 0
        ? page.rows.map((cells, idx) => toSheetRow(cells, idx === 0 && cells.length >= 2))
        : [[{ value: 'No selectable text detected on this page.', type: String }]];
    totalRows += data.length;
    return {
      sheet: `Page ${page.pageIndex + 1}`.slice(0, 31),
      data,
    };
  });

  const ab = await writeXlsxFile(sheets).toArrayBuffer();
  const blob = new Blob([ab], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  return { blob, sheetCount: sheets.length, rowCount: totalRows };
}

/**
 * Generates a real valid `.pptx` Blob using `pptxgenjs` with crisp full-slide
 * visual page images and extracted PDF text added into speaker notes.
 */
export async function buildPptxBlobFromSlides(
  slides: Array<{
    pageIndex: number;
    width: number;
    height: number;
    dataUrl: string;
    notesText?: string;
  }>,
  title: string,
): Promise<Blob> {
  if (slides.length === 0) {
    throw new Error('No pages available to build presentation.');
  }
  const { default: PptxGenJS } = await import('pptxgenjs');
  const pptx = new PptxGenJS();
  pptx.title = title;
  pptx.author = 'Varxo PDF';

  const first = slides[0];
  const isLandscape = first.width >= first.height;
  const slideW = isLandscape ? 10 : 7.5;
  const slideH = isLandscape ? 5.625 : 10;
  pptx.defineLayout({ name: 'VARXO_CUSTOM', width: slideW, height: slideH });
  pptx.layout = 'VARXO_CUSTOM';

  for (const item of slides) {
    const slide = pptx.addSlide();
    const imgAspect = item.width / Math.max(item.height, 1);
    const slideAspect = slideW / slideH;

    let w = slideW;
    let h = slideH;
    let x = 0;
    let y = 0;
    if (imgAspect > slideAspect) {
      h = slideW / imgAspect;
      y = (slideH - h) / 2;
    } else {
      w = slideH * imgAspect;
      x = (slideW - w) / 2;
    }

    slide.addImage({
      data: item.dataUrl,
      x,
      y,
      w,
      h,
    });

    if (item.notesText && item.notesText.trim()) {
      slide.addNotes(item.notesText.trim().slice(0, 30000));
    }
  }

  const output = await pptx.write({ outputType: 'blob' });
  if (!(output instanceof Blob)) {
    throw new Error('Could not generate PPTX binary output.');
  }
  return output;
}

/**
 * Reconstructs clean semantic, XSS-safe HTML from extracted PDF content.
 */
export function buildHtmlFromPdfContent(
  pages: ExtractedPageContent[],
  title: string,
  includeStyles: boolean,
): string {
  const sections = pages.map((page) => {
    const blocks: string[] = [];
    let i = 0;
    while (i < page.lines.length) {
      const line = page.lines[i];
      if (line.cells.length >= 2) {
        const rows: string[][] = [];
        while (i < page.lines.length && page.lines[i].cells.length >= 2) {
          rows.push(page.lines[i].cells);
          i++;
        }
        const thead = rows[0]
          .map((c) => `<th>${escapeHtml(c)}</th>`)
          .join('');
        const tbody = rows
          .slice(1)
          .map(
            (r) =>
              `<tr>${r.map((c) => `<td>${escapeHtml(c)}</td>`).join('')}</tr>`,
          )
          .join('\n      ');
        blocks.push(
          `<table>\n      <thead><tr>${thead}</tr></thead>\n      <tbody>\n      ${tbody}\n      </tbody>\n    </table>`,
        );
        continue;
      }

      if (line.isHeading) {
        const tag = line.fontSize >= 20 ? 'h2' : 'h3';
        blocks.push(`<${tag}>${escapeHtml(line.text)}</${tag}>`);
      } else {
        let text = line.text;
        while (
          i + 1 < page.lines.length &&
          page.lines[i + 1].cells.length === 1 &&
          !page.lines[i + 1].isHeading &&
          page.lines[i + 1].gapBefore < Math.max(18, line.fontSize * 1.85)
        ) {
          i++;
          text += ` ${page.lines[i].text}`;
        }
        blocks.push(`<p>${escapeHtml(text)}</p>`);
      }
      i++;
    }

    const inner =
      blocks.length > 0
        ? blocks.join('\n    ')
        : `<p><em>No selectable text detected on page ${page.pageIndex + 1}.</em></p>`;

    return `  <section data-page="${page.pageIndex + 1}">\n    <div class="page-marker">Page ${page.pageIndex + 1}</div>\n    ${inner}\n  </section>`;
  });

  const styleBlock = includeStyles
    ? `<style>
  body { font-family: system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif; color: #0f172a; line-height: 1.6; max-width: 820px; margin: 24px auto; padding: 0 20px; background: #f8fafc; }
  section { background: #fff; border: 1px solid #e2e8f0; border-radius: 6px; padding: 24px; margin-bottom: 20px; }
  .page-marker { font-family: ui-monospace, monospace; font-size: 11px; color: #64748b; text-transform: uppercase; letter-spacing: 0.06em; border-bottom: 1px solid #f1f5f9; padding-bottom: 6px; margin-bottom: 14px; }
  h2, h3 { color: #0b1526; margin: 14px 0 6px; }
  p { margin: 8px 0; }
  table { border-collapse: collapse; width: 100%; margin: 12px 0; font-size: 14px; }
  th, td { border: 1px solid #cbd5e1; padding: 6px 10px; text-align: left; }
  th { background: #f1f5f9; font-weight: 600; }
</style>`
    : '';

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(title)}</title>
${styleBlock}
</head>
<body>
${sections.join('\n')}
</body>
</html>`;
}

/**
 * Converts a DOCX ArrayBuffer to semantic HTML (preserving headings, lists,
 * tables, and embedded base64 images) using `mammoth`.
 */
export async function convertDocxToSemanticHtml(
  arrayBuffer: ArrayBuffer,
): Promise<{ html: string; warnings: string[] }> {
  const mammothMod = await import('mammoth');
  const mammoth = mammothMod.default ?? mammothMod;
  const result = await mammoth.convertToHtml(
    { arrayBuffer },
    {
      convertImage: mammoth.images.imgElement((image) =>
        image.read('base64').then((buffer) => ({
          src: `data:${image.contentType};base64,${buffer}`,
        })),
      ),
    },
  );
  return {
    html: result.value,
    warnings: result.messages.map((m) => m.message),
  };
}

/**
 * Parses a multi-sheet `.xlsx` workbook into clean HTML-ready row arrays
 * using `read-excel-file/browser`.
 */
export interface ParsedXlsxSheet {
  name: string;
  rows: string[][];
}

export async function parseXlsxFileToSheets(file: File): Promise<ParsedXlsxSheet[]> {
  const { default: readXlsxFile } = await import('read-excel-file/browser');
  const sheets = await readXlsxFile(file);
  if (!sheets || sheets.length === 0) {
    throw new Error('This workbook contains no readable sheets.');
  }

  return sheets.map((s) => ({
    name: s.sheet,
    rows: s.data.map((row) =>
      row.map((cell) => {
        if (cell === null || cell === undefined) return '';
        if (cell instanceof Date) return cell.toISOString().slice(0, 10);
        return String(cell);
      }),
    ),
  }));
}

export function sheetsToPrintableHtml(
  sheets: ParsedXlsxSheet[],
  selectedSheetName: string | 'all',
): string {
  const chosen =
    selectedSheetName === 'all'
      ? sheets
      : sheets.filter((s) => s.name === selectedSheetName);

  const blocks = chosen.map((sheet) => {
    const nonEmpty = sheet.rows.filter((r) => r.some((c) => c.trim().length > 0));
    if (nonEmpty.length === 0) {
      return `<section><h2>${escapeHtml(sheet.name)}</h2><p><em>Empty sheet</em></p></section>`;
    }
    const maxCols = Math.max(...nonEmpty.map((r) => r.length));
    const headRow = nonEmpty[0];
    const headHtml = Array.from({ length: maxCols }, (_, i) =>
      `<th>${escapeHtml(headRow[i] ?? '')}</th>`,
    ).join('');
    const bodyHtml = nonEmpty
      .slice(1)
      .map(
        (r) =>
          `<tr>${Array.from({ length: maxCols }, (_, i) => `<td>${escapeHtml(r[i] ?? '')}</td>`).join('')}</tr>`,
      )
      .join('\n');

    return `<section style="page-break-after: auto; margin-bottom: 24px;">
  <h2 style="font-size: 15px; color: #0b1526; margin: 0 0 8px;">${escapeHtml(sheet.name)}</h2>
  <table style="width: 100%; border-collapse: collapse; font-size: 11px;">
    <thead><tr style="background: #f1f5f9;">${headHtml}</tr></thead>
    <tbody>${bodyHtml}</tbody>
  </table>
</section>`;
  });

  return blocks.join('\n');
}
