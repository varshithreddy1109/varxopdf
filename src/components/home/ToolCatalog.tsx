import { useEffect, useMemo, useState } from 'react';
import { Clock, Search, Star, X } from 'lucide-react';
import { CATEGORY_MAP, TOOL_CATEGORIES } from '@/data/categories';
import { PDF_TOOLS, getPopularTools, getToolCountsByCategory } from '@/data/tools';
import { filterTools } from '@/features/search/filterTools';
import { loadPreferences, subscribePreferences, toggleFavorite } from '@/lib/preferences';
import type { PdfTool, ToolCategoryId } from '@/types';
import { ToolIcon } from '@/components/ui/ToolIcon';

const BATCH_TOOL_IDS = new Set([
  'rotate-pdf',
  'compress-pdf',
  'flatten-pdf',
  'pdf-metadata',
  'pdf-to-text',
]);

function getMeaningfulBadge(toolId: string): string | null {
  if (toolId === 'ocr-pdf') return 'WASM';
  if (BATCH_TOOL_IDS.has(toolId)) return 'Batch';
  return null;
}

export function ToolCatalog() {
  const [query, setQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<ToolCategoryId | 'all' | 'favorites'>('all');
  const [favorites, setFavorites] = useState<string[]>([]);
  const [recentIds, setRecentIds] = useState<string[]>([]);

  useEffect(() => {
    const sync = () => {
      const snap = loadPreferences();
      setFavorites(snap.favorites);
      setRecentIds(snap.recentTools.map((r) => r.toolId).slice(0, 6));
    };
    sync();
    return subscribePreferences(sync);
  }, []);

  const categoryCounts = useMemo(() => getToolCountsByCategory(), []);
  const mostUsedTools = useMemo(() => getPopularTools().slice(0, 6), []);
  const toolMap = useMemo(() => Object.fromEntries(PDF_TOOLS.map((t) => [t.id, t])), []);

  const filteredTools = useMemo(() => {
    if (activeCategory === 'favorites') {
      const favTools = favorites.map((id) => toolMap[id]).filter((t): t is PdfTool => Boolean(t));
      return filterTools(favTools, query, 'all');
    }
    return filterTools(PDF_TOOLS, query, activeCategory);
  }, [query, activeCategory, favorites, toolMap]);

  const recentTools = useMemo(
    () => recentIds.map((id) => toolMap[id]).filter((t): t is PdfTool => Boolean(t)),
    [recentIds, toolMap],
  );

  const isFiltering = query.trim().length > 0 || activeCategory !== 'all';

  const handleReset = () => {
    setQuery('');
    setActiveCategory('all');
  };

  return (
    <section
      id="tools"
      aria-labelledby="all-tools-heading"
      className="scroll-mt-16 border-b border-slate-200 bg-slate-50 py-10 sm:py-12"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* Unified Header */}
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2
              id="all-tools-heading"
              className="text-xl font-bold tracking-tight text-navy-950 sm:text-2xl"
            >
              All PDF Tools
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Find the right tool for your PDF task.
            </p>
          </div>
          <a
            href="/batch-pdf/"
            className="self-start text-xs font-medium text-slate-600 transition-colors hover:text-accent-700 sm:self-auto"
          >
            Need to run the same action on multiple files?{' '}
            <span className="font-semibold text-accent-700 underline-offset-2 hover:underline">
              Open Batch Processor →
            </span>
          </a>
        </div>

        {/* Search Input */}
        <div className="mt-5">
          <label htmlFor="tool-search-input" className="sr-only">
            Search 40 PDF tools by name or task
          </label>
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 h-4.5 w-4.5 -translate-y-1/2 text-slate-500"
              aria-hidden="true"
            />
            <input
              id="tool-search-input"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  if (query) {
                    event.preventDefault();
                    setQuery('');
                  } else {
                    event.currentTarget.blur();
                  }
                }
              }}
              placeholder={`Search ${PDF_TOOLS.length} PDF tools by name or task...`}
              autoComplete="off"
              className="h-11.5 w-full rounded-md border border-slate-300 bg-white pr-20 pl-10.5 text-sm text-navy-950 placeholder:text-slate-400 transition-colors focus:border-accent-600 focus:ring-2 focus:ring-accent-600/20 focus:outline-none"
            />
            <div className="absolute top-1/2 right-2.5 flex -translate-y-1/2 items-center gap-1.5">
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Clear search query"
                  className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-500 transition-colors hover:bg-slate-100 hover:text-navy-950"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
              <kbd className="hidden rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[11px] text-slate-500 sm:inline-block">
                /
              </kbd>
            </div>
          </div>
        </div>

        {/* Category Filter Tabs */}
        <div
          role="tablist"
          aria-label="Filter tools by category"
          className="mt-4 flex flex-wrap gap-2"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeCategory === 'all'}
            onClick={() => setActiveCategory('all')}
            className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors ${
              activeCategory === 'all'
                ? 'border-navy-950 bg-navy-950 text-white'
                : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:text-navy-950'
            }`}
          >
            <span>All</span>
            <span
              className={`font-mono text-[11px] tabular-nums ${
                activeCategory === 'all' ? 'text-slate-300' : 'text-slate-500'
              }`}
            >
              {PDF_TOOLS.length}
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeCategory === 'favorites'}
            onClick={() => setActiveCategory('favorites')}
            className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors ${
              activeCategory === 'favorites'
                ? 'border-amber-600 bg-amber-500 text-white'
                : 'border-slate-200 bg-white text-slate-700 hover:border-amber-300 hover:text-navy-950'
            }`}
          >
            <Star
              className={`h-3 w-3 ${activeCategory === 'favorites' ? 'fill-white' : 'text-amber-500'}`}
              aria-hidden="true"
            />
            <span>Favorites</span>
            <span
              className={`font-mono text-[11px] tabular-nums ${
                activeCategory === 'favorites' ? 'text-amber-100' : 'text-slate-500'
              }`}
            >
              {favorites.length}
            </span>
          </button>

          {TOOL_CATEGORIES.map((category) => {
            const isSelected = activeCategory === category.id;
            return (
              <button
                key={category.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => setActiveCategory(category.id)}
                className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  isSelected
                    ? 'border-navy-950 bg-navy-950 text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:text-navy-950'
                }`}
              >
                <span>{category.shortName}</span>
                <span
                  className={`font-mono text-[11px] tabular-nums ${
                    isSelected ? 'text-slate-300' : 'text-slate-500'
                  }`}
                >
                  {categoryCounts[category.id] ?? 0}
                </span>
              </button>
            );
          })}
        </div>

        {/* Compact Integrated Most Used & Recent Rows (when unfiltered) */}
        {!isFiltering && (
          <div className="mt-4 flex flex-col gap-2.5 border-t border-slate-200 pt-4 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 shrink-0 font-semibold text-slate-500">Most used:</span>
              {mostUsedTools.map((tool) => (
                <a
                  key={tool.id}
                  href={tool.plannedRoute}
                  className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-navy-950 transition-colors hover:border-accent-400 hover:bg-accent-50 hover:text-accent-700"
                >
                  <ToolIcon name={tool.icon} className="h-3 w-3 shrink-0 text-accent-700" />
                  <span>{tool.name}</span>
                </a>
              ))}
            </div>

            {recentTools.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 inline-flex items-center gap-1 font-semibold text-slate-500">
                  <Clock className="h-3 w-3" aria-hidden="true" /> Recent:
                </span>
                {recentTools.map((rt) => (
                  <a
                    key={rt.id}
                    href={rt.plannedRoute}
                    className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 transition-colors hover:border-accent-400 hover:text-accent-700"
                  >
                    {rt.name}
                  </a>
                ))}
                <a href="/preferences/" className="ml-auto text-[11px] font-medium text-accent-700 hover:underline">
                  Manage Favorites →
                </a>
              </div>
            )}
          </div>
        )}

        {/* Filter Status Bar */}
        {isFiltering && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <p role="status" aria-live="polite" className="tabular-nums">
              Showing <strong className="font-semibold text-navy-950">{filteredTools.length}</strong> of{' '}
              {activeCategory === 'favorites' ? favorites.length : PDF_TOOLS.length} tools
              {activeCategory === 'favorites'
                ? ' in Favorites'
                : activeCategory !== 'all'
                  ? ` in ${CATEGORY_MAP[activeCategory].shortName}`
                  : ''}
              {query.trim() ? ` matching “${query.trim()}”` : ''}.
            </p>
            {filteredTools.length > 0 && (
              <button
                type="button"
                onClick={handleReset}
                className="font-semibold text-accent-700 underline-offset-2 hover:underline"
              >
                Reset filters
              </button>
            )}
          </div>
        )}

        {/* Unified Complete 40-Tool Grid */}
        <div className="mt-6">
          {filteredTools.length === 0 ? (
            <div className="rounded-lg border border-slate-200 bg-white px-6 py-10 text-center">
              <p className="text-sm font-semibold text-navy-950">
                {activeCategory === 'favorites' && !query.trim()
                  ? 'No Favorites saved yet.'
                  : 'No tools found. Try another search or reset your filters.'}
              </p>
              <p className="mt-1 text-xs text-slate-600">
                {activeCategory === 'favorites' && !query.trim()
                  ? 'Click the star icon on any tool card to pin it here for quick access.'
                  : 'Try keywords like “combine”, “shrink”, “rearrange”, “OCR”, or “sign”.'}
              </p>
              <button
                type="button"
                onClick={handleReset}
                className="mt-4 inline-flex items-center rounded-md bg-navy-950 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-navy-800"
              >
                Reset filters
              </button>
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {filteredTools.map((tool) => (
                <ToolCard
                  key={tool.id}
                  tool={tool}
                  isFav={favorites.includes(tool.id)}
                  onToggleFav={(id) => toggleFavorite(id)}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

interface ToolCardProps {
  tool: PdfTool;
  isFav: boolean;
  onToggleFav: (toolId: string) => void;
}

function ToolCard({ tool, isFav, onToggleFav }: ToolCardProps) {
  const badge = getMeaningfulBadge(tool.id);

  return (
    <div className="relative h-full">
      <a
        href={tool.plannedRoute}
        className="group flex h-full w-full flex-col rounded-lg border border-slate-200 bg-white p-4 text-left transition-colors hover:border-accent-500 hover:bg-accent-50/25 focus-visible:outline-2"
      >
        <div className="flex w-full items-start justify-between gap-2">
          <span className="inline-flex h-8.5 w-8.5 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-slate-50 text-navy-900 transition-colors group-hover:border-accent-200 group-hover:bg-accent-50 group-hover:text-accent-700">
            <ToolIcon name={tool.icon} className="h-4 w-4" />
          </span>

          <div className="flex items-center gap-1.5 pr-7">
            {badge && (
              <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-600">
                {badge}
              </span>
            )}
          </div>
        </div>

        <p className="mt-3 text-sm font-semibold text-navy-950 group-hover:text-accent-700">
          {tool.name}
        </p>
        <p className="mt-1 line-clamp-1 text-xs leading-relaxed text-slate-600">
          {tool.shortDescription}
        </p>
      </a>

      <button
        type="button"
        aria-label={isFav ? `Remove ${tool.name} from Favorites` : `Add ${tool.name} to Favorites`}
        aria-pressed={isFav}
        onClick={() => onToggleFav(tool.id)}
        className={`absolute top-3.5 right-3.5 z-10 inline-flex h-7 w-7 items-center justify-center rounded-md border transition-colors ${
          isFav
            ? 'border-amber-300 bg-amber-50 text-amber-500 hover:bg-amber-100'
            : 'border-transparent bg-transparent text-slate-400 hover:border-slate-200 hover:bg-slate-50 hover:text-amber-500'
        }`}
      >
        <Star className={`h-3.5 w-3.5 ${isFav ? 'fill-amber-400' : ''}`} aria-hidden="true" />
      </button>
    </div>
  );
}
