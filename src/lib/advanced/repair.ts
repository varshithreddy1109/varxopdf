import type { RepairReport } from './types';

function findPdfHeaderOffset(bytes: Uint8Array): number {
  const limit = Math.min(bytes.byteLength - 5, 4096);
  for (let i = 0; i <= limit; i++) {
    if (
      bytes[i] === 0x25 && // %
      bytes[i + 1] === 0x50 && // P
      bytes[i + 2] === 0x44 && // D
      bytes[i + 3] === 0x46 && // F
      bytes[i + 4] === 0x2d // -
    ) {
      return i;
    }
  }
  return -1;
}

function hasEofMarker(bytes: Uint8Array): boolean {
  const tailStart = Math.max(0, bytes.byteLength - 2048);
  const tail = new TextDecoder('latin1').decode(bytes.subarray(tailStart));
  return tail.includes('%%EOF');
}

function hasStartXref(bytes: Uint8Array): boolean {
  const tailStart = Math.max(0, bytes.byteLength - 4096);
  const tail = new TextDecoder('latin1').decode(bytes.subarray(tailStart));
  return tail.includes('startxref');
}

/**
 * Attempts local structural PDF recovery using pdf-lib.
 * Never fabricates success or emits an empty document if pages cannot be read.
 */
export async function repairPdfBytes(bytes: Uint8Array): Promise<RepairReport> {
  const detectedIssues: string[] = [];
  const actionsTaken: string[] = [];
  const warnings: string[] = [];

  if (bytes.byteLength === 0) {
    return {
      success: false,
      method: 'failed',
      detectedIssues: ['The uploaded file is empty (0 bytes).'],
      actionsTaken: [],
      warnings: [],
      originalPageCount: null,
      recoveredPageCount: 0,
      bytes: null,
      error: 'Cannot recover an empty file.',
    };
  }

  let workingBytes = bytes;
  const headerOffset = findPdfHeaderOffset(bytes);

  if (headerOffset === -1) {
    return {
      success: false,
      method: 'failed',
      detectedIssues: ['No %PDF- header signature found in the first 4 KB of the file.'],
      actionsTaken: [],
      warnings: ['This file may not be a PDF, or its header is completely missing/corrupted.'],
      originalPageCount: null,
      recoveredPageCount: 0,
      bytes: null,
      error: 'Missing PDF header signature.',
    };
  }

  if (headerOffset > 0) {
    detectedIssues.push(`Found ${headerOffset} leading garbage byte(s) before %PDF- header.`);
    workingBytes = bytes.slice(headerOffset);
    actionsTaken.push(`Trimmed ${headerOffset} unexpected leading byte(s) before %PDF-.`);
  }

  if (!hasEofMarker(workingBytes)) {
    detectedIssues.push('Missing %%EOF end-of-file marker (file may be truncated).');
  }
  if (!hasStartXref(workingBytes)) {
    detectedIssues.push('Missing startxref pointer near end of file.');
  }

  const { PDFDocument } = await import('pdf-lib');

  // Attempt 1: strict parse & full clean rewrite
  try {
    const doc = await PDFDocument.load(workingBytes, { ignoreEncryption: false, updateMetadata: false });
    const count = doc.getPageCount();
    if (count > 0) {
      const rebuilt = await doc.save({ useObjectStreams: false });
      actionsTaken.push(`Parsed ${count} page(s) and rewrote a clean cross-reference table and trailer.`);
      if (detectedIssues.length === 0) {
        actionsTaken.push('No fatal structural corruption was detected; output was normalized cleanly.');
      }
      return {
        success: true,
        method: 'strict-rebuild',
        detectedIssues,
        actionsTaken,
        warnings,
        originalPageCount: count,
        recoveredPageCount: count,
        bytes: rebuilt,
      };
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/encrypt|password/i.test(msg)) {
      return {
        success: false,
        method: 'failed',
        detectedIssues: ['Document is password-protected / encrypted.'],
        actionsTaken,
        warnings: ['Unlock the PDF with its valid password first before attempting repair.'],
        originalPageCount: null,
        recoveredPageCount: 0,
        bytes: null,
        error: 'Encrypted PDFs cannot be repaired without first unlocking them.',
      };
    }
    detectedIssues.push(`Strict parse failed: ${msg.slice(0, 140)}`);
  }

  // Attempt 2: lenient parse with throwOnInvalidObject: false
  try {
    const doc = await PDFDocument.load(workingBytes, {
      ignoreEncryption: true,
      throwOnInvalidObject: false,
      updateMetadata: false,
    });
    const origCount = doc.getPageCount();
    if (origCount > 0) {
      try {
        const rebuilt = await doc.save({ useObjectStreams: false });
        actionsTaken.push(`Recovered ${origCount} page(s) using lenient parsing and rewrote fresh cross-reference tables.`);
        warnings.push('Some malformed or invalid internal objects may have been skipped during lenient recovery.');
        return {
          success: true,
          method: 'lenient-rebuild',
          detectedIssues,
          actionsTaken,
          warnings,
          originalPageCount: origCount,
          recoveredPageCount: origCount,
          bytes: rebuilt,
        };
      } catch {
        // Fall through to page-by-page copy
      }

      // Attempt 3: page-by-page copy into brand new document
      const fresh = await PDFDocument.create();
      let copied = 0;
      for (let i = 0; i < origCount; i++) {
        try {
          const [p] = await fresh.copyPages(doc, [i]);
          fresh.addPage(p);
          copied++;
        } catch {
          warnings.push(`Page ${i + 1} could not be copied due to damaged object references.`);
        }
      }
      if (copied > 0) {
        const rebuilt = await fresh.save({ useObjectStreams: false });
        actionsTaken.push(`Copied ${copied} of ${origCount} accessible page(s) into a clean new PDF document.`);
        return {
          success: true,
          method: 'partial-page-copy',
          detectedIssues,
          actionsTaken,
          warnings,
          originalPageCount: origCount,
          recoveredPageCount: copied,
          bytes: rebuilt,
        };
      }
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    detectedIssues.push(`Lenient parse failed: ${msg.slice(0, 140)}`);
  }

  return {
    success: false,
    method: 'failed',
    detectedIssues,
    actionsTaken,
    warnings: ['This PDF appears too severely corrupted for structural recovery via pdf-lib.'],
    originalPageCount: null,
    recoveredPageCount: 0,
    bytes: null,
    error: 'Could not reconstruct readable pages from the corrupted PDF structure.',
  };
}
