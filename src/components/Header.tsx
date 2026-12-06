import { BarChart3, GraduationCap, History, Search, X } from "lucide-react";
import { useEffect, useRef } from "react";
import { FILTER_LABELS } from "../lib/catalog";
import type { SuggestedTopic } from "../lib/search";
import type { CatalogStats, FilterMode } from "../types";

interface HeaderProps {
  activeFilter: FilterMode;
  stats: CatalogStats;
  onSelectFilter: (filter: FilterMode) => void;
  onOpenExam: () => void;
  onOpenStats: () => void;
  recentResumeQuestionId: string | null;
  onJumpToRecent: () => void;
  searchQuery: string;
  onSearchQueryChange: (query: string) => void;
  isSearchOpen: boolean;
  onSearchOpenChange: (open: boolean) => void;
  searchMatchCount: number;
  suggestedTopics: SuggestedTopic[];
}

const FILTER_ORDER: FilterMode[] = [
  "all",
  "unanswered",
  "podstawowy",
  "specjalistyczny",
  "review",
  "explanation",
];

function getFilterCount(filter: FilterMode, stats: CatalogStats): number {
  switch (filter) {
    case "all":
      return stats.total;
    case "unanswered":
      return Math.max(0, stats.total - stats.answered);
    case "podstawowy":
      return stats.basicTotal;
    case "specjalistyczny":
      return stats.specialistTotal;
    case "review":
      return stats.reviewCount;
    case "explanation":
      return stats.explanationCount;
  }
}

