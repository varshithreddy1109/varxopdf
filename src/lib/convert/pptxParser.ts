import { unzipSync } from 'fflate';
import type { ParsedPptxImage, ParsedPptxPresentation, ParsedPptxSlide } from './types';
import { toWinAnsiSafe } from './textPdf';

const decoder = new TextDecoder('utf-8');

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number.parseInt(n, 10)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCharCode(Number.parseInt(h, 16)))
    .replace(/&amp;/g, '&');
}

function resolveZipPath(baseDir: string, target: string): string {
  if (target.startsWith('/')) return target.slice(1);
  const parts = `${baseDir}/${target}`.split('/');
  const stack: string[] = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') stack.pop();
    else stack.push(part);
  }
  return stack.join('/');
}

/**
 * Parses a real `.pptx` OOXML ZIP archive in pure JS (works in browser & Node!)
 * extracting true slide order, slide dimensions, text paragraphs, and embedded
 * JPEG/PNG media images.
 */
export function parsePptxBytes(bytes: Uint8Array): ParsedPptxPresentation {
  let archive: Record<string, Uint8Array>;
  try {
    archive = unzipSync(bytes);
  } catch {
    throw new Error('Could not open this file as a valid PPTX archive.');
  }

  const presentationXmlBytes = archive['ppt/presentation.xml'];
  if (!presentationXmlBytes) {
    throw new Error('Invalid PPTX file: missing ppt/presentation.xml.');
  }
  const presXml = decoder.decode(presentationXmlBytes);

  // Extract slide dimensions (EMU → points: 1 pt = 12700 EMU)
  const sldSzMatch = presXml.match(/<p:sldSz\b[^>]*>/i);
  let widthPt = 720; // default 10 in
  let heightPt = 405; // default 16:9
  if (sldSzMatch) {
    const cx = Number.parseInt(sldSzMatch[0].match(/\bcx="(\d+)"/i)?.[1] ?? '', 10);
    const cy = Number.parseInt(sldSzMatch[0].match(/\bcy="(\d+)"/i)?.[1] ?? '', 10);
    if (Number.isFinite(cx) && cx > 0) widthPt = cx / 12700;
    if (Number.isFinite(cy) && cy > 0) heightPt = cy / 12700;
  }

  // Build rId → slide path map from ppt/_rels/presentation.xml.rels
  const relsBytes = archive['ppt/_rels/presentation.xml.rels'];
  const relMap = new Map<string, string>();
  if (relsBytes) {
    const relsXml = decoder.decode(relsBytes);
    for (const m of relsXml.matchAll(/<Relationship\b[^>]*>/gi)) {
      const id = m[0].match(/\bId="([^"]+)"/i)?.[1];
      const target = m[0].match(/\bTarget="([^"]+)"/i)?.[1];
      if (id && target) {
        relMap.set(id, resolveZipPath('ppt', target));
      }
    }
  }

  // Determine ordered slide paths from <p:sldIdLst>
  const slidePaths: string[] = [];
  for (const m of presXml.matchAll(/<p:sldId\b[^>]*r:id="([^"]+)"[^>]*\/?>/gi)) {
    const target = relMap.get(m[1]);
    if (target && archive[target]) slidePaths.push(target);
  }

  // Fallback if sldIdLst lacked r:id order
  if (slidePaths.length === 0) {
    const fallback = Object.keys(archive)
      .filter((k) => /^ppt\/slides\/slide\d+\.xml$/i.test(k))
      .sort((a, b) => {
        const na = Number.parseInt(a.match(/\d+/)?.[0] ?? '0', 10);
        const nb = Number.parseInt(b.match(/\d+/)?.[0] ?? '0', 10);
        return na - nb;
      });
    slidePaths.push(...fallback);
  }

  if (slidePaths.length === 0) {
    throw new Error('This PPTX presentation contains no slides.');
  }

  const slides: ParsedPptxSlide[] = slidePaths.map((slidePath, idx) => {
    const xml = decoder.decode(archive[slidePath]);
    const paragraphs: string[] = [];

    for (const pMatch of xml.matchAll(/<a:p\b[\s\S]*?<\/a:p>/gi)) {
      const runs: string[] = [];
      for (const tMatch of pMatch[0].matchAll(/<a:t\b[^>]*>([\s\S]*?)<\/a:t>/gi)) {
        runs.push(decodeXmlEntities(tMatch[1]));
      }
      const line = runs.join('').replace(/\s+/g, ' ').trim();
      if (line) paragraphs.push(line);
    }

    // Extract referenced JPEG/PNG media from slide rels
    const slideFileName = slidePath.split('/').pop() ?? '';
    const slideRelsPath = `ppt/slides/_rels/${slideFileName}.rels`;
    const images: ParsedPptxImage[] = [];
    const slideRelsBytes = archive[slideRelsPath];
    if (slideRelsBytes) {
      const relsXml = decoder.decode(slideRelsBytes);
      const seen = new Set<string>();
      for (const rMatch of relsXml.matchAll(/<Relationship\b[^>]*>/gi)) {
        const type = rMatch[0].match(/\bType="([^"]+)"/i)?.[1] ?? '';
        const target = rMatch[0].match(/\bTarget="([^"]+)"/i)?.[1] ?? '';
        if (!type.toLowerCase().includes('/image')) continue;
        const resolved = resolveZipPath('ppt/slides', target);
        if (seen.has(resolved) || !archive[resolved]) continue;
        seen.add(resolved);
        const lower = resolved.toLowerCase();
        if (lower.endsWith('.png')) {
          images.push({ name: resolved.split('/').pop() ?? 'image.png', mimeType: 'image/png', bytes: archive[resolved] });
        } else if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) {
          images.push({ name: resolved.split('/').pop() ?? 'image.jpg', mimeType: 'image/jpeg', bytes: archive[resolved] });
        }
      }
    }

    const title = paragraphs[0] ?? `Slide ${idx + 1}`;
    const body = paragraphs.length > 1 ? paragraphs.slice(1) : [];

    return {
      index: idx,
      title,
      paragraphs: body,
      images,
    };
  });

  return { widthPt, heightPt, slides };
}

