export type FavoriteSortMode = 'recent' | 'az' | 'category';

export interface RecentToolEntry {
  toolId: string;
  visitedAt: number;
}

export interface ActivityLogEntry {
  id: string;
  toolId: string;
  toolName: string;
  status: 'success' | 'error';
  timestamp: number;
  /** Generic summary only (e.g., "PDF · 24 KB · 2 pages") — never document filenames or contents */
  summary: string;
}

export interface LocalSettings {
  trackRecent: boolean;
  trackActivity: boolean;
}

export interface PreferencesSnapshot {
  favorites: string[];
  recentTools: RecentToolEntry[];
  activityLog: ActivityLogEntry[];
  settings: LocalSettings;
  storageOk: boolean;
}

export const PREFERENCES_STORAGE_KEY = 'varxo_pdf_preferences_v1';
export const PREFERENCES_EVENT = 'varxo-preferences-changed';
export const MAX_RECENT_TOOLS = 16;
export const MAX_ACTIVITY_ENTRIES = 40;
