import {
  DEFAULT_PREFERENCES,
  type ActiveSafetyTimer,
  type AppPreferences,
  type EmergencyContact,
  type IncidentRecord,
  type QueuedSyncAction,
} from '../types/safety';

const DB_NAME = 'shield-her-local-db';
const DB_VERSION = 1;

const STORES = {
  CONTACTS: 'contacts',
  INCIDENTS: 'incidents',
  TIMERS: 'timers',
  SYNC_QUEUE: 'syncQueue',
  SETTINGS: 'settings',
} as const;

type StoreName = (typeof STORES)[keyof typeof STORES];

interface SettingEntry {
  key: string;
  value: unknown;
}

// Memory fallback if IndexedDB is unavailable in restricted browser contexts
const memoryFallback: Record<StoreName, Map<string, unknown>> = {
  contacts: new Map(),
  incidents: new Map(),
  timers: new Map(),
  syncQueue: new Map(),
  settings: new Map(),
};

let dbPromise: Promise<IDBDatabase | null> | null = null;
let usingMemoryFallback = false;

export function isUsingMemoryFallback(): boolean {
  return usingMemoryFallback;
}

function openDatabase(): Promise<IDBDatabase | null> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      usingMemoryFallback = true;
      resolve(null);
      return;
    }

    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORES.CONTACTS)) {
          db.createObjectStore(STORES.CONTACTS, {keyPath: 'id'});
        }
        if (!db.objectStoreNames.contains(STORES.INCIDENTS)) {
          db.createObjectStore(STORES.INCIDENTS, {keyPath: 'id'});
        }
        if (!db.objectStoreNames.contains(STORES.TIMERS)) {
          db.createObjectStore(STORES.TIMERS, {keyPath: 'id'});
        }
        if (!db.objectStoreNames.contains(STORES.SYNC_QUEUE)) {
          db.createObjectStore(STORES.SYNC_QUEUE, {keyPath: 'id'});
        }
        if (!db.objectStoreNames.contains(STORES.SETTINGS)) {
          db.createObjectStore(STORES.SETTINGS, {keyPath: 'key'});
        }
      };

      request.onsuccess = () => {
        resolve(request.result);
      };

      request.onerror = () => {
        usingMemoryFallback = true;
        resolve(null);
      };
    } catch {
      usingMemoryFallback = true;
      resolve(null);
    }
  });

  return dbPromise;
}

async function getAllFromStore<T>(storeName: StoreName): Promise<T[]> {
  const db = await openDatabase();
  if (!db) {
    return Array.from(memoryFallback[storeName].values()) as T[];
  }
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const req = store.getAll();
    req.onsuccess = () => resolve(req.result as T[]);
    req.onerror = () => reject(req.error);
  });
}

async function getFromStore<T>(storeName: StoreName, key: string): Promise<T | undefined> {
  const db = await openDatabase();
  if (!db) {
    return memoryFallback[storeName].get(key) as T | undefined;
  }
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const req = store.get(key);
    req.onsuccess = () => resolve(req.result as T | undefined);
    req.onerror = () => reject(req.error);
  });
}

