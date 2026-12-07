import { ArrowLeft, Compass, Link2, Search } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getExamAutoReviewQuestionIds } from "../shared/exam-core";
import { BottomNav } from "./components/BottomNav";
import { ExamModeView } from "./components/exam/ExamModeView";
import { Header } from "./components/Header";
import { JumpSheet } from "./components/JumpSheet";
import { MediaViewer } from "./components/MediaViewer";
import { ProgressModal } from "./components/ProgressModal";
import { QuestionCard } from "./components/QuestionCard";
import { useWebSwipeTransition } from "./hooks/useWebSwipeTransition";
import {
  buildQuestionIndex,
  computeCatalogStats,
  fetchCatalog,
  fetchSearchMeta,
  FILTER_LABELS,
  formatQuestionPath,
  getFilteredQuestions,
  parseQuestionIdFromPath,
  resolveMediaUrl,
} from "./lib/catalog";
import {
  applyAnswerToProgress,
  buildExportPayload,
  clearAllProgress,
  clearAnswer,
  clearAnswerFromProgress,
  createDefaultSession,
  deleteExamHistoryEntry,
  getAllExamHistory,
  getAllProgress,
  getMostRecentlyAnswered,
  getSession,
  importProgressPayload,
  markManyNeedsReview,
  parseAndValidateExport,
  recordAnswer,
  requestPersistentStorage,
  saveExamHistoryEntry,
  saveSession,
  setNeedsExplanation,
  setNeedsReview,
} from "./lib/db";
import {
  buildSearchIndex,
  getSuggestedTopics,
  type SearchIndex,
  searchQuestions,
} from "./lib/search";
import type {
  ExamHistoryEntry,
  FilterMode,
  ProgressExportV1,
  Question,
  QuestionProgress,
  QuestionSearchMeta,
  SessionState,
} from "./types";

function resolveResumeQuestionId(
  questions: Question[],
  questionIndex: Map<string, Question>,
  session: SessionState,
  progressMap: Map<string, QuestionProgress>
): string | null {
  const list = getFilteredQuestions(questions, session.activeFilter, progressMap);
  if (session.currentQuestionId && list.some((q) => q.id === session.currentQuestionId)) {
    return session.currentQuestionId;
  }
  const byFilter = session.lastByFilter[session.activeFilter];
  if (byFilter && list.some((q) => q.id === byFilter)) {
    return byFilter;
  }
  const recent = getMostRecentlyAnswered(progressMap);
  if (recent && list.some((q) => q.id === recent.questionId)) {
    return recent.questionId;
  }
  if (list.length > 0) return list[0].id;
  if (session.currentQuestionId && questionIndex.has(session.currentQuestionId)) {
    return session.currentQuestionId;
  }
  return questions[0]?.id ?? null;
}

