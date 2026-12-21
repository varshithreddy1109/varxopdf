import type { RotationAngle } from './types';

export const MAX_PDF_FILE_BYTES = 100 * 1024 * 1024; // 100 MB per file safety cap
export const MAX_IMAGE_FILE_BYTES = 30 * 1024 * 1024; // 30 MB per image safety cap

export interface ValidationResult {
  valid: boolean;
  error?: string;
}

export function normalizeRotation(degrees: number): RotationAngle {
  const normalized = ((Math.round(degrees) % 360) + 360) % 360;
  if (normalized === 90 || normalized === 180 || normalized === 270) {
    return normalized;
  }
  return 0;
}

/**
 * Checks whether a byte sequence contains the standard `%PDF-` header
 * within the first 1024 bytes (per PDF specification tolerance).
 */
export function hasPdfSignature(bytes: Uint8Array): boolean {
  const searchLimit = Math.min(bytes.length, 1024);
  if (searchLimit < 5) return false;
  // ASCII: % P D F -
  for (let i = 0; i <= searchLimit - 5; i++) {
    if (
      bytes[i] === 0x25 &&
      bytes[i + 1] === 0x50 &&
      bytes[i + 2] === 0x44 &&
      bytes[i + 3] === 0x46 &&
      bytes[i + 4] === 0x2d
    ) {
      return true;
    }
  }
  return false;
}

export function validatePdfFile(
  file: Pick<File, 'name' | 'size' | 'type'>,
  maxBytes = MAX_PDF_FILE_BYTES,
): ValidationResult {
  if (!file) {
    return { valid: false, error: 'No file selected.' };
  }
  if (file.size === 0) {
    return { valid: false, error: `“${file.name}” is empty (0 bytes).` };
  }
  if (file.size > maxBytes) {
    const limitMb = Math.round(maxBytes / (1024 * 1024));
    return {
      valid: false,
      error: `“${file.name}” exceeds the ${limitMb} MB browser-processing limit.`,
    };
  }
  const hasPdfExt = file.name.toLowerCase().endsWith('.pdf');
  const isPdfMime = file.type === 'application/pdf' || file.type === '';
  if (!hasPdfExt && !isPdfMime) {
    return {
      valid: false,
      error: `“${file.name}” is not a PDF file. Please select a .pdf document.`,
    };
  }
  return { valid: true };
}

export function validateImageFile(
  file: Pick<File, 'name' | 'size' | 'type'>,
  maxBytes = MAX_IMAGE_FILE_BYTES,
): ValidationResult {
  if (!file) {
    return { valid: false, error: 'No image selected.' };
  }
  if (file.size === 0) {
    return { valid: false, error: `“${file.name}” is empty (0 bytes).` };
  }
  if (file.size > maxBytes) {
    const limitMb = Math.round(maxBytes / (1024 * 1024));
    return {
      valid: false,
      error: `“${file.name}” exceeds the ${limitMb} MB image size limit.`,
    };
  }
  const lower = file.name.toLowerCase();
  const hasValidExt = lower.endsWith('.jpg') || lower.endsWith('.jpeg') || lower.endsWith('.png');
  const hasValidMime =
    file.type === 'image/jpeg' || file.type === 'image/png' || file.type === '';
  if (!hasValidExt && !hasValidMime) {
    return {
      valid: false,
      error: `“${file.name}” is unsupported. Please choose JPG, JPEG, or PNG images.`,
    };
  }
  if (file.type && file.type !== 'image/jpeg' && file.type !== 'image/png') {
    return {
      valid: false,
      error: `“${file.name}” (${file.type}) is unsupported. Please choose JPG, JPEG, or PNG images.`,
    };
  }
  return { valid: true };
}

export function detectImageMimeFromBytes(
  bytes: Uint8Array,
): 'image/jpeg' | 'image/png' | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }
  return null;
}

/**
 * Parses 1-based page range strings like `"1, 3, 5-8"` into sorted, deduplicated
 * 0-based page indices.
 */
export function parsePageRanges(
  input: string,
  pageCount: number,
): { indices: number[]; error?: string } {
  const trimmed = input.trim();
  if (!trimmed) {
    return { indices: [], error: 'Enter at least one page number or range (for example, 1-3, 5).' };
  }
  if (pageCount <= 0) {
    return { indices: [], error: 'This PDF contains no selectable pages.' };
  }

  const parts = trimmed.split(',').map((part) => part.trim()).filter(Boolean);
  if (parts.length === 0) {
    return { indices: [], error: 'Enter at least one page number or range.' };
  }

  const selected = new Set<number>();

  for (const part of parts) {
    if (/^\d+$/.test(part)) {
      const page = Number.parseInt(part, 10);
      if (page < 1 || page > pageCount) {
        return {
          indices: [],
          error: `Page ${page} is out of bounds. Enter pages between 1 and ${pageCount}.`,
        };
      }
      selected.add(page - 1);
      continue;
    }

    const rangeMatch = part.match(/^(\d+)\s*-\s*(\d+)$/);
    if (rangeMatch) {
      const start = Number.parseInt(rangeMatch[1], 10);
      const end = Number.parseInt(rangeMatch[2], 10);
      if (start < 1 || end < 1 || start > pageCount || end > pageCount) {
        return {
          indices: [],
          error: `Range “${part}” is out of bounds. Enter pages between 1 and ${pageCount}.`,
        };
      }
      if (start > end) {
        return {
          indices: [],
          error: `Range “${part}” is invalid. The start page must be less than or equal to the end page.`,
        };
      }
      for (let page = start; page <= end; page++) {
        selected.add(page - 1);
      }
      continue;
    }

    return {
      indices: [],
      error: `“${part}” is not a valid page number or range. Use formats like “1, 3, 5-8”.`,
    };
  }

  return { indices: Array.from(selected).sort((a, b) => a - b) };
}

/**
 * Formats a sorted array of 0-based page indices into a compact human string
 * (e.g., `[0, 1, 2, 4]` -> `"1-3, 5"`).
 */
export function formatPageRanges(zeroBasedIndices: number[]): string {
  if (zeroBasedIndices.length === 0) return '';
  const sorted = Array.from(new Set(zeroBasedIndices)).sort((a, b) => a - b);
  const ranges: string[] = [];
  let start = sorted[0];
  let prev = sorted[0];

  for (let i = 1; i <= sorted.length; i++) {
    const current = sorted[i];
    if (current === prev + 1) {
      prev = current;
      continue;
    }
    ranges.push(start === prev ? `${start + 1}` : `${start + 1}-${prev + 1}`);
    start = current;
    prev = current;
  }

  return ranges.join(', ');
}

export function stripFileExtension(filename: string): string {
  return filename.replace(/\.[^.]+$/, '');
}

export function sanitizeFilename(name: string): string {
  const cleaned = name
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return cleaned || 'varxo-document';
}

export function formatOutputFilename(baseName: string, suffix: string, extension: 'pdf' | 'zip'): string {
  const safeBase = sanitizeFilename(stripFileExtension(baseName));
  return `${safeBase}-${suffix}.${extension}`;
}