async function putInStore<T extends {id?: string; key?: string}>(
  storeName: StoreName,
  value: T
): Promise<void> {
  const db = await openDatabase();
  if (!db) {
    const k = value.id ?? value.key ?? String(Date.now());
    memoryFallback[storeName].set(k, value);
    return;
  }
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(value);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function deleteFromStore(storeName: StoreName, key: string): Promise<void> {
  const db = await openDatabase();
  if (!db) {
    memoryFallback[storeName].delete(key);
    return;
  }
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function clearStore(storeName: StoreName): Promise<void> {
  const db = await openDatabase();
  if (!db) {
    memoryFallback[storeName].clear();
    return;
  }
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

// Contacts
export async function listContacts(): Promise<EmergencyContact[]> {
  const all = await getAllFromStore<EmergencyContact>(STORES.CONTACTS);
  return all.sort((a, b) => {
    if (a.isPrimary !== b.isPrimary) return a.isPrimary ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}

export async function saveContact(contact: EmergencyContact): Promise<void> {
  await putInStore(STORES.CONTACTS, contact);
}

export async function removeContact(id: string): Promise<void> {
  await deleteFromStore(STORES.CONTACTS, id);
}

// Incidents
export async function listIncidents(): Promise<IncidentRecord[]> {
  const all = await getAllFromStore<IncidentRecord>(STORES.INCIDENTS);
  return all.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

export async function saveIncident(record: IncidentRecord): Promise<void> {
  await putInStore(STORES.INCIDENTS, record);
}

export async function removeIncident(id: string): Promise<void> {
  await deleteFromStore(STORES.INCIDENTS, id);
}

export async function clearAllIncidents(): Promise<void> {
  await clearStore(STORES.INCIDENTS);
}

// Active Timer (single active timer stored under fixed id 'current')
export async function getActiveTimer(): Promise<ActiveSafetyTimer | null> {
  const timer = await getFromStore<ActiveSafetyTimer>(STORES.TIMERS, 'current');
  return timer ?? null;
}

export async function saveActiveTimer(timer: ActiveSafetyTimer): Promise<void> {
  await putInStore(STORES.TIMERS, {...timer, id: 'current'});
}

export async function clearActiveTimer(): Promise<void> {
  await deleteFromStore(STORES.TIMERS, 'current');
}

// Offline Sync Queue
export async function listSyncQueue(): Promise<QueuedSyncAction[]> {
  const all = await getAllFromStore<QueuedSyncAction>(STORES.SYNC_QUEUE);
  return all.sort((a, b) => Date.parse(a.queuedAt) - Date.parse(b.queuedAt));
}

export async function saveSyncQueueItem(item: QueuedSyncAction): Promise<void> {
  await putInStore(STORES.SYNC_QUEUE, item);
}

export async function removeSyncQueueItem(id: string): Promise<void> {
  await deleteFromStore(STORES.SYNC_QUEUE, id);
}

export async function clearSyncQueue(): Promise<void> {
  await clearStore(STORES.SYNC_QUEUE);
}

// Preferences & Device ID
export async function getPreferences(): Promise<AppPreferences> {
  const entry = await getFromStore<SettingEntry>(STORES.SETTINGS, 'preferences');
  if (!entry || typeof entry.value !== 'object' || !entry.value) {
    return {...DEFAULT_PREFERENCES};
  }
  return {
    ...DEFAULT_PREFERENCES,
    ...(entry.value as Partial<AppPreferences>),
  };
}

export async function savePreferences(prefs: AppPreferences): Promise<void> {
  await putInStore(STORES.SETTINGS, {key: 'preferences', value: prefs});
}

export async function getOrCreateDeviceId(): Promise<string> {
  const entry = await getFromStore<SettingEntry>(STORES.SETTINGS, 'deviceId');
  if (entry && typeof entry.value === 'string' && /^[a-zA-Z0-9_-]{8,64}$/.test(entry.value)) {
    return entry.value;
  }
  const randomPart =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '')
      : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
  const deviceId = `sh_${randomPart.slice(0, 28)}`;
  await putInStore(STORES.SETTINGS, {key: 'deviceId', value: deviceId});
  return deviceId;
}

// Full Data Export & Wipe (Privacy & User Control)
export async function exportLocalBackup() {
  const [contacts, incidents, activeTimer, syncQueue, preferences] = await Promise.all([
    listContacts(),
    listIncidents(),
    getActiveTimer(),
    listSyncQueue(),
    getPreferences(),
  ]);
  return {
    exportedAt: new Date().toISOString(),
    app: 'SHIELD HER',
    storageType: usingMemoryFallback ? 'memory-fallback' : 'indexeddb',
    contacts,
    incidents,
    activeTimer,
    pendingSyncQueueCount: syncQueue.length,
    preferences,
  };
}

export async function wipeAllLocalData(): Promise<void> {
  await Promise.all([
    clearStore(STORES.CONTACTS),
    clearStore(STORES.INCIDENTS),
    clearStore(STORES.TIMERS),
    clearStore(STORES.SYNC_QUEUE),
    clearStore(STORES.SETTINGS),
  ]);
}