export function App() {
  const [catalogVersion, setCatalogVersion] = useState("07.2026");
  const [questions, setQuestions] = useState<Question[]>([]);
  const [searchMeta, setSearchMeta] = useState<Record<string, QuestionSearchMeta>>({});
  const [pinnedUnansweredId, setPinnedUnansweredId] = useState<string | null>(null);
  const [progressMap, setProgressMap] = useState<Map<string, QuestionProgress>>(new Map());
  const [examHistory, setExamHistory] = useState<ExamHistoryEntry[]>([]);
  const [appMode, setAppMode] = useState<"study" | "exam">("study");
  const [session, setSession] = useState<SessionState>(() => createDefaultSession());
  const [deepLinkQuestionId, setDeepLinkQuestionId] = useState<string | null>(null);
  const [deepLinkMissingId, setDeepLinkMissingId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [storagePersisted, setStoragePersisted] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isJumpOpen, setIsJumpOpen] = useState(false);
  const [isStatsOpen, setIsStatsOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const progressWriteChainRef = useRef<Promise<unknown>>(Promise.resolve());
  const progressOpSeqRef = useRef<Map<string, number>>(new Map());
  const sessionWriteChainRef = useRef<Promise<unknown>>(Promise.resolve());
  const searchIndexRef = useRef<{
    questions: Question[];
    searchMeta: Record<string, QuestionSearchMeta>;
    index: SearchIndex;
  } | null>(null);
  const prefetchedImagesRef = useRef<Set<string>>(new Set());

  const searchQuery = session.searchQuery ?? "";
  const searchQuestionId = session.searchQuestionId ?? null;

  const showToast = useCallback((message: string) => {
    setToast(message);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const questionIndex = useMemo(() => buildQuestionIndex(questions), [questions]);

  const getOrBuildSearchIndex = useCallback((): SearchIndex => {
    const cached = searchIndexRef.current;
    if (cached && cached.questions === questions && cached.searchMeta === searchMeta) {
      return cached.index;
    }
    const built = buildSearchIndex(questions, searchMeta);
    searchIndexRef.current = { questions, searchMeta, index: built };
    return built;
  }, [questions, searchMeta]);

  // Initial load of catalog + optional search metadata + IndexedDB state
  useEffect(() => {
    let cancelled = false;

    async function init() {
      try {
        const [
          catalog,
          loadedSearchMeta,
          loadedProgress,
          loadedSession,
          loadedExamHistory,
          persisted,
        ] = await Promise.all([
          fetchCatalog(),
          fetchSearchMeta(),
          getAllProgress(),
          getSession(),
          getAllExamHistory(),
          requestPersistentStorage(),
        ]);

        if (cancelled) return;

        const index = buildQuestionIndex(catalog.questions);
        setCatalogVersion(catalog.version);
        setQuestions(catalog.questions);
        setSearchMeta(loadedSearchMeta);
        setProgressMap(loadedProgress);
        setExamHistory(loadedExamHistory);
        setStoragePersisted(persisted);

        const urlQuestionId = parseQuestionIdFromPath(window.location.pathname);

        // Ensure session has a valid fallback question ID even on fresh launch
        const resolvedId = resolveResumeQuestionId(
          catalog.questions,
          index,
          loadedSession,
          loadedProgress
        );

        const savedQuery = (loadedSession.searchQuery ?? "").trim();
        let resolvedActiveId = resolvedId;
        if (savedQuery) {
          const initialSearchIndex = buildSearchIndex(catalog.questions, loadedSearchMeta);
          searchIndexRef.current = {
            questions: catalog.questions,
            searchMeta: loadedSearchMeta,
            index: initialSearchIndex,
          };
          const baseList = getFilteredQuestions(
            catalog.questions,
            loadedSession.activeFilter,
            loadedProgress
          );
          const searchMatches = searchQuestions(baseList, savedQuery, initialSearchIndex);
          const savedSearchId = loadedSession.searchQuestionId;
          resolvedActiveId =
            (savedSearchId && searchMatches.some((m) => m.question.id === savedSearchId)
              ? savedSearchId
              : searchMatches[0]?.question.id) ?? null;
        }

        const initialSession: SessionState = {
          ...loadedSession,
          currentQuestionId: loadedSession.currentQuestionId ?? resolvedId,
          searchQuery: loadedSession.searchQuery ?? "",
          searchQuestionId: loadedSession.searchQuestionId ?? null,
        };
        setSession(initialSession);

        const hasSavedSession = Boolean(
          loadedSession.currentQuestionId || savedQuery || loadedSession.activeFilter !== "all"
        );

        if (urlQuestionId) {
          if (index.has(urlQuestionId)) {
            if (!(hasSavedSession && urlQuestionId === resolvedActiveId)) {
              // Deep-link viewing mode: preserve saved session without overwriting it
              setDeepLinkQuestionId(urlQuestionId);
            }
          } else {
            setDeepLinkMissingId(urlQuestionId);
            if (resolvedActiveId) {
              window.history.replaceState(null, "", formatQuestionPath(resolvedActiveId));
            }
          }
        } else if (resolvedActiveId) {
          window.history.replaceState(null, "", formatQuestionPath(resolvedActiveId));
        }

        setIsLoading(false);
      } catch (err) {
        if (cancelled) return;
        setLoadError(err instanceof Error ? err.message : "Nie udało się uruchomić aplikacji.");
        setIsLoading(false);
      }
    }

    init();
    return () => {
      cancelled = true;
    };
  }, []);

  // Warm up search index quietly during browser idle time after initial render
  useEffect(() => {
    if (isLoading || questions.length === 0) return;
    const cached = searchIndexRef.current;
    if (cached && cached.questions === questions && cached.searchMeta === searchMeta) return;

    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof win.requestIdleCallback === "function") {
      const idleId = win.requestIdleCallback(() => getOrBuildSearchIndex(), { timeout: 1000 });
      return () => win.cancelIdleCallback?.(idleId);
    }
    const timer = window.setTimeout(() => getOrBuildSearchIndex(), 250);
    return () => window.clearTimeout(timer);
  }, [getOrBuildSearchIndex, isLoading, questions, searchMeta]);

  // Handle browser back/forward navigation
  useEffect(() => {
    const onPopState = () => {
      const urlId = parseQuestionIdFromPath(window.location.pathname);
      if (urlId && questionIndex.has(urlId)) {
        setDeepLinkQuestionId(urlId);
      } else {
        setDeepLinkQuestionId(null);
      }
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [questionIndex]);

  const trimmedSearch = searchQuery.trim();
  const hasActiveSearch = trimmedSearch.length > 0;

  const baseFilteredQuestions = useMemo(() => {
    if (session.activeFilter !== "unanswered" || !pinnedUnansweredId) {
      return getFilteredQuestions(questions, session.activeFilter, progressMap);
    }
    return questions.filter((q) => {
      if (q.id === pinnedUnansweredId) return true;
      const p = progressMap.get(q.id);
      return !p || p.lastAnswer === null;
    });
  }, [pinnedUnansweredId, progressMap, questions, session.activeFilter]);

  const filteredQuestions = useMemo(() => {
    if (!trimmedSearch) return baseFilteredQuestions;
    return searchQuestions(baseFilteredQuestions, trimmedSearch, getOrBuildSearchIndex()).map(
      (m) => m.question
    );
  }, [baseFilteredQuestions, getOrBuildSearchIndex, trimmedSearch]);

  const suggestedTopics = useMemo(() => {
    if (!isSearchOpen || hasActiveSearch) return [];
    return getSuggestedTopics(baseFilteredQuestions, getOrBuildSearchIndex());
  }, [baseFilteredQuestions, getOrBuildSearchIndex, hasActiveSearch, isSearchOpen]);

  const stats = useMemo(
    () => computeCatalogStats(questions, progressMap),
    [questions, progressMap]
  );

  const recentProgress = useMemo(
    () => getMostRecentlyAnswered(progressMap),
    [progressMap]
  );

  const activeQuestion: Question | null = useMemo(() => {
    if (deepLinkQuestionId) {
      return questionIndex.get(deepLinkQuestionId) ?? null;
    }
    if (hasActiveSearch) {
      if (searchQuestionId) {
        const inSearch = filteredQuestions.find((q) => q.id === searchQuestionId);
        if (inSearch) return inSearch;
      }
      return filteredQuestions[0] ?? null;
    }
    if (session.currentQuestionId) {
      const inFiltered = filteredQuestions.find((q) => q.id === session.currentQuestionId);
      if (inFiltered) return inFiltered;
    }
    return filteredQuestions[0] ?? null;
  }, [
    deepLinkQuestionId,
    filteredQuestions,
    hasActiveSearch,
    questionIndex,
    searchQuestionId,
    session.currentQuestionId,
  ]);

  // Keep browser URL synced with the active question during search mode
  useEffect(() => {
    if (isLoading || deepLinkQuestionId) return;
    if (activeQuestion) {
      const nextPath = formatQuestionPath(activeQuestion.id);
      if (window.location.pathname !== nextPath) {
        window.history.replaceState(null, "", nextPath);
      }
    }
  }, [activeQuestion, deepLinkQuestionId, isLoading]);

  const currentFilteredIdx = useMemo(() => {
    if (!activeQuestion) return -1;
    return filteredQuestions.findIndex((q) => q.id === activeQuestion.id);
  }, [activeQuestion, filteredQuestions]);

  // Prefetch nearby JPG images so moving to adjacent questions is instant on mobile networks
  useEffect(() => {
    if (isLoading || currentFilteredIdx < 0) return;
    for (const offset of [1, 2, -1]) {
      const candidate = filteredQuestions[currentFilteredIdx + offset];
      if (!candidate?.media || candidate.media.toLowerCase().endsWith(".mp4")) continue;
      const url = resolveMediaUrl(candidate.media);
      if (!url || prefetchedImagesRef.current.has(url)) continue;
      prefetchedImagesRef.current.add(url);
      const img = new Image();
      img.decoding = "async";
      img.src = url;
    }
  }, [currentFilteredIdx, filteredQuestions, isLoading]);

  const pendingSessionRef = useRef<SessionState | null>(null);
  const isFlushingSessionRef = useRef(false);

  const persistSession = useCallback((next: SessionState) => {
    setSession(next);
    pendingSessionRef.current = next;
    if (isFlushingSessionRef.current) return;

    isFlushingSessionRef.current = true;
    const flush = (async () => {
      try {
        while (pendingSessionRef.current) {
          const toSave = pendingSessionRef.current;
          pendingSessionRef.current = null;
          await saveSession(toSave);
        }
      } catch {
        // Ignore transient IndexedDB persistence errors
      } finally {
        isFlushingSessionRef.current = false;
      }
    })();
    sessionWriteChainRef.current = flush;
  }, []);

  useEffect(() => {
    return () => {
      pendingSessionRef.current = null;
    };
  }, []);

  const navigateInSession = useCallback(
    (
      targetQuestionId: string,
      targetFilter?: FilterMode,
      options?: { clearSearch?: boolean }
    ) => {
      setPinnedUnansweredId(null);

      // When browsing keyword search results without switching filter tab, preserve normal session position
      if (hasActiveSearch && targetFilter === undefined && !options?.clearSearch) {
        const nextSession: SessionState = {
          ...session,
          key: "session",
          searchQuestionId: targetQuestionId,
          updatedAt: Date.now(),
        };
        setDeepLinkQuestionId(null);
        setDeepLinkMissingId(null);
        persistSession(nextSession);
        window.history.replaceState(null, "", formatQuestionPath(targetQuestionId));
        return;
      }

      const nextFilter = targetFilter ?? session.activeFilter;
      const now = Date.now();
      const nextSession: SessionState = {
        key: "session",
        activeFilter: nextFilter,
        currentQuestionId: targetQuestionId,
        lastByFilter: {
          ...session.lastByFilter,
          [nextFilter]: targetQuestionId,
        },
        searchQuery: options?.clearSearch ? "" : (session.searchQuery ?? ""),
        searchQuestionId: options?.clearSearch ? null : (session.searchQuestionId ?? null),
        updatedAt: now,
      };
      setDeepLinkQuestionId(null);
      setDeepLinkMissingId(null);
      persistSession(nextSession);
      window.history.replaceState(null, "", formatQuestionPath(targetQuestionId));
    },
    [hasActiveSearch, persistSession, session]
  );

  const handleSearchQueryChange = useCallback(
    (nextQuery: string) => {
      setDeepLinkQuestionId(null);
      setDeepLinkMissingId(null);
      setPinnedUnansweredId(null);
      persistSession({
        ...session,
        key: "session",
        searchQuery: nextQuery,
        searchQuestionId: null,
        updatedAt: Date.now(),
      });
    },
    [persistSession, session]
  );

  const handleSelectFilter = useCallback(
    (nextFilter: FilterMode) => {
      setDeepLinkQuestionId(null);
      setDeepLinkMissingId(null);
      setPinnedUnansweredId(null);
      const nextList = getFilteredQuestions(questions, nextFilter, progressMap);
      const remembered = session.lastByFilter[nextFilter];
      const nextId =
        (remembered && nextList.some((q) => q.id === remembered)
          ? remembered
          : nextList[0]?.id) ?? null;

      const nextSession: SessionState = {
        key: "session",
        activeFilter: nextFilter,
        currentQuestionId: nextId,
        lastByFilter: nextId
          ? { ...session.lastByFilter, [nextFilter]: nextId }
          : session.lastByFilter,
        searchQuery: session.searchQuery ?? "",
        searchQuestionId: null,
        updatedAt: Date.now(),
      };
      persistSession(nextSession);
      if (!hasActiveSearch) {
        if (nextId) {
          window.history.replaceState(null, "", formatQuestionPath(nextId));
        } else {
          window.history.replaceState(null, "", "/");
        }
      }
    },
    [hasActiveSearch, persistSession, progressMap, questions, session.lastByFilter, session.searchQuery]
  );

  const enqueueProgressWrite = useCallback(
    (questionId: string, write: () => Promise<QuestionProgress>) => {
      const nextSeq = (progressOpSeqRef.current.get(questionId) ?? 0) + 1;
      progressOpSeqRef.current.set(questionId, nextSeq);

      const run = progressWriteChainRef.current.then(write, write);
      progressWriteChainRef.current = run.catch(() => {});

      run
        .then((updated) => {
          if (progressOpSeqRef.current.get(questionId) !== nextSeq) return;
          setProgressMap((prev) => {
            const next = new Map(prev);
            next.set(questionId, updated);
            return next;
          });
        })
        .catch(() => {});
    },
    []
  );

  const handleSelectAnswer = useCallback(
    (choiceKey: string) => {
      if (!activeQuestion) return;
      const questionId = activeQuestion.id;
      const isCorrect = choiceKey === activeQuestion.answer;
      const now = Date.now();

      if (session.activeFilter === "unanswered" && !deepLinkQuestionId) {
        setPinnedUnansweredId(questionId);
      }

      setProgressMap((prev) => {
        const next = new Map(prev);
        next.set(
          questionId,
          applyAnswerToProgress(prev.get(questionId), questionId, choiceKey, isCorrect, now)
        );
        return next;
      });

      if (!deepLinkQuestionId) {
        if (hasActiveSearch) {
          // Persist active question within search results without overwriting normal study bookmark
          persistSession({
            ...session,
            searchQuestionId: questionId,
            updatedAt: now,
          });
        } else {
          persistSession({
            ...session,
            currentQuestionId: questionId,
            lastByFilter: {
              ...session.lastByFilter,
              [session.activeFilter]: questionId,
            },
            updatedAt: now,
          });
        }
      }

      enqueueProgressWrite(questionId, () =>
        recordAnswer(questionId, choiceKey, isCorrect, now)
      );
    },
    [
      activeQuestion,
      deepLinkQuestionId,
      enqueueProgressWrite,
      hasActiveSearch,
      persistSession,
      session,
    ]
  );

  const handleRetryAnswer = useCallback(() => {
    if (!activeQuestion) return;
    const questionId = activeQuestion.id;
    const now = Date.now();

    setPinnedUnansweredId(null);

    setProgressMap((prev) => {
      const next = new Map(prev);
      next.set(questionId, clearAnswerFromProgress(prev.get(questionId), questionId, now));
      return next;
    });

    enqueueProgressWrite(questionId, () => clearAnswer(questionId, now));
  }, [activeQuestion, enqueueProgressWrite]);

  const handleToggleReview = useCallback(
    async (nextNeedsReview: boolean) => {
      if (!activeQuestion) return;
      const updated = await setNeedsReview(activeQuestion.id, nextNeedsReview);
      setProgressMap((prev) => {
        const next = new Map(prev);
        next.set(activeQuestion.id, updated);
        return next;
      });
      showToast(
        nextNeedsReview
          ? "Dodano do powtórek"
          : "Oznaczono jako opanowane (usunięto z powtórek)"
      );
    },
    [activeQuestion, showToast]
  );

  const handleToggleExplanation = useCallback(
    async (nextNeedsExplanation: boolean) => {
      if (!activeQuestion) return;
      const updated = await setNeedsExplanation(activeQuestion.id, nextNeedsExplanation);
      setProgressMap((prev) => {
        const next = new Map(prev);
        next.set(activeQuestion.id, updated);
        return next;
      });
      showToast(
        nextNeedsExplanation
          ? "Oznaczono jako „Do wyjaśnienia”"
          : "Usunięto oznaczenie „Do wyjaśnienia”"
      );
    },
    [activeQuestion, showToast]
  );

  const handleJumpToRecent = useCallback(() => {
    if (!recentProgress) return;
    const targetId = recentProgress.questionId;
    if (filteredQuestions.some((q) => q.id === targetId)) {
      navigateInSession(targetId);
      return;
    }
    const currentList = getFilteredQuestions(questions, session.activeFilter, progressMap);
    if (currentList.some((q) => q.id === targetId)) {
      navigateInSession(targetId, session.activeFilter, { clearSearch: true });
      if (hasActiveSearch) {
        showToast(`Wyczyszczono wyszukiwanie, aby otworzyć #${targetId}`);
      }
    } else {
      navigateInSession(targetId, "all", { clearSearch: true });
      showToast(`Przełączono na „Wszystkie”, aby otworzyć #${targetId}`);
    }
  }, [
    filteredQuestions,
    hasActiveSearch,
    navigateInSession,
    progressMap,
    questions,
    recentProgress,
    session.activeFilter,
    showToast,
  ]);

  const handleReturnFromDeepLink = useCallback(() => {
    setDeepLinkQuestionId(null);
    const resumeId =
      (hasActiveSearch
        ? (searchQuestionId && filteredQuestions.some((q) => q.id === searchQuestionId)
            ? searchQuestionId
            : filteredQuestions[0]?.id)
        : resolveResumeQuestionId(questions, questionIndex, session, progressMap)) ??
      recentProgress?.questionId ??
      questions[0]?.id ??
      null;
    if (resumeId) {
      window.history.replaceState(null, "", formatQuestionPath(resumeId));
    } else {
      window.history.replaceState(null, "", "/");
    }
  }, [
    filteredQuestions,
    hasActiveSearch,
    progressMap,
    questionIndex,
    questions,
    recentProgress?.questionId,
    searchQuestionId,
    session,
  ]);

  const handleCommitDeepLinkAsSession = useCallback(() => {
    if (!deepLinkQuestionId) return;
    const inCurrentFilter = baseFilteredQuestions.some((q) => q.id === deepLinkQuestionId);
    navigateInSession(deepLinkQuestionId, inCurrentFilter ? session.activeFilter : "all", {
      clearSearch: true,
    });
    showToast(`Zapisano pytanie #${deepLinkQuestionId} jako bieżące`);
  }, [
    baseFilteredQuestions,
    deepLinkQuestionId,
    navigateInSession,
    session.activeFilter,
    showToast,
  ]);

  const handleJumpToQuestionId = useCallback(
    (targetId: string) => {
      const inCurrent = filteredQuestions.some((q) => q.id === targetId);
      if (inCurrent) {
        navigateInSession(targetId);
      } else {
        navigateInSession(targetId, "all", { clearSearch: true });
        showToast(`Przełączono widok na „Wszystkie”, aby otworzyć #${targetId}`);
      }
    },
    [filteredQuestions, navigateInSession, showToast]
  );

  const goPrev = useCallback(() => {
    if (currentFilteredIdx > 0) {
      navigateInSession(filteredQuestions[currentFilteredIdx - 1].id);
    }
  }, [currentFilteredIdx, filteredQuestions, navigateInSession]);

  const goNext = useCallback(() => {
    if (currentFilteredIdx >= 0 && currentFilteredIdx < filteredQuestions.length - 1) {
      navigateInSession(filteredQuestions[currentFilteredIdx + 1].id);
    }
  }, [currentFilteredIdx, filteredQuestions, navigateInSession]);

  const {
    stageRef,
    markButtonTransition,
    touchHandlers: swipeTouchHandlers,
  } = useWebSwipeTransition({
    enabled:
      appMode === "study" &&
      Boolean(activeQuestion) &&
      !isJumpOpen &&
      !isStatsOpen &&
      !deepLinkQuestionId,
    activeKey: activeQuestion?.id ?? null,
    hasPrev: currentFilteredIdx > 0,
    hasNext: currentFilteredIdx >= 0 && currentFilteredIdx < filteredQuestions.length - 1,
    onPrev: goPrev,
    onNext: goNext,
  });

  const handlePrev = useCallback(() => {
    if (currentFilteredIdx > 0) {
      markButtonTransition("prev");
      goPrev();
    }
  }, [currentFilteredIdx, goPrev, markButtonTransition]);

  const handleNext = useCallback(() => {
    if (currentFilteredIdx >= 0 && currentFilteredIdx < filteredQuestions.length - 1) {
      markButtonTransition("next");
      goNext();
    }
  }, [currentFilteredIdx, filteredQuestions.length, goNext, markButtonTransition]);

  // Keyboard navigation on desktop (study mode only)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (appMode !== "study" || isJumpOpen || isStatsOpen) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key === "ArrowLeft") handlePrev();
      if (e.key === "ArrowRight") handleNext();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [appMode, handleNext, handlePrev, isJumpOpen, isStatsOpen]);

  const handleShare = useCallback(async () => {
    if (!activeQuestion) return;
    const shareUrl = `${window.location.origin}${formatQuestionPath(activeQuestion.id)}`;
    try {
      if (navigator.share) {
        await navigator.share({
          title: `Pytanie #${activeQuestion.id} — Prawo jazdy kat. A`,
          text: activeQuestion.text,
          url: shareUrl,
        });
        return;
      }
    } catch (err) {
      if ((err as Error).name === "AbortError") return;
    }

    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast(`Skopiowano link do pytania #${activeQuestion.id}`);
    } catch {
      showToast(shareUrl);
    }
  }, [activeQuestion, showToast]);

  const handleExport = useCallback(() => {
    const payload = buildExportPayload(
      session,
      progressMap,
      catalogVersion,
      Date.now(),
      examHistory
    );
    const blob = new Blob([JSON.stringify(payload)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const dateStamp = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `prawo-jazdy-a-postep-${dateStamp}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, [catalogVersion, examHistory, progressMap, session]);

  const handleConfirmImport = useCallback(
    async (payload: ProgressExportV1, mode: "replace" | "merge") => {
      progressOpSeqRef.current.clear();
      await Promise.all([progressWriteChainRef.current, sessionWriteChainRef.current]);
      const result = await importProgressPayload(payload, mode);
      setProgressMap(result.progressMap);
      setSession(result.session);
      setExamHistory(result.examHistory);
      setDeepLinkQuestionId(null);
      setPinnedUnansweredId(null);
      const nextId = resolveResumeQuestionId(
        questions,
        questionIndex,
        result.session,
        result.progressMap
      );
      if (nextId) {
        window.history.replaceState(null, "", formatQuestionPath(nextId));
      }
    },
    [questionIndex, questions]
  );

  const handleResetAll = useCallback(async () => {
    progressOpSeqRef.current.clear();
    await Promise.all([progressWriteChainRef.current, sessionWriteChainRef.current]);
    await clearAllProgress();
    const freshSession = createDefaultSession();
    const firstId = questions[0]?.id ?? null;
    freshSession.currentQuestionId = firstId;
    if (firstId) freshSession.lastByFilter.all = firstId;
    await saveSession(freshSession);
    setProgressMap(new Map());
    setExamHistory([]);
    setSession(freshSession);
    setDeepLinkQuestionId(null);
    setPinnedUnansweredId(null);
    if (firstId) {
      window.history.replaceState(null, "", formatQuestionPath(firstId));
    }
  }, [questions]);

  const handleExamFinished = useCallback(
    async (entry: ExamHistoryEntry) => {
      const autoReviewIds = getExamAutoReviewQuestionIds(entry);
      const [updatedHistory, updatedReviewItems] = await Promise.all([
        saveExamHistoryEntry(entry),
        autoReviewIds.length > 0 ? markManyNeedsReview(autoReviewIds) : Promise.resolve([]),
      ]);
      setExamHistory(updatedHistory);
      if (updatedReviewItems.length > 0) {
        setProgressMap((prev) => {
          const next = new Map(prev);
          for (const item of updatedReviewItems) {
            next.set(item.questionId, item);
          }
          return next;
        });
        showToast(
          updatedReviewItems.length === 1
            ? "1 błędne pytanie dodano automatycznie do „Do powtórki”"
            : `Dodano automatycznie ${updatedReviewItems.length} błędnych pytań do „Do powtórki”`
        );
      }
    },
    [showToast]
  );

  const handleDeleteExamHistory = useCallback(
    async (id: string) => {
      const remaining = await deleteExamHistoryEntry(id);
      setExamHistory(remaining);
      showToast("Usunięto egzamin z historii");
    },
    [showToast]
  );

  const handleAddExamIncorrectToReview = useCallback(
    async (questionIds: string[]) => {
      if (questionIds.length === 0) return;
      const updatedItems = await markManyNeedsReview(questionIds);
      setProgressMap((prev) => {
        const next = new Map(prev);
        for (const item of updatedItems) {
          next.set(item.questionId, item);
        }
        return next;
      });
      showToast(`Dodano ${updatedItems.length} błędnych pytań do zakładki „Do powtórki”`);
    },
    [showToast]
  );

  const handleToggleReviewById = useCallback(
    async (questionId: string, nextNeedsReview: boolean) => {
      const updated = await setNeedsReview(questionId, nextNeedsReview);
      setProgressMap((prev) => {
        const next = new Map(prev);
        next.set(questionId, updated);
        return next;
      });
      showToast(nextNeedsReview ? "Dodano do powtórek" : "Usunięto z powtórek");
    },
    [showToast]
  );

  const handleToggleExplanationById = useCallback(
    async (questionId: string, nextNeedsExplanation: boolean) => {
      const updated = await setNeedsExplanation(questionId, nextNeedsExplanation);
      setProgressMap((prev) => {
        const next = new Map(prev);
        next.set(questionId, updated);
        return next;
      });
      showToast(
        nextNeedsExplanation
          ? "Oznaczono jako „Do wyjaśnienia”"
          : "Usunięto oznaczenie „Do wyjaśnienia”"
      );
    },
    [showToast]
  );

  const recentResumeId =
    recentProgress && activeQuestion && recentProgress.questionId !== activeQuestion.id
      ? recentProgress.questionId
      : null;

  const examPassedCount = useMemo(
    () => examHistory.filter((entry) => entry.passed).length,
    [examHistory]
  );

  if (isLoading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-slate-950 p-6 text-slate-300">
        <div className="flex flex-col items-center gap-3">
          <div className="h-9 w-9 animate-spin rounded-full border-2 border-slate-700 border-t-amber-400" />
          <p className="text-sm">Ładowanie katalogu 1 425 pytań…</p>
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-slate-950 p-6 text-center text-slate-200">
        <div className="max-w-sm space-y-3 rounded-2xl border border-rose-500/30 bg-rose-950/30 p-5">
          <p className="text-sm font-medium">{loadError}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950"
          >
            Odśwież stronę
          </button>
        </div>
      </div>
    );
  }

  if (appMode === "exam") {
    return (
      <div className="min-h-dvh bg-slate-950 text-slate-100">
        <ExamModeView
          questions={questions}
          questionIndex={questionIndex}
          progressMap={progressMap}
          examHistory={examHistory}
          onExamFinished={handleExamFinished}
          onDeleteHistoryEntry={handleDeleteExamHistory}
          onAddIncorrectToReview={handleAddExamIncorrectToReview}
          onToggleReviewQuestion={handleToggleReviewById}
          onToggleExplanationQuestion={handleToggleExplanationById}
          onExitExamMode={() => setAppMode("study")}
          onShowToast={showToast}
        />

        {toast && (
          <div className="pointer-events-none fixed inset-x-0 bottom-20 z-50 flex justify-center px-4">
            <div className="rounded-full border border-slate-700 bg-slate-900/95 px-4 py-2 text-xs font-medium text-slate-100 shadow-lg backdrop-blur">
              {toast}
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-slate-950 text-slate-100">
      <Header
        activeFilter={session.activeFilter}
        stats={stats}
        onSelectFilter={handleSelectFilter}
        onOpenExam={() => setAppMode("exam")}
        onOpenStats={() => setIsStatsOpen(true)}
        recentResumeQuestionId={recentResumeId}
        onJumpToRecent={handleJumpToRecent}
        searchQuery={searchQuery}
        onSearchQueryChange={handleSearchQueryChange}
        isSearchOpen={isSearchOpen}
        onSearchOpenChange={setIsSearchOpen}
        searchMatchCount={filteredQuestions.length}
        suggestedTopics={suggestedTopics}
      />

      <main
        className="mx-auto max-w-2xl space-y-3 overflow-x-hidden px-3 pt-3 pb-24"
        {...swipeTouchHandlers}
      >
        {deepLinkMissingId && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-950/30 px-3 py-2 text-xs text-rose-200">
            Pytanie o numerze #{deepLinkMissingId} nie istnieje w katalogu. Przywrócono Twoją
            sesję.
          </div>
        )}

        {deepLinkQuestionId && activeQuestion && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-100">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <Link2 className="h-3.5 w-3.5 text-amber-400" />
              <span>Otwarto z linku (#{deepLinkQuestionId})</span>
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleCommitDeepLinkAsSession}
                className="rounded-lg bg-amber-500 px-2.5 py-1 font-semibold text-slate-950"
              >
                Kontynuuj stąd
              </button>
              <button
                type="button"
                onClick={handleReturnFromDeepLink}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-slate-200 ring-1 ring-slate-700"
              >
                <ArrowLeft className="h-3 w-3" />
                <span>Wróć do ostatniego</span>
              </button>
            </div>
          </div>
        )}

        {activeQuestion ? (
          <div ref={stageRef} className="space-y-3">
            <MediaViewer questionId={activeQuestion.id} mediaPath={activeQuestion.media} />
            <QuestionCard
              question={activeQuestion}
              progress={progressMap.get(activeQuestion.id)}
              searchMeta={searchMeta[activeQuestion.id]}
              onSelectAnswer={handleSelectAnswer}
              onRetryAnswer={handleRetryAnswer}
              onToggleReview={handleToggleReview}
              onToggleExplanation={handleToggleExplanation}
              onShare={handleShare}
              onSelectTag={(tag) => {
                handleSearchQueryChange(tag);
                showToast(`Filtrowanie: „${tag}”`);
              }}
            />
          </div>
        ) : hasActiveSearch ? (
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-slate-800 bg-slate-900/60 p-8 text-center">
            <Search className="h-8 w-8 text-slate-500" />
            <p className="text-sm font-medium text-slate-200">
              Brak pytań pasujących do „{searchQuery.trim()}” w widoku „
              {FILTER_LABELS[session.activeFilter]}”.
            </p>
            <p className="text-xs text-slate-400">
              Spróbuj krótszego hasła, innego synonimu albo wyszukaj we wszystkich pytaniach.
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={() => handleSearchQueryChange("")}
                className="min-h-[42px] rounded-xl bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950"
              >
                Wyczyść wyszukiwanie
              </button>
              {session.activeFilter !== "all" && (
                <button
                  type="button"
                  onClick={() => handleSelectFilter("all")}
                  className="min-h-[42px] rounded-xl border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-200"
                >
                  Szukaj we wszystkich
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-slate-800 bg-slate-900/60 p-8 text-center">
            <Compass className="h-8 w-8 text-slate-500" />
            <p className="text-sm font-medium text-slate-200">
              Brak pytań w widoku „{FILTER_LABELS[session.activeFilter]}”.
            </p>
            <p className="text-xs text-slate-400">
              {session.activeFilter === "unanswered"
                ? "Wszystkie pytania w katalogu mają już udzieloną odpowiedź!"
                : "Pytania trafiają tutaj po błędnej odpowiedzi lub ręcznym oznaczeniu."}
            </p>
            <button
              type="button"
              onClick={() => handleSelectFilter("all")}
              className="min-h-[42px] rounded-xl bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950"
            >
              Pokaż wszystkie pytania
            </button>
          </div>
        )}
      </main>

      {activeQuestion && !deepLinkQuestionId && filteredQuestions.length > 0 && (
        <BottomNav
          currentPosition={Math.max(1, currentFilteredIdx + 1)}
          totalInFilter={filteredQuestions.length}
          questionId={activeQuestion.id}
          hasPrev={currentFilteredIdx > 0}
          hasNext={currentFilteredIdx >= 0 && currentFilteredIdx < filteredQuestions.length - 1}
          onPrev={handlePrev}
          onNext={handleNext}
          onOpenJump={() => setIsJumpOpen(true)}
        />
      )}

      {isJumpOpen && activeQuestion && (
        <JumpSheet
          isOpen={isJumpOpen}
          onClose={() => setIsJumpOpen(false)}
          activeFilter={session.activeFilter}
          activeSearchQuery={searchQuery}
          filteredQuestions={filteredQuestions}
          allQuestions={questions}
          searchIndex={getOrBuildSearchIndex()}
          currentQuestionId={activeQuestion.id}
          progressMap={progressMap}
          recentProgress={recentProgress}
          onJumpToFilteredIndex={(idx) => {
            const target = filteredQuestions[idx];
            if (target) navigateInSession(target.id);
          }}
          onJumpToQuestionId={handleJumpToQuestionId}
          onApplySessionSearch={handleSearchQueryChange}
        />
      )}

      {isStatsOpen && (
        <ProgressModal
          isOpen={isStatsOpen}
          onClose={() => setIsStatsOpen(false)}
          stats={stats}
          examHistoryCount={examHistory.length}
          examPassedCount={examPassedCount}
          recentProgress={recentProgress}
          storagePersisted={storagePersisted}
          onExport={handleExport}
          onParseImport={parseAndValidateExport}
          onConfirmImport={handleConfirmImport}
          onResetAll={handleResetAll}
        />
      )}

      {toast && (
        <div className="pointer-events-none fixed inset-x-0 bottom-20 z-50 flex justify-center px-4">
          <div className="rounded-full border border-slate-700 bg-slate-900/95 px-4 py-2 text-xs font-medium text-slate-100 shadow-lg backdrop-blur">
            {toast}
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
