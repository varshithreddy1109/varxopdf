import type { ProcessingProgress, ProtectPdfOptions } from './types';
import { hasPdfSignature } from './validation';

type ProgressCallback = (progress: ProcessingProgress) => void;

function emit(onProgress: ProgressCallback | undefined, progress: ProcessingProgress): void {
  onProgress?.(progress);
}

async function loadCantooPdfLib() {
  return import('@cantoo/pdf-lib');
}

/**
 * Checks whether a PDF byte buffer is encrypted without attempting to crack it.
 */
export async function detectPdfEncryption(bytes: Uint8Array): Promise<boolean> {
  if (!hasPdfSignature(bytes)) {
    throw new Error('This file does not appear to be a valid PDF document.');
  }
  const { PDFDocument } = await loadCantooPdfLib();
  try {
    const doc = await PDFDocument.load(bytes, { ignoreEncryption: false });
    return Boolean(doc.isEncrypted);
  } catch (error) {
    const msg = error instanceof Error ? error.message.toLowerCase() : '';
    const name = error instanceof Error ? error.name.toLowerCase() : '';
    if (
      msg.includes('encrypt') ||
      msg.includes('password') ||
      name.includes('encrypt') ||
      name.includes('password')
    ) {
      return true;
    }
    throw new Error('Could not inspect this PDF. The file may be corrupted or unsupported.');
  }
}

/**
 * Encrypts a PDF with genuine ISO 32000-2 AES-256 password encryption via
 * `@cantoo/pdf-lib` and runs a round-trip verification check before returning.
 */
export async function protectPdfBytes(
  bytes: Uint8Array,
  options: ProtectPdfOptions,
  onProgress?: ProgressCallback,
): Promise<{ bytes: Uint8Array; pageCount: number }> {
  if (!hasPdfSignature(bytes)) {
    throw new Error('This file does not appear to be a valid PDF document.');
  }
  const userPassword = options.userPassword;
  if (!userPassword || userPassword.length === 0) {
    throw new Error('Enter a password to encrypt this PDF.');
  }
  const ownerPassword =
    options.ownerPassword && options.ownerPassword.length > 0
      ? options.ownerPassword
      : userPassword;

  emit(onProgress, {
    stage: 'loading',
    percent: 15,
    message: 'Loading encryption engine…',
  });

  const { PDFDocument } = await loadCantooPdfLib();
  let doc: import('@cantoo/pdf-lib').PDFDocument;

  try {
    doc = await PDFDocument.load(bytes, { ignoreEncryption: false });
  } catch (error) {
    const msg = error instanceof Error ? error.message.toLowerCase() : '';
    if (msg.includes('encrypt') || msg.includes('password')) {
      throw new Error(
        'This PDF is already password-protected. Unlock it first before applying a new password.',
      );
    }
    throw new Error('Could not read this PDF. The file may be corrupted or unsupported.');
  }

  const pageCount = doc.getPageCount();
  if (pageCount === 0) {
    throw new Error('This PDF contains no pages.');
  }

  emit(onProgress, {
    stage: 'processing',
    percent: 45,
    message: 'Applying AES-256 encryption…',
  });

  doc.encrypt({
    userPassword,
    ownerPassword,
    algorithm: 'AES-256',
    permissions: {
      printing: options.permissions.printing ? 'highResolution' : false,
      copying: options.permissions.copying,
      modifying: options.permissions.modifying,
      fillingForms: options.permissions.modifying,
      annotating: options.permissions.modifying,
      documentAssembly: options.permissions.modifying,
      contentAccessibility: true,
    },
  });

  const encryptedBytes = await doc.save({ useObjectStreams: false });

  emit(onProgress, {
    stage: 'packaging',
    percent: 82,
    message: 'Verifying password protection…',
  });

  // Round-trip verification: must reject blank open and succeed with supplied password
  let opensWithoutPassword = false;
  try {
    await PDFDocument.load(encryptedBytes, { ignoreEncryption: false });
    opensWithoutPassword = true;
  } catch {
    opensWithoutPassword = false;
  }
  if (opensWithoutPassword) {
    throw new Error('Encryption verification failed: output could still be opened without a password.');
  }

  try {
    const reopened = await PDFDocument.load(encryptedBytes, {
      password: userPassword,
      ignoreEncryption: false,
    });
    if (reopened.getPageCount() !== pageCount) {
      throw new Error('Page count mismatch after encryption verification.');
    }
  } catch (error) {
    throw new Error(
      error instanceof Error
        ? `Encryption verification failed: ${error.message}`
        : 'Encryption verification failed.',
    );
  }

  emit(onProgress, {
    stage: 'done',
    percent: 100,
    message: 'PDF encrypted and verified.',
  });

  return { bytes: encryptedBytes, pageCount };
}

/**
 * Decrypts a password-protected PDF strictly using the user-supplied password.
 * Never attempts to bypass encryption or guess passwords.
 */
export async function unlockPdfBytes(
  bytes: Uint8Array,
  password: string,
  onProgress?: ProgressCallback,
): Promise<{ bytes: Uint8Array; pageCount: number }> {
  if (!hasPdfSignature(bytes)) {
    throw new Error('This file does not appear to be a valid PDF document.');
  }
  if (!password) {
    throw new Error('Enter the current PDF password to unlock this file.');
  }

  emit(onProgress, {
    stage: 'loading',
    percent: 20,
    message: 'Loading decryption engine…',
  });

  const { PDFDocument } = await loadCantooPdfLib();

  // Confirm the PDF is actually encrypted first
  let alreadyUnlocked = false;
  try {
    const check = await PDFDocument.load(bytes, { ignoreEncryption: false });
    if (!check.isEncrypted) {
      alreadyUnlocked = true;
    }
  } catch {
    // Expected for encrypted PDFs
  }
  if (alreadyUnlocked) {
    throw new Error('This PDF is not password-protected—no unlocking is needed.');
  }

  emit(onProgress, {
    stage: 'processing',
    percent: 55,
    message: 'Decrypting PDF with supplied password…',
  });

  let unlockedDoc: import('@cantoo/pdf-lib').PDFDocument;
  try {
    unlockedDoc = await PDFDocument.load(bytes, {
      password,
      ignoreEncryption: false,
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message.toLowerCase() : '';
    const name = error instanceof Error ? error.name.toLowerCase() : '';
    if (
      msg.includes('password') ||
      msg.includes('incorrect') ||
      msg.includes('wrong') ||
      msg.includes('invalid') ||
      msg.includes('decrypt') ||
      name.includes('password') ||
      name.includes('encrypt')
    ) {
      throw new Error('Incorrect password. Check the password and try again.');
    }
    throw new Error(
      'Unable to decrypt this PDF. Its encryption method may be unsupported or the file may be corrupted.',
    );
  }

  const pageCount = unlockedDoc.getPageCount();
  const outputBytes = await unlockedDoc.save({ useObjectStreams: true });

  emit(onProgress, {
    stage: 'packaging',
    percent: 85,
    message: 'Verifying unlocked output…',
  });

  // Verify the saved file genuinely opens without a password
  const verified = await PDFDocument.load(outputBytes, { ignoreEncryption: false });
  if (verified.isEncrypted) {
    throw new Error('Unlock verification failed: output still reports as encrypted.');
  }

  emit(onProgress, {
    stage: 'done',
    percent: 100,
    message: 'PDF unlocked and verified.',
  });

  return { bytes: outputBytes, pageCount: verified.getPageCount() || pageCount };
}
