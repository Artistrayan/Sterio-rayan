const DB_NAME = 'rayan_persian_pair_capture';
const STORE = 'paired_takes';
const RECORD_KEY = 'current';

export interface PersistedPairCapture {
  text: string;
  consentAt: string | null;
  speech: { blob: Blob; mimeType: string; durationMs: number } | null;
  singing: { blob: Blob; mimeType: string; durationMs: number } | null;
}

function openPairDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function loadPersistedPairCapture(): Promise<PersistedPairCapture | null> {
  const db = await openPairDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const request = tx.objectStore(STORE).get(RECORD_KEY);
    request.onsuccess = () => resolve((request.result as PersistedPairCapture) || null);
    request.onerror = () => reject(request.error);
    tx.oncomplete = () => db.close();
    tx.onerror = () => { db.close(); reject(tx.error); };
  });
}

export async function savePersistedPairCapture(value: PersistedPairCapture): Promise<void> {
  const db = await openPairDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(value, RECORD_KEY);
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { db.close(); reject(tx.error); };
    tx.onabort = () => { db.close(); reject(tx.error || new Error('ذخیره محلی ضبط‌ها ناموفق بود.')); };
  });
}

export async function clearPersistedPairCapture(): Promise<void> {
  const db = await openPairDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(RECORD_KEY);
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { db.close(); reject(tx.error); };
  });
}
