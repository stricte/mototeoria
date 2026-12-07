import {
  ArrowLeft,
  BookmarkCheck,
  BookmarkPlus,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  HelpCircle,
  RotateCcw,
  X,
  XCircle,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  computeExamDetailedStats,
  formatExamClockMmSs,
  WORD_EXAM_CONFIG,
} from "../../../shared/exam-core";
import { useWebSwipeTransition } from "../../hooks/useWebSwipeTransition";
import { formatTimestampPl } from "../../lib/catalog";
import type {
  ExamHistoryEntry,
  ExamQuestionAnswer,
  Question,
  QuestionProgress,
} from "../../types";
import { MediaViewer } from "../MediaViewer";

type ReviewFilter = "all" | "incorrect" | "correct";

interface ExamSummaryProps {
  entry: ExamHistoryEntry;
  questionIndex: Map<string, Question>;
  progressMap: Map<string, QuestionProgress>;
  onAddIncorrectToReview: (questionIds: string[]) => Promise<void>;
  onToggleReviewQuestion: (questionId: string, nextNeedsReview: boolean) => Promise<void>;
  onToggleExplanationQuestion: (questionId: string, nextNeedsExplanation: boolean) => Promise<void>;
  onStartNewExam: () => void;
  onBackToIntro: () => void;
  onExitExamMode: () => void;
}

