import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Keyboard,
  Palette,
  ShieldCheck,
  Star,
  Trash2,
} from 'lucide-react';
import { PDF_TOOLS } from '@/data/tools';
import { CATEGORY_MAP } from '@/data/categories';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import {
  clearActivityLog,
  clearAllLocalData,
  clearFavorites,
  clearRecentTools,
  clearThemePreference,
  loadPreferences,
  removeFavorite,
  subscribePreferences,
  updateSettings,
  type FavoriteSortMode,
  type PreferencesSnapshot,
} from '@/lib/preferences';

const TOOL_MAP = Object.fromEntries(PDF_TOOLS.map((t) => [t.id, t]));

const SHORTCUTS = [
  { keys: 'Ctrl / Cmd + O', desc: 'Open file picker in active tool workspace' },
  { keys: 'Ctrl / Cmd + Enter', desc: 'Start primary processing action when ready' },
  { keys: 'Ctrl / Cmd + Z', desc: 'Undo last addition on supported tools' },
  { keys: '/', desc: 'Focus homepage tool search' },
  { keys: '?', desc: 'Open keyboard shortcuts modal on any tool page' },
  { keys: 'Escape', desc: 'Close dialogs and mobile navigation' },
];

function formatRelative(ts: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return new Date(ts).toLocaleDateString();
}

