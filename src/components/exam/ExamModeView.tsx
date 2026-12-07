import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import {
  collectRecentExamQuestionIds,
  createExamSession,
  type ExamAction,
  examReducer,
  type ExamSessionState,
  generateExamQuestions,
  isVideoQuestion,
} from "../../../shared/exam-core";
import { resolveMediaUrl } from "../../lib/catalog";
import type { ExamHistoryEntry, Question, QuestionProgress } from "../../types";
import { ExamActiveSession } from "./ExamActiveSession";
import { ExamIntro } from "./ExamIntro";
import { ExamSummary } from "./ExamSummary";

interface ExamModeViewProps {
  questions: Question[];
  questionIndex: Map<string, Question>;
  progressMap: Map<string, QuestionProgress>;
  examHistory: ExamHistoryEntry[];
  onExamFinished: (entry: ExamHistoryEntry) => Promise<void>;
  onDeleteHistoryEntry: (id: string) => Promise<void>;
  onAddIncorrectToReview: (questionIds: string[]) => Promise<void>;
  onToggleReviewQuestion: (questionId: string, nextNeedsReview: boolean) => Promise<void>;
  onToggleExplanationQuestion: (questionId: string, nextNeedsExplanation: boolean) => Promise<void>;
  onExitExamMode: () => void;
  onActiveStateChange?: (isActive: boolean) => void;
  onShowToast: (message: string) => void;
}

type ExamScreen =
  | { view: "intro" }
  | { view: "active" }
  | { view: "summary"; entry: ExamHistoryEntry };

function nullableExamReducer(
  state: ExamSessionState | null,
  action: ExamAction | { type: "START_NEW"; session: ExamSessionState } | { type: "CLEAR" }
): ExamSessionState | null {
  if (action.type === "START_NEW") return action.session;
  if (action.type === "CLEAR") return null;
  if (!state) return null;
  return examReducer(state, action);
}

