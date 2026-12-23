# Varxo PDF

**40 free, browser-based PDF tools — processed locally on your device.**

A product by [Varxo Solutions](https://www.varxo.in) · **Version:** `v2.0.0` · **Website:** [https://varxopdf.varxo.in](https://varxopdf.varxo.in) · **Contact:** [contact@varxo.in](mailto:contact@varxo.in)

![Varxo PDF — 40 Free, Private PDF Tools in Your Browser](./public/images/og-varxo-pdf.png)

---

## Overview

**Varxo PDF** is a modern, privacy-first PDF toolkit designed to handle everyday and advanced document tasks directly inside your web browser—without mandatory accounts, subscriptions, watermarks, or server-side file uploads.

- **Local browser processing:** Every tool runs client-side in your browser tab using JavaScript, Web Workers, and local WebAssembly assets.
- **No document uploads:** Files are never transmitted to an external server for PDF processing.
- **No tracking or ads:** Zero third-party analytics, advertising pixels, tracking cookies, or external CDN font requests.
- **Complete 40-tool suite:** Organize, convert, edit, optimize, secure, OCR, compare, and validate PDFs from one unified workspace.
- **Light, Dark, and System themes:** Respects OS preference by default with zero-flash theme initialization.
- **Batch processing & local shortcuts:** Queue supported single-file-in/single-file-out operations in `/batch-pdf/`, pin Favorites, and view recent tools strictly in local browser storage.

---

## Features — All 40 Live Tools

Every tool listed below is implemented as a dedicated static route.

### Organize (5)

| Tool | Route | Description |
| --- | --- | --- |
| Merge PDF | `/merge-pdf/` | Combine multiple PDF files into one ordered document. |
| Split PDF | `/split-pdf/` | Extract page ranges or break a PDF into separate files. |
| Rotate PDF | `/rotate-pdf/` | Fix sideways or upside-down pages permanently. |
| Rearrange PDF | `/organize-pdf/` | Reorder page thumbnails or delete unwanted pages. |
| Replace PDF Pages | `/replace-pdf-pages/` | Swap selected PDF pages with pages from another PDF. |

### Convert (15)

| Tool | Route | Description |
| --- | --- | --- |
| PDF to Word | `/pdf-to-word/` | Convert PDF documents into editable DOCX files. |
| PDF to Excel | `/pdf-to-excel/` | Extract rows and columns into real XLSX workbooks. |
| PDF to PowerPoint | `/pdf-to-pptx/` | Turn PDF pages into PPTX slides with speaker notes. |
| PDF to Text | `/pdf-to-text/` | Extract clean plain text (.txt) from PDFs locally. |
| PDF to PNG | `/pdf-to-png/` | Export PDF pages as lossless PNG images or ZIP. |
| PDF to HTML | `/pdf-to-html/` | Convert PDFs into clean HTML output. |
| PDF to JPG | `/pdf-to-jpg/` | Render PDF pages as crisp JPG image files. |
| Word to PDF | `/word-to-pdf/` | Convert DOCX documents to PDF via local print engine. |
| Excel to PDF | `/excel-to-pdf/` | Turn multi-sheet XLSX workbooks into printable PDFs. |
| PowerPoint to PDF | `/powerpoint-to-pdf/` | Extract PPTX slides, text, and images into a PDF. |
| Text to PDF | `/text-to-pdf/` | Convert plain text or Markdown files to vector PDF. |
| HTML to PDF | `/html-to-pdf/` | Convert HTML files or code into a clean PDF. |
| SVG to PDF | `/svg-to-pdf/` | Convert SVG vector graphics into crisp PDF pages. |
| CSV to PDF | `/csv-to-pdf/` | Turn CSV or TSV spreadsheets into formatted PDF tables. |
| Images to PDF | `/images-to-pdf/` | Turn JPG, JPEG, or PNG images into a clean PDF. |

### Edit (7)

| Tool | Route | Description |
| --- | --- | --- |
| Edit PDF | `/edit-pdf/` | Add text overlays, highlights, and sticky-note annotations. |
| Add Shapes to PDF | `/add-shapes-to-pdf/` | Draw vector rectangles, circles, lines, and arrows on pages. |
| Fill PDF Forms | `/fill-pdf-forms/` | Fill interactive AcroForm fields and optionally flatten. |
| Add Page Numbers | `/add-page-numbers/` | Insert clean, positioned page numbering across files. |
| Watermark PDF | `/watermark-pdf/` | Stamp text or image watermarks on selected pages. |
| Add Images to PDF | `/add-image-to-pdf/` | Insert JPG or PNG images onto existing PDF pages. |
| Highlight PDF | `/highlight-pdf/` | Highlight text spans or custom areas with color presets. |

### Optimize (5)

| Tool | Route | Description |
| --- | --- | --- |
| Compress PDF | `/compress-pdf/` | Reduce PDF file size locally with real size metrics. |
| Crop PDF | `/crop-pdf/` | Trim excess margins on selected or all PDF pages. |
| PDF Page Size | `/resize-pdf/` | Resize PDF pages to A4, A3, Letter, Legal, or custom. |
| Flatten PDF | `/flatten-pdf/` | Lock interactive form fields and optionally rasterize annotations. |
| Repair PDF | `/repair-pdf/` | Attempt local recovery of damaged or malformed PDFs. |

### Security (4)

| Tool | Route | Description |
| --- | --- | --- |
| Protect PDF | `/protect-pdf/` | Encrypt PDFs with AES-256 password protection. |
| Unlock PDF | `/unlock-pdf/` | Remove password protection from files you own. |
| Sign PDF | `/sign-pdf/` | Draw, type, or upload a signature locally onto pages. |
| Redact PDF | `/redact-pdf/` | Permanently black out sensitive information. |

### Advanced (4)

| Tool | Route | Description |
| --- | --- | --- |
| OCR PDF | `/ocr-pdf/` | Run local WASM OCR for TXT or searchable PDF output. |
| Compare PDF | `/compare-pdf/` | Compare two PDFs by page count, text diff, and visuals. |
| PDF Metadata | `/pdf-metadata/` | Inspect, edit, or strip PDF Info and XMP metadata. |
| PDF Validator | `/pdf-validator/` | Inspect PDF structure, headers, xref, and page info. |

Additional application pages: `/batch-pdf/` (Batch Processor for Rotate, Lossless Compress, Flatten Forms, Clean Metadata, and PDF to Text), `/preferences/` (Appearance, Favorites, Recent Tools, Activity Log, Keyboard Shortcuts), `/about/`, `/contact/`, `/privacy/`, and `/terms/`.

---

## Privacy & Limitations

- **Client-side architecture:** There is no backend processing server, database, or file-upload endpoint. Selected files are processed inside browser memory and passed between the homepage Quick Start dropzone and destination tools only via ephemeral same-origin IndexedDB (deleted immediately on load).
- **Local browser storage:** Favorites, theme preference (`varxo_pdf_theme_v1`), recent tool IDs, and optional generic processing history remain in `localStorage` and can be cleared anytime from `/preferences/`. Passwords and document contents are never saved to storage.
- **Standard static hosting:** Static web hosts log basic HTTP requests (such as IP address and page path) solely to deliver HTML, CSS, JS, and WASM assets—never user documents.
- **Honest limitations:**
  - Processing speed and capacity depend on your browser and device memory (files under 50–100 MB are recommended for heavier OCR, redaction, or conversion workflows).
  - Full offline Service Worker caching is not installed; an internet connection is required to load pages and scripts initially.
  - Complex Office layouts, dynamic Adobe XFA forms, and DRM-protected files have inherent browser-side limitations. Varxo PDF does not bypass passwords or DRM.
  - Permanent redaction uses rasterized page reconstruction, which removes underlying text streams and annotations at the cost of non-selectable text on redacted output.

---

## Technology Stack

Versions match [`package.json`](./package.json):

- **Framework & Build:** [Astro](https://astro.build) `^7.5.2` (static site generation), `@astrojs/react` `^7.1.10`, `@astrojs/sitemap` `^3.7.8`, `@astrojs/check` `^0.9.12`
- **UI & Styling:** React `^19.3.1`, TypeScript `^5.9.3`, Tailwind CSS `^4.3.5` (`@tailwindcss/vite`), `lucide-react` `^1.94.0`
- **PDF Processing & Rendering:** `pdf-lib` `^1.17.1`, `@cantoo/pdf-lib` `^2.11.1` (AES-256 encryption/decryption), `pdfjs-dist` `^6.5.438` (rendering, text extraction, inspection)
- **Local OCR:** `tesseract.js` `^7.0.0` + locally bundled `@tesseract.js-data/eng` `^1.0.0` (served from `public/ocr/`)
- **Document Conversion & Archives:** `docx` `^9.18.0`, `mammoth` `^1.13.1`, `read-excel-file` `^9.3.31`, `write-excel-file` `^4.1.21`, `pptxgenjs` `^4.0.1`, `fflate` `^0.8.4`
- **Background Processing:** Dedicated Web Workers for heavy PDF operations and OCR without freezing the UI thread

---

## Installation & Development

### Prerequisites

- **Node.js:** `22` or newer (matching `NODE_VERSION = "22"` in `netlify.toml`)
- **npm:** Included with Node.js

### Setup

```bash
git clone https://github.com/varshithreddy1109/varxopdf.git
cd varxopdf
npm install
```

*(Note: Viewing or cloning this repository does not grant a license to redistribute, modify, or deploy it commercially. See [Licensing & Commercial Inquiries](#licensing--commercial-inquiries).)*

### Available Scripts

From [`package.json`](./package.json):

| Command | Description |
| --- | --- |
| `npm run dev` | Start the local Astro development server |
| `npm run build` | Run `astro check` followed by the static production build (`dist/`) |
| `npm run build:site` | Run `astro build` without the pre-check step |
| `npm run preview` | Preview the built static site from `dist/` locally |
| `npm run check` | Run Astro type and diagnostics checks |
| `npm run typecheck` | Run strict TypeScript validation (`tsc --noEmit`) |

On Windows PowerShell environments where script execution policy blocks `npm.ps1`, use `npm.cmd` instead.

---

## Project Structure

```text
varxopdf/
├── astro.config.mjs        # Static SSG config, sitemap, and preview noindex safeguard
├── netlify.toml            # Build config, cache headers, HSTS, and CSP
├── package.json            # Dependencies and npm scripts
├── tsconfig.json           # Strict TypeScript config
├── LICENSE                 # Proprietary software license (All Rights Reserved)
├── public/
│   ├── brand/              # Transparent logo marks & wordmarks (light, dark, mono)
│   ├── images/             # Social preview card (og-varxo-pdf.png)
│   ├── ocr/                # Locally bundled Tesseract.js worker & English data
│   ├── robots.txt          # Production robots policy & sitemap pointer
│   └── site.webmanifest    # Web app manifest and icons
└── src/
    ├── components/         # Shared layout, SEO, home, UI, and 40 tool workspaces
    ├── data/               # Centralized tool registry, categories, and FAQ
    ├── features/           # Navigation links and synonym-aware search filtering
    ├── layouts/            # BaseLayout and ToolLayout
    ├── lib/                # PDF engine, conversion, edit, advanced, batch, SEO & theme
    ├── pages/              # 48 static routes (40 tools + homepage, legal & utility pages)
    ├── styles/             # Tailwind v4 design tokens & global Light/Dark theme rules
    └── types/              # Shared TypeScript interfaces
```

---

## Licensing & Commercial Inquiries

**Varxo PDF is proprietary software.** Copyright © 2026 **Varxo Solutions**. All rights reserved.

This repository is governed by the custom proprietary terms in [`LICENSE`](./LICENSE) — it is **not** released under MIT, Apache, GPL, BSD, or any open-source license. Viewing the publicly accessible repository does not grant permission to copy, modify, redistribute, sublicense, deploy, or commercially exploit the software or source code without prior written authorization.

For inquiries regarding:

- Obtaining the complete software
- Commercial licensing or enterprise usage
- Business partnerships
- Custom development or distribution arrangements

please contact Varxo Solutions at **[contact@varxo.in](mailto:contact@varxo.in)**. All permissions and commercial terms are subject to discussion and a separate written agreement approved by Varxo Solutions.

---

## Useful Links

- **Official Website:** [https://varxopdf.varxo.in](https://varxopdf.varxo.in)
- **Company Website:** [https://www.varxo.in](https://www.varxo.in)
- **Business Contact & Support:** [contact@varxo.in](mailto:contact@varxo.in)
- **Security Reporting:** [contact@varxo.in](mailto:contact@varxo.in?subject=Varxo%20PDF%20-%20Security%20Report) *(please avoid sending sensitive documents or passwords unnecessarily)*
- **GitHub Repository (reference):** [https://github.com/varshithreddy1109/varxopdf](https://github.com/varshithreddy1109/varxopdf)
