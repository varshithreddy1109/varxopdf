import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Clock,
  Info,
  Search,
  ShieldCheck,
  Star,
  X,
} from 'lucide-react';
import { CATEGORY_MAP, TOOL_CATEGORIES } from '@/data/categories';
import { PDF_TOOLS, getAvailableTools, getPopularTools, getToolCountsByCategory } from '@/data/tools';
import { filterTools } from '@/features/search/filterTools';
import { loadPreferences, subscribePreferences, toggleFavorite } from '@/lib/preferences';
import { SITE_CONFIG } from '@/lib/seo/config';
import type { PdfTool, ToolCategoryId } from '@/types';
import { ToolIcon } from '@/components/ui/ToolIcon';

export function ToolCatalog() {
  const [query, setQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<ToolCategoryId | 'all' | 'favorites'>('all');
  const [selectedTool, setSelectedTool] = useState<PdfTool | null>(null);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [recentIds, setRecentIds] = useState<string[]>([]);
  const dialogCloseRef = useRef<HTMLButtonElement>(null);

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
  const popularTools = useMemo(() => getPopularTools(), []);
  const availableCount = useMemo(() => getAvailableTools().length, []);
  const plannedCount = PDF_TOOLS.length - availableCount;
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

  useEffect(() => {
    if (!selectedTool) return;
    dialogCloseRef.current?.focus();
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSelectedTool(null);
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [selectedTool]);

  const handleReset = () => {
    setQuery('');
    setActiveCategory('all');
  };

  const handleCategoryJump = (categoryId: ToolCategoryId) => {
    setActiveCategory(categoryId);
    const el = document.getElementById('tool-registry-controls');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div id="tools" className="scroll-mt-16">
      {/* Search & Category Controls */}
      <div
        id="tool-registry-controls"
        className="border-y border-slate-200 bg-slate-50 py-8 sm:py-10"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div>
              <h2 className="text-xl font-bold tracking-tight text-navy-950 sm:text-2xl">
                PDF Tool Registry
              </h2>
              <p className="mt-1 max-w-2xl text-sm text-slate-600">
                {plannedCount === 0
                  ? `Search across all ${PDF_TOOLS.length} live browser-based PDF tools in 6 categories — zero uploads required.`
                  : `Search across ${PDF_TOOLS.length} browser-based PDF tools in 6 categories — ${availableCount} live now and ${plannedCount} planned for upcoming phases.`}
              </p>
            </div>
            <div className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-md border border-accent-200 bg-accent-50 px-2.5 py-1.5 text-xs font-medium text-accent-700 tabular-nums md:self-auto">
              <Clock className="h-3.5 w-3.5 text-accent-700" aria-hidden="true" />
              <span>v1.8: {availableCount} Live Tools</span>
            </div>
          </div>

          {/* Search Input */}
          <div className="mt-5">
            <label htmlFor="tool-search-input" className="sr-only">
              Search planned PDF tools by name, category, or keyword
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
                placeholder="Search tools (e.g., merge, compress, OCR, password, word, rotate)…"
                autoComplete="off"
                className="h-11.5 w-full rounded-md border border-slate-300 bg-white pr-24 pl-10.5 text-sm text-navy-950 placeholder:text-slate-400 transition-colors focus:border-accent-600 focus:ring-2 focus:ring-accent-600/20 focus:outline-none"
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

          {/* Category Filter Chips */}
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
              <span>All Tools</span>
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
              <Star className={`h-3 w-3 ${activeCategory === 'favorites' ? 'fill-white' : 'text-amber-500'}`} aria-hidden="true" />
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
                  <span>{category.name}</span>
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

          {/* Recently used quick bar (local storage only) */}
          {recentTools.length > 0 && !isFiltering && (
            <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1 font-medium text-slate-500">
                <Clock className="h-3 w-3" aria-hidden="true" /> Recent:
              </span>
              {recentTools.map((rt) => (
                <a
                  key={rt.id}
                  href={rt.plannedRoute}
                  className="rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[11px] font-medium text-navy-950 transition-colors hover:border-accent-400 hover:text-accent-700"
                >
                  {rt.name}
                </a>
              ))}
              <a href="/preferences/" className="ml-auto text-[11px] font-medium text-accent-700 hover:underline">
                Manage saved →
              </a>
            </div>
          )}

          {/* Live status row when filtering */}
          {isFiltering && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
              <p role="status" aria-live="polite" className="tabular-nums">
                Showing <strong className="font-semibold text-navy-950">{filteredTools.length}</strong> of{' '}
                {activeCategory === 'favorites' ? favorites.length : PDF_TOOLS.length} PDF tools
                {activeCategory === 'favorites'
                  ? ' in Favorites'
                  : activeCategory !== 'all'
                    ? ` in ${CATEGORY_MAP[activeCategory].name}`
                    : ''}
                {query.trim() ? ` matching “${query.trim()}”` : ''}.
              </p>
              <button
                type="button"
                onClick={handleReset}
                className="font-semibold text-accent-700 underline-offset-2 hover:underline"
              >
                Reset filters
              </button>
            </div>
          )}

          {/* Filtered Results View */}
          {isFiltering && (
            <div className="mt-5">
              {filteredTools.length === 0 ? (
                <div className="rounded-lg border border-slate-200 bg-white px-6 py-10 text-center">
                  <p className="text-sm font-semibold text-navy-950">
                    {activeCategory === 'favorites'
                      ? 'No favorite tools saved yet.'
                      : 'No PDF tools match your search.'}
                  </p>
                  <p className="mt-1 text-xs text-slate-600">
                    {activeCategory === 'favorites'
                      ? 'Click the star icon on any tool card to pin it here for quick access.'
                      : 'Try broader keywords like “merge”, “image”, “text”, “encrypt”, or “pages”.'}
                  </p>
                  <button
                    type="button"
                    onClick={handleReset}
                    className="mt-4 inline-flex items-center rounded-md border border-navy-950 bg-navy-950 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-navy-800"
                  >
                    Show all {PDF_TOOLS.length} tools
                  </button>
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {filteredTools.map((tool) => (
                    <ToolCard
                      key={tool.id}
                      tool={tool}
                      onInspect={setSelectedTool}
                      isFav={favorites.includes(tool.id)}
                      onToggleFav={(id) => toggleFavorite(id)}
                    />
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Default Unfiltered Experience: Popular Tools + Categories + Full Directory */}
      {!isFiltering && (
        <>
          {/* Popular PDF Tools */}
          <section
            aria-labelledby="popular-tools-heading"
            className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8"
          >
            <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
              <div>
                <h2
                  id="popular-tools-heading"
                  className="text-xl font-bold tracking-tight text-navy-950 sm:text-2xl"
                >
                  Popular PDF Tools
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  Core workflows prioritized first for browser-side implementation.
                </p>
              </div>
              <span className="text-xs text-slate-500">
                {plannedCount === 0
                  ? 'All tools open directly in your browser'
                  : 'Live tools open directly in your browser · Planned tools show specs'}
              </span>
            </div>

            <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {popularTools.map((tool) => (
                <ToolCard
                  key={tool.id}
                  tool={tool}
                  onInspect={setSelectedTool}
                  featured
                  isFav={favorites.includes(tool.id)}
                  onToggleFav={(id) => toggleFavorite(id)}
                />
              ))}
            </div>
          </section>

          {/* Tool Categories Overview */}
          <section
            id="categories"
            aria-labelledby="categories-heading"
            className="border-t border-slate-200 bg-slate-50 py-12"
          >
            <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
              <div className="max-w-2xl">
                <h2
                  id="categories-heading"
                  className="text-xl font-bold tracking-tight text-navy-950 sm:text-2xl"
                >
                  Tool Categories
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  Organized into six practical workspaces so every PDF task has a clear, predictable home.
                </p>
              </div>

              <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {TOOL_CATEGORIES.map((category) => (
                  <button
                    key={category.id}
                    type="button"
                    onClick={() => handleCategoryJump(category.id)}
                    className="group flex flex-col items-start rounded-lg border border-slate-200 bg-white p-5 text-left transition-colors hover:border-accent-200 hover:bg-accent-50/30"
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-slate-200 bg-slate-50 text-navy-900 transition-colors group-hover:border-accent-200 group-hover:bg-accent-50 group-hover:text-accent-700">
                        <ToolIcon name={category.icon} className="h-4.5 w-4.5" />
                      </span>
                      <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] font-medium text-slate-600 tabular-nums">
                        {categoryCounts[category.id] ?? 0} {plannedCount === 0 ? 'live' : 'tools'}
                      </span>
                    </div>
                    <h3 className="mt-4 text-sm font-semibold text-navy-950">
                      {category.name}
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600">
                      {category.description}
                    </p>
                    <span className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-accent-700">
                      Filter category
                      <ArrowRight
                        className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5"
                        aria-hidden="true"
                      />
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* Complete Categorized Directory (Crawlable Static Structure) */}
          <section
            aria-labelledby="directory-heading"
            className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8"
          >
            <div className="flex flex-col justify-between gap-2 border-b border-slate-200 pb-4 sm:flex-row sm:items-end">
              <div>
                <h2
                  id="directory-heading"
                  className="text-xl font-bold tracking-tight text-navy-950 sm:text-2xl"
                >
                  {plannedCount === 0 ? 'Complete Tool Directory' : 'Complete Planned Directory'}
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  {plannedCount === 0
                    ? 'Every tool listed below runs locally in your browser with zero uploads.'
                    : 'Every tool listed below is tracked in our typed registry and awaits its client-side engine.'}
                </p>
              </div>
              <p className="font-mono text-xs text-slate-500 tabular-nums">
                {plannedCount === 0
                  ? `${availableCount} live browser tools`
                  : `${availableCount} available · ${plannedCount} planned`}
              </p>
            </div>

            <div className="mt-8 space-y-10">
            {TOOL_CATEGORIES.map((category) => {
                const tools = PDF_TOOLS.filter((tool) => tool.category === category.id);
                return (
                  <div key={category.id} id={category.anchor}>
                    <div className="mb-3 flex items-center justify-between gap-2">
                      <h3 className="text-base font-semibold text-navy-950">
                        {category.name}
                      </h3>
                      <span className="text-xs text-slate-500 tabular-nums">
                        {tools.length} tools
                      </span>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      {tools.map((tool) => (
                        <ToolCard
                          key={tool.id}
                          tool={tool}
                          onInspect={setSelectedTool}
                          compact
                          isFav={favorites.includes(tool.id)}
                          onToggleFav={(id) => toggleFavorite(id)}
                        />
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </>
      )}

      {/* Honest Specification Preview Modal */}
      {selectedTool && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="tool-preview-title"
          onClick={(event) => {
            if (event.target === event.currentTarget) setSelectedTool(null);
          }}
        >
          <div className="w-full max-w-lg rounded-lg border border-slate-200 bg-white shadow-xl">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
              <div className="flex items-start gap-3">
                <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-accent-200 bg-accent-50 text-accent-700">
                  <ToolIcon name={selectedTool.icon} className="h-5 w-5" />
                </span>
                <div>
                  <h3 id="tool-preview-title" className="text-base font-bold text-navy-950">
                    {selectedTool.name}
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-600">
                    {CATEGORY_MAP[selectedTool.category].name} · {selectedTool.targetPhase}
                  </p>
                </div>
              </div>
              <button
                ref={dialogCloseRef}
                type="button"
                onClick={() => setSelectedTool(null)}
                aria-label="Close tool preview"
                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-100 hover:text-navy-950"
              >
                <X className="h-4.5 w-4.5" aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-4 px-5 py-5">
              <div className="flex items-start gap-2.5 rounded-md border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                <p>
                  <strong className="font-semibold">Not yet active.</strong> This tool is registered for{' '}
                  <strong>{selectedTool.targetPhase}</strong>. Phase 1 does not include placeholder processing pages.
                </p>
              </div>

              <p className="text-sm leading-relaxed text-slate-700">
                {selectedTool.description}
              </p>

              <dl className="grid grid-cols-2 gap-3 rounded-md border border-slate-200 bg-slate-50 p-3.5 text-xs">
                <div>
                  <dt className="text-slate-500">Planned Input</dt>
                  <dd className="mt-0.5 font-semibold text-navy-950">{selectedTool.inputFormat}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Planned Output</dt>
                  <dd className="mt-0.5 font-semibold text-navy-950">{selectedTool.outputFormat}</dd>
                </div>
                <div className="col-span-2 border-t border-slate-200 pt-2.5">
                  <dt className="text-slate-500">Future Canonical Route</dt>
                  <dd className="mt-0.5 font-mono text-[11px] text-navy-900">
                    {SITE_CONFIG.canonicalOrigin}{selectedTool.plannedRoute}
                  </dd>
                </div>
              </dl>

              <div className="flex items-center gap-2 text-xs text-slate-600">
                <ShieldCheck className="h-4 w-4 shrink-0 text-accent-700" aria-hidden="true" />
                <span>Designed to execute locally in your browser with zero file uploads.</span>
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-5 py-3.5">
              <a
                href="/privacy/"
                className="text-xs font-semibold text-accent-700 underline-offset-2 hover:underline"
              >
                Read privacy architecture
              </a>
              <button
                type="button"
                onClick={() => setSelectedTool(null)}
                className="rounded-md bg-navy-950 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-navy-800"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

interface ToolCardProps {
  tool: PdfTool;
  onInspect: (tool: PdfTool) => void;
  featured?: boolean;
  compact?: boolean;
  isFav?: boolean;
  onToggleFav?: (toolId: string) => void;
}

function ToolCard({ tool, onInspect, featured = false, compact = false, isFav = false, onToggleFav }: ToolCardProps) {
  const isAvailable = tool.status === 'available';

  const cardInner = (
    <>
      <div className="flex w-full items-start justify-between gap-2">
        <span
          className={`inline-flex shrink-0 items-center justify-center rounded-md border transition-colors ${
            isAvailable || featured
              ? 'h-9 w-9 border-accent-200 bg-accent-50 text-accent-700'
              : 'h-8 w-8 border-slate-200 bg-slate-50 text-navy-900 group-hover:border-accent-200 group-hover:bg-accent-50 group-hover:text-accent-700'
          }`}
        >
          <ToolIcon name={tool.icon} className={isAvailable || featured ? 'h-4.5 w-4.5' : 'h-4 w-4'} />
        </span>

        <div className={`flex shrink-0 items-center gap-1.5 ${onToggleFav ? 'pr-8' : ''}`}>
          {isAvailable ? (
            <span className="inline-flex shrink-0 items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" aria-hidden="true" />
              Available
            </span>
          ) : (
            <span className="inline-flex shrink-0 items-center rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600">
              Planned · {tool.targetPhase}
            </span>
          )}
        </div>
      </div>

      <h3 className={`mt-3 font-semibold text-navy-950 ${compact ? 'text-sm' : 'text-[15px]'}`}>
        {tool.name}
      </h3>
      <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-600">
        {tool.shortDescription}
      </p>

      {!compact && (
        <div className="mt-auto flex w-full items-center justify-between gap-2 pt-3.5 text-[11px]">
          <span className="font-medium text-slate-500">
            {CATEGORY_MAP[tool.category].shortName}
          </span>
          <span className="font-semibold text-accent-700 group-hover:underline">
            {isAvailable ? 'Open tool →' : 'View spec'}
          </span>
        </div>
      )}
    </>
  );

  const sharedClass = `group flex h-full w-full flex-col rounded-lg border bg-white text-left transition-colors ${
    isAvailable
      ? 'border-slate-200 hover:border-accent-500 hover:bg-accent-50/30'
      : 'border-slate-200 hover:border-accent-200 hover:bg-accent-50/25'
  } ${compact ? 'p-4' : 'p-4.5'}`;

  const favButton = onToggleFav ? (
    <button
      type="button"
      aria-label={isFav ? `Remove ${tool.name} from favorites` : `Save ${tool.name} to favorites`}
      aria-pressed={isFav}
      onClick={() => onToggleFav(tool.id)}
      className={`absolute top-4 right-4 z-10 inline-flex h-6.5 w-6.5 items-center justify-center rounded border transition-colors ${
        isFav
          ? 'border-amber-300 bg-amber-50 text-amber-500 hover:bg-amber-100'
          : 'border-slate-200 bg-white text-slate-400 hover:border-amber-300 hover:text-amber-500'
      }`}
    >
      <Star className={`h-3.5 w-3.5 ${isFav ? 'fill-amber-400' : ''}`} aria-hidden="true" />
    </button>
  ) : null;

  if (isAvailable) {
    return (
      <div className="relative h-full">
        <a href={tool.plannedRoute} className={sharedClass}>
          {cardInner}
        </a>
        {favButton}
      </div>
    );
  }

  return (
    <div className="relative h-full">
      <button type="button" onClick={() => onInspect(tool)} className={sharedClass}>
        {cardInner}
      </button>
      {favButton}
    </div>
  );
}
