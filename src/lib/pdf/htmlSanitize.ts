export type HtmlPaperSize = 'a4' | 'letter' | 'legal';
export type HtmlOrientation = 'portrait' | 'landscape';
export type HtmlMargin = 'none' | 'compact' | 'normal' | 'wide';

const MARGIN_CSS: Record<HtmlMargin, string> = {
  none: '0mm',
  compact: '10mm',
  normal: '16mm',
  wide: '24mm',
};

const PAPER_CSS: Record<HtmlPaperSize, string> = {
  a4: 'A4',
  letter: 'Letter',
  legal: 'Legal',
};

/**
 * Strips script execution vectors from user-provided HTML before rendering
 * inside a sandboxed preview iframe or native print window.
 */
export function sanitizeHtmlForPrint(rawHtml: string): string {
  return rawHtml
    // Remove script, noscript, iframe, object, embed tags and contents
    .replace(/<script\b[\s\S]*?<\/script>/gi, '')
    .replace(/<script\b[^>]*\/?>/gi, '')
    .replace(/<iframe\b[\s\S]*?<\/iframe>/gi, '')
    .replace(/<object\b[\s\S]*?<\/object>/gi, '')
    .replace(/<embed\b[^>]*\/?>/gi, '')
    .replace(/<applet\b[\s\S]*?<\/applet>/gi, '')
    .replace(/<base\b[^>]*\/?>/gi, '')
    .replace(/<meta\b[^>]*http-equiv\s*=\s*["']?refresh["']?[^>]*\/?>/gi, '')
    .replace(/<link\b[^>]*>/gi, '')
    // Strip inline event handler attributes (onload=, onclick=, onerror=, etc.)
    .replace(/\s+on[a-z]+\s*=\s*"[^"]*"/gi, '')
    .replace(/\s+on[a-z]+\s*=\s*'[^']*'/gi, '')
    .replace(/\s+on[a-z]+\s*=\s*[^\s>]+/gi, '')
    // Neutralize javascript:, vbscript:, and data:text/html URLs inside href/src/formaction/xlink:href
    .replace(/(href|src|formaction|xlink:href)\s*=\s*(["'])\s*(?:(?:javascript|vbscript)\s*:|data\s*:\s*text\/html)[^"']*\2/gi, '$1=$2#$2');
}

export interface BuildPrintableHtmlOptions {
  html: string;
  title?: string;
  paperSize: HtmlPaperSize;
  orientation: HtmlOrientation;
  margin: HtmlMargin;
  printBackground: boolean;
}

export function buildPrintableHtmlDocument(options: BuildPrintableHtmlOptions): string {
  const safeBody = sanitizeHtmlForPrint(options.html);
  const pageRule = `@page { size: ${PAPER_CSS[options.paperSize]} ${options.orientation}; margin: ${MARGIN_CSS[options.margin]}; }`;
  const colorAdjust = options.printBackground
    ? '-webkit-print-color-adjust: exact !important; print-color-adjust: exact !important;'
    : '';
  const safeTitle = (options.title || 'Varxo PDF Document').replace(/[<>]/g, '');

  const hasHtmlWrapper = /<html\b/i.test(safeBody);

  const injectedStyles = `<style>
${pageRule}
@media print {
  html, body { ${colorAdjust} }
  img, svg, table, pre, blockquote { break-inside: avoid; }
  h1, h2, h3, h4 { break-after: avoid; }
}
html, body {
  font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif;
  color: #0f172a;
  line-height: 1.55;
  ${colorAdjust}
}
img { max-width: 100%; height: auto; }
table { border-collapse: collapse; max-width: 100%; }
th, td { border: 1px solid #cbd5e1; padding: 6px 10px; }
pre, code { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
</style>`;

  if (hasHtmlWrapper) {
    if (/<\/head>/i.test(safeBody)) {
      return safeBody.replace(/<\/head>/i, `${injectedStyles}</head>`);
    }
    return `${injectedStyles}${safeBody}`;
  }

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${safeTitle}</title>
${injectedStyles}
</head>
<body style="margin: 0; padding: 16px;">
${safeBody}
</body>
</html>`;
}

export const SAMPLE_HTML_TEMPLATE = `<article style="max-width: 720px; margin: 0 auto;">
  <header style="border-bottom: 2px solid #0b1526; padding-bottom: 12px; margin-bottom: 20px;">
    <h1 style="margin: 0; font-size: 24px; color: #0b1526;">Project Status Summary</h1>
    <p style="margin: 6px 0 0; font-size: 13px; color: #475569;">Prepared locally with Varxo PDF · Browser-Native Print Engine</p>
  </header>

  <h2 style="font-size: 16px; color: #11223e; margin-top: 0;">Key Highlights</h2>
  <p style="font-size: 14px; color: #334155;">
    Replace this sample HTML with your own document markup or upload a local <strong>.html</strong> file. Use your browser's Print dialog and choose <strong>Save as PDF</strong> to keep sharp, selectable vector text with zero uploads.
  </p>

  <table style="width: 100%; font-size: 13px; margin-top: 16px;">
    <thead>
      <tr style="background: #f1f5f9;">
        <th style="text-align: left;">Milestone</th>
        <th style="text-align: left;">Owner</th>
        <th style="text-align: left;">Status</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td>Architecture Review</td>
        <td>Engineering</td>
        <td>Complete</td>
      </tr>
      <tr>
        <td>Local Security Audit</td>
        <td>Privacy Team</td>
        <td>Complete</td>
      </tr>
      <tr>
        <td>Release Readiness</td>
        <td>Operations</td>
        <td>In Review</td>
      </tr>
    </tbody>
  </table>
</article>`;