export function PreferencesWorkspace() {
  const [snap, setSnap] = useState<PreferencesSnapshot | null>(null);
  const [sortMode, setSortMode] = useState<FavoriteSortMode>('recent');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    setSnap(loadPreferences());
    return subscribePreferences(setSnap);
  }, []);

  const announce = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(''), 2500);
  };

  const favoriteTools = useMemo(() => {
    if (!snap) return [];
    const list = snap.favorites
      .map((id) => TOOL_MAP[id])
      .filter((t): t is (typeof PDF_TOOLS)[number] => Boolean(t));
    if (sortMode === 'az') return [...list].sort((a, b) => a.name.localeCompare(b.name));
    if (sortMode === 'category') {
      return [...list].sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
    }
    return list;
  }, [snap, sortMode]);

  const recentTools = useMemo(() => {
    if (!snap) return [];
    return snap.recentTools
      .map((entry) => ({ entry, tool: TOOL_MAP[entry.toolId] }))
      .filter((row): row is { entry: typeof row.entry; tool: (typeof PDF_TOOLS)[number] } => Boolean(row.tool));
  }, [snap]);

  if (!snap) {
    return <p className="text-sm text-slate-500">Loading local preferences…</p>;
  }

  return (
    <div className="space-y-8">
      <div role="status" aria-live="polite" className="sr-only">
        {notice}
      </div>

      {!snap.storageOk && (
        <div role="alert" className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            Browser local storage is unavailable or blocked in this context. Preferences will remain in memory for this session only and will not persist after refresh.
          </span>
        </div>
      )}

      {/* Appearance */}
      <section aria-labelledby="appearance-heading" className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <Palette className="h-4 w-4 text-accent-700" aria-hidden="true" />
            <h2 id="appearance-heading" className="text-base font-bold text-navy-950">
              Appearance
            </h2>
          </div>
          <ThemeToggle />
        </div>
        <p className="mt-3 text-xs leading-relaxed text-slate-600">
          Choose Light, Dark, or System mode. System automatically follows your operating system&apos;s appearance setting. Only your theme preference is stored locally in this browser.
        </p>
      </section>

      {/* Favorites */}
      <section aria-labelledby="favorites-heading" className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <Star className="h-4 w-4 text-amber-500" aria-hidden="true" />
            <h2 id="favorites-heading" className="text-base font-bold text-navy-950">
              Favorites ({favoriteTools.length})
            </h2>
          </div>

          {favoriteTools.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <label className="inline-flex items-center gap-1.5 text-slate-600">
                <span>Sort:</span>
                <select
                  value={sortMode}
                  onChange={(e) => setSortMode(e.target.value as FavoriteSortMode)}
                  className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-navy-950"
                >
                  <option value="recent">Recently saved</option>
                  <option value="az">A–Z</option>
                  <option value="category">Category</option>
                </select>
              </label>
              <button
                type="button"
                onClick={() => {
                  clearFavorites();
                  announce('Cleared all favorite tools.');
                }}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50"
              >
                <Trash2 className="h-3 w-3" aria-hidden="true" /> Clear
              </button>
            </div>
          )}
        </div>

        {favoriteTools.length === 0 ? (
          <div className="py-6 text-center text-xs text-slate-500">
            <p className="font-medium text-slate-700">No favorite tools saved yet.</p>
            <p className="mt-1">Click the star icon on any tool card or tool page to pin quick shortcuts here.</p>
            <a
              href="/#tools"
              className="mt-3 inline-flex h-8 items-center rounded-md bg-navy-950 px-3 text-xs font-semibold text-white hover:bg-navy-800"
            >
              Browse all 40 tools
            </a>
          </div>
        ) : (
          <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {favoriteTools.map((tool) => (
              <li
                key={tool.id}
                className="flex items-start justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/50 p-3"
              >
                <div className="min-w-0">
                  <a href={tool.plannedRoute} className="block truncate text-sm font-semibold text-navy-950 hover:text-accent-700">
                    {tool.name}
                  </a>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    {CATEGORY_MAP[tool.category]?.shortName} · {tool.outputFormat}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label={`Remove ${tool.name} from favorites`}
                  onClick={() => {
                    removeFavorite(tool.id);
                    announce(`Removed ${tool.name} from favorites.`);
                  }}
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded text-slate-400 hover:bg-slate-200 hover:text-red-600"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Recently Used */}
      <section aria-labelledby="recent-heading" className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-accent-700" aria-hidden="true" />
            <h2 id="recent-heading" className="text-base font-bold text-navy-950">
              Recently Used Tools ({recentTools.length})
            </h2>
          </div>
          {recentTools.length > 0 && (
            <button
              type="button"
              onClick={() => {
                clearRecentTools();
                announce('Cleared recently used tools.');
              }}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Trash2 className="h-3 w-3" aria-hidden="true" /> Clear history
            </button>
          )}
        </div>

        <p className="mt-2 text-[11px] text-slate-500">
          Stores only tool identifiers and timestamps locally — never document contents or filenames.
        </p>

        {recentTools.length === 0 ? (
          <p className="py-5 text-center text-xs text-slate-500">No recent tool visits recorded yet.</p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100 text-xs">
            {recentTools.map(({ entry, tool }) => (
              <li key={tool.id} className="flex items-center justify-between gap-3 py-2">
                <a href={tool.plannedRoute} className="font-semibold text-navy-950 hover:text-accent-700">
                  {tool.name}
                </a>
                <span className="shrink-0 font-mono text-[11px] text-slate-500 tabular-nums">
                  {formatRelative(entry.visitedAt)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Local Activity Log */}
      <section aria-labelledby="activity-heading" className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />
            <h2 id="activity-heading" className="text-base font-bold text-navy-950">
              Local Processing Activity ({snap.activityLog.length})
            </h2>
          </div>
          {snap.activityLog.length > 0 && (
            <button
              type="button"
              onClick={() => {
                clearActivityLog();
                announce('Cleared local activity log.');
              }}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Trash2 className="h-3 w-3" aria-hidden="true" /> Clear activity
            </button>
          )}
        </div>

        <p className="mt-2 text-[11px] text-slate-500">
          Stored only in this browser. Records tool name, status, timestamp, and generic output size/count—never filenames or file contents. Downloaded files cannot be recovered from this log.
        </p>

        {snap.activityLog.length === 0 ? (
          <p className="py-5 text-center text-xs text-slate-500">
            {snap.settings.trackActivity
              ? 'No completed processing operations recorded yet.'
              : 'Local activity tracking is currently turned off.'}
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100 text-xs">
            {snap.activityLog.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div className="flex items-center gap-2">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      item.status === 'success'
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-red-100 text-red-800'
                    }`}
                  >
                    {item.status === 'success' ? 'Done' : 'Error'}
                  </span>
                  <span className="font-semibold text-navy-950">{item.toolName}</span>
                  <span className="text-slate-500">· {item.summary}</span>
                </div>
                <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                  {formatRelative(item.timestamp)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Privacy Settings */}
      <section aria-labelledby="settings-heading" className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
          <ShieldCheck className="h-4 w-4 text-accent-700" aria-hidden="true" />
          <h2 id="settings-heading" className="text-base font-bold text-navy-950">
            Privacy &amp; Local Storage Settings
          </h2>
        </div>

        <div className="mt-4 space-y-3 text-xs">
          <label className="flex items-start gap-2.5">
            <input
              type="checkbox"
              checked={snap.settings.trackRecent}
              onChange={(e) => {
                updateSettings({ trackRecent: e.target.checked });
                announce(e.target.checked ? 'Recent tool tracking enabled.' : 'Recent tool tracking disabled.');
              }}
              className="mt-0.5 rounded border-slate-300"
            />
            <span>
              <strong className="text-navy-950">Track recently used tools</strong> — saves visited tool IDs and timestamps locally so you can jump back quickly.
            </span>
          </label>

          <label className="flex items-start gap-2.5">
            <input
              type="checkbox"
              checked={snap.settings.trackActivity}
              onChange={(e) => {
                updateSettings({ trackActivity: e.target.checked });
                announce(e.target.checked ? 'Local activity logging enabled.' : 'Local activity logging disabled.');
              }}
              className="mt-0.5 rounded border-slate-300"
            />
            <span>
              <strong className="text-navy-950">Track local processing activity</strong> — records generic completion entries (no filenames or file contents) inside this browser.
            </span>
          </label>

          <div className="border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={() => {
                clearAllLocalData();
                clearThemePreference();
                announce('All local preferences, theme, favorites, and history cleared.');
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-red-300 bg-white px-3.5 text-xs font-semibold text-red-700 hover:bg-red-50"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Clear all locally stored data
            </button>
          </div>
        </div>
      </section>

      {/* Keyboard Shortcuts Reference */}
      <section aria-labelledby="kb-heading" className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
          <Keyboard className="h-4 w-4 text-accent-700" aria-hidden="true" />
          <h2 id="kb-heading" className="text-base font-bold text-navy-950">
            Keyboard Shortcuts
          </h2>
        </div>
        <ul className="mt-3 divide-y divide-slate-100 text-xs">
          {SHORTCUTS.map((s) => (
            <li key={s.keys} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <span className="text-slate-600">{s.desc}</span>
              <kbd className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-navy-950">
                {s.keys}
              </kbd>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
