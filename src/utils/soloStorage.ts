import type { CanvasElement, BoardSettings } from '../types';

const DB_NAME = 'whitevoid_solo_db';
const DB_VERSION = 1;
const STORE_NAME = 'boards';
const SOLO_KEY = 'solo_v1';

export interface PersistedSoloBoard {
  elements: CanvasElement[];
  boardSettings: Pick<BoardSettings, 'backgroundColor' | 'gridType' | 'gridSize'>;
  savedAt: number;
}

function openSoloDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB open error'));
  });
}

export async function loadSoloBoard(): Promise<PersistedSoloBoard | null> {
  try {
    const db = await openSoloDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(SOLO_KEY);
      req.onsuccess = () => {
        resolve((req.result as PersistedSoloBoard | undefined) ?? null);
      };
      req.onerror = () => resolve(null);
      tx.oncomplete = () => db.close();
      tx.onabort = () => db.close();
    });
  } catch {
    return null;
  }
}

export async function saveSoloBoard(data: PersistedSoloBoard): Promise<void> {
  try {
    const db = await openSoloDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(data, SOLO_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
      tx.onabort = () => {
        db.close();
        resolve();
      };
    });
  } catch {
    // Ignoruj błędy zapisu (np. tryb prywatny ze ścisłym limitem)
  }
}
