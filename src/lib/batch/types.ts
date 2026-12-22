export type BatchOperationId =
  | 'rotate'
  | 'compress'
  | 'flatten'
  | 'clean-metadata'
  | 'pdf-to-text';

export type BatchItemStatus = 'queued' | 'processing' | 'done' | 'failed';

export interface BatchConfig {
  operation: BatchOperationId;
  rotateAngle: 90 | 180 | 270;
}

export interface BatchOperationMeta {
  id: BatchOperationId;
  label: string;
  description: string;
  outputExt: 'pdf' | 'txt';
  outputMime: string;
}

export const BATCH_OPERATIONS: BatchOperationMeta[] = [
  {
    id: 'rotate',
    label: 'Rotate PDFs',
    description: 'Rotate every page in each PDF by 90°, 180°, or 270°.',
    outputExt: 'pdf',
    outputMime: 'application/pdf',
  },
  {
    id: 'compress',
    label: 'Compress PDFs (Lossless)',
    description: 'Run lossless structural optimization on each PDF while keeping text crisp.',
    outputExt: 'pdf',
    outputMime: 'application/pdf',
  },
  {
    id: 'flatten',
    label: 'Flatten Forms',
    description: 'Vector-flatten interactive AcroForm fields in every PDF.',
    outputExt: 'pdf',
    outputMime: 'application/pdf',
  },
  {
    id: 'clean-metadata',
    label: 'Clean Metadata',
    description: 'Strip standard Info dictionary fields and XMP metadata streams.',
    outputExt: 'pdf',
    outputMime: 'application/pdf',
  },
  {
    id: 'pdf-to-text',
    label: 'PDF to Text',
    description: 'Extract selectable plain text (.txt) from each PDF locally.',
    outputExt: 'txt',
    outputMime: 'text/plain;charset=utf-8',
  },
];

export interface BatchOutput {
  filename: string;
  bytes: Uint8Array;
  mimeType: string;
  size: number;
  note: string;
}
