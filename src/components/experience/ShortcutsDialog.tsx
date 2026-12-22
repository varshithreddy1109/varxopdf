import { useEffect, useRef } from 'react';
import { Keyboard, X } from 'lucide-react';

interface ShortcutsDialogProps {
  open: boolean;
  onClose: () => void;
}

const SHORTCUTS = [
  { keys: 'Ctrl / Cmd + O', desc: 'Open file picker inside active tool workspace' },
  { keys: 'Ctrl / Cmd + Enter', desc: 'Run primary processing action when ready' },
  { keys: 'Ctrl / Cmd + Z', desc: 'Undo last addition (on tools with Undo)' },
  { keys: '/', desc: 'Jump to tool search on the homepage' },
  { keys: '?', desc: 'Open this keyboard shortcuts guide' },
  { keys: 'Escape', desc: 'Close dialogs, menus, or shortcut reference' },
];

export function ShortcutsDialog({ open, onClose }: ShortcutsDialogProps) {
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    previousFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeBtnRef.current?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      previousFocusRef.current?.focus();
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/50 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="shortcuts-dialog-title"
        className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-xl"
      >
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <Keyboard className="h-4 w-4 text-accent-700" aria-hidden="true" />
            <h2 id="shortcuts-dialog-title" className="text-sm font-bold text-navy-950">
              Keyboard shortcuts
            </h2>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close keyboard shortcuts"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-navy-950"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <ul className="mt-3 divide-y divide-slate-100 text-xs">
          {SHORTCUTS.map((s) => (
            <li key={s.keys} className="flex items-center justify-between gap-3 py-2.5">
              <span className="text-slate-600">{s.desc}</span>
              <kbd className="shrink-0 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-navy-950">
                {s.keys}
              </kbd>
            </li>
          ))}
        </ul>

        <p className="mt-3 text-[11px] leading-relaxed text-slate-500">
          Shortcuts ignore active text inputs, textareas, and editable fields so normal typing and editing are never overridden.
        </p>
      </div>
    </div>
  );
}
