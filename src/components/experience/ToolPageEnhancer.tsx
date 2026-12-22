import { useEffect, useState } from 'react';
import { Keyboard, Star } from 'lucide-react';
import {
  loadPreferences,
  recordRecentTool,
  subscribePreferences,
  toggleFavorite,
} from '@/lib/preferences';
import { ShortcutsDialog } from './ShortcutsDialog';

interface ToolPageEnhancerProps {
  toolId: string;
  toolName: string;
}

function isEditableTarget(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  return (
    el.tagName === 'INPUT' ||
    el.tagName === 'TEXTAREA' ||
    el.tagName === 'SELECT' ||
    el.isContentEditable
  );
}

/**
 * Lightweight client:idle enhancer mounted on every tool page:
 * - Favorite star toggle (persisted locally)
 * - Records visit in Recently Used tools (only tool ID + timestamp)
 * - Non-conflicting keyboard shortcuts (Ctrl/Cmd+O, Ctrl/Cmd+Enter, Ctrl/Cmd+Z, ?, Escape)
 */
export function ToolPageEnhancer({ toolId, toolName }: ToolPageEnhancerProps) {
  const [favorited, setFavorited] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [announcement, setAnnouncement] = useState('');

  useEffect(() => {
    const sync = () => {
      const snap = loadPreferences();
      setFavorited(snap.favorites.includes(toolId));
    };
    sync();
    recordRecentTool(toolId);
    return subscribePreferences(sync);
  }, [toolId]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const mod = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
      const typing = isEditableTarget(event.target);

      // ? opens keyboard shortcuts guide when not typing
      if (event.key === '?' && !mod && !event.altKey && !typing) {
        event.preventDefault();
        setShortcutsOpen(true);
        return;
      }

      // Ctrl/Cmd + O opens workspace file input
      if (mod && key === 'o' && !event.shiftKey && !event.altKey) {
        const input = document.querySelector<HTMLInputElement>(
          '[data-workspace-root] input[type="file"]',
        );
        if (input && !input.disabled) {
          event.preventDefault();
          input.click();
        }
        return;
      }

      // Ctrl/Cmd + Enter triggers primary enabled action button inside workspace
      if (mod && event.key === 'Enter' && !event.shiftKey && !event.altKey) {
        const buttons = Array.from(
          document.querySelectorAll<HTMLButtonElement>('[data-workspace-root] button:not([disabled])'),
        );
        const primary = buttons.find((btn) =>
          btn.className.includes('bg-navy-950') &&
          !btn.textContent?.toLowerCase().includes('cancel') &&
          !btn.textContent?.toLowerCase().includes('reset'),
        );
        if (primary) {
          event.preventDefault();
          primary.click();
        }
        return;
      }

      // Ctrl/Cmd + Z triggers workspace Undo button when not editing text
      if (mod && key === 'z' && !event.shiftKey && !event.altKey && !typing) {
        const buttons = Array.from(
          document.querySelectorAll<HTMLButtonElement>('[data-workspace-root] button:not([disabled])'),
        );
        const undoBtn = buttons.find(
          (btn) =>
            btn.textContent?.trim().toLowerCase() === 'undo' ||
            btn.getAttribute('aria-label')?.toLowerCase().includes('undo'),
        );
        if (undoBtn) {
          event.preventDefault();
          undoBtn.click();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleToggleFavorite = () => {
    const next = toggleFavorite(toolId);
    const nowFav = next.favorites.includes(toolId);
    setFavorited(nowFav);
    setAnnouncement(nowFav ? `${toolName} added to favorites.` : `${toolName} removed from favorites.`);
  };

  return (
    <>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={handleToggleFavorite}
          aria-pressed={favorited}
          className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors ${
            favorited
              ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-navy-950'
          }`}
        >
          <Star
            className={`h-3.5 w-3.5 ${favorited ? 'fill-amber-400 text-amber-600' : 'text-slate-500'}`}
            aria-hidden="true"
          />
          <span>{favorited ? 'Favorited' : 'Save tool'}</span>
        </button>

        <button
          type="button"
          onClick={() => setShortcutsOpen(true)}
          className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-navy-950"
          aria-label="Open keyboard shortcuts reference"
        >
          <Keyboard className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
          <span>Shortcuts</span>
          <kbd className="hidden rounded border border-slate-200 bg-slate-50 px-1 font-mono text-[10px] text-slate-500 sm:inline">
            ?
          </kbd>
        </button>

        <span role="status" aria-live="polite" className="sr-only">
          {announcement}
        </span>
      </div>

      <ShortcutsDialog open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
    </>
  );
}
