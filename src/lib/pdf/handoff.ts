const DB_NAME = 'varxo_pdf_handoff_v1';
const STORE_NAME = 'pending';
const RECORD_KEY = 'active-file';
const MAX_AGE_MS = 5 * 60 * 1000;

interface HandoffRecord {
  file: File;
  createdAt: number;
}

function openHandoffDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('IndexedDB is unavailable in this browser.'));
      return;
    }
    const req = window.indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Could not open local handoff store.'));
  });
}

/**
 * Temporarily stores a user-selected File in same-origin IndexedDB strictly to pass
 * it from the homepage quick-router into a chosen local tool workspace.
 * Never uploaded, never placed in localStorage or URLs, deleted immediately on read.
 */
export async function saveHandoffFile(file: File): Promise<boolean> {
  try {
    const db = await openHandoffDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put({ file, createdAt: Date.now() } satisfies HandoffRecord, RECORD_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    return true;
  } catch {
    return false;
  }
}

/**
 * Reads and immediately deletes any pending handoff File routed from the homepage.
 * Returns null if none exists, expired, or IndexedDB is unavailable.
 */
export async function consumeHandoffFile(): Promise<File | null> {
  try {
    const db = await openHandoffDb();
    const record = await new Promise<HandoffRecord | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const getReq = store.get(RECORD_KEY);
      getReq.onsuccess = () => {
        const val = getReq.result as HandoffRecord | undefined;
        store.delete(RECORD_KEY);
        resolve(val);
      };
      getReq.onerror = () => reject(getReq.error);
    });
    db.close();
    if (!record || !record.file) return null;
    if (Date.now() - record.createdAt > MAX_AGE_MS) return null;
    return record.file;
  } catch {
    return null;
  }
}
