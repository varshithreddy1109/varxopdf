import type { FaqItem } from '@/types';

export const HOME_FAQ: FaqItem[] = [
  {
    question: 'Is Varxo PDF free to use?',
    answer:
      'Yes. Varxo PDF is being built as a completely free, browser-based PDF toolkit with no subscriptions, usage paywalls, or mandatory user accounts.',
  },
  {
    question: 'Are the PDF tools active right now?',
    answer:
      'Yes. Thirty-three tools are live and run directly in your browser across Organize, Convert, Edit, Optimize, Security, and Compare—including editing overlays, cropping, resizing, shapes, signing, AcroForm filling, PDF comparison, and full document conversions. Remaining registry items stay clearly labeled as Planned.',
  },
  {
    question: 'How will my files stay private?',
    answer:
      'Varxo PDF is architected with zero backend and zero file-upload endpoints. Every tool runs locally in your browser using client-side JavaScript, PDF.js, pdf-lib, and Web Workers so your files stay on your device.',
  },
  {
    question: 'Does the drag-and-drop preview upload my file?',
    answer:
      'No. Dropping or selecting a file in the preview reads only local file metadata and the first 12 bytes of the file header inside your browser to confirm whether it is a valid PDF signature. Zero bytes are transmitted over the network.',
  },
  {
    question: 'Does Varxo PDF use analytics or tracking scripts?',
    answer:
      'No. Varxo PDF loads zero third-party analytics, advertising pixels, tracking cookies, or external font/CDN services.',
  },
  {
    question: 'Who builds Varxo PDF?',
    answer:
      'Varxo PDF is an independent product by Varxo Solutions (https://varxosolution.netlify.app), built around practical, privacy-respecting web utilities.',
  },
];
