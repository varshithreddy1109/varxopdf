import { useEffect, useState } from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';
import {
  loadThemePreference,
  resolveEffectiveTheme,
  setThemePreference,
  subscribeTheme,
  type ThemePreference,
} from '@/lib/preferences/theme';

interface ThemeToggleProps {
  compact?: boolean;
  fullWidth?: boolean;
  className?: string;
}

const OPTIONS: Array<{
  value: ThemePreference;
  label: string;
  title: string;
  Icon: typeof Sun;
}> = [
  { value: 'light', label: 'Light', title: 'Use light appearance', Icon: Sun },
  { value: 'dark', label: 'Dark', title: 'Use dark appearance', Icon: Moon },
  { value: 'system', label: 'System', title: 'Match operating system theme', Icon: Monitor },
];

export function ThemeToggle({ compact = false, fullWidth = false, className = '' }: ThemeToggleProps) {
  const [preference, setPreference] = useState<ThemePreference>('system');
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const initial = loadThemePreference();
    setPreference(initial);
    resolveEffectiveTheme(initial);
    setMounted(true);
    return subscribeTheme((nextPref) => {
      setPreference(nextPref);
    });
  }, []);

  const handleSelect = (next: ThemePreference) => {
    setPreference(next);
    setThemePreference(next);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const index = OPTIONS.findIndex((o) => o.value === preference);
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      event.preventDefault();
      const next = OPTIONS[(index + 1) % OPTIONS.length];
      handleSelect(next.value);
      const btn = event.currentTarget.querySelector<HTMLButtonElement>(`[data-theme-opt="${next.value}"]`);
      btn?.focus();
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      event.preventDefault();
      const next = OPTIONS[(index - 1 + OPTIONS.length) % OPTIONS.length];
      handleSelect(next.value);
      const btn = event.currentTarget.querySelector<HTMLButtonElement>(`[data-theme-opt="${next.value}"]`);
      btn?.focus();
    }
  };

  return (
    <div
      role="radiogroup"
      aria-label="Color theme"
      onKeyDown={handleKeyDown}
      className={`theme-toggle inline-flex items-center rounded-md border border-slate-200 bg-slate-50 p-0.5 ${
        fullWidth ? 'grid w-full grid-cols-3' : ''
      } ${className}`}
    >
      {OPTIONS.map(({ value, label, title, Icon }) => {
        const isActive = mounted && preference === value;
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={isActive}
            aria-label={`${label} theme`}
            title={title}
            data-theme-opt={value}
            tabIndex={isActive || (!mounted && value === 'system') ? 0 : -1}
            onClick={() => handleSelect(value)}
            className={`inline-flex items-center justify-center gap-1.5 rounded-[5px] transition-colors focus-visible:outline-2 focus-visible:outline-accent-600 ${
              compact ? 'h-7 w-7' : 'h-8 px-2.5 text-xs font-medium'
            } ${
              isActive
                ? 'theme-toggle-active bg-white text-navy-950 shadow-xs'
                : 'text-slate-600 hover:text-navy-950'
            }`}
          >
            <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {!compact && <span>{label}</span>}
          </button>
        );
      })}
    </div>
  );
}
