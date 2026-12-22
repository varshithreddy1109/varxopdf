/**
 * Strips potentially unsafe script/event vectors from SVG markup before rendering.
 */
export function sanitizeSvgMarkup(raw: string): string {
  return raw
    .replace(/<script\b[\s\S]*?<\/script>/gi, '')
    .replace(/<script\b[^>]*\/?>/gi, '')
    .replace(/<foreignObject\b[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/\s+on[a-z]+\s*=\s*"[^"]*"/gi, '')
    .replace(/\s+on[a-z]+\s*=\s*'[^']*'/gi, '')
    .replace(/\s+on[a-z]+\s*=\s*[^\s>]+/gi, '')
    .replace(/(href|xlink:href)\s*=\s*(["'])\s*(?:(?:javascript|vbscript)\s*:|data\s*:\s*text\/html)[^"']*\2/gi, '$1=$2#$2');
}

export function extractSvgDimensions(svgText: string): { width: number; height: number } {
  const openTagMatch = svgText.match(/<svg\b[^>]*>/i);
  const tag = openTagMatch ? openTagMatch[0] : '';

  const numAttr = (name: string): number | null => {
    const match = tag.match(new RegExp(`\\b${name}\\s*=\\s*["']\\s*([0-9.]+)(?:px)?\\s*["']`, 'i'));
    if (!match) return null;
    const val = Number.parseFloat(match[1]);
    return Number.isFinite(val) && val > 0 ? val : null;
  };

  let width = numAttr('width');
  let height = numAttr('height');

  const viewBoxMatch = tag.match(/\bviewBox\s*=\s*["']([^"']+)["']/i);
  if (viewBoxMatch) {
    const parts = viewBoxMatch[1].trim().split(/[\s,]+/).map(Number.parseFloat);
    if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) {
      width = width ?? parts[2];
      height = height ?? parts[3];
    }
  }

  return {
    width: Math.max(1, Math.round(width ?? 800)),
    height: Math.max(1, Math.round(height ?? 600)),
  };
}

/**
 * Ensures an SVG has explicit width/height attributes matching its viewBox so
 * browser Image + Canvas rendering computes crisp exact pixel dimensions.
 */
export function ensureSvgDimensions(sanitizedSvg: string): {
  markup: string;
  width: number;
  height: number;
} {
  const { width, height } = extractSvgDimensions(sanitizedSvg);
  let markup = sanitizedSvg.trim();
  if (!/<svg\b/i.test(markup)) {
    throw new Error('This file does not contain a valid <svg> root element.');
  }
  if (!/\bxmlns\s*=/i.test(markup)) {
    markup = markup.replace(/<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  return { markup, width, height };
}

/**
 * Renders sanitized SVG markup to a PNG byte array inside the browser.
 */
export async function renderSvgToPngBytes(
  rawSvg: string,
  scale: number,
  background: 'white' | 'transparent',
): Promise<{ pngBytes: Uint8Array; width: number; height: number }> {
  const clean = sanitizeSvgMarkup(rawSvg);
  const { markup, width, height } = ensureSvgDimensions(clean);
  const outW = Math.min(Math.max(1, Math.round(width * scale)), 4096);
  const outH = Math.min(Math.max(1, Math.round(height * scale)), 4096);

  const blob = new Blob([markup], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Browser could not decode this SVG image.'));
      el.src = url;
    });

    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not initialize canvas for SVG rendering.');

    if (background === 'white') {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, outW, outH);
    }
    ctx.drawImage(img, 0, 0, outW, outH);

    const pngBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Failed to encode SVG as PNG.'))),
        'image/png',
      );
    });

    canvas.width = 0;
    canvas.height = 0;

    return {
      pngBytes: new Uint8Array(await pngBlob.arrayBuffer()),
      width: outW,
      height: outH,
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}
