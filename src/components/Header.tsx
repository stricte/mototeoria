import { BarChart3, History } from "lucide-react";
import { FILTER_LABELS } from "../lib/catalog";
import type { CatalogStats, FilterMode } from "../types";

interface HeaderProps {
  activeFilter: FilterMode;
  stats: CatalogStats;
  onSelectFilter: (filter: FilterMode) => void;
  onOpenStats: () => void;
  recentResumeQuestionId: string | null;
  onJumpToRecent: () => void;
}

const FILTER_ORDER: FilterMode[] = [
  "all",
  "podstawowy",
  "specjalistyczny",
  "review",
  "explanation",
];

function getFilterCount(filter: FilterMode, stats: CatalogStats): number {
  switch (filter) {
    case "all":
      return stats.total;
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
  onOpenStats,
  recentResumeQuestionId,
  onJumpToRecent,
}: HeaderProps) {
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
              onClick={onOpenStats}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-slate-800/90 px-2.5 py-1.5 text-xs font-medium text-slate-200 ring-1 ring-slate-700 transition active:scale-95 hover:bg-slate-700"
              aria-label="Statystyki i kopia zapasowa"
            >
              <BarChart3 className="h-4 w-4 text-amber-400" />
              <span>Postęp</span>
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
      </div>
    </header>
  );
}
