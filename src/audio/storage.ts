import type { AcousticStats, VocalTakeMeta, VoiceIdentityProfile } from '../types/studio';

const DB_NAME = 'avazsaz_studio_db';
const DB_VERSION = 1;
const STORE_AUDIO = 'take_audio';
const STORE_BACKING = 'backing_audio';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_AUDIO)) {
        db.createObjectStore(STORE_AUDIO);
      }
      if (!db.objectStoreNames.contains(STORE_BACKING)) {
        db.createObjectStore(STORE_BACKING);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveTakeBlob(id: string, blob: Blob): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_AUDIO, 'readwrite');
    tx.objectStore(STORE_AUDIO).put(blob, id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function loadTakeBlob(id: string): Promise<Blob | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_AUDIO, 'readonly');
    const req = tx.objectStore(STORE_AUDIO).get(id);
    req.onsuccess = () => resolve((req.result as Blob) || null);
    req.onerror = () => reject(req.error);
  });
}

export async function listTakeBlobs(): Promise<Array<{ id: string; blob: Blob }>> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_AUDIO, 'readonly');
    const store = tx.objectStore(STORE_AUDIO);
    const keysRequest = store.getAllKeys();
    const valuesRequest = store.getAll();
    tx.oncomplete = () => {
      const entries: Array<{ id: string; blob: Blob }> = [];
      const keys = keysRequest.result || [];
      const values = valuesRequest.result || [];
      for (let i = 0; i < keys.length; i++) {
        const id = String(keys[i]);
        const value = values[i];
        if (value instanceof Blob && value.size > 0) entries.push({ id, blob: value });
      }
      resolve(entries);
    };
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
  });
}

export async function deleteTakeBlob(id: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_AUDIO, 'readwrite');
    tx.objectStore(STORE_AUDIO).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function saveBackingFile(fileName: string, blob: Blob): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_BACKING, 'readwrite');
    tx.objectStore(STORE_BACKING).put({ fileName, blob }, 'current');
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function loadBackingFile(): Promise<{ fileName: string; blob: Blob } | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_BACKING, 'readonly');
    const req = tx.objectStore(STORE_BACKING).get('current');
    req.onsuccess = () =>
      resolve((req.result as { fileName: string; blob: Blob }) || null);
    req.onerror = () => reject(req.error);
  });
}

const KEYS = {
  takes: 'avazsaz_takes_v1',
  lyrics: 'avazsaz_lyrics_v1',
  songTitle: 'avazsaz_title_v1',
  music: 'avazsaz_music_v1',
  vocal: 'avazsaz_vocal_v1',
  mixer: 'avazsaz_mixer_v1',
  mastering: 'avazsaz_mastering_v1',
};

export function loadJson<T>(key: keyof typeof KEYS, fallback: T): T {
  try {
    const raw = localStorage.getItem(KEYS[key]);
    if (!raw) return fallback;
    return { ...fallback, ...JSON.parse(raw) } as T;
  } catch {
    return fallback;
  }
}

export function loadTakesMeta(): VocalTakeMeta[] {
  try {
    const raw = localStorage.getItem(KEYS.takes);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveJson<T>(key: keyof typeof KEYS, value: T): void {
  try {
    localStorage.setItem(KEYS[key], JSON.stringify(value));
  } catch {
    // Ignore storage quota errors silently
  }
}


const VOICE_IDENTITY_KEY = 'avazsaz_voice_identity_v1';

export function loadVoiceIdentityProfile(): VoiceIdentityProfile | null {
  try {
    const raw = localStorage.getItem(VOICE_IDENTITY_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as VoiceIdentityProfile;
    if (
      value?.version !== 1 ||
      !Number.isFinite(value.createdAt) ||
      !Number.isFinite(value.sourceDuration) ||
      !value.stats ||
      !Number.isFinite(value.stats.rmsDb) ||
      !Number.isFinite(value.stats.peakDb)
    ) return null;
    return value;
  } catch {
    return null;
  }
}

export function saveVoiceIdentityProfile(profile: VoiceIdentityProfile): boolean {
  try {
    localStorage.setItem(VOICE_IDENTITY_KEY, JSON.stringify(profile));
    return true;
  } catch {
    return false;
  }
}

export function deleteVoiceIdentityProfile(): void {
  try {
    localStorage.removeItem(VOICE_IDENTITY_KEY);
  } catch {
    // Storage may be unavailable in private browsing.
  }
}
