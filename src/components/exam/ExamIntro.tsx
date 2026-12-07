import {
  ArrowLeft,
  Award,
  CheckCircle2,
  ChevronRight,
  Clock,
  GraduationCap,
  History,
  Play,
  ShieldAlert,
  Trash2,
  XCircle,
} from "lucide-react";
import { formatExamClockMmSs, WORD_EXAM_CONFIG } from "../../../shared/exam-core";
import { formatTimestampPl } from "../../lib/catalog";
import type { ExamHistoryEntry } from "../../types";

interface ExamIntroProps {
  examHistory: ExamHistoryEntry[];
  onStartExam: () => void;
  onOpenHistoryEntry: (entry: ExamHistoryEntry) => void;
  onDeleteHistoryEntry: (id: string) => void;
  onExitExamMode: () => void;
}

export function ExamIntro({
  examHistory,
  onStartExam,
  onOpenHistoryEntry,
  onDeleteHistoryEntry,
  onExitExamMode,
}: ExamIntroProps) {
  const passedCount = examHistory.filter((e) => e.passed).length;
  const passRate =
    examHistory.length > 0 ? Math.round((passedCount / examHistory.length) * 100) : 0;
  const bestScore =
    examHistory.length > 0 ? Math.max(...examHistory.map((e) => e.score)) : 0;
  const avgScore =
    examHistory.length > 0
      ? Math.round(examHistory.reduce((sum, e) => sum + e.score, 0) / examHistory.length)
      : 0;

  return (
    <div className="mx-auto max-w-2xl space-y-4 px-3 pt-4 pb-10">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onExitExamMode}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 transition active:scale-95 hover:bg-slate-800"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Wróć do nauki</span>
        </button>

        <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-[11px] font-semibold text-amber-300">
          <GraduationCap className="h-3.5 w-3.5" />
          Symulacja WORD · kat. A
        </span>
      </div>

      <section className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/80 p-4 shadow-lg sm:p-5">
        <div className="space-y-1">
          <h2 className="text-lg font-bold text-slate-50 sm:text-xl">
            Państwowy egzamin teoretyczny
          </h2>
          <p className="text-xs leading-relaxed text-slate-400 sm:text-sm">
            Przebieg, losowanie pytań, limity czasu i punktacja są odwzorowane 1:1 według zasad
            egzaminu w WORD. Błędne odpowiedzi (i pytania z przekroczonym czasem) automatycznie
            trafiają do zakładki „Do powtórki” bez zmiany licznika rozwiązanych pytań w trybie
            nauki.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
            <p className="text-[11px] text-slate-400">Pytania</p>
            <p className="mt-0.5 text-base font-bold text-slate-100">
              {WORD_EXAM_CONFIG.totalQuestions}
            </p>
            <p className="text-[11px] text-slate-500">20 podst. + 12 spec.</p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
            <p className="text-[11px] text-slate-400">Próg zaliczenia</p>
            <p className="mt-0.5 text-base font-bold text-emerald-400">
              {WORD_EXAM_CONFIG.passThreshold} / {WORD_EXAM_CONFIG.maxScore}
            </p>
            <p className="text-[11px] text-slate-500">punktów</p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
            <p className="text-[11px] text-slate-400">Czas całkowity</p>
            <p className="mt-0.5 text-base font-bold text-amber-300">25:00</p>
            <p className="text-[11px] text-slate-500">minut</p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
            <p className="text-[11px] text-slate-400">Limity pytań</p>
            <p className="mt-0.5 text-base font-bold text-sky-300">20+15 s / 50 s</p>
            <p className="text-[11px] text-slate-500">podst. / spec.</p>
          </div>
        </div>

        <div className="space-y-2 rounded-xl border border-slate-800/90 bg-slate-950/50 p-3 text-xs text-slate-300">
          <p className="flex items-start gap-2">
            <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
            <span>
              <strong>Część podstawowa (20 pytań TAK/NIE):</strong> 10×3 pkt, 6×2 pkt, 4×1 pkt.
              Masz <strong>20 s</strong> na przeczytanie pytania (lub przycisk START), jednorazowe
              odtworzenie filmu bez pauzy/powtórki oraz <strong>15 s</strong> na odpowiedź.
            </span>
          </p>
          <p className="flex items-start gap-2">
            <Award className="mt-0.5 h-3.5 w-3.5 shrink-0 text-purple-400" />
            <span>
              <strong>Część specjalistyczna (12 pytań A/B/C):</strong> 6×3 pkt, 4×2 pkt, 2×1 pkt.
              Łącznie <strong>50 s</strong> na zapoznanie i odpowiedź.
            </span>
          </p>
          <p className="flex items-start gap-2">
            <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
            <span>
              <strong>Brak cofania i podpowiedzi:</strong> po przejściu do kolejnego pytania lub
              upływie czasu nie można wrócić. Podczas buforowania wideo z sieci zegar jest
              automatycznie wstrzymywany.
            </span>
          </p>
        </div>

        <button
          type="button"
          onClick={onStartExam}
          className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-5 py-3 text-base font-bold text-slate-950 shadow-lg transition active:scale-[0.98] hover:bg-amber-400"
        >
          <Play className="h-5 w-5 fill-current" />
          <span>Rozpocznij egzamin</span>
        </button>
      </section>

      {examHistory.length > 0 && (
        <section className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="inline-flex items-center gap-2 text-sm font-semibold text-slate-100">
              <History className="h-4 w-4 text-amber-400" />
              <span>Historia egzaminów ({examHistory.length})</span>
            </h3>
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
              <span>
                Zdawalność: <strong className="text-slate-200">{passRate}%</strong>
              </span>
              <span>·</span>
              <span>
                Średnia: <strong className="text-slate-200">{avgScore} pkt</strong>
              </span>
              <span>·</span>
              <span>
                Rekord: <strong className="text-emerald-400">{bestScore}/74</strong>
              </span>
            </div>
          </div>

          <div className="space-y-2">
            {examHistory.map((entry) => (
              <div
                key={entry.id}
                className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-950/60 p-2.5 transition hover:border-slate-700"
              >
                <button
                  type="button"
                  onClick={() => onOpenHistoryEntry(entry)}
                  className="flex min-w-0 flex-1 items-center justify-between gap-3 text-left"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    {entry.passed ? (
                      <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />
                    ) : (
                      <XCircle className="h-5 w-5 shrink-0 text-rose-400" />
                    )}
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`text-xs font-bold ${
                            entry.passed ? "text-emerald-300" : "text-rose-300"
                          }`}
                        >
                          {entry.passed ? "POZYTYWNY" : "NEGATYWNY"}
                        </span>
                        <span className="rounded-md bg-slate-800 px-1.5 py-0.5 text-xs font-semibold text-slate-100">
                          {entry.score} / {entry.maxScore} pkt
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-[11px] text-slate-400">
                        {formatTimestampPl(entry.finishedAt)} · czas{" "}
                        {formatExamClockMmSs(entry.durationMs)} · podst. {entry.basicScore}/
                        {entry.basicMaxScore}, spec. {entry.specialistScore}/
                        {entry.specialistMaxScore}
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="h-4 w-4 shrink-0 text-slate-500" />
                </button>

                <button
                  type="button"
                  onClick={() => onDeleteHistoryEntry(entry.id)}
                  aria-label="Usuń egzamin z historii"
                  title="Usuń z historii"
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 transition hover:bg-rose-950/40 hover:text-rose-300"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
