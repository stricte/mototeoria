import { ChevronLeft, ChevronRight, ListFilter } from "lucide-react";

interface BottomNavProps {
  currentPosition: number; // 1-based
  totalInFilter: number;
  questionId: string;
  hasPrev: boolean;
  hasNext: boolean;
  onPrev: () => void;
  onNext: () => void;
  onOpenJump: () => void;
}

export function BottomNav({
  currentPosition,
  totalInFilter,
  questionId,
  hasPrev,
  hasNext,
  onPrev,
  onNext,
  onOpenJump,
}: BottomNavProps) {
  return (
    <footer className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-800/90 bg-slate-950/95 backdrop-blur pb-[env(safe-area-inset-bottom)]">
      <div className="mx-auto flex max-w-2xl items-center justify-between gap-2 px-3 py-2">
        <button
          type="button"
          disabled={!hasPrev}
          onClick={onPrev}
          className="inline-flex min-h-[46px] items-center gap-1 rounded-xl border border-slate-800 bg-slate-900 px-3.5 text-sm font-medium text-slate-200 transition active:scale-95 disabled:opacity-40 disabled:active:scale-100"
        >
          <ChevronLeft className="h-4 w-4" />
          <span>Poprzednie</span>
        </button>

        <button
          type="button"
          onClick={onOpenJump}
          className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800/90 px-3 text-xs font-semibold text-slate-100 transition active:scale-95 hover:bg-slate-800 sm:text-sm"
          title="Skocz do numeru lub pozycji"
        >
          <ListFilter className="h-4 w-4 text-amber-400 shrink-0" />
          <span className="truncate">
            {currentPosition} / {totalInFilter} · #{questionId}
          </span>
        </button>

        <button
          type="button"
          disabled={!hasNext}
          onClick={onNext}
          className="inline-flex min-h-[46px] items-center gap-1 rounded-xl bg-amber-500 px-3.5 text-sm font-semibold text-slate-950 transition active:scale-95 hover:bg-amber-400 disabled:opacity-40 disabled:active:scale-100"
        >
          <span>Następne</span>
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </footer>
  );
}