export function Header({
  activeFilter,
  stats,
  onSelectFilter,
  onOpenExam,
  onOpenStats,
  recentResumeQuestionId,
  onJumpToRecent,
  searchQuery,
  onSearchQueryChange,
  isSearchOpen,
  onSearchOpenChange,
  searchMatchCount,
  suggestedTopics,
}: HeaderProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  const hasActiveSearch = searchQuery.trim().length > 0;
  const showSearchPanel = isSearchOpen || hasActiveSearch;

  useEffect(() => {
    if (isSearchOpen) {
      inputRef.current?.focus();
    }
  }, [isSearchOpen]);

  const handleToggleSearch = () => {
    onSearchOpenChange(!isSearchOpen);
  };

  const handleClearSearch = () => {
    onSearchQueryChange("");
    inputRef.current?.focus();
  };

  const handleCloseSearch = () => {
    onSearchQueryChange("");
    onSearchOpenChange(false);
  };

  return (
    <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-slate-950/95 backdrop-blur pt-[env(safe-area-inset-top)]">
      <div className="mx-auto max-w-2xl px-3 pt-2.5 pb-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-500/15 text-sm font-extrabold text-amber-400 ring-1 ring-amber-500/30">
              A
            </span>
            <div className="min-w-0">
              <h1 className="truncate text-sm font-semibold text-slate-100 sm:text-base">
                Prawo jazdy kat. A
              </h1>
              <p className="text-[11px] text-slate-400">
                Rozwiązano {stats.answered} / {stats.total}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {recentResumeQuestionId && (
              <button
                type="button"
                onClick={onJumpToRecent}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-sky-500/15 px-2.5 py-1.5 text-xs font-medium text-sky-300 ring-1 ring-sky-500/30 transition active:scale-95 hover:bg-sky-500/25"
                title="Wróć do ostatnio rozwiązanego pytania"
              >
                <History className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden xs:inline">Ostatnie</span>
                <span>#{recentResumeQuestionId}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onOpenExam}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-amber-500/15 px-2.5 py-1.5 text-xs font-semibold text-amber-300 ring-1 ring-amber-500/35 transition active:scale-95 hover:bg-amber-500/25"
              aria-label="Otwórz tryb egzaminu państwowego"
            >
              <GraduationCap className="h-4 w-4 text-amber-400" />
              <span>Egzamin</span>
            </button>

            <button
              type="button"
              onClick={handleToggleSearch}
              aria-expanded={showSearchPanel}
              aria-label="Szukaj pytań po słowach kluczowych"
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium ring-1 transition active:scale-95 ${
                hasActiveSearch
                  ? "bg-amber-500/20 text-amber-300 ring-amber-500/40 hover:bg-amber-500/30"
                  : isSearchOpen
                    ? "bg-slate-700 text-slate-100 ring-slate-600"
                    : "bg-slate-800/90 text-slate-200 ring-slate-700 hover:bg-slate-700"
              }`}
            >
              <Search className="h-4 w-4 text-amber-400" />
              <span className="hidden sm:inline">Szukaj</span>
              {hasActiveSearch && (
                <span className="rounded-full bg-amber-500/30 px-1.5 py-0.2 text-[10px] font-semibold text-amber-200">
                  {searchMatchCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={onOpenStats}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-slate-800/90 px-2.5 py-1.5 text-xs font-medium text-slate-200 ring-1 ring-slate-700 transition active:scale-95 hover:bg-slate-700"
              aria-label="Statystyki i kopia zapasowa"
            >
              <BarChart3 className="h-4 w-4 text-amber-400" />
              <span className="hidden sm:inline">Postęp</span>
            </button>
          </div>
        </div>

        <nav
          aria-label="Filtry pytań"
          className="no-scrollbar mt-2.5 flex gap-1.5 overflow-x-auto pb-0.5"
        >
          {FILTER_ORDER.map((filter) => {
            const active = activeFilter === filter;
            const count = getFilterCount(filter, stats);
            const accentClass =
              filter === "review" && count > 0 && !active
                ? "text-rose-300 border-rose-500/30 bg-rose-950/30"
                : filter === "explanation" && count > 0 && !active
                  ? "text-amber-300 border-amber-500/30 bg-amber-950/30"
                  : "";

            return (
              <button
                key={filter}
                type="button"
                onClick={() => onSelectFilter(filter)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition active:scale-95 ${
                  active
                    ? "border-amber-400 bg-amber-500 text-slate-950 shadow-sm"
                    : `border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800 ${accentClass}`
                }`}
              >
                <span>{FILTER_LABELS[filter]}</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                    active
                      ? "bg-slate-950/20 text-slate-950"
                      : "bg-slate-800 text-slate-300"
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </nav>

        {showSearchPanel && (
          <div className="mt-2.5 space-y-2 border-t border-slate-800/80 pt-2.5">
            <div className="relative flex items-center gap-1.5">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  ref={inputRef}
                  type="search"
                  maxLength={120}
                  value={searchQuery}
                  onChange={(e) => onSearchQueryChange(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      handleCloseSearch();
                    }
                  }}
                  placeholder="Szukaj np. policjant, tramwaj, rondo, B-20..."
                  aria-label="Wyszukaj pytania po słowach kluczowych"
                  className="min-h-[40px] w-full rounded-xl border border-slate-700 bg-slate-900 py-1.5 pr-9 pl-9 text-sm text-slate-100 placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                />
                {hasActiveSearch && (
                  <button
                    type="button"
                    onClick={handleClearSearch}
                    aria-label="Wyczyść wyszukiwanie"
                    className="absolute top-1/2 right-2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-slate-400 hover:bg-slate-800 hover:text-slate-200"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {isSearchOpen && !hasActiveSearch && (
                <button
                  type="button"
                  onClick={() => onSearchOpenChange(false)}
                  className="min-h-[40px] shrink-0 rounded-xl border border-slate-800 bg-slate-900 px-3 text-xs font-medium text-slate-400 hover:bg-slate-800 hover:text-slate-200"
                >
                  Zamknij
                </button>
              )}
            </div>

            {hasActiveSearch && (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-500/25 bg-amber-500/10 px-2.5 py-1.5 text-xs text-amber-200">
                <span className="truncate">
                  Wyniki dla „<strong>{searchQuery.trim()}</strong>”:{" "}
                  <strong>{searchMatchCount}</strong>{" "}
                  {searchMatchCount === 1
                    ? "pytanie"
                    : searchMatchCount >= 2 && searchMatchCount <= 4
                      ? "pytania"
                      : "pytań"}
                </span>
                <button
                  type="button"
                  onClick={handleCloseSearch}
                  className="shrink-0 rounded-md bg-slate-900/80 px-2 py-0.5 text-[11px] font-medium text-amber-200 ring-1 ring-amber-500/30 hover:bg-slate-900"
                >
                  Wyczyść filtr
                </button>
              </div>
            )}

            {suggestedTopics.length > 0 && (
              <div
                aria-label="Popularne tematy"
                className="no-scrollbar flex gap-1.5 overflow-x-auto pb-0.5"
              >
                {suggestedTopics.map((topic) => {
                  const isTopicActive =
                    searchQuery.trim().toLowerCase() === topic.query.toLowerCase();
                  return (
                    <button
                      key={topic.query}
                      type="button"
                      onClick={() => onSearchQueryChange(isTopicActive ? "" : topic.query)}
                      className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition active:scale-95 ${
                        isTopicActive
                          ? "border-amber-400 bg-amber-500/25 text-amber-200"
                          : "border-slate-800 bg-slate-900/80 text-slate-300 hover:border-slate-700 hover:bg-slate-800"
                      }`}
                    >
                      <span>{topic.label}</span>
                      <span className="text-[10px] text-slate-400">{topic.count}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </header>
  );
}
