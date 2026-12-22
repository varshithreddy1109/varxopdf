import {
  MAX_ACTIVITY_ENTRIES,
  MAX_RECENT_TOOLS,
  PREFERENCES_EVENT,
  PREFERENCES_STORAGE_KEY,
  type ActivityLogEntry,
  type LocalSettings,
  type PreferencesSnapshot,
  type RecentToolEntry,
} from './types';

export const DEFAULT_SETTINGS: LocalSettings = {
  trackRecent: true,
  trackActivity: true,
};

function emptySnapshot(storageOk = false): PreferencesSnapshot {
  return {
    favorites: [],
    recentTools: [],
    activityLog: [],
    settings: { ...DEFAULT_SETTINGS },
    storageOk,
  };
}

let inMemoryFallback: PreferencesSnapshot = emptySnapshot(false);

function getStorage(): Storage | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const probeKey = '__varxo_probe__';
    window.localStorage.setItem(probeKey, '1');
    window.localStorage.removeItem(probeKey);
    return window.localStorage;
  } catch {
    return null;
  }
}

function normalizeSnapshot(raw: unknown, storageOk: boolean): PreferencesSnapshot {
  if (!raw || typeof raw !== 'object') return emptySnapshot(storageOk);
  const obj = raw as Record<string, unknown>;

  const favorites = Array.isArray(obj.favorites)
    ? Array.from(new Set(obj.favorites.filter((v): v is string => typeof v === 'string' && v.length > 0)))
    : [];

  const recentTools: RecentToolEntry[] = Array.isArray(obj.recentTools)
    ? obj.recentTools
        .filter(
          (item): item is RecentToolEntry =>
            Boolean(item) &&
            typeof item === 'object' &&
            typeof (item as RecentToolEntry).toolId === 'string' &&
            typeof (item as RecentToolEntry).visitedAt === 'number',
        )
        .slice(0, MAX_RECENT_TOOLS)
    : [];

  const activityLog: ActivityLogEntry[] = Array.isArray(obj.activityLog)
    ? obj.activityLog
        .filter(
          (item): item is ActivityLogEntry =>
            Boolean(item) &&
            typeof item === 'object' &&
            typeof (item as ActivityLogEntry).id === 'string' &&
            typeof (item as ActivityLogEntry).toolId === 'string' &&
            typeof (item as ActivityLogEntry).toolName === 'string' &&
            ((item as ActivityLogEntry).status === 'success' || (item as ActivityLogEntry).status === 'error') &&
            typeof (item as ActivityLogEntry).timestamp === 'number' &&
            typeof (item as ActivityLogEntry).summary === 'string',
        )
        .slice(0, MAX_ACTIVITY_ENTRIES)
    : [];

  const sObj = obj.settings && typeof obj.settings === 'object' ? (obj.settings as Record<string, unknown>) : {};
  const settings: LocalSettings = {
    trackRecent: typeof sObj.trackRecent === 'boolean' ? sObj.trackRecent : true,
    trackActivity: typeof sObj.trackActivity === 'boolean' ? sObj.trackActivity : true,
  };

  return { favorites, recentTools, activityLog, settings, storageOk };
}

export function loadPreferences(): PreferencesSnapshot {
  const storage = getStorage();
  if (!storage) {
    return { ...inMemoryFallback, storageOk: false };
  }
  try {
    const raw = storage.getItem(PREFERENCES_STORAGE_KEY);
    if (!raw) return emptySnapshot(true);
    const parsed = JSON.parse(raw);
    const snap = normalizeSnapshot(parsed, true);
    inMemoryFallback = snap;
    return snap;
  } catch {
    return emptySnapshot(false);
  }
}

function savePreferences(next: PreferencesSnapshot): PreferencesSnapshot {
  const storage = getStorage();
  const payload = {
    favorites: next.favorites,
    recentTools: next.recentTools,
    activityLog: next.activityLog,
    settings: next.settings,
  };

  let storageOk = false;
  if (storage) {
    try {
      storage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify(payload));
      storageOk = true;
    } catch {
      storageOk = false;
    }
  }

  const saved: PreferencesSnapshot = { ...payload, storageOk };
  inMemoryFallback = saved;

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(PREFERENCES_EVENT, { detail: saved }));
  }
  return saved;
}

export function subscribePreferences(onChange: (snap: PreferencesSnapshot) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const onLocal = () => onChange(loadPreferences());
  const onStorage = (e: StorageEvent) => {
    if (e.key === PREFERENCES_STORAGE_KEY || e.key === null) {
      onChange(loadPreferences());
    }
  };
  window.addEventListener(PREFERENCES_EVENT, onLocal);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(PREFERENCES_EVENT, onLocal);
    window.removeEventListener('storage', onStorage);
  };
}

export function toggleFavorite(toolId: string): PreferencesSnapshot {
  const snap = loadPreferences();
  const exists = snap.favorites.includes(toolId);
  const favorites = exists
    ? snap.favorites.filter((id) => id !== toolId)
    : [toolId, ...snap.favorites];
  return savePreferences({ ...snap, favorites });
}

export function removeFavorite(toolId: string): PreferencesSnapshot {
  const snap = loadPreferences();
  return savePreferences({
    ...snap,
    favorites: snap.favorites.filter((id) => id !== toolId),
  });
}

export function clearFavorites(): PreferencesSnapshot {
  const snap = loadPreferences();
  return savePreferences({ ...snap, favorites: [] });
}

export function recordRecentTool(toolId: string, now = Date.now()): PreferencesSnapshot {
  const snap = loadPreferences();
  if (!snap.settings.trackRecent) return snap;
  const deduped = snap.recentTools.filter((item) => item.toolId !== toolId);
  const recentTools = [{ toolId, visitedAt: now }, ...deduped].slice(0, MAX_RECENT_TOOLS);
  return savePreferences({ ...snap, recentTools });
}

export function clearRecentTools(): PreferencesSnapshot {
  const snap = loadPreferences();
  return savePreferences({ ...snap, recentTools: [] });
}

export function recordActivity(
  entry: Omit<ActivityLogEntry, 'id' | 'timestamp'>,
  now = Date.now(),
): PreferencesSnapshot {
  const snap = loadPreferences();
  if (!snap.settings.trackActivity) return snap;
  const item: ActivityLogEntry = {
    ...entry,
    id: `act-${now}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: now,
  };
  const activityLog = [item, ...snap.activityLog].slice(0, MAX_ACTIVITY_ENTRIES);
  return savePreferences({ ...snap, activityLog });
}

export function clearActivityLog(): PreferencesSnapshot {
  const snap = loadPreferences();
  return savePreferences({ ...snap, activityLog: [] });
}

export function updateSettings(patch: Partial<LocalSettings>): PreferencesSnapshot {
  const snap = loadPreferences();
  return savePreferences({
    ...snap,
    settings: { ...snap.settings, ...patch },
  });
}

export function clearAllLocalData(): PreferencesSnapshot {
  const storage = getStorage();
  if (storage) {
    try {
      storage.removeItem(PREFERENCES_STORAGE_KEY);
    } catch {
      // ignore
    }
  }
  const fresh = emptySnapshot(Boolean(storage));
  inMemoryFallback = fresh;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(PREFERENCES_EVENT, { detail: fresh }));
  }
  return fresh;
}
