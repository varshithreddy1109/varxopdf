export type ThemePreference = 'light' | 'dark' | 'system';
export type EffectiveTheme = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'varxo_pdf_theme_v1';

const VALID_THEMES = new Set<ThemePreference>(['light', 'dark', 'system']);

type ThemeListener = (preference: ThemePreference, effective: EffectiveTheme) => void;
const listeners = new Set<ThemeListener>();

let mediaQueryBound = false;

function getSystemPrefersDark(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function resolveEffectiveTheme(preference: ThemePreference): EffectiveTheme {
  if (preference === 'dark') return 'dark';
  if (preference === 'light') return 'light';
  return getSystemPrefersDark() ? 'dark' : 'light';
}

export function loadThemePreference(): ThemePreference {
  if (typeof window === 'undefined') return 'system';
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (raw && VALID_THEMES.has(raw as ThemePreference)) {
      return raw as ThemePreference;
    }
  } catch {
    // localStorage may be blocked or unavailable in private contexts
  }
  return 'system';
}

function updateMetaThemeColor(effective: EffectiveTheme): void {
  if (typeof document === 'undefined') return;
  const color = effective === 'dark' ? '#0f172a' : '#ffffff';
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', color);
  }
}

export function applyTheme(preference: ThemePreference): EffectiveTheme {
  const effective = resolveEffectiveTheme(preference);
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.classList.toggle('dark', effective === 'dark');
    root.setAttribute('data-theme', effective);
    root.setAttribute('data-theme-preference', preference);
    root.style.colorScheme = effective;
    updateMetaThemeColor(effective);
  }
  return effective;
}

function emit(preference: ThemePreference): void {
  const effective = applyTheme(preference);
  for (const listener of listeners) {
    listener(preference, effective);
  }
}

function ensureSystemListener(): void {
  if (mediaQueryBound || typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return;
  }
  mediaQueryBound = true;

  const mq = window.matchMedia('(prefers-color-scheme: dark)');
  const onChange = () => {
    if (loadThemePreference() === 'system') {
      emit('system');
    }
  };
  if (typeof mq.addEventListener === 'function') {
    mq.addEventListener('change', onChange);
  }

  window.addEventListener('storage', (event) => {
    if (event.key === THEME_STORAGE_KEY) {
      emit(loadThemePreference());
    }
  });
}

export function setThemePreference(preference: ThemePreference): EffectiveTheme {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, preference);
    } catch {
      // Ignore storage failure; still apply in memory for the current session
    }
  }
  ensureSystemListener();
  const effective = applyTheme(preference);
  for (const listener of listeners) {
    listener(preference, effective);
  }
  return effective;
}

export function clearThemePreference(): EffectiveTheme {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(THEME_STORAGE_KEY);
    } catch {
      // Ignore storage failure
    }
  }
  ensureSystemListener();
  const effective = applyTheme('system');
  for (const listener of listeners) {
    listener('system', effective);
  }
  return effective;
}

export function subscribeTheme(listener: ThemeListener): () => void {
  ensureSystemListener();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
