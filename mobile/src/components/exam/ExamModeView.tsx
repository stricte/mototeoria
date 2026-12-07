import * as Haptics from "expo-haptics";
import { Image as ExpoImage } from "expo-image";
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { BackHandler } from "react-native";
import {
  collectRecentExamQuestionIds,
  createExamSession,
  type ExamAction,
  examReducer,
  type ExamSessionState,
  generateExamQuestions,
  isVideoQuestion,
} from "../../../../shared/exam-core";
import type {
  ExamHistoryEntry,
  Question,
  QuestionProgress,
} from "../../../../shared/types";
import { resolveMobileMediaUrl } from "../../lib/config";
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
  onToggleReviewQuestion: (questionId: string, nextNeedsReview: boolean) => void;
  onToggleExplanationQuestion: (questionId: string, nextNeedsExplanation: boolean) => void;
  onExitExamMode: () => void;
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
  onShowToast,
}: ExamModeViewProps) {
  const [screen, setScreen] = useState<ExamScreen>({ view: "intro" });
  const [session, dispatch] = useReducer(nullableExamReducer, null);
  const [confirmExitOpen, setConfirmExitOpen] = useState(false);

  const lastSavedExamIdRef = useRef<string | null>(null);
  const lastTickAtRef = useRef<number>(Date.now());

  const isSessionActive = screen.view === "active" && session?.status === "active";

  // Drift-free timer loop
  useEffect(() => {
    if (!isSessionActive) return;

    lastTickAtRef.current = Date.now();
    const timer = setInterval(() => {
      const now = Date.now();
      const deltaMs = now - lastTickAtRef.current;
      lastTickAtRef.current = now;
      if (deltaMs > 0) {
        dispatch({ type: "TICK", deltaMs, now });
      }
    }, 200);

    return () => clearInterval(timer);
  }, [isSessionActive]);

  // Prefetch next question image to disk cache
  useEffect(() => {
    if (!isSessionActive || !session) return;
    const nextQ = session.questions[session.currentIndex + 1];
    if (!nextQ?.media || isVideoQuestion(nextQ)) return;
    const url = resolveMobileMediaUrl(nextQ.media);
    if (url) {
      ExpoImage.prefetch([url], "disk").catch(() => {});
    }
  }, [isSessionActive, session]);

  // Intercept Android hardware back button safely during exam mode
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (isSessionActive) {
        setConfirmExitOpen(true);
        return true;
      }
      if (screen.view === "summary") {
        dispatch({ type: "CLEAR" });
        setScreen({ view: "intro" });
        return true;
      }
      onExitExamMode();
      return true;
    });
    return () => sub.remove();
  }, [isSessionActive, onExitExamMode, screen.view]);

  // Save finished exam result once
  useEffect(() => {
    if (session?.status === "finished" && session.result) {
      const finishedResult = session.result;
      if (lastSavedExamIdRef.current !== finishedResult.id) {
        lastSavedExamIdRef.current = finishedResult.id;
        setConfirmExitOpen(false);
        setScreen({ view: "summary", entry: finishedResult });
        Haptics.notificationAsync(
          finishedResult.passed
            ? Haptics.NotificationFeedbackType.Success
            : Haptics.NotificationFeedbackType.Error
        ).catch(() => {});
        onExamFinished(finishedResult).catch(() => {
          onShowToast("Nie udało się zapisać wyniku egzaminu w SQLite.");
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
      setConfirmExitOpen(false);
      dispatch({ type: "START_NEW", session: nextSession });
      setScreen({ view: "active" });
      Haptics.selectionAsync().catch(() => {});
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
  }, []);

  const handleFinishEarly = useCallback(() => {
    dispatch({ type: "FINISH_EARLY", now: Date.now() });
  }, []);

  if (screen.view === "active" && session && session.status === "active") {
    return (
      <ExamActiveSession
        session={session}
        confirmExitOpen={confirmExitOpen}
        onSetConfirmExitOpen={setConfirmExitOpen}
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
