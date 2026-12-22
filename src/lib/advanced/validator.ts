import type { PageValidationInfo, PdfValidationReport, ValidationCheckItem } from './types';

export async function validatePdfStructure(bytes: Uint8Array, fileName: string): Promise<PdfValidationReport> {
  const checks: ValidationCheckItem[] = [];
  const pagesInfo: PageValidationInfo[] = [];

  const headText = new TextDecoder('latin1').decode(bytes.subarray(0, Math.min(bytes.byteLength, 64)));
  const headerMatch = headText.match(/%PDF-(\d+\.\d+)/);
  const headerVersion = headerMatch ? headerMatch[1] : null;

  if (bytes.byteLength === 0) {
    checks.push({ id: 'size', category: 'Header & Structure', label: 'Non-empty file', status: 'error', detail: 'File is 0 bytes.' });
  } else {
    checks.push({ id: 'size', category: 'Header & Structure', label: 'Non-empty file', status: 'pass', detail: `${bytes.byteLength.toLocaleString()} bytes.` });
  }

  if (headerVersion && headText.startsWith('%PDF-')) {
    checks.push({ id: 'header', category: 'Header & Structure', label: 'PDF version header', status: 'pass', detail: `Starts with valid %PDF-${headerVersion} signature.` });
  } else if (headerVersion) {
    checks.push({ id: 'header', category: 'Header & Structure', label: 'PDF version header', status: 'warning', detail: `%PDF-${headerVersion} found, but preceded by unexpected leading bytes.` });
  } else {
    checks.push({ id: 'header', category: 'Header & Structure', label: 'PDF version header', status: 'error', detail: 'Missing %PDF-x.y header signature.' });
  }

  const tailText = new TextDecoder('latin1').decode(bytes.subarray(Math.max(0, bytes.byteLength - 4096)));
  checks.push({
    id: 'eof',
    category: 'Header & Structure',
    label: '%%EOF trailer marker',
    status: tailText.includes('%%EOF') ? 'pass' : 'error',
    detail: tailText.includes('%%EOF') ? 'Found %%EOF marker near end of file.' : 'Missing %%EOF marker — file may be truncated or malformed.',
  });
  checks.push({
    id: 'startxref',
    category: 'Header & Structure',
    label: 'startxref offset pointer',
    status: tailText.includes('startxref') ? 'pass' : 'warning',
    detail: tailText.includes('startxref') ? 'Found startxref table pointer.' : 'No startxref found in the last 4 KB.',
  });

  const rawLatin = new TextDecoder('latin1').decode(bytes);
  const hasEncryptHint = /\/Encrypt\b/.test(rawLatin);

  let isEncrypted = false;
  let canParse = false;
  let pageCount: number | null = null;

  const { PDFArray, PDFDocument, PDFName, PDFNumber } = await import('pdf-lib');

  let doc: import('pdf-lib').PDFDocument | null = null;
  try {
    doc = await PDFDocument.load(bytes, { ignoreEncryption: false, updateMetadata: false });
    canParse = true;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/encrypt|password/i.test(msg) || hasEncryptHint) {
      isEncrypted = true;
      checks.push({ id: 'encryption', category: 'Security', label: 'Encryption status', status: 'warning', detail: 'Document is encrypted / password-protected. Unlock it to inspect pages and internal structure.' });
    } else {
      checks.push({ id: 'parse', category: 'Header & Structure', label: 'Strict object parsing', status: 'error', detail: `Strict parse error: ${msg.slice(0, 180)}` });
    }
  }

  if (!isEncrypted && canParse) {
    checks.push({ id: 'encryption', category: 'Security', label: 'Encryption status', status: 'pass', detail: 'Not encrypted (readable without password).' });
    checks.push({ id: 'parse', category: 'Header & Structure', label: 'Strict object parsing', status: 'pass', detail: 'Parsed cleanly with pdf-lib strict loader.' });
  }

  if (doc) {
    const pages = doc.getPages();
    pageCount = pages.length;

    const pagesDict = doc.catalog.lookup(PDFName.of('Pages'));
    const declaredCountObj = pagesDict && 'lookup' in pagesDict && typeof pagesDict.lookup === 'function' ? pagesDict.lookup(PDFName.of('Count')) : null;
    const declaredCount = declaredCountObj instanceof PDFNumber ? declaredCountObj.asNumber() : null;

    if (pageCount === 0) {
      checks.push({ id: 'pages', category: 'Pages', label: 'Page tree count', status: 'error', detail: 'Document contains 0 pages.' });
    } else if (declaredCount !== null && declaredCount !== pageCount) {
      checks.push({ id: 'pages', category: 'Pages', label: 'Page tree count', status: 'warning', detail: `/Pages /Count declares ${declaredCount}, while traversal found ${pageCount}.` });
    } else {
      checks.push({ id: 'pages', category: 'Pages', label: 'Page tree count', status: 'pass', detail: `${pageCount} ${pageCount === 1 ? 'page' : 'pages'} verified in page tree.` });
    }

    let invalidBoxes = 0;
    let totalAnnots = 0;
    for (let i = 0; i < pages.length; i++) {
      const p = pages[i];
      const { width, height } = p.getSize();
      const rotation = p.getRotation().angle;
      const annots = p.node.lookup(PDFName.of('Annots'));
      const annotCount = annots instanceof PDFArray ? annots.size() : 0;
      totalAnnots += annotCount;
      if (width <= 0 || height <= 0 || !Number.isFinite(width) || !Number.isFinite(height)) {
        invalidBoxes++;
      }
      pagesInfo.push({
        pageNumber: i + 1,
        widthPt: Math.round(width * 100) / 100,
        heightPt: Math.round(height * 100) / 100,
        rotation,
        annotationCount: annotCount,
      });
    }

    checks.push({
      id: 'mediabox',
      category: 'Pages',
      label: 'Page dimensions (MediaBox)',
      status: invalidBoxes > 0 ? 'error' : 'pass',
      detail: invalidBoxes > 0 ? `${invalidBoxes} page(s) have invalid or zero dimensions.` : 'All pages have positive finite dimensions.',
    });

    // Features & metadata inspection
    const hasAcroForm = doc.catalog.has(PDFName.of('AcroForm'));
    const hasXfa = /\/XFA\b/.test(rawLatin);
    const hasXmp = doc.catalog.has(PDFName.of('Metadata'));
    const hasNames = doc.catalog.has(PDFName.of('Names'));
    const hasStructTree = doc.catalog.has(PDFName.of('StructTreeRoot'));

    checks.push({
      id: 'annots',
      category: 'Features & Metadata',
      label: 'Annotations',
      status: 'pass',
      detail: totalAnnots > 0 ? `${totalAnnots} annotation object(s) detected across pages.` : 'No page annotations found.',
    });
    checks.push({
      id: 'forms',
      category: 'Features & Metadata',
      label: 'Interactive forms (AcroForm / XFA)',
      status: hasXfa ? 'warning' : 'pass',
      detail: hasXfa
        ? 'Legacy Adobe XFA form structure detected (limited viewer compatibility).'
        : hasAcroForm
          ? 'Standard AcroForm dictionary present.'
          : 'No interactive form dictionary present.',
    });
    checks.push({
      id: 'xmp',
      category: 'Features & Metadata',
      label: 'XMP metadata stream',
      status: 'pass',
      detail: hasXmp ? 'Catalog contains an XMP /Metadata stream.' : 'No XMP /Metadata stream present.',
    });
    checks.push({
      id: 'names',
      category: 'Features & Metadata',
      label: 'Embedded files / Names dictionary',
      status: hasNames ? 'warning' : 'pass',
      detail: hasNames ? 'Catalog /Names dictionary present (may contain embedded files or JavaScript).' : 'No /Names dictionary present.',
    });
    checks.push({
      id: 'tags',
      category: 'Features & Metadata',
      label: 'Tagged structure tree (/StructTreeRoot)',
      status: hasStructTree ? 'pass' : 'warning',
      detail: hasStructTree ? 'Document contains a tag tree (does not guarantee full PDF/UA compliance).' : 'No /StructTreeRoot tag tree detected (untagged PDF).',
    });
  }

  // Honest standards-compliance scope entries
  checks.push({
    id: 'std-pdfa',
    category: 'Standards Compliance',
    label: 'PDF/A archival conformance',
    status: 'unavailable',
    detail: 'Not performed. Full PDF/A validation (color profiles, embedded font subsets, XMP schema) requires a dedicated standards validator such as veraPDF.',
  });
  checks.push({
    id: 'std-pdfua',
    category: 'Standards Compliance',
    label: 'PDF/UA accessibility conformance',
    status: 'unavailable',
    detail: 'Not performed. Semantic reading order, alt-text, and ISO 14289-1 validation cannot be verified in this lightweight structural inspector.',
  });
  checks.push({
    id: 'std-iso',
    category: 'Standards Compliance',
    label: 'Exhaustive ISO 32000-2 syntax check',
    status: 'unavailable',
    detail: 'Not performed. Opening cleanly does not guarantee full formal specification conformance.',
  });

  const summary = {
    passed: checks.filter((c) => c.status === 'pass').length,
    warnings: checks.filter((c) => c.status === 'warning').length,
    errors: checks.filter((c) => c.status === 'error').length,
    unavailable: checks.filter((c) => c.status === 'unavailable').length,
  };

  return {
    fileName,
    fileSize: bytes.byteLength,
    headerVersion,
    isEncrypted,
    canParse,
    pageCount,
    pages: pagesInfo,
    checks,
    summary,
    disclaimer:
      'This report inspects detectable structural traits locally in your browser. It is NOT a formal PDF/A, PDF/UA, or ISO 32000 conformance certification.',
  };
}
