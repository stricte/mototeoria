import {
  BookmarkCheck,
  BookmarkPlus,
  CheckCircle2,
  Clock,
  HelpCircle,
  RotateCcw,
  Share2,
  Tag,
  XCircle,
} from "lucide-react";
import { formatTimestampPl } from "../lib/catalog";
import type { Question, QuestionProgress, QuestionSearchMeta } from "../types";

interface QuestionCardProps {
  question: Question;
  progress: QuestionProgress | undefined;
  searchMeta?: QuestionSearchMeta;
  onSelectAnswer: (choiceKey: string) => void;
  onRetryAnswer: () => void;
  onToggleReview: (nextNeedsReview: boolean) => void;
  onToggleExplanation: (nextNeedsExplanation: boolean) => void;
  onShare: () => void;
  onSelectTag?: (tag: string) => void;
}

export function QuestionCard({
  question,
  progress,
  searchMeta,
  onSelectAnswer,
  onRetryAnswer,
  onToggleReview,
  onToggleExplanation,
  onShare,
  onSelectTag,
}: QuestionCardProps) {
  const showFeedback = Boolean(progress && progress.lastAnswer !== null);
  const selectedChoice = showFeedback ? (progress?.lastAnswer ?? null) : null;
  const isCorrect = showFeedback ? Boolean(progress?.isCorrect) : null;
  const needsReview = Boolean(progress?.needsReview);
  const needsExplanation = Boolean(progress?.needsExplanation);

  const sectionLabel =
    question.section === "podstawowy" ? "Podstawowe" : "Specjalistyczne";

  const choices = Object.entries(question.choices);

  return (
    <section className="space-y-3 rounded-2xl border border-slate-800/90 bg-slate-900/70 p-3.5 shadow-sm sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className={`rounded-md px-2 py-0.5 font-medium ${
              question.section === "podstawowy"
                ? "bg-indigo-500/15 text-indigo-300 ring-1 ring-indigo-500/30"
                : "bg-purple-500/15 text-purple-300 ring-1 ring-purple-500/30"
            }`}
          >
            {sectionLabel}
          </span>
          <span className="rounded-md bg-slate-800 px-2 py-0.5 font-medium text-slate-300">
            {question.points} pkt
          </span>
          <span className="rounded-md bg-slate-800/80 px-2 py-0.5 font-mono text-slate-400">
            Nr #{question.id}
          </span>
        </div>

        {progress?.answeredAt && (
          <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
            <Clock className="h-3 w-3" />
            <span>{formatTimestampPl(progress.answeredAt)}</span>
          </span>
        )}
      </div>

      <h2 className="text-base leading-snug font-medium text-slate-50 sm:text-lg">
        {question.text}
      </h2>

      <div
        className={
          choices.length === 2 ? "grid grid-cols-2 gap-2.5" : "flex flex-col gap-2"
        }
      >
        {choices.map(([key, label]) => {
          const isSelected = selectedChoice === key;
          const isRightChoice = question.answer === key;

          let buttonStyle =
            "border-slate-700 bg-slate-800/90 text-slate-100 hover:border-slate-500 hover:bg-slate-800";

          if (showFeedback) {
            if (isRightChoice) {
              buttonStyle =
                "border-emerald-500 bg-emerald-500/20 text-emerald-100 ring-1 ring-emerald-500/40";
            } else if (isSelected && !isRightChoice) {
              buttonStyle =
                "border-rose-500 bg-rose-500/20 text-rose-100 ring-1 ring-rose-500/40";
            } else {
              buttonStyle = "border-slate-800 bg-slate-900/60 text-slate-400 opacity-75";
            }
          }

          return (
            <button
              key={key}
              type="button"
              disabled={showFeedback}
              onClick={() => onSelectAnswer(key)}
              className={`flex min-h-[54px] w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition active:scale-[0.98] disabled:cursor-default disabled:active:scale-100 ${buttonStyle}`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-950/60 text-xs font-bold">
                  {key}
                </span>
                <span className="text-sm font-medium leading-snug sm:text-base">
                  {label}
                </span>
              </span>

              {showFeedback && isRightChoice && (
                <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />
              )}
              {showFeedback && isSelected && !isRightChoice && (
                <XCircle className="h-5 w-5 shrink-0 text-rose-400" />
              )}
            </button>
          );
        })}
      </div>

      {showFeedback && (
        <div
          className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
            isCorrect
              ? "border-emerald-500/30 bg-emerald-950/40 text-emerald-200"
              : "border-rose-500/30 bg-rose-950/40 text-rose-200"
          }`}
        >
          <span className="font-medium">
            {isCorrect
              ? "Poprawna odpowiedź!"
              : `Błędna odpowiedź. Poprawna: ${question.answer} (${question.choices[question.answer] ?? ""})`}
          </span>

          <button
            type="button"
            onClick={onRetryAnswer}
            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-slate-900/80 px-2.5 py-1 text-xs font-medium text-slate-200 ring-1 ring-white/10 transition active:scale-95 hover:bg-slate-800"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Spróbuj ponownie</span>
          </button>
        </div>
      )}

      {showFeedback &&
        searchMeta &&
        (searchMeta.signs.length > 0 || searchMeta.tags.length > 0) && (
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            <Tag className="h-3 w-3 shrink-0 text-slate-500" aria-hidden="true" />
            {searchMeta.signs.slice(0, 5).map((sign) => (
              <button
                key={`sign-${sign}`}
                type="button"
                onClick={() => onSelectTag?.(sign)}
                title={`Filtruj pytania ze znakiem ${sign}`}
                className="rounded-md border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-[11px] font-medium text-sky-300 transition hover:bg-sky-500/20"
              >
                {sign}
              </button>
            ))}
            {searchMeta.tags.slice(0, 6).map((tag) => (
              <button
                key={`tag-${tag}`}
                type="button"
                onClick={() => onSelectTag?.(tag)}
                title={`Filtruj pytania z tematem „${tag}”`}
                className="rounded-md border border-slate-800 bg-slate-900/80 px-2 py-0.5 text-[11px] text-slate-300 transition hover:border-amber-500/40 hover:text-amber-200"
              >
                {tag}
              </button>
            ))}
          </div>
        )}

      <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-800/80">
        <button
          type="button"
          onClick={() => onToggleExplanation(!needsExplanation)}
          className={`inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition active:scale-95 ${
            needsExplanation
              ? "border-amber-400/70 bg-amber-500/20 text-amber-200"
              : "border-slate-700 bg-slate-800/70 text-slate-300 hover:bg-slate-800"
          }`}
        >
          <HelpCircle className="h-4 w-4 shrink-0" />
          <span>{needsExplanation ? "Do wyjaśnienia ✓" : "Do wyjaśnienia"}</span>
        </button>

        <button
          type="button"
          onClick={() => onToggleReview(!needsReview)}
          className={`inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition active:scale-95 ${
            needsReview
              ? "border-rose-400/70 bg-rose-500/20 text-rose-200"
              : "border-slate-700 bg-slate-800/70 text-slate-300 hover:bg-slate-800"
          }`}
        >
          {needsReview ? (
            <>
              <BookmarkCheck className="h-4 w-4 shrink-0" />
              <span>Oznacz jako opanowane</span>
            </>
          ) : (
            <>
              <BookmarkPlus className="h-4 w-4 shrink-0" />
              <span>Dodaj do powtórek</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={onShare}
          className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/70 px-3 py-1.5 text-xs font-medium text-slate-200 transition active:scale-95 hover:bg-slate-800"
          aria-label="Udostępnij lub skopiuj link do pytania"
        >
          <Share2 className="h-4 w-4 shrink-0" />
          <span>Link</span>
        </button>
      </div>
    </section>
  );
}