export function ExamSummary({
  entry,
  questionIndex,
  progressMap,
  onAddIncorrectToReview,
  onToggleReviewQuestion,
  onToggleExplanationQuestion,
  onStartNewExam,
  onBackToIntro,
  onExitExamMode,
}: ExamSummaryProps) {
  const [filter, setFilter] = useState<ReviewFilter>("all");
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [addingReview, setAddingReview] = useState(false);
  const modalScrollRef = useRef<HTMLDivElement | null>(null);

  const detailed = useMemo(() => computeExamDetailedStats(entry), [entry]);

  const unreviewedIncorrectIds = useMemo(
    () =>
      detailed.incorrectQuestionIds.filter(
        (qId) => progressMap.get(qId)?.needsReview !== true
      ),
    [detailed.incorrectQuestionIds, progressMap]
  );

  const filteredAnswers = useMemo(() => {
    return entry.answers
      .map((answer, idx) => ({ answer, idx }))
      .filter(({ answer }) => {
        if (filter === "incorrect") return !answer.isCorrect;
        if (filter === "correct") return answer.isCorrect;
        return true;
      });
  }, [entry.answers, filter]);

  const inspectedItem: { answer: ExamQuestionAnswer; idx: number; question: Question | undefined } | null =
    selectedIndex !== null && entry.answers[selectedIndex]
      ? {
          answer: entry.answers[selectedIndex],
          idx: selectedIndex,
          question: questionIndex.get(entry.answers[selectedIndex].questionId),
        }
      : null;

  const currentFilteredPos = useMemo(() => {
    if (selectedIndex === null) return -1;
    return filteredAnswers.findIndex((item) => item.idx === selectedIndex);
  }, [filteredAnswers, selectedIndex]);

  const hasPrevReview = currentFilteredPos > 0;
  const hasNextReview =
    currentFilteredPos >= 0 && currentFilteredPos < filteredAnswers.length - 1;

  const goPrevReview = useCallback(() => {
    if (currentFilteredPos > 0) {
      setSelectedIndex(filteredAnswers[currentFilteredPos - 1].idx);
    }
  }, [currentFilteredPos, filteredAnswers]);

  const goNextReview = useCallback(() => {
    if (currentFilteredPos >= 0 && currentFilteredPos < filteredAnswers.length - 1) {
      setSelectedIndex(filteredAnswers[currentFilteredPos + 1].idx);
    }
  }, [currentFilteredPos, filteredAnswers]);

  const {
    stageRef: reviewStageRef,
    markButtonTransition: markReviewTransition,
    touchHandlers: reviewSwipeHandlers,
  } = useWebSwipeTransition({
    enabled: Boolean(inspectedItem),
    activeKey: inspectedItem ? `${inspectedItem.idx}-${inspectedItem.answer.questionId}` : null,
    hasPrev: hasPrevReview,
    hasNext: hasNextReview,
    onPrev: goPrevReview,
    onNext: goNextReview,
  });

  const handlePrevReview = useCallback(() => {
    if (!hasPrevReview) return;
    markReviewTransition("prev");
    goPrevReview();
  }, [goPrevReview, hasPrevReview, markReviewTransition]);

  const handleNextReview = useCallback(() => {
    if (!hasNextReview) return;
    markReviewTransition("next");
    goNextReview();
  }, [goNextReview, hasNextReview, markReviewTransition]);

  // Scroll modal back to top when switching inspected question
  useEffect(() => {
    if (selectedIndex === null) return;
    if (modalScrollRef.current) {
      modalScrollRef.current.scrollTop = 0;
    }
  }, [selectedIndex]);

  // Keyboard navigation while review modal is open (ArrowLeft / ArrowRight / Escape)
  useEffect(() => {
    if (!inspectedItem) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        handlePrevReview();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        handleNextReview();
      } else if (e.key === "Escape") {
        e.preventDefault();
        setSelectedIndex(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleNextReview, handlePrevReview, inspectedItem]);

  const pointDiff = entry.score - entry.passThreshold;
  const finishReasonLabel =
    entry.finishReason === "time_expired"
      ? "Upłynął limit 25 minut"
      : entry.finishReason === "ended_early"
        ? "Zakończono przed czasem"
        : null;

  const handleBulkAddToReview = async () => {
    if (detailed.incorrectQuestionIds.length === 0) return;
    setAddingReview(true);
    try {
      await onAddIncorrectToReview(detailed.incorrectQuestionIds);
    } finally {
      setAddingReview(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-4 px-3 pt-4 pb-12">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBackToIntro}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-slate-800"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Start / Historia</span>
        </button>

        <button
          type="button"
          onClick={onExitExamMode}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:bg-slate-800"
        >
          <span>Wróć do nauki</span>
        </button>
      </div>

      {/* Verdict banner */}
      <section
        className={`space-y-4 rounded-2xl border p-4 shadow-lg sm:p-5 ${
          entry.passed
            ? "border-emerald-500/40 bg-emerald-950/25"
            : "border-rose-500/40 bg-rose-950/25"
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              {entry.passed ? (
                <CheckCircle2 className="h-6 w-6 text-emerald-400" />
              ) : (
                <XCircle className="h-6 w-6 text-rose-400" />
              )}
              <h2
                className={`text-xl font-extrabold tracking-tight ${
                  entry.passed ? "text-emerald-300" : "text-rose-300"
                }`}
              >
                {entry.passed ? "WYNIK POZYTYWNY" : "WYNIK NEGATYWNY"}
              </h2>
            </div>
            <p className="text-xs text-slate-300">
              {entry.passed
                ? `Egzamin zdany! Zapas powyżej progu: +${pointDiff} pkt.`
                : `Zabrakło ${Math.abs(pointDiff)} pkt do progu zaliczenia (${entry.passThreshold} pkt).`}
            </p>
            {finishReasonLabel && (
              <span className="inline-flex items-center gap-1 rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-200">
                <Clock className="h-3 w-3" />
                {finishReasonLabel}
              </span>
            )}
          </div>

          <div className="rounded-xl border border-white/10 bg-slate-950/70 px-4 py-2.5 text-right">
            <p className="text-[11px] text-slate-400">Wynik</p>
            <p className="text-2xl font-extrabold text-slate-50">
              {entry.score}
              <span className="text-sm font-semibold text-slate-400"> / {entry.maxScore}</span>
            </p>
            <p className="text-[11px] text-slate-400">próg: {entry.passThreshold} pkt</p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          <div className="rounded-xl border border-slate-800/90 bg-slate-950/60 p-3">
            <p className="text-[11px] text-slate-400">Podstawowe</p>
            <p className="mt-0.5 text-base font-bold text-indigo-300">
              {entry.basicScore} / {entry.basicMaxScore} pkt
            </p>
            <p className="text-[11px] text-slate-400">
              Poprawnych: {entry.basicCorrect} / {entry.basicTotal}
            </p>
          </div>

          <div className="rounded-xl border border-slate-800/90 bg-slate-950/60 p-3">
            <p className="text-[11px] text-slate-400">Specjalistyczne</p>
            <p className="mt-0.5 text-base font-bold text-purple-300">
              {entry.specialistScore} / {entry.specialistMaxScore} pkt
            </p>
            <p className="text-[11px] text-slate-400">
              Poprawnych: {entry.specialistCorrect} / {entry.specialistTotal}
            </p>
          </div>

          <div className="col-span-2 rounded-xl border border-slate-800/90 bg-slate-950/60 p-3 sm:col-span-1">
            <p className="text-[11px] text-slate-400">Czas i data</p>
            <p className="mt-0.5 text-base font-bold text-slate-100">
              {formatExamClockMmSs(entry.durationMs)} /{" "}
              {formatExamClockMmSs(WORD_EXAM_CONFIG.totalDurationMs)}
            </p>
            <p className="text-[11px] text-slate-400">{formatTimestampPl(entry.finishedAt)}</p>
          </div>
        </div>

        {/* Weight breakdown */}
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
          {detailed.byWeight.map((w) => (
            <span
              key={w.points}
              className="rounded-lg border border-slate-800 bg-slate-950/70 px-2.5 py-1"
            >
              <strong>{w.points} pkt:</strong> {w.correct}/{w.total} ok
            </span>
          ))}
          {detailed.totalTimedOut > 0 && (
            <span className="rounded-lg border border-amber-500/30 bg-amber-950/40 px-2.5 py-1 text-amber-200">
              Upłynął czas: <strong>{detailed.totalTimedOut}</strong>
            </span>
          )}
        </div>

        {/* Action buttons */}
        <div className="flex flex-wrap gap-2 pt-1">
          {detailed.incorrectQuestionIds.length > 0 && (
            <button
              type="button"
              disabled={addingReview || unreviewedIncorrectIds.length === 0}
              onClick={handleBulkAddToReview}
              className={`inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl border px-4 py-2 text-xs font-bold transition active:scale-95 disabled:opacity-70 ${
                unreviewedIncorrectIds.length === 0
                  ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-200"
                  : "border-rose-400/60 bg-rose-500/20 text-rose-100 hover:bg-rose-500/30"
              }`}
            >
              {unreviewedIncorrectIds.length === 0 ? (
                <>
                  <BookmarkCheck className="h-4 w-4" />
                  <span>Błędne dodane do „Do powtórki”</span>
                </>
              ) : (
                <>
                  <BookmarkPlus className="h-4 w-4" />
                  <span>
                    {entry.finishReason === "ended_early"
                      ? `Dodaj pozostałe pominięte do powtórek (${unreviewedIncorrectIds.length})`
                      : `Dodaj błędne do powtórek (${unreviewedIncorrectIds.length})`}
                  </span>
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={onStartNewExam}
            className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 transition active:scale-95 hover:bg-amber-400"
          >
            <RotateCcw className="h-4 w-4" />
            <span>Nowy egzamin</span>
          </button>
        </div>
      </section>

      {/* Review list of 32 questions */}
      <section className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-100">
            Przegląd pytań ({entry.answers.length})
          </h3>
          <div className="flex gap-1.5">
            {(
              [
                { key: "all", label: `Wszystkie (${entry.answers.length})` },
                {
                  key: "incorrect",
                  label: `Błędne (${detailed.incorrectQuestionIds.length})`,
                },
                { key: "correct", label: `Poprawne (${detailed.totalCorrect})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setFilter(tab.key)}
                className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                  filter === tab.key
                    ? "border-amber-400 bg-amber-500 text-slate-950"
                    : "border-slate-800 bg-slate-950 text-slate-300 hover:bg-slate-800"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          {filteredAnswers.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-400">
              Brak pytań w wybranym filtrze.
            </p>
          ) : (
            filteredAnswers.map(({ answer, idx }) => {
              const q = questionIndex.get(answer.questionId);
              const inReview = progressMap.get(answer.questionId)?.needsReview === true;
              return (
                <button
                  key={`${answer.questionId}-${idx}`}
                  type="button"
                  onClick={() => setSelectedIndex(idx)}
                  className={`flex w-full items-start gap-2.5 rounded-xl border p-2.5 text-left transition hover:bg-slate-800/70 ${
                    answer.isCorrect
                      ? "border-slate-800 bg-slate-950/50"
                      : "border-rose-500/30 bg-rose-950/15"
                  }`}
                >
                  <span
                    className={`mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-xs font-bold ${
                      answer.isCorrect
                        ? "bg-emerald-500/20 text-emerald-300"
                        : "bg-rose-500/20 text-rose-300"
                    }`}
                  >
                    {idx + 1}
                  </span>
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="line-clamp-2 text-xs font-medium text-slate-100">
                      {q?.text ?? `Pytanie #${answer.questionId}`}
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
                      <span>{answer.section === "podstawowy" ? "Podst." : "Spec."}</span>
                      <span>·</span>
                      <span>
                        {answer.earnedPoints}/{answer.points} pkt
                      </span>
                      <span>·</span>
                      <span className={answer.isCorrect ? "text-emerald-400" : "text-rose-300"}>
                        {answer.selectedChoice
                          ? `Twoja: ${answer.selectedChoice}`
                          : answer.timedOut
                            ? "Brak (czas)"
                            : "Brak odpowiedzi"}
                      </span>
                      {!answer.isCorrect && (
                        <>
                          <span>·</span>
                          <span className="text-emerald-300">
                            Poprawna: {answer.correctAnswer}
                          </span>
                        </>
                      )}
                      {inReview && (
                        <span className="rounded bg-rose-500/20 px-1.5 py-0.2 text-[10px] font-semibold text-rose-200">
                          Powtórka
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </section>

      {/* Question detail inspection modal */}
      {inspectedItem && (
        <div
          className="fixed inset-0 z-50 flex items-stretch justify-center bg-slate-950 sm:items-center sm:bg-black/80 sm:p-4 sm:backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Podgląd pytania z egzaminu"
        >
          <div className="flex h-dvh w-full max-w-2xl flex-col bg-slate-950 sm:h-full sm:max-h-[92vh] sm:rounded-3xl sm:border sm:border-slate-800 sm:shadow-2xl">
            <div className="flex shrink-0 items-center justify-between border-b border-slate-800 px-4 py-3 pt-[max(0.75rem,env(safe-area-inset-top))] sm:pt-3">
              <div className="flex items-center gap-2 text-xs">
                <span className="font-bold text-slate-100">
                  Pytanie {inspectedItem.idx + 1} / {entry.answers.length}
                </span>
                <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-slate-300">
                  #{inspectedItem.answer.questionId}
                </span>
                <span className="rounded bg-slate-800 px-2 py-0.5 text-amber-300">
                  {inspectedItem.answer.earnedPoints}/{inspectedItem.answer.points} pkt
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedIndex(null)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-slate-900 text-slate-300 ring-1 ring-slate-800"
                aria-label="Zamknij podgląd"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div
              ref={modalScrollRef}
              className="flex-1 overflow-x-hidden overflow-y-auto overscroll-contain touch-pan-y p-4"
              {...reviewSwipeHandlers}
            >
              <div ref={reviewStageRef} className="space-y-3.5">
                {inspectedItem.question ? (
                  <>
                    <MediaViewer
                      questionId={inspectedItem.question.id}
                      mediaPath={inspectedItem.question.media}
                    />
                    <h4 className="text-base leading-snug font-medium text-slate-50">
                      {inspectedItem.question.text}
                    </h4>

                    <div className="space-y-2">
                      {Object.entries(inspectedItem.question.choices).map(([key, label]) => {
                        const isRight = key === inspectedItem.answer.correctAnswer;
                        const isUserPick = key === inspectedItem.answer.selectedChoice;
                        return (
                          <div
                            key={key}
                            className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-sm ${
                              isRight
                                ? "border-emerald-500 bg-emerald-500/20 text-emerald-100"
                                : isUserPick
                                  ? "border-rose-500 bg-rose-500/20 text-rose-100"
                                  : "border-slate-800 bg-slate-900/60 text-slate-400"
                            }`}
                          >
                            <span className="flex items-center gap-2.5">
                              <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-slate-950/60 text-xs font-bold">
                                {key}
                              </span>
                              <span>{label}</span>
                            </span>
                            {isRight && (
                              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                            )}
                            {isUserPick && !isRight && (
                              <XCircle className="h-4 w-4 shrink-0 text-rose-400" />
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {inspectedItem.answer.selectedChoice === null && (
                      <p className="rounded-xl border border-amber-500/30 bg-amber-950/30 px-3 py-2 text-xs text-amber-200">
                        {inspectedItem.answer.timedOut
                          ? "Nie zaznaczono odpowiedzi przed upływem czasu."
                          : "Brak udzielonej odpowiedzi."}
                      </p>
                    )}

                    {(() => {
                      const qId = inspectedItem.question.id;
                      const prog = progressMap.get(qId);
                      const needsReview = Boolean(prog?.needsReview);
                      const needsExplanation = Boolean(prog?.needsExplanation);
                      return (
                        <div className="flex flex-wrap gap-2 border-t border-slate-800 pt-3">
                          <button
                            type="button"
                            onClick={() => onToggleExplanationQuestion(qId, !needsExplanation)}
                            className={`inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium ${
                              needsExplanation
                                ? "border-amber-400/70 bg-amber-500/20 text-amber-200"
                                : "border-slate-700 bg-slate-800/70 text-slate-300"
                            }`}
                          >
                            <HelpCircle className="h-4 w-4" />
                            <span>{needsExplanation ? "Do wyjaśnienia ✓" : "Do wyjaśnienia"}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => onToggleReviewQuestion(qId, !needsReview)}
                            className={`inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium ${
                              needsReview
                                ? "border-rose-400/70 bg-rose-500/20 text-rose-200"
                                : "border-slate-700 bg-slate-800/70 text-slate-300"
                            }`}
                          >
                            {needsReview ? (
                              <>
                                <BookmarkCheck className="h-4 w-4" />
                                <span>W powtórkach ✓</span>
                              </>
                            ) : (
                              <>
                                <BookmarkPlus className="h-4 w-4" />
                                <span>Dodaj do powtórek</span>
                              </>
                            )}
                          </button>
                        </div>
                      );
                    })()}
                  </>
                ) : (
                  <p className="text-xs text-slate-400">
                    Pytanie #{inspectedItem.answer.questionId} nie istnieje w aktualnej wersji
                    katalogu.
                  </p>
                )}
              </div>
            </div>

            <div className="flex shrink-0 items-center justify-between gap-2 border-t border-slate-800 px-3 py-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))]">
              <button
                type="button"
                disabled={!hasPrevReview}
                onClick={handlePrevReview}
                className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-slate-800 bg-slate-900 px-3.5 text-xs font-semibold text-slate-200 transition active:scale-95 hover:bg-slate-800 disabled:opacity-40 disabled:active:scale-100 sm:text-sm"
              >
                <ChevronLeft className="h-4 w-4" />
                <span>Poprzednie</span>
              </button>

              <span className="truncate text-center text-xs font-medium text-slate-400">
                {filter === "all"
                  ? `${currentFilteredPos + 1} / ${filteredAnswers.length}`
                  : `${filter === "incorrect" ? "Błędne" : "Poprawne"} ${currentFilteredPos + 1} / ${filteredAnswers.length}`}
              </span>

              <button
                type="button"
                disabled={!hasNextReview}
                onClick={handleNextReview}
                className="inline-flex min-h-[44px] items-center gap-1 rounded-xl bg-amber-500 px-3.5 text-xs font-semibold text-slate-950 transition active:scale-95 hover:bg-amber-400 disabled:opacity-40 disabled:active:scale-100 sm:text-sm"
              >
                <span>Następne</span>
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
