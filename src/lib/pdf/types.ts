export type RotationAngle = 0 | 90 | 180 | 270;

export type PageSizePreset = 'fit' | 'a4' | 'letter' | 'legal';

export type PageOrientation = 'auto' | 'portrait' | 'landscape';

export type MarginPreset = 'none' | 'small' | 'medium';

export interface ProcessingProgress {
  stage: 'validating' | 'loading' | 'rendering' | 'processing' | 'packaging' | 'done';
  percent: number;
  message: string;
}

export interface PdfThumbnail {
  /** 0-based page index in the original PDF */
  pageIndex: number;
  /** Object URL (preferred) or data URL for preview image */
  url: string;
  /** Natural rendered thumbnail width in px */
  width: number;
  /** Natural rendered thumbnail height in px */
  height: number;
  /** Existing intrinsic PDF page rotation in degrees (0, 90, 180, 270) */
  rotation: RotationAngle;
}

export interface LoadedPdfSummary {
  name: string;
  size: number;
  pageCount: number;
}

export interface ProcessingResult {
  blob: Blob;
  filename: string;
  mimeType: string;
  size: number;
  outputType: 'pdf' | 'zip';
  pageCount?: number;
  fileCount?: number;
  /** Optional original input byte size for honest compression reporting */
  originalSize?: number;
  /** Optional contextual summary shown in result panel */
  note?: string;
}

export interface ImageToPdfInput {
  id: string;
  name: string;
  mimeType: 'image/jpeg' | 'image/png';
  bytes: Uint8Array;
  width: number;
  height: number;
}

export interface ImagesToPdfOptions {
  pageSize: PageSizePreset;
  orientation: PageOrientation;
  margin: MarginPreset;
}

export type CompressMode = 'structural' | 'balanced' | 'strong';

export interface ProtectPermissions {
  printing: boolean;
  copying: boolean;
  modifying: boolean;
}

export interface ProtectPdfOptions {
  userPassword: string;
  ownerPassword?: string;
  permissions: ProtectPermissions;
}

export type PageNumberPosition =
  | 'bottom-center'
  | 'bottom-left'
  | 'bottom-right'
  | 'top-center'
  | 'top-left'
  | 'top-right';

export type PageNumberFormat =
  | 'number'
  | 'page-n'
  | 'n-of-total'
  | 'page-n-of-total';

export interface PageNumberOptions {
  position: PageNumberPosition;
  format: PageNumberFormat;
  startNumber: number;
  fontSize: number;
  margin: number;
  /** 0-based page indices to number */
  pageIndices: number[];
}

export type WatermarkPosition =
  | 'center'
  | 'tile'
  | 'top-left'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-right';

export type WatermarkOptions =
  | {
      mode: 'text';
      text: string;
      opacity: number;
      rotation: number;
      fontSize: number;
      colorHex: string;
      position: WatermarkPosition;
      pageIndices: number[];
    }
  | {
      mode: 'image';
      mimeType: 'image/jpeg' | 'image/png';
      imageBytes: Uint8Array;
      opacity: number;
      scale: number;
      rotation: number;
      position: WatermarkPosition;
      pageIndices: number[];
    };

export interface AddedImagePlacement {
  id: string;
  name: string;
  mimeType: 'image/jpeg' | 'image/png';
  bytes: Uint8Array;
  /** 0-based target page index */
  pageIndex: number;
  /** Horizontal center position as percentage of page width (0-100) */
  xPercent: number;
  /** Vertical center position from TOP as percentage of page height (0-100) */
  yPercent: number;
  /** Desired rendered width as percentage of page width (5-100) */
  widthPercent: number;
  /** Opacity (0.1-1.0) */
  opacity: number;
}

export type PdfToJpgQuality = 'low' | 'balanced' | 'high';

export interface RenderedJpgPage {
  pageIndex: number;
  blob: Blob;
  url: string;
  width: number;
  height: number;
  size: number;
  filename: string;
}

export type WorkerRequestPayload =
  | {
      type: 'merge';
      files: Array<{ name: string; bytes: Uint8Array }>;
    }
  | {
      type: 'extract';
      bytes: Uint8Array;
      pageIndices: number[];
    }
  | {
      type: 'split-zip';
      bytes: Uint8Array;
      baseName: string;
      pageIndices: number[];
    }
  | {
      type: 'rotate';
      bytes: Uint8Array;
      rotations: Record<number, RotationAngle>;
    }
  | {
      type: 'organize';
      bytes: Uint8Array;
      pageOrder: number[];
    }
  | {
      type: 'images-to-pdf';
      images: Array<{
        name: string;
        mimeType: 'image/jpeg' | 'image/png';
        bytes: Uint8Array;
      }>;
      options: ImagesToPdfOptions;
    }
  | {
      type: 'compress-structural';
      bytes: Uint8Array;
      stripMetadata: boolean;
    }
  | {
      type: 'protect';
      bytes: Uint8Array;
      options: ProtectPdfOptions;
    }
  | {
      type: 'unlock';
      bytes: Uint8Array;
      password: string;
    }
  | {
      type: 'page-numbers';
      bytes: Uint8Array;
      options: PageNumberOptions;
    }
  | {
      type: 'watermark';
      bytes: Uint8Array;
      options: WatermarkOptions;
    }
  | {
      type: 'add-images';
      bytes: Uint8Array;
      placements: Array<{
        name: string;
        mimeType: 'image/jpeg' | 'image/png';
        bytes: Uint8Array;
        pageIndex: number;
        xPercent: number;
        yPercent: number;
        widthPercent: number;
        opacity: number;
      }>;
    };

export type WorkerRequestMessage = {
  id: number;
  payload: WorkerRequestPayload;
};

export type WorkerResponseMessage =
  | {
      id: number;
      kind: 'progress';
      progress: ProcessingProgress;
    }
  | {
      id: number;
      kind: 'result';
      bytes: Uint8Array;
      pageCount?: number;
      fileCount?: number;
    }
  | {
      id: number;
      kind: 'error';
      message: string;
    };
