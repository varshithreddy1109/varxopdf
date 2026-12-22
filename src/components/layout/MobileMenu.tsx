import { useEffect, useState } from 'react';
import { Menu, Search, X, ExternalLink } from 'lucide-react';
import { PRIMARY_NAV_LINKS } from '@/features/navigation/navLinks';
import { SITE_CONFIG } from '@/lib/seo/config';
import { ThemeToggle } from '@/components/ui/ThemeToggle';

interface MobileMenuProps {
  currentPath: string;
}

export function MobileMenu({ currentPath }: MobileMenuProps) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open]);

  const handleSearchJump = () => {
    setOpen(false);
    const input = document.getElementById('tool-search-input');
    if (input instanceof HTMLInputElement) {
      input.scrollIntoView({ behavior: 'smooth', block: 'center' });
      window.setTimeout(() => input.focus(), 200);
    } else {
      window.location.href = '/#tools';
    }
  };

  return (
    <div className="md:hidden">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-controls="mobile-navigation-panel"
        aria-label={open ? 'Close navigation menu' : 'Open navigation menu'}
        className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-slate-200 bg-white text-navy-900 transition-colors hover:bg-slate-50"
      >
        {open ? <X className="h-4.5 w-4.5" aria-hidden="true" /> : <Menu className="h-4.5 w-4.5" aria-hidden="true" />}
      </button>

      {open && (
        <div
          id="mobile-navigation-panel"
          className="absolute inset-x-0 top-full z-50 border-b border-slate-200 bg-white shadow-lg"
        >
          <nav aria-label="Mobile navigation" className="mx-auto max-w-7xl px-4 py-4">
            <button
              type="button"
              onClick={handleSearchJump}
              className="mb-3 flex w-full items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2.5 text-left text-sm text-slate-600 transition-colors hover:border-slate-300"
            >
              <Search className="h-4 w-4 text-slate-500" aria-hidden="true" />
              <span>Search all PDF tools…</span>
            </button>

            <ul className="divide-y divide-slate-100 border-y border-slate-100">
              {PRIMARY_NAV_LINKS.map((link) => {
                const isActive =
                  link.href !== '/#tools' &&
                  link.href !== '/#categories' &&
                  link.href !== '/#faq' &&
                  currentPath === link.href;
                return (
                  <li key={link.href}>
                    <a
                      href={link.href}
                      onClick={() => setOpen(false)}
                      className={`block py-2.5 text-sm font-medium transition-colors ${
                        isActive ? 'text-accent-700' : 'text-navy-900 hover:text-accent-700'
                      }`}
                    >
                      {link.label}
                    </a>
                  </li>
                );
              })}
            </ul>

            <div className="mt-3 border-t border-slate-100 pt-3">
              <p className="mb-1.5 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
                Appearance
              </p>
              <ThemeToggle fullWidth />
            </div>

            <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1.5 rounded border border-accent-200 bg-accent-50 px-2 py-1 font-medium text-accent-700">
                v2.0.0 · 40 Live Tools
              </span>
              <a
                href={SITE_CONFIG.parentCompanyUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-slate-600 hover:text-navy-900"
              >
                by {SITE_CONFIG.parentCompany}
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
            </div>
          </nav>
        </div>
      )}
    </div>
  );
}
