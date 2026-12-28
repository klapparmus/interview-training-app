import type { PersistedProgressState } from '../types/state';

export const IDB_NAME = 'interview_coach_durable_db';
export const IDB_VERSION = 1;
export const IDB_STORE = 'kv';
export const IDB_PROGRESS_KEY = 'progress_v1';

interface DurableBackupRecord {
  savedAtMs: number;
  state: PersistedProgressState;
}

function getIndexedDbFactory(): IDBFactory | null {
  try {
    if (typeof window !== 'undefined' && window.indexedDB) {
      return window.indexedDB;
    }
    if (typeof globalThis !== 'undefined' && 'indexedDB' in globalThis && globalThis.indexedDB) {
      return globalThis.indexedDB;
    }
  } catch {
    // Restricted storage context
  }
  return null;
}

function openBackupDb(): Promise<IDBDatabase | null> {
  const factory = getIndexedDbFactory();
  if (!factory) {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    try {
      const request = factory.open(IDB_NAME, IDB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function writeProgressBackupToIdb(
  state: PersistedProgressState,
): Promise<boolean> {
  const db = await openBackupDb();
  if (!db) return false;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      const record: DurableBackupRecord = {
        savedAtMs: Date.now(),
        state,
      };
      store.put(record, IDB_PROGRESS_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
      tx.onabort = () => {
        db.close();
        resolve(false);
      };
    } catch {
      try {
        db.close();
      } catch {
        // Ignore close errors
      }
      resolve(false);
    }
  });
}

export async function readProgressBackupFromIdb(): Promise<unknown | null> {
  const db = await openBackupDb();
  if (!db) return null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(IDB_PROGRESS_KEY);
      req.onsuccess = () => {
        const result = req.result as DurableBackupRecord | undefined;
        db.close();
        resolve(result && typeof result === 'object' ? result.state : null);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
      tx.onabort = () => {
        db.close();
        resolve(null);
      };
    } catch {
      try {
        db.close();
      } catch {
        // Ignore close errors
      }
      resolve(null);
    }
  });
}

export async function clearProgressBackupInIdb(): Promise<boolean> {
  const db = await openBackupDb();
  if (!db) return false;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      store.delete(IDB_PROGRESS_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
      tx.onabort = () => {
        db.close();
        resolve(false);
      };
    } catch {
      try {
        db.close();
      } catch {
        // Ignore close errors
      }
      resolve(false);
    }
  });
}

export async function requestPersistentDeviceStorage(): Promise<boolean> {
  try {
    if (
      typeof navigator !== 'undefined' &&
      navigator.storage &&
      typeof navigator.storage.persist === 'function'
    ) {
      if (typeof navigator.storage.persisted === 'function') {
        const already = await navigator.storage.persisted();
        if (already) return true;
      }
      return await navigator.storage.persist();
    }
  } catch {
    // Browser declined or unsupported
  }
  return false;
}