function wrapSlideText(
  text: string,
  font: import('pdf-lib').PDFFont,
  size: number,
  maxW: number,
): string[] {
  const safe = toWinAnsiSafe(text);
  const words = safe.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const candidate = line ? `${line} ${w}` : w;
    if (font.widthOfTextAtSize(candidate, size) <= maxW) {
      line = candidate;
    } else {
      if (line) lines.push(line);
      line = w;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * Generates a clean multi-page PDF preserving slide dimensions, order,
 * titles, extracted text, and embedded JPEG/PNG slide media.
 */
export async function pptxSlidesToPdfBytes(
  presentation: ParsedPptxPresentation,
): Promise<{ bytes: Uint8Array; pageCount: number }> {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const doc = await PDFDocument.create();
  const titleFont = await doc.embedFont(StandardFonts.HelveticaBold);
  const bodyFont = await doc.embedFont(StandardFonts.Helvetica);

  const pageW = Math.max(360, Math.min(presentation.widthPt, 1440));
  const pageH = Math.max(240, Math.min(presentation.heightPt, 1080));
  const pad = 36;

  for (const slide of presentation.slides) {
    const page = doc.addPage([pageW, pageH]);

    // Subtle header accent bar
    page.drawRectangle({
      x: 0,
      y: pageH - 6,
      width: pageW,
      height: 6,
      color: rgb(0.043, 0.082, 0.149),
    });

    const hasImages = slide.images.length > 0;
    const textColW = hasImages ? (pageW - pad * 2) * 0.56 : pageW - pad * 2;
    let y = pageH - pad - 18;

    // Slide title
    const titleLines = wrapSlideText(slide.title, titleFont, 20, textColW);
    for (const line of titleLines.slice(0, 3)) {
      page.drawText(line, {
        x: pad,
        y,
        size: 20,
        font: titleFont,
        color: rgb(0.043, 0.082, 0.149),
      });
      y -= 26;
    }

    y -= 6;
    page.drawLine({
      start: { x: pad, y: y + 10 },
      end: { x: pad + textColW, y: y + 10 },
      thickness: 0.75,
      color: rgb(0.82, 0.85, 0.9),
    });

    // Slide body paragraphs
    for (const para of slide.paragraphs) {
      const wrapped = wrapSlideText(`• ${para}`, bodyFont, 12.5, textColW);
      for (const line of wrapped) {
        if (y < pad + 18) break;
        page.drawText(line, {
          x: pad,
          y,
          size: 12.5,
          font: bodyFont,
          color: rgb(0.18, 0.24, 0.34),
        });
        y -= 18;
      }
      y -= 4;
      if (y < pad + 18) break;
    }

    // Embedded media panel on the right
    if (hasImages) {
      const imgAreaX = pad + textColW + 20;
      const imgAreaW = pageW - pad - imgAreaX;
      const imgAreaH = pageH - pad * 2 - 28;
      const img = slide.images[0];
      try {
        const embedded =
          img.mimeType === 'image/png'
            ? await doc.embedPng(img.bytes)
            : await doc.embedJpg(img.bytes);
        const scale = Math.min(imgAreaW / embedded.width, imgAreaH / embedded.height);
        const drawW = embedded.width * scale;
        const drawH = embedded.height * scale;
        page.drawImage(embedded, {
          x: imgAreaX + (imgAreaW - drawW) / 2,
          y: pad + 16 + (imgAreaH - drawH) / 2,
          width: drawW,
          height: drawH,
        });
      } catch {
        // Ignore undecodable embedded image format cleanly
      }
    }

    // Slide footer number
    page.drawText(`${slide.index + 1} / ${presentation.slides.length}`, {
      x: pageW - pad - 36,
      y: 14,
      size: 9,
      font: bodyFont,
      color: rgb(0.45, 0.5, 0.58),
    });
  }

  const bytes = await doc.save({ useObjectStreams: true });
  return { bytes, pageCount: presentation.slides.length };
}
