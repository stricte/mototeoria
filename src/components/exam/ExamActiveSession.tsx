import {
  AlertTriangle,
  ArrowRight,
  Clock,
  Flag,
  Lock,
  Play,
} from "lucide-react";
import { useState } from "react";
import {
  type ExamSessionState,
  formatExamClockMmSs,
  formatExamSeconds,
  getExamSectionProgress,
} from "../../../shared/exam-core";
import { ExamMediaStage } from "./ExamMediaStage";

interface ExamActiveSessionProps {
  session: ExamSessionState;
  onStartEarly: () => void;
  onVideoEnded: () => void;
  onBufferingChange: (isBuffering: boolean) => void;
  onSelectChoice: (choiceKey: string) => void;
  onConfirmNext: () => void;
  onFinishEarly: () => void;
}

export function ExamActiveSession({
  session,
  onStartEarly,
  onVideoEnded,
  onBufferingChange,
  onSelectChoice,
  onConfirmNext,
  onFinishEarly,
}: ExamActiveSessionProps) {
  const [confirmExitOpen, setConfirmExitOpen] = useState(false);

  const question = session.questions[session.currentIndex];
  const { section, positionInSection, totalInSection } = getExamSectionProgress(
    session.questions,
    session.currentIndex
  );

  const isLastQuestion = session.currentIndex >= session.questions.length - 1;
  const globalSec = Math.ceil(session.globalRemainingMs / 1000);
  const phaseSec = formatExamSeconds(session.phaseRemainingMs);
  const phaseProgressPct =
    session.phaseTotalMs > 0
      ? Math.max(0, Math.min(100, (session.phaseRemainingMs / session.phaseTotalMs) * 100))
      : 0;

  const isUrgentPhase = session.phase === "answering" && phaseSec <= 5;
  const isUrgentGlobal = globalSec <= 60;
  const isLowGlobal = globalSec <= 5 * 60;

  const choices = Object.entries(question.choices);
  const choicesDisabled = session.phase === "reading";
  const canClickNext =
    session.phase === "answering" ||
    (session.phase === "playing" && session.selectedChoice !== null);

  const remainingUnansweredCount =
    session.questions.length - session.currentIndex - (session.selectedChoice ? 1 : 0);

  return (
    <div className="min-h-dvh bg-slate-950 text-slate-100">
      {/* Focused WORD exam top bar */}
      <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-slate-950/95 backdrop-blur pt-[env(safe-area-inset-top)]">
        <div className="mx-auto max-w-2xl space-y-2 px-3 py-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
              <span
                className={`rounded-md px-2 py-0.5 text-xs font-semibold ${
                  section === "podstawowy"
                    ? "bg-indigo-500/15 text-indigo-300 ring-1 ring-indigo-500/30"
                    : "bg-purple-500/15 text-purple-300 ring-1 ring-purple-500/30"
                }`}
              >
                {section === "podstawowy" ? "Podstawowe" : "Specjalistyczne"} {positionInSection}/
                {totalInSection}
              </span>
              <span className="rounded-md bg-slate-800 px-2 py-0.5 text-xs font-semibold text-amber-300">
                {question.points} pkt
              </span>
              <span className="hidden rounded-md bg-slate-900 px-2 py-0.5 text-xs text-slate-400 sm:inline">
                Pytanie {session.currentIndex + 1} / {session.questions.length}
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <div
                aria-label="Pozostały czas egzaminu"
                className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono text-xs font-bold ${
                  session.isBuffering
                    ? "border-slate-700 bg-slate-900 text-slate-400"
                    : isUrgentGlobal
                      ? "border-rose-500/60 bg-rose-950/60 text-rose-300"
                      : isLowGlobal
                        ? "border-amber-500/50 bg-amber-950/40 text-amber-300"
                        : "border-slate-700 bg-slate-900 text-slate-100"
                }`}
              >
                <Clock className="h-3.5 w-3.5" />
                <span>{formatExamClockMmSs(session.globalRemainingMs)}</span>
              </div>

              <button
                type="button"
                onClick={() => setConfirmExitOpen(true)}
                className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-300 transition hover:border-rose-500/50 hover:text-rose-200"
              >
                <Flag className="h-3.5 w-3.5" />
                <span>Zakończ</span>
              </button>
            </div>
          </div>

          {/* Per-question phase progress bar */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-medium text-slate-300">
                {session.isBuffering
                  ? "Buforowanie materiału — zegar wstrzymany"
                  : session.phase === "reading"
                    ? "Czas na zapoznanie się z pytaniem"
                    : session.phase === "playing"
                      ? "Odtwarzanie filmu (czas na odpowiedź ruszy po zakończeniu)"
                      : "Czas na udzielenie odpowiedzi"}
              </span>
              <span
                className={`font-mono font-bold ${
                  session.isBuffering
                    ? "text-slate-400"
                    : session.phase === "reading"
                      ? "text-sky-300"
                      : session.phase === "playing"
                        ? "text-rose-300"
                        : isUrgentPhase
                          ? "text-rose-400"
                          : "text-amber-300"
                }`}
              >
                {session.isBuffering
                  ? "PAUZA"
                  : session.phase === "playing"
                    ? "FILM"
                    : `${phaseSec} s`}
              </span>
            </div>

            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
              {session.phase === "playing" ? (
                <div
                  className={`h-full w-full ${
                    session.isBuffering
                      ? "animate-pulse bg-slate-600"
                      : "bg-gradient-to-r from-rose-500/80 via-amber-400/80 to-rose-500/80"
                  }`}
                />
              ) : (
                <div
                  className={`h-full transition-[width] duration-150 ease-linear ${
                    session.phase === "reading"
                      ? "bg-sky-400"
                      : isUrgentPhase
                        ? "bg-rose-500"
                        : "bg-amber-400"
                  }`}
                  style={{ width: `${phaseProgressPct}%` }}
                />
              )}
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-2xl space-y-3 px-3 pt-3 pb-28">
        <ExamMediaStage
          question={question}
          phase={session.phase}
          phaseRemainingSec={phaseSec}
          isBuffering={session.isBuffering}
          onStartEarly={onStartEarly}
          onVideoEnded={onVideoEnded}
          onBufferingChange={onBufferingChange}
        />

        <section className="space-y-3.5 rounded-2xl border border-slate-800/90 bg-slate-900/75 p-3.5 shadow-sm sm:p-4">
          <h2 className="text-base leading-snug font-medium text-slate-50 sm:text-lg">
            {question.text}
          </h2>

          <div
            className={
              choices.length === 2 ? "grid grid-cols-2 gap-2.5" : "flex flex-col gap-2"
            }
          >
            {choices.map(([key, label]) => {
              const isSelected = session.selectedChoice === key;
              return (
                <button
                  key={key}
                  type="button"
                  disabled={choicesDisabled}
                  onClick={() => onSelectChoice(key)}
                  aria-pressed={isSelected}
                  className={`flex min-h-[56px] w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45 disabled:active:scale-100 ${
                    isSelected
                      ? "border-sky-400 bg-sky-500/20 text-sky-100 ring-2 ring-sky-400/40"
                      : "border-slate-700 bg-slate-800/90 text-slate-100 hover:border-slate-500 hover:bg-slate-800"
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <span
                      className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold ${
                        isSelected
                          ? "bg-sky-400 text-slate-950"
                          : "bg-slate-950/60 text-slate-200"
                      }`}
                    >
                      {key}
                    </span>
                    <span className="text-sm leading-snug font-medium sm:text-base">{label}</span>
                  </span>
                </button>
              );
            })}
          </div>

          {choicesDisabled ? (
            <p className="flex items-center gap-1.5 text-xs text-slate-400">
              <Lock className="h-3.5 w-3.5 shrink-0 text-slate-500" />
              <span>
                Odpowiedzi odblokują się po kliknięciu <strong>START</strong> lub upływie czasu na
                zapoznanie.
              </span>
            </p>
          ) : (
            <p className="text-xs text-slate-400">
              {session.selectedChoice
                ? `Wybrano odpowiedź ${session.selectedChoice}. Możesz ją jeszcze zmienić przed przejściem dalej.`
                : "Wybierz jedną odpowiedź i zatwierdź przyciskiem poniżej."}
            </p>
          )}
        </section>
      </main>

      {/* Fixed bottom WORD control bar (strictly forward-only, no Prev) */}
      <footer className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-800/90 bg-slate-950/95 backdrop-blur pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto flex max-w-2xl flex-col gap-1 px-3 py-2.5">
          {session.phase === "reading" ? (
            <button
              type="button"
              onClick={onStartEarly}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 text-sm font-bold text-slate-950 transition active:scale-[0.98] hover:bg-amber-400"
            >
              <Play className="h-4 w-4 fill-current" />
              <span>START · Pokaż materiał teraz ({phaseSec} s)</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={!canClickNext}
              onClick={onConfirmNext}
              className={`flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45 ${
                session.selectedChoice
                  ? "bg-amber-500 text-slate-950 hover:bg-amber-400"
                  : "border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700"
              }`}
            >
              <span>
                {isLastQuestion
                  ? "Zakończ egzamin i sprawdź wynik"
                  : session.selectedChoice
                    ? "Następne pytanie"
                    : "Pomiń pytanie (bez odpowiedzi)"}
              </span>
              <ArrowRight className="h-4 w-4" />
            </button>
          )}
          <p className="text-center text-[11px] text-slate-500">
            Pytanie {session.currentIndex + 1} z {session.questions.length} · Brak możliwości
            powrotu do poprzednich pytań
          </p>
        </div>
      </footer>

      {confirmExitOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Potwierdź zakończenie egzaminu"
        >
          <div className="w-full max-w-sm space-y-4 rounded-2xl border border-slate-800 bg-slate-950 p-5 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-500/15 text-rose-400">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-bold text-slate-100">Zakończyć egzamin teraz?</h3>
                <p className="text-xs leading-relaxed text-slate-400">
                  {remainingUnansweredCount > 0
                    ? `Pozostało ${remainingUnansweredCount} nieodpowiedzianych pytań (otrzymają 0 pkt). Wynik zostanie obliczony i zapisany w historii.`
                    : "Wszystkie pytania zostały rozwiązane. Wynik zostanie obliczony i zapisany w historii."}
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row-reverse">
              <button
                type="button"
                onClick={() => {
                  setConfirmExitOpen(false);
                  onFinishEarly();
                }}
                className="min-h-[44px] flex-1 rounded-xl bg-rose-500 px-4 py-2 text-xs font-bold text-white transition hover:bg-rose-400"
              >
                Zakończ i sprawdź wynik
              </button>
              <button
                type="button"
                onClick={() => setConfirmExitOpen(false)}
                className="min-h-[44px] flex-1 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-semibold text-slate-200 transition hover:bg-slate-800"
              >
                Wróć do egzaminu
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