export function ExamModeView({
  questions,
  questionIndex,
  progressMap,
  examHistory,
  onExamFinished,
  onDeleteHistoryEntry,
  onAddIncorrectToReview,
  onToggleReviewQuestion,
  onToggleExplanationQuestion,
  onExitExamMode,
  onActiveStateChange,
  onShowToast,
}: ExamModeViewProps) {
  const [screen, setScreen] = useState<ExamScreen>({ view: "intro" });
  const [session, dispatch] = useReducer(nullableExamReducer, null);
  const lastSavedExamIdRef = useRef<string | null>(null);
  const lastTickAtRef = useRef<number>(Date.now());
  const prefetchedRef = useRef<Set<string>>(new Set());

  const isSessionActive = screen.view === "active" && session?.status === "active";

  useEffect(() => {
    onActiveStateChange?.(isSessionActive);
    return () => onActiveStateChange?.(false);
  }, [isSessionActive, onActiveStateChange]);

  // Drift-free timer loop during active exam
  useEffect(() => {
    if (!isSessionActive) return;

    lastTickAtRef.current = Date.now();
    const interval = window.setInterval(() => {
      const now = Date.now();
      const deltaMs = now - lastTickAtRef.current;
      lastTickAtRef.current = now;
      if (deltaMs > 0) {
        dispatch({ type: "TICK", deltaMs, now });
      }
    }, 200);

    return () => window.clearInterval(interval);
  }, [isSessionActive]);

  // Warn before accidentally closing/reloading browser tab while an exam is running
  useEffect(() => {
    if (!isSessionActive) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isSessionActive]);

  // Prefetch next question's photo in background so transitions stay instant
  useEffect(() => {
    if (!isSessionActive || !session) return;
    const nextQ = session.questions[session.currentIndex + 1];
    if (!nextQ?.media || isVideoQuestion(nextQ)) return;
    const url = resolveMediaUrl(nextQ.media);
    if (!url || prefetchedRef.current.has(url)) return;
    prefetchedRef.current.add(url);
    const img = new Image();
    img.decoding = "async";
    img.src = url;
  }, [isSessionActive, session]);

  // Transition to summary and persist when the session reaches "finished"
  useEffect(() => {
    if (session?.status === "finished" && session.result) {
      const finishedResult = session.result;
      if (lastSavedExamIdRef.current !== finishedResult.id) {
        lastSavedExamIdRef.current = finishedResult.id;
        setScreen({ view: "summary", entry: finishedResult });
        onExamFinished(finishedResult).catch(() => {
          onShowToast("Nie udało się zapisać wyniku egzaminu w lokalnej bazie.");
        });
      }
    }
  }, [onExamFinished, onShowToast, session]);

  const handleStartExam = useCallback(() => {
    try {
      const historyForDedup =
        screen.view === "summary" && !examHistory.some((e) => e.id === screen.entry.id)
          ? [screen.entry, ...examHistory]
          : examHistory;
      const recentQuestionIds = collectRecentExamQuestionIds(historyForDedup);
      const drawn = generateExamQuestions(questions, Math.random, { recentQuestionIds });
      const nextSession = createExamSession(drawn, Date.now());
      lastSavedExamIdRef.current = null;
      dispatch({ type: "START_NEW", session: nextSession });
      setScreen({ view: "active" });
      window.scrollTo({ top: 0, behavior: "instant" });
    } catch (err) {
      onShowToast(
        err instanceof Error ? err.message : "Nie udało się wylosować pytań do egzaminu."
      );
    }
  }, [examHistory, onShowToast, questions, screen]);

  const handleStartEarly = useCallback(() => {
    dispatch({ type: "START_MEDIA_EARLY" });
  }, []);

  const handleVideoEnded = useCallback(() => {
    dispatch({ type: "VIDEO_ENDED" });
  }, []);

  const handleBufferingChange = useCallback((isBuffering: boolean) => {
    dispatch({ type: "SET_BUFFERING", isBuffering });
  }, []);

  const handleSelectChoice = useCallback((choiceKey: string) => {
    dispatch({ type: "SELECT_CHOICE", choiceKey });
  }, []);

  const handleConfirmNext = useCallback(() => {
    dispatch({ type: "CONFIRM_NEXT", now: Date.now() });
    window.scrollTo({ top: 0, behavior: "instant" });
  }, []);

  const handleFinishEarly = useCallback(() => {
    dispatch({ type: "FINISH_EARLY", now: Date.now() });
  }, []);

  if (screen.view === "active" && session && session.status === "active") {
    return (
      <ExamActiveSession
        session={session}
        onStartEarly={handleStartEarly}
        onVideoEnded={handleVideoEnded}
        onBufferingChange={handleBufferingChange}
        onSelectChoice={handleSelectChoice}
        onConfirmNext={handleConfirmNext}
        onFinishEarly={handleFinishEarly}
      />
    );
  }

  if (screen.view === "summary") {
    return (
      <ExamSummary
        entry={screen.entry}
        questionIndex={questionIndex}
        progressMap={progressMap}
        onAddIncorrectToReview={onAddIncorrectToReview}
        onToggleReviewQuestion={onToggleReviewQuestion}
        onToggleExplanationQuestion={onToggleExplanationQuestion}
        onStartNewExam={handleStartExam}
        onBackToIntro={() => {
          dispatch({ type: "CLEAR" });
          setScreen({ view: "intro" });
        }}
        onExitExamMode={onExitExamMode}
      />
    );
  }

  return (
    <ExamIntro
      examHistory={examHistory}
      onStartExam={handleStartExam}
      onOpenHistoryEntry={(entry) => setScreen({ view: "summary", entry })}
      onDeleteHistoryEntry={(id) => {
        onDeleteHistoryEntry(id).catch(() => {
          onShowToast("Nie udało się usunąć wpisu z historii.");
        });
      }}
      onExitExamMode={onExitExamMode}
    />
  );
}
