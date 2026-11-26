import { ArrowRight, History, Search, X } from "lucide-react";
import { useMemo, useState } from "react";
import { FILTER_LABELS, formatTimestampPl } from "../lib/catalog";
import type { FilterMode, Question, QuestionProgress } from "../types";

interface JumpSheetProps {
  isOpen: boolean;
  onClose: () => void;
  activeFilter: FilterMode;
  filteredQuestions: Question[];
  allQuestions: Question[];
  currentQuestionId: string;
  progressMap: Map<string, QuestionProgress>;
  recentProgress: QuestionProgress | null;
  onJumpToFilteredIndex: (index: number) => void;
  onJumpToQuestionId: (questionId: string) => void;
}

function getStatusDotClass(progress: QuestionProgress | undefined): string {
  if (!progress) return "bg-slate-600";
  if (progress.needsExplanation) return "bg-amber-400";
  if (progress.needsReview) return "bg-rose-500";
  if (progress.isCorrect === true) return "bg-emerald-400";
  if (progress.isCorrect === false) return "bg-rose-500";
  return "bg-slate-600";
}

export function JumpSheet({
  isOpen,
  onClose,
  activeFilter,
  filteredQuestions,
  allQuestions,
  currentQuestionId,
  progressMap,
  recentProgress,
  onJumpToFilteredIndex,
  onJumpToQuestionId,
}: JumpSheetProps) {
  const [positionInput, setPositionInput] = useState("");
  const [officialIdInput, setOfficialIdInput] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [visibleLimit, setVisibleLimit] = useState(80);

  const allIdSet = useMemo(() => new Set(allQuestions.map((q) => q.id)), [allQuestions]);

  const listItems = useMemo(() => {
    const query = searchInput.trim().toLowerCase();
    if (!query) return filteredQuestions;
    return filteredQuestions.filter(
      (q) => q.id.toLowerCase().includes(query) || q.text.toLowerCase().includes(query)
    );
  }, [filteredQuestions, searchInput]);

  if (!isOpen) return null;

  const handlePositionSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const num = Number.parseInt(positionInput.trim(), 10);
    if (Number.isNaN(num) || num < 1 || num > filteredQuestions.length) {
      setErrorMsg(`Podaj pozycję od 1 do ${filteredQuestions.length}.`);
      return;
    }
    onJumpToFilteredIndex(num - 1);
    onClose();
  };

  const handleOfficialIdSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const cleaned = officialIdInput.trim().replace(/^#/, "");
    if (!cleaned || !allIdSet.has(cleaned)) {
      setErrorMsg(`Nie znaleziono pytania o numerze urzędowym #${cleaned || "?"}.`);
      return;
    }
    onJumpToQuestionId(cleaned);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Nawigacja po liście pytań"
    >
      <div className="flex max-h-[88vh] w-full max-w-xl flex-col rounded-t-3xl border border-slate-800 bg-slate-950 shadow-2xl sm:rounded-3xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
          <div>
            <h2 className="text-base font-semibold text-slate-100">Skocz do pytania</h2>
            <p className="text-xs text-slate-400">
              Widok: {FILTER_LABELS[activeFilter]} ({filteredQuestions.length})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-slate-900 text-slate-300 ring-1 ring-slate-800"
            aria-label="Zamknij"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-3 overflow-y-auto p-4">
          {recentProgress && recentProgress.answeredAt && (
            <button
              type="button"
              onClick={() => {
                onJumpToQuestionId(recentProgress.questionId);
                onClose();
              }}
              className="flex w-full items-center justify-between gap-2 rounded-xl border border-sky-500/30 bg-sky-500/10 px-3 py-2.5 text-left text-xs text-sky-200 transition active:scale-[0.99] hover:bg-sky-500/20"
            >
              <span className="flex items-center gap-2 min-w-0">
                <History className="h-4 w-4 shrink-0 text-sky-400" />
                <span className="truncate">
                  Ostatnio rozwiązane: <strong>#{recentProgress.questionId}</strong> ·{" "}
                  {formatTimestampPl(recentProgress.answeredAt)}
                </span>
              </span>
              <ArrowRight className="h-4 w-4 shrink-0 text-sky-400" />
            </button>
          )}

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <form onSubmit={handlePositionSubmit} className="flex gap-1.5">
              <input
                type="number"
                inputMode="numeric"
                min={1}
                max={Math.max(1, filteredQuestions.length)}
                value={positionInput}
                onChange={(e) => setPositionInput(e.target.value)}
                placeholder={`Pozycja (1–${filteredQuestions.length})`}
                className="min-h-[42px] w-full rounded-xl border border-slate-700 bg-slate-900 px-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
              />
              <button
                type="submit"
                className="min-h-[42px] shrink-0 rounded-xl bg-slate-800 px-3 text-xs font-semibold text-slate-100 ring-1 ring-slate-700 hover:bg-slate-700"
              >
                Idź
              </button>
            </form>

            <form onSubmit={handleOfficialIdSubmit} className="flex gap-1.5">
              <input
                type="text"
                inputMode="numeric"
                value={officialIdInput}
                onChange={(e) => setOfficialIdInput(e.target.value)}
                placeholder="Nr urzędowy (np. 6471)"
                className="min-h-[42px] w-full rounded-xl border border-slate-700 bg-slate-900 px-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
              />
              <button
                type="submit"
                className="min-h-[42px] shrink-0 rounded-xl bg-amber-500 px-3 text-xs font-semibold text-slate-950 hover:bg-amber-400"
              >
                Otwórz
              </button>
            </form>
          </div>

          {errorMsg && (
            <p className="rounded-lg bg-rose-950/60 px-3 py-2 text-xs text-rose-200 ring-1 ring-rose-500/30">
              {errorMsg}
            </p>
          )}

          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => {
                setSearchInput(e.target.value);
                setVisibleLimit(80);
              }}
              placeholder="Szukaj po treści lub numerze na liście..."
              className="min-h-[42px] w-full rounded-xl border border-slate-800 bg-slate-900 pr-3 pl-9 text-sm text-slate-100 placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            {listItems.slice(0, visibleLimit).map((q) => {
              const idxInFilter = filteredQuestions.findIndex((item) => item.id === q.id);
              const prog = progressMap.get(q.id);
              const isCurrent = q.id === currentQuestionId;

              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => {
                    onJumpToFilteredIndex(idxInFilter);
                    onClose();
                  }}
                  className={`flex w-full items-start gap-2.5 rounded-xl border px-3 py-2.5 text-left transition ${
                    isCurrent
                      ? "border-amber-400/70 bg-amber-500/10"
                      : "border-slate-800/80 bg-slate-900/60 hover:bg-slate-900"
                  }`}
                >
                  <span
                    className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${getStatusDotClass(prog)}`}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                      <span>
                        Poz. {idxInFilter + 1} · #{q.id}
                      </span>
                      <span>
                        {q.section === "podstawowy" ? "Podst." : "Spec."} · {q.points} pkt
                      </span>
                    </div>
                    <p className="mt-0.5 line-clamp-2 text-xs text-slate-200">{q.text}</p>
                  </div>
                </button>
              );
            })}

            {listItems.length === 0 && (
              <p className="py-6 text-center text-xs text-slate-400">
                Brak pytań pasujących do wyszukiwania.
              </p>
            )}

            {listItems.length > visibleLimit && (
              <button
                type="button"
                onClick={() => setVisibleLimit((v) => v + 100)}
                className="w-full rounded-xl border border-slate-800 bg-slate-900 py-2.5 text-xs font-medium text-slate-300 hover:bg-slate-800"
              >
                Pokaż więcej ({listItems.length - visibleLimit} pozostało)
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
