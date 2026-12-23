import { SITE_CONFIG } from '@/lib/seo/config';
import type { FaqItem } from '@/types';

export const HOME_FAQ: FaqItem[] = [
  {
    question: 'Is Varxo PDF free to use?',
    answer:
      'Yes. Varxo PDF is a free, browser-based PDF toolkit with all 40 tools active—no subscriptions, usage paywalls, or mandatory accounts.',
  },
  {
    question: 'How do my files stay private?',
    answer:
      'Varxo PDF runs with zero backend servers and zero file-upload endpoints. Every tool processes documents directly inside your browser using JavaScript, PDF.js, pdf-lib, WebAssembly OCR, and Web Workers.',
  },
  {
    question: 'Does Varxo PDF work offline?',
    answer:
      'Not completely. Pages and tool assets require an internet connection to load initially because no Service Worker offline cache is currently installed. Once a tool loads, document processing itself runs locally in your browser without uploading files.',
  },
  {
    question: 'Does the homepage Quick Start dropzone upload my file?',
    answer:
      'No. Selecting a PDF checks only the %PDF- file header locally and shows filename and size. When you pick a quick action, the file is passed ephemerally through same-origin browser IndexedDB, deleted immediately after opening in the destination tool, and never sent over the network.',
  },
  {
    question: 'What are the limits for XFA forms, encrypted PDFs, and DRM?',
    answer:
      'Some dynamic Adobe XFA forms are not fully supported by browser-based engines. Password-protected PDFs require the correct password in Unlock PDF before editing. Varxo PDF does not bypass passwords, permissions, or DRM protections.',
  },
  {
    question: 'Is there a file-size limit?',
    answer:
      'Varxo PDF does not enforce artificial usage caps, but large PDFs require more browser memory. For smoother processing—especially for OCR, redaction, or conversion—we recommend starting with files under 50–100 MB.',
  },
  {
    question: 'Where are Favorites, recent tools, and preferences stored?',
    answer:
      'Your Favorites, recent tools, and preferences are stored locally in your browser. They are not uploaded to Varxo PDF, and you can clear them anytime from the Favorites & Settings page.',
  },
  {
    question: 'Does Varxo PDF use analytics or tracking scripts?',
    answer:
      'No. Varxo PDF loads zero third-party analytics, advertising pixels, tracking cookies, or external font/CDN services.',
  },
  {
    question: 'Who builds Varxo PDF?',
    answer: `Varxo PDF is an independent product by ${SITE_CONFIG.parentCompany} (${SITE_CONFIG.parentCompanyUrl}), built around practical, privacy-respecting web utilities. For questions or feedback, email ${SITE_CONFIG.contactEmail}.`,
  },
];
