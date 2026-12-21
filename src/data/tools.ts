import type { PdfTool, ToolCategoryId } from '@/types';

/**
 * Centralized Varxo PDF tool registry.
 *
 * Honesty Policy:
 * Only tools whose browser-side engines and routes are implemented and verified
 * carry `status: 'available'`. All remaining tools stay honestly marked `'planned'`
 * with no empty stub routes generated.
 */
export const PDF_TOOLS: PdfTool[] = [
  // Organize PDF
  {
    id: 'merge-pdf',
    name: 'Merge PDF',
    shortDescription: 'Combine multiple PDF files into one ordered document.',
    description:
      'Drag, reorder, and merge two or more PDF files into a single output document entirely inside browser memory.',
    category: 'organize',
    icon: 'merge',
    plannedRoute: '/merge-pdf/',
    keywords: ['merge', 'combine', 'join', 'append', 'concatenate', 'binder', 'multiple pdf'],
    status: 'available',
    targetPhase: 'Phase 2',
    popular: true,
    inputFormat: 'Multiple PDFs',
    outputFormat: 'Single PDF',
  },
  {
    id: 'split-pdf',
    name: 'Split PDF',
    shortDescription: 'Extract page ranges or break a PDF into separate files.',
    description:
      'Split large PDFs by exact page ranges or single pages and download a single PDF or ZIP archive without uploading confidential records.',
    category: 'organize',
    icon: 'split',
    plannedRoute: '/split-pdf/',
    keywords: ['split', 'extract', 'separate', 'divide', 'pages', 'range', 'cut', 'zip'],
    status: 'available',
    targetPhase: 'Phase 2',
    popular: true,
    inputFormat: 'PDF',
    outputFormat: 'PDF / ZIP',
  },
  {
    id: 'rotate-pdf',
    name: 'Rotate PDF',
    shortDescription: 'Fix sideways or upside-down pages permanently.',
    description:
      'Rotate individual pages or entire documents by 90°, 180°, or 270° with live previews and save the corrected orientation locally.',
    category: 'organize',
    icon: 'rotate',
    plannedRoute: '/rotate-pdf/',
    keywords: ['rotate', 'orientation', 'turn', 'landscape', 'portrait', 'upside down', '90'],
    status: 'available',
    targetPhase: 'Phase 2',
    popular: true,
    inputFormat: 'PDF',
    outputFormat: 'PDF',
  },
  {
    id: 'organize-pages',
    name: 'Organize PDF',
    shortDescription: 'Reorder page thumbnails or delete unwanted pages.',
    description:
      'Visually drag and rearrange page order, multi-select pages, and delete unwanted sheets before exporting a clean PDF locally.',
    category: 'organize',
    icon: 'reorder',
    plannedRoute: '/organize-pdf/',
    keywords: ['organize', 'reorder', 'rearrange', 'delete', 'remove', 'sort', 'pages', 'thumbnails'],
    status: 'available',
    targetPhase: 'Phase 2',
    popular: true,
    inputFormat: 'PDF',
    outputFormat: 'PDF',
  },

  // Convert PDF
  {
    id: 'pdf-to-word',
    name: 'PDF to Word',
    shortDescription: 'Convert PDF documents into editable DOCX files.',
    description:
      'Extract structured paragraphs, headings, and tables into standard DOCX format with client-side layout reconstruction.',
    category: 'convert',
    icon: 'file-text',
    plannedRoute: '/pdf-to-word/',
    keywords: ['word', 'docx', 'doc', 'convert', 'editable', 'document', 'text'],
    status: 'planned',
    targetPhase: 'Phase 3',
    popular: true,
    inputFormat: 'PDF',
    outputFormat: 'DOCX',
  },
  {
    id: 'pdf-to-images',
    name: 'PDF to JPG',
    shortDescription: 'Render PDF pages as crisp JPG image files.',
    description:
      'Export selected pages or full documents to JPG images with selectable resolution and quality directly using PDF.js canvas rendering.',
    category: 'convert',
    icon: 'image',
    plannedRoute: '/pdf-to-jpg/',
    keywords: ['jpg', 'jpeg', 'image', 'picture', 'render', 'screenshot', 'export', 'zip'],
    status: 'available',
    targetPhase: 'Phase 3',
    inputFormat: 'PDF',
    outputFormat: 'JPG / ZIP',
  },
  {
    id: 'html-to-pdf',
    name: 'HTML to PDF',
    shortDescription: 'Print sanitized HTML markup or files to vector PDF.',
    description:
      'Paste HTML or upload a local .html file, configure paper size, orientation, and margins, and save crisp selectable-text PDFs via your browser.',
    category: 'convert',
    icon: 'file-code',
    plannedRoute: '/html-to-pdf/',
    keywords: ['html', 'htm', 'webpage', 'markup', 'print', 'convert', 'html to pdf'],
    status: 'available',
    targetPhase: 'Phase 3',
    inputFormat: 'HTML / HTM',
    outputFormat: 'PDF (Print)',
  },
  {
    id: 'images-to-pdf',
    name: 'Images to PDF',
    shortDescription: 'Turn JPG, JPEG, or PNG images into a clean PDF.',
    description:
      'Assemble photos, receipts, and scanned sheets into a sized PDF document with page size, orientation, and margin controls.',
    category: 'convert',
    icon: 'presentation',
    plannedRoute: '/images-to-pdf/',
    keywords: ['image to pdf', 'jpg to pdf', 'jpeg to pdf', 'png to pdf', 'photos', 'scan', 'create pdf'],
    status: 'available',
    targetPhase: 'Phase 2',
    popular: true,
    inputFormat: 'JPG / JPEG / PNG',
    outputFormat: 'PDF',
  },
  {
    id: 'pdf-to-excel',
    name: 'PDF to CSV / Sheet',
    shortDescription: 'Extract tabular data from PDFs for spreadsheets.',
    description:
      'Detect repeating rows and columns inside invoices and reports and export structured CSV data ready for Excel or Sheets.',
    category: 'convert',
    icon: 'table',
    plannedRoute: '/pdf-to-csv/',
    keywords: ['excel', 'csv', 'xlsx', 'table', 'spreadsheet', 'data', 'extract'],
    status: 'planned',
    targetPhase: 'Phase 3',
    inputFormat: 'PDF',
    outputFormat: 'CSV',
  },

  // Edit PDF
  {
    id: 'edit-pdf',
    name: 'Edit & Annotate PDF',
    shortDescription: 'Add text, highlights, shapes, and comments to pages.',
    description:
      'Place text boxes, freehand marks, and callout annotations over existing PDF pages without modifying original source text.',
    category: 'edit',
    icon: 'edit',
    plannedRoute: '/edit-pdf/',
    keywords: ['edit', 'annotate', 'text', 'comment', 'draw', 'markup', 'notes'],
    status: 'planned',
    targetPhase: 'Phase 3',
    inputFormat: 'PDF',
    outputFormat: 'PDF',
  },
  {
    id: 'add-page-numbers',
    name: 'Add Page Numbers',
    shortDescription: 'Insert clean, positioned page numbering across files.',
    description:
      'Apply customizable page numbering with position, format presets, margins, font size, starting index, and custom range support.',
    category: 'edit',
    icon: 'hash',
    plannedRoute: '/add-page-numbers/',
    keywords: ['page numbers', 'numbering', 'bates', 'footer', 'header', 'pagination'],
    status: 'available',
    targetPhase: 'Phase 3',
    inputFormat: 'PDF',
    outputFormat: 'PDF',
  },
  {
    id: 'watermark-pdf',
    name: 'Watermark PDF',
    shortDescription: 'Stamp text or image watermarks on selected pages.',
    description:
      'Add configurable text or JPG/PNG image watermarks with opacity, rotation angle, scale, color, and placement controls locally.',
    category: 'edit',
    icon: 'stamp',
    plannedRoute: '/watermark-pdf/',
    keywords: ['watermark', 'stamp', 'draft', 'confidential', 'logo', 'overlay'],
    status: 'available',
    targetPhase: 'Phase 3',
    inputFormat: 'PDF',
    outputFormat: 'PDF',
  },
  {
    id: 'add-image-to-pdf',
    name: 'Add Images to PDF',
    shortDescription: 'Insert JPG or PNG images onto existing PDF pages.',
    description:
      'Load an existing PDF, place one or more JPG/PNG images on any page with size, position, and opacity controls, and preview before saving.',
    category: 'edit',
    icon: 'image-plus',
    plannedRoute: '/add-image-to-pdf/',
    keywords: ['add image', 'insert image', 'logo', 'photo', 'stamp', 'png', 'jpg', 'overlay'],
    status: 'available',
    targetPhase: 'Phase 3',
    inputFormat: 'PDF + JPG / PNG',
    outputFormat: 'PDF',
  },
  {
    id: 'highlight-pdf',
    name: 'Highlight & Markup',
    shortDescription: 'Mark up PDF passages with color-coded highlights.',
    description:
      'Quickly highlight, underline, and strikethrough text inside contracts, study notes, and research papers locally.',
    category: 'edit',
    icon: 'highlighter',
    plannedRoute: '/highlight-pdf/',
    keywords: ['highlight', 'underline', 'strikethrough', 'review', 'study', 'markup'],
    status: 'planned',
    targetPhase: 'Phase 3',
    inputFormat: 'PDF',
    outputFormat: 'PDF',
  },

  // Optimize PDF
  {
    id: 'compress-pdf',
    name: 'Compress PDF',
    shortDescription: 'Reduce PDF file size locally with real size metrics.',
    description:
      'Optimize PDFs using lossless structural cleanup or image-based downsampling directly on your device—with honest before/after size comparisons.',
    category: 'optimize',
    icon: 'minimize',
    plannedRoute: '/compress-pdf/',
    keywords: ['compress', 'shrink', 'reduce size', 'optimize', 'smaller', 'mb', 'kb', 'email'],
    status: 'available',
    targetPhase: 'Phase 3',
    popular: true,
    inputFormat: 'PDF',
    outputFormat: 'Optimized PDF',
  },
  {
    id: 'crop-pdf',
    name: 'Crop PDF',
    shortDescription: 'Trim excess margins or standardize page dimensions.',
    description:
      'Crop whitespace around slides, receipts, and printed layouts across single pages or an entire document batch.',
    category: 'optimize',
    icon: 'crop',
    plannedRoute: '/crop-pdf/',
    keywords: ['crop', 'trim', 'margins', 'resize', 'whitespace', 'bounds'],
    status: 'planned',
    targetPhase: 'Phase 3',
    inputFormat: 'PDF',
    outputFormat: 'PDF',
  },
  {
    id: 'flatten-pdf',
    name: 'Flatten PDF',
    shortDescription: 'Lock interactive form fields and annotations permanently.',
    description:
      'Bake form values, comments, and stamps directly into the page layer so files render consistently across viewers.',
    category: 'optimize',
    icon: 'layers',
    plannedRoute: '/flatten-pdf/',
    keywords: ['flatten', 'forms', 'lock annotations', 'static', 'bake', 'print ready'],
    status: 'planned',
    targetPhase: 'Phase 3',
    inputFormat: 'PDF',
    outputFormat: 'Flattened PDF',
  },
  {
    id: 'repair-pdf',
    name: 'Repair PDF',
    shortDescription: 'Rebuild broken cross-reference tables and headers.',
    description:
      'Attempt client-side recovery of truncated or malformed PDF structures so readable pages can be exported cleanly.',
    category: 'optimize',
    icon: 'wrench',
    plannedRoute: '/repair-pdf/',
    keywords: ['repair', 'fix', 'corrupt', 'broken', 'recover', 'damaged'],
    status: 'planned',
    targetPhase: 'Phase 4',
    inputFormat: 'PDF',
    outputFormat: 'Recovered PDF',
  },

  // PDF Security
  {
    id: 'protect-pdf',
    name: 'Protect PDF',
    shortDescription: 'Encrypt PDFs with AES-256 password protection.',
    description:
      'Apply genuine ISO 32000-2 AES-256 password encryption and permission controls locally so your password and document never leave your device.',
    category: 'security',
    icon: 'lock',
    plannedRoute: '/protect-pdf/',
    keywords: ['protect', 'encrypt', 'password', 'lock', 'security', 'secure', 'aes', 'aes-256'],
    status: 'available',
    targetPhase: 'Phase 3',
    popular: true,
    inputFormat: 'PDF',
    outputFormat: 'Encrypted PDF',
  },
  {
    id: 'unlock-pdf',
    name: 'Unlock PDF',
    shortDescription: 'Remove password protection from files you own.',
    description:
      'Decrypt authorized password-protected PDF documents using your known password entirely inside local browser memory.',
    category: 'security',
    icon: 'unlock',
    plannedRoute: '/unlock-pdf/',
    keywords: ['unlock', 'decrypt', 'remove password', 'unprotect', 'open'],
    status: 'available',
    targetPhase: 'Phase 3',
    inputFormat: 'Encrypted PDF',
    outputFormat: 'Unlocked PDF',
  },
  {
    id: 'sign-pdf',
    name: 'Sign PDF',
    shortDescription: 'Place drawn, typed, or uploaded signatures on pages.',
    description:
      'Sign agreements and forms locally by drawing a signature or placing an image stamp with zero cloud storage.',
    category: 'security',
    icon: 'pen-tool',
    plannedRoute: '/sign-pdf/',
    keywords: ['sign', 'signature', 'esign', 'contract', 'initials', 'agreement'],
    status: 'planned',
    targetPhase: 'Phase 3',
    inputFormat: 'PDF',
    outputFormat: 'Signed PDF',
  },
  {
    id: 'redact-pdf',
    name: 'Redact PDF',
    shortDescription: 'Permanently obscure sensitive text and regions.',
    description:
      'Cover and strip confidential fields such as IDs, account numbers, and personal data before sharing documents externally.',
    category: 'security',
    icon: 'eye-off',
    plannedRoute: '/redact-pdf/',
    keywords: ['redact', 'black out', 'hide', 'sensitive', 'privacy', 'censor', 'remove text'],
    status: 'planned',
    targetPhase: 'Phase 4',
    inputFormat: 'PDF',
    outputFormat: 'Redacted PDF',
  },

  // Advanced PDF Tools
  {
    id: 'ocr-pdf',
    name: 'OCR PDF',
    shortDescription: 'Extract searchable text from scanned PDF documents.',
    description:
      'Run browser-based optical character recognition using WebAssembly to make image-based scans searchable and copyable.',
    category: 'advanced',
    icon: 'scan-text',
    plannedRoute: '/ocr-pdf/',
    keywords: ['ocr', 'scan', 'recognize text', 'searchable', 'extract text', 'wasm'],
    status: 'planned',
    targetPhase: 'Phase 4',
    inputFormat: 'Scanned PDF',
    outputFormat: 'Searchable PDF / TXT',
  },
  {
    id: 'compare-pdf',
    name: 'Compare PDF',
    shortDescription: 'Inspect visual and text differences between revisions.',
    description:
      'Overlay two versions of a contract or report side by side to spot added, deleted, or modified content quickly.',
    category: 'advanced',
    icon: 'diff',
    plannedRoute: '/compare-pdf/',
    keywords: ['compare', 'diff', 'changes', 'versions', 'revisions', 'side by side'],
    status: 'planned',
    targetPhase: 'Phase 4',
    inputFormat: '2 PDFs',
    outputFormat: 'Diff View',
  },
  {
    id: 'pdf-metadata',
    name: 'Inspect & Clean Metadata',
    shortDescription: 'View, edit, or strip hidden PDF author and EXIF fields.',
    description:
      'Audit title, author, creator, producer, and modification timestamps—and clear hidden metadata before publishing.',
    category: 'advanced',
    icon: 'file-code',
    plannedRoute: '/pdf-metadata/',
    keywords: ['metadata', 'properties', 'author', 'inspect', 'clean', 'strip', 'info'],
    status: 'planned',
    targetPhase: 'Phase 3',
    inputFormat: 'PDF',
    outputFormat: 'Cleaned PDF',
  },
  {
    id: 'pdf-validator',
    name: 'PDF Structure Check',
    shortDescription: 'Verify header compliance, encryption flags, and page info.',
    description:
      'Inspect technical PDF characteristics including version header, encryption state, page boxes, and font embedding.',
    category: 'advanced',
    icon: 'clipboard-check',
    plannedRoute: '/pdf-inspector/',
    keywords: ['inspect', 'validate', 'structure', 'check', 'pdf version', 'fonts', 'diagnostic'],
    status: 'planned',
    targetPhase: 'Phase 3',
    inputFormat: 'PDF',
    outputFormat: 'Inspection Report',
  },
];

export function getPopularTools(): PdfTool[] {
  return PDF_TOOLS.filter((tool) => tool.popular);
}

export function getToolsByCategory(categoryId: ToolCategoryId): PdfTool[] {
  return PDF_TOOLS.filter((tool) => tool.category === categoryId);
}

export function getAvailableTools(): PdfTool[] {
  return PDF_TOOLS.filter((tool) => tool.status === 'available');
}

export function getToolCountsByCategory(): Record<ToolCategoryId, number> {
  return PDF_TOOLS.reduce(
    (acc, tool) => {
      acc[tool.category] = (acc[tool.category] ?? 0) + 1;
      return acc;
    },
    {} as Record<ToolCategoryId, number>,
  );
}
