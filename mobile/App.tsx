import Ionicons from "@expo/vector-icons/Ionicons";
import * as Haptics from "expo-haptics";
import { Image as ExpoImage } from "expo-image";
import { StatusBar } from "expo-status-bar";
import {
  Component,
  type ComponentRef,
  type ReactNode,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  Animated,
  BackHandler,
  Image,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import {
  buildQuestionIndex,
  computeCatalogStats,
  FILTER_LABELS,
  getFilteredQuestions,
} from "../shared/catalog-core";
import { getExamAutoReviewQuestionIds } from "../shared/exam-core";
import {
  applyAnswerToProgress,
  buildExportPayload,
  clearAnswerFromProgress,
  createDefaultSession,
  getMostRecentlyAnswered,
  parseAndValidateExport,
} from "../shared/progress-core";
import {
  buildSearchIndex,
  getSuggestedTopics,
  type SearchIndex,
  searchQuestions,
} from "../shared/search";
import type {
  ExamHistoryEntry,
  FilterMode,
  ProgressExportV1,
  Question,
  QuestionProgress,
  SessionState,
} from "../shared/types";
import { BottomNav } from "./src/components/BottomNav";
import { ExamModeView } from "./src/components/exam/ExamModeView";
import { Header } from "./src/components/Header";
import { JumpSheet } from "./src/components/JumpSheet";
import { MediaViewer } from "./src/components/MediaViewer";
import { ProgressModal } from "./src/components/ProgressModal";
import { QuestionCard } from "./src/components/QuestionCard";
import { useSwipeNavigation } from "./src/hooks/useSwipeNavigation";
import { loadBundledCatalog, loadBundledSearchMeta } from "./src/lib/catalog";
import { buildQuestionShareUrl, resolveMobileMediaUrl } from "./src/lib/config";
import { mobileDb } from "./src/lib/sqlite-db";
import { COLORS } from "./src/theme";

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

function MotoTeoriaApp() {
  const catalog = useMemo(() => loadBundledCatalog(), []);
  const searchMeta = useMemo(() => loadBundledSearchMeta(), []);
  const questions = catalog.questions;
  const catalogVersion = catalog.version;

  const questionIndex = useMemo(() => buildQuestionIndex(questions), [questions]);
  const questionOrderIndex = useMemo(() => {
    const map = new Map<string, number>();
    for (let i = 0; i < questions.length; i++) {
      map.set(questions[i].id, i);
    }
    return map;
  }, [questions]);

  // Lazily build the search index so cold start is never blocked by indexing 59k tokens
  const searchIndexRef = useRef<SearchIndex | null>(null);
  const getOrBuildSearchIndex = useCallback((): SearchIndex => {
    if (!searchIndexRef.current) {
      searchIndexRef.current = buildSearchIndex(questions, searchMeta);
    }
    return searchIndexRef.current;
  }, [questions, searchMeta]);

  const [progressMap, setProgressMap] = useState<Map<string, QuestionProgress>>(new Map());
  const [examHistory, setExamHistory] = useState<ExamHistoryEntry[]>([]);
  const [appMode, setAppMode] = useState<"study" | "exam">("study");
  const [session, setSession] = useState<SessionState>(() => createDefaultSession());
  const [pinnedUnansweredId, setPinnedUnansweredId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [splashVisible, setSplashVisible] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isJumpOpen, setIsJumpOpen] = useState(false);
  const [isStatsOpen, setIsStatsOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const splashOpacity = useRef(new Animated.Value(1)).current;
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const progressWriteChainRef = useRef<Promise<unknown>>(Promise.resolve());
  const progressOpSeqRef = useRef<Map<string, number>>(new Map());
  const pendingSessionRef = useRef<SessionState | null>(null);
  const sessionFlushingRef = useRef(false);

  useEffect(() => {
    if (isLoading || loadError) return;
    const timer = setTimeout(() => {
      Animated.timing(splashOpacity, {
        toValue: 0,
        duration: 280,
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (finished) setSplashVisible(false);
      });
    }, 550);
    return () => clearTimeout(timer);
  }, [isLoading, loadError, splashOpacity]);

  // Warm up search index quietly after splash finishes so first search tap is instant
  useEffect(() => {
    if (isLoading || splashVisible || searchIndexRef.current) return;
    const timer = setTimeout(() => {
      getOrBuildSearchIndex();
    }, 200);
    return () => clearTimeout(timer);
  }, [getOrBuildSearchIndex, isLoading, splashVisible]);

  const searchQuery = session.searchQuery ?? "";
  const searchQuestionId = session.searchQuestionId ?? null;

  const showToast = useCallback((message: string) => {
    setToast(message);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(timer);
  }, [toast]);

  // Initial load from SQLite
  useEffect(() => {
    let cancelled = false;

    async function init() {
      try {
        const [loadedProgress, loadedSession, loadedExamHistory] = await Promise.all([
          mobileDb.getAllProgress(),
          mobileDb.getSession(),
          mobileDb.getAllExamHistory(),
        ]);

        if (cancelled) return;

        setProgressMap(loadedProgress);
        setExamHistory(loadedExamHistory);

        const resolvedId = resolveResumeQuestionId(
          questions,
          questionIndex,
          loadedSession,
          loadedProgress
        );

        setSession({
          ...loadedSession,
          currentQuestionId: loadedSession.currentQuestionId ?? resolvedId,
          searchQuery: loadedSession.searchQuery ?? "",
          searchQuestionId: loadedSession.searchQuestionId ?? null,
        });
        setIsLoading(false);
      } catch (err) {
        if (cancelled) return;
        setLoadError(
          err instanceof Error ? err.message : "Nie udało się uruchomić lokalnej bazy danych."
        );
        setIsLoading(false);
      }
    }

    init();
    return () => {
      cancelled = true;
      pendingSessionRef.current = null;
    };
  }, [questionIndex, questions]);

  // Coalesced session writer (matches web architecture)
  const persistSession = useCallback((nextSession: SessionState) => {
    setSession(nextSession);
    pendingSessionRef.current = nextSession;
    if (sessionFlushingRef.current) return;
    sessionFlushingRef.current = true;

    (async () => {
      try {
        while (pendingSessionRef.current) {
          const toWrite = pendingSessionRef.current;
          pendingSessionRef.current = null;
          await mobileDb.saveSession(toWrite);
        }
      } catch {
        // Keep in-memory session even if a background write fails
      } finally {
        sessionFlushingRef.current = false;
      }
    })();
  }, []);

  const baseFilteredQuestions = useMemo(() => {
    const base = getFilteredQuestions(questions, session.activeFilter, progressMap);
    if (
      session.activeFilter === "unanswered" &&
      pinnedUnansweredId &&
      !base.some((q) => q.id === pinnedUnansweredId)
    ) {
      const pinned = questionIndex.get(pinnedUnansweredId);
      if (pinned) {
        const fullIdx = questionOrderIndex.get(pinnedUnansweredId) ?? Number.MAX_SAFE_INTEGER;
        const result = [...base];
        const insertAt = result.findIndex(
          (q) => (questionOrderIndex.get(q.id) ?? Number.MAX_SAFE_INTEGER) > fullIdx
        );
        if (insertAt === -1) result.push(pinned);
        else result.splice(insertAt, 0, pinned);
        return result;
      }
    }
    return base;
  }, [
    pinnedUnansweredId,
    progressMap,
    questionIndex,
    questionOrderIndex,
    questions,
    session.activeFilter,
  ]);

  const trimmedSearch = searchQuery.trim();
  const deferredSearch = useDeferredValue(trimmedSearch);

  const filteredQuestions = useMemo(() => {
    if (!deferredSearch) return baseFilteredQuestions;
    return searchQuestions(baseFilteredQuestions, deferredSearch, getOrBuildSearchIndex()).map(
      (m) => m.question
    );
  }, [baseFilteredQuestions, deferredSearch, getOrBuildSearchIndex]);

  // Compute suggested topic chips lazily only when search panel is open and query is empty
  const suggestedTopics = useMemo(() => {
    if (!isSearchOpen || trimmedSearch.length > 0) return [];
    return getSuggestedTopics(baseFilteredQuestions, getOrBuildSearchIndex());
  }, [baseFilteredQuestions, getOrBuildSearchIndex, isSearchOpen, trimmedSearch.length]);

  const stats = useMemo(
    () => computeCatalogStats(questions, progressMap),
    [questions, progressMap]
  );

  const recentProgress = useMemo(
    () => getMostRecentlyAnswered(progressMap),
    [progressMap]
  );

  const activeSessionIndex = useMemo(() => {
    if (filteredQuestions.length === 0) return -1;
    const preferredId = deferredSearch ? searchQuestionId : session.currentQuestionId;
    if (preferredId) {
      const idx = filteredQuestions.findIndex((q) => q.id === preferredId);
      if (idx !== -1) return idx;
    }
    if (!deferredSearch) {
      const lastForFilter = session.lastByFilter[session.activeFilter];
      if (lastForFilter) {
        const idx = filteredQuestions.findIndex((q) => q.id === lastForFilter);
        if (idx !== -1) return idx;
      }
    }
    return 0;
  }, [
    deferredSearch,
    filteredQuestions,
    searchQuestionId,
    session.activeFilter,
    session.currentQuestionId,
    session.lastByFilter,
  ]);

  // Prefetch nearby JPG images into disk cache so tapping Next/Prev is instant
  useEffect(() => {
    if (isLoading || activeSessionIndex < 0) return;
    const urls: string[] = [];
    for (const offset of [1, 2, 3, -1]) {
      const candidate = filteredQuestions[activeSessionIndex + offset];
      if (!candidate?.media || candidate.media.toLowerCase().endsWith(".mp4")) continue;
      const url = resolveMobileMediaUrl(candidate.media);
      if (url) urls.push(url);
    }
    if (urls.length > 0) {
      ExpoImage.prefetch(urls, "disk").catch(() => {});
    }
  }, [activeSessionIndex, filteredQuestions, isLoading]);

  const activeQuestion: Question | null =
    activeSessionIndex >= 0 ? (filteredQuestions[activeSessionIndex] ?? null) : null;

  const activeProgress = activeQuestion ? progressMap.get(activeQuestion.id) : undefined;
  const activeSearchMeta = activeQuestion ? searchMeta[activeQuestion.id] : undefined;

  const scrollToTop = useCallback(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, []);

  // Android hardware Back button (study mode; ExamModeView installs its own handler in exam mode)
  useEffect(() => {
    if (appMode !== "study") return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (isJumpOpen) {
        setIsJumpOpen(false);
        return true;
      }
      if (isStatsOpen) {
        setIsStatsOpen(false);
        return true;
      }
      if (trimmedSearch.length > 0) {
        setPinnedUnansweredId(null);
        setIsSearchOpen(false);
        persistSession({
          ...session,
          searchQuery: "",
          searchQuestionId: null,
          updatedAt: Date.now(),
        });
        return true;
      }
      if (isSearchOpen) {
        setIsSearchOpen(false);
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [appMode, isJumpOpen, isSearchOpen, isStatsOpen, persistSession, session, trimmedSearch.length]);

  const navigateToQuestion = useCallback(
    (questionId: string, nextFilter?: FilterMode) => {
      setPinnedUnansweredId(null);
      const filterToUse = nextFilter ?? session.activeFilter;
      const now = Date.now();
      const switchingFilter = nextFilter !== undefined && nextFilter !== session.activeFilter;

      if (trimmedSearch && !switchingFilter) {
        persistSession({
          ...session,
          searchQuestionId: questionId,
          updatedAt: now,
        });
      } else {
        persistSession({
          ...session,
          activeFilter: filterToUse,
          currentQuestionId: questionId,
          lastByFilter: {
            ...session.lastByFilter,
            [filterToUse]: questionId,
          },
          searchQuery: switchingFilter ? "" : (session.searchQuery ?? ""),
          searchQuestionId: switchingFilter ? null : (session.searchQuestionId ?? null),
          updatedAt: now,
        });
      }
      scrollToTop();
    },
    [persistSession, scrollToTop, session, trimmedSearch]
  );

  const handleSelectFilter = useCallback(
    (nextFilter: FilterMode) => {
      if (nextFilter === session.activeFilter) return;
      setPinnedUnansweredId(null);
      const nextBaseList = getFilteredQuestions(questions, nextFilter, progressMap);
      const savedForFilter = session.lastByFilter[nextFilter];
      const nextId =
        savedForFilter && nextBaseList.some((q) => q.id === savedForFilter)
          ? savedForFilter
          : (nextBaseList[0]?.id ?? null);

      const nextSearchMatches = trimmedSearch
        ? searchQuestions(nextBaseList, trimmedSearch, getOrBuildSearchIndex())
        : [];
      const nextSearchId = trimmedSearch
        ? (searchQuestionId && nextSearchMatches.some((m) => m.question.id === searchQuestionId)
            ? searchQuestionId
            : (nextSearchMatches[0]?.question.id ?? null))
        : null;

      persistSession({
        ...session,
        activeFilter: nextFilter,
        currentQuestionId: nextId,
        lastByFilter: nextId
          ? { ...session.lastByFilter, [nextFilter]: nextId }
          : session.lastByFilter,
        searchQuestionId: nextSearchId,
        updatedAt: Date.now(),
      });
      scrollToTop();
    },
    [
      getOrBuildSearchIndex,
      persistSession,
      progressMap,
      questions,
      scrollToTop,
      searchQuestionId,
      session,
      trimmedSearch,
    ]
  );

  const handleSearchQueryChange = useCallback(
    (nextQuery: string) => {
      setPinnedUnansweredId(null);
      const cleaned = nextQuery.trim();
      // Do not run synchronous searchQuestions here — filteredQuestions uses
      // useDeferredValue(trimmedSearch) and activeSessionIndex falls back to
      // index 0 when searchQuestionId is absent from the updated matches.
      persistSession({
        ...session,
        searchQuery: nextQuery,
        searchQuestionId: cleaned ? searchQuestionId : null,
        updatedAt: Date.now(),
      });
      scrollToTop();
    },
    [persistSession, scrollToTop, searchQuestionId, session]
  );

  const handlePrev = useCallback(() => {
    if (activeSessionIndex > 0) {
      const prev = filteredQuestions[activeSessionIndex - 1];
      if (prev) navigateToQuestion(prev.id);
    }
  }, [activeSessionIndex, filteredQuestions, navigateToQuestion]);

  const handleNext = useCallback(() => {
    if (activeSessionIndex >= 0 && activeSessionIndex < filteredQuestions.length - 1) {
      const next = filteredQuestions[activeSessionIndex + 1];
      if (next) navigateToQuestion(next.id);
    }
  }, [activeSessionIndex, filteredQuestions, navigateToQuestion]);

  const { panHandlers: swipePanHandlers, animatedStyle: swipeAnimatedStyle } =
    useSwipeNavigation({
      enabled: appMode === "study" && Boolean(activeQuestion) && !isJumpOpen && !isStatsOpen,
      hasPrev: activeSessionIndex > 0,
      hasNext: activeSessionIndex >= 0 && activeSessionIndex < filteredQuestions.length - 1,
      onPrev: handlePrev,
      onNext: handleNext,
    });

  const handleJumpToFilteredIndex = useCallback(
    (index: number) => {
      const target = filteredQuestions[index];
      if (target) {
        navigateToQuestion(target.id);
      }
    },
    [filteredQuestions, navigateToQuestion]
  );

  const handleJumpToQuestionId = useCallback(
    (questionId: string) => {
      if (!questionIndex.has(questionId)) return;
      const inCurrent = filteredQuestions.some((q) => q.id === questionId);
      if (inCurrent) {
        navigateToQuestion(questionId);
      } else {
        navigateToQuestion(questionId, "all");
        showToast(`Przełączono na „Wszystkie” — pytanie #${questionId}`);
      }
    },
    [filteredQuestions, navigateToQuestion, questionIndex, showToast]
  );

  const handleSelectAnswer = useCallback(
    (choiceKey: string) => {
      if (!activeQuestion) return;
      const qId = activeQuestion.id;
      const isCorrect = choiceKey === activeQuestion.answer;
      const now = Date.now();

      Haptics.notificationAsync(
        isCorrect
          ? Haptics.NotificationFeedbackType.Success
          : Haptics.NotificationFeedbackType.Error
      ).catch(() => {});

      if (session.activeFilter === "unanswered") {
        setPinnedUnansweredId(qId);
      }

      const seq = (progressOpSeqRef.current.get(qId) ?? 0) + 1;
      progressOpSeqRef.current.set(qId, seq);

      setProgressMap((prev) => {
        const next = new Map(prev);
        next.set(qId, applyAnswerToProgress(prev.get(qId), qId, choiceKey, isCorrect, now));
        return next;
      });

      progressWriteChainRef.current = progressWriteChainRef.current
        .catch(() => {})
        .then(() => mobileDb.recordAnswer(qId, choiceKey, isCorrect, now))
        .then((updated) => {
          if (progressOpSeqRef.current.get(qId) !== seq) return;
          setProgressMap((prev) => {
            const next = new Map(prev);
            next.set(qId, updated);
            return next;
          });
        })
        .catch(() => {
          showToast("Nie udało się zapisać odpowiedzi w bazie SQLite.");
        });

      if (!isCorrect) {
        showToast("Dodano do zakładki „Do powtórki”");
      }
    },
    [activeQuestion, session.activeFilter, showToast]
  );

  const handleRetryAnswer = useCallback(() => {
    if (!activeQuestion) return;
    const qId = activeQuestion.id;
    const now = Date.now();

    Haptics.selectionAsync().catch(() => {});

    const seq = (progressOpSeqRef.current.get(qId) ?? 0) + 1;
    progressOpSeqRef.current.set(qId, seq);

    setProgressMap((prev) => {
      const next = new Map(prev);
      next.set(qId, clearAnswerFromProgress(prev.get(qId), qId, now));
      return next;
    });

    progressWriteChainRef.current = progressWriteChainRef.current
      .catch(() => {})
      .then(() => mobileDb.clearAnswer(qId, now))
      .then((updated) => {
        if (progressOpSeqRef.current.get(qId) !== seq) return;
        setProgressMap((prev) => {
          const next = new Map(prev);
          next.set(qId, updated);
          return next;
        });
      })
      .catch(() => {
        showToast("Nie udało się zresetować odpowiedzi.");
      });
  }, [activeQuestion, showToast]);

  const handleToggleReview = useCallback(
    (nextNeedsReview: boolean) => {
      if (!activeQuestion) return;
      const qId = activeQuestion.id;
      const now = Date.now();

      Haptics.selectionAsync().catch(() => {});

      const seq = (progressOpSeqRef.current.get(qId) ?? 0) + 1;
      progressOpSeqRef.current.set(qId, seq);

      setProgressMap((prev) => {
        const next = new Map(prev);
        const existing = prev.get(qId);
        next.set(qId, {
          questionId: qId,
          lastAnswer: existing?.lastAnswer ?? null,
          isCorrect: existing?.isCorrect ?? null,
          answeredAt: existing?.answeredAt ?? null,
          firstAnsweredAt: existing?.firstAnsweredAt ?? null,
          attempts: existing?.attempts ?? 0,
          wrongCount: existing?.wrongCount ?? 0,
          needsReview: nextNeedsReview,
          needsExplanation: existing?.needsExplanation ?? false,
          updatedAt: now,
        });
        return next;
      });

      progressWriteChainRef.current = progressWriteChainRef.current
        .catch(() => {})
        .then(() => mobileDb.setNeedsReview(qId, nextNeedsReview, now))
        .then((updated) => {
          if (progressOpSeqRef.current.get(qId) !== seq) return;
          setProgressMap((prev) => {
            const next = new Map(prev);
            next.set(qId, updated);
            return next;
          });
        })
        .catch(() => {
          showToast("Nie udało się zapisać flagi powtórki.");
        });

      showToast(nextNeedsReview ? "Dodano do powtórek" : "Usunięto z powtórek");
    },
    [activeQuestion, showToast]
  );

  const handleToggleExplanation = useCallback(
    (nextNeedsExplanation: boolean) => {
      if (!activeQuestion) return;
      const qId = activeQuestion.id;
      const now = Date.now();

      Haptics.selectionAsync().catch(() => {});

      const seq = (progressOpSeqRef.current.get(qId) ?? 0) + 1;
      progressOpSeqRef.current.set(qId, seq);

      setProgressMap((prev) => {
        const next = new Map(prev);
        const existing = prev.get(qId);
        next.set(qId, {
          questionId: qId,
          lastAnswer: existing?.lastAnswer ?? null,
          isCorrect: existing?.isCorrect ?? null,
          answeredAt: existing?.answeredAt ?? null,
          firstAnsweredAt: existing?.firstAnsweredAt ?? null,
          attempts: existing?.attempts ?? 0,
          wrongCount: existing?.wrongCount ?? 0,
          needsReview: existing?.needsReview ?? false,
          needsExplanation: nextNeedsExplanation,
          updatedAt: now,
        });
        return next;
      });

      progressWriteChainRef.current = progressWriteChainRef.current
        .catch(() => {})
        .then(() => mobileDb.setNeedsExplanation(qId, nextNeedsExplanation, now))
        .then((updated) => {
          if (progressOpSeqRef.current.get(qId) !== seq) return;
          setProgressMap((prev) => {
            const next = new Map(prev);
            next.set(qId, updated);
            return next;
          });
        })
        .catch(() => {
          showToast("Nie udało się zapisać flagi wyjaśnienia.");
        });

      showToast(
        nextNeedsExplanation ? "Oznaczono „Do wyjaśnienia”" : "Usunięto z „Do wyjaśnienia”"
      );
    },
    [activeQuestion, showToast]
  );

  const handleShare = useCallback(async () => {
    if (!activeQuestion) return;
    const shareUrl = buildQuestionShareUrl(activeQuestion.id);
    try {
      await Share.share({
        title: `MotoTeoria — pytanie #${activeQuestion.id}`,
        message: `Pytanie #${activeQuestion.id} (kat. A): ${activeQuestion.text}\n${shareUrl}`,
        url: shareUrl,
      });
    } catch {
      // User dismissed share sheet
    }
  }, [activeQuestion]);

  const handleBuildExportJson = useCallback(() => {
    const payload = buildExportPayload(
      session,
      progressMap,
      catalogVersion,
      Date.now(),
      examHistory
    );
    const dateStamp = new Date().toISOString().slice(0, 10);
    return {
      filename: `mototeoria-postep-${dateStamp}.json`,
      json: JSON.stringify(payload),
    };
  }, [catalogVersion, examHistory, progressMap, session]);

  const handleConfirmImport = useCallback(
    async (payload: ProgressExportV1, mode: "replace" | "merge") => {
      setPinnedUnansweredId(null);
      pendingSessionRef.current = null;
      const result = await mobileDb.importProgressPayload(payload, mode);
      setProgressMap(result.progressMap);
      setExamHistory(result.examHistory);
      const resolvedId = resolveResumeQuestionId(
        questions,
        questionIndex,
        result.session,
        result.progressMap
      );
      setSession({
        ...result.session,
        currentQuestionId: result.session.currentQuestionId ?? resolvedId,
      });
    },
    [questionIndex, questions]
  );

  const handleResetAll = useCallback(async () => {
    setPinnedUnansweredId(null);
    pendingSessionRef.current = null;
    await mobileDb.clearAllProgress();
    const freshSession = createDefaultSession();
    freshSession.currentQuestionId = questions[0]?.id ?? null;
    setProgressMap(new Map());
    setExamHistory([]);
    setSession(freshSession);
  }, [questions]);

  const handleExamFinished = useCallback(
    async (entry: ExamHistoryEntry) => {
      const autoReviewIds = getExamAutoReviewQuestionIds(entry);
      const now = Date.now();
      const [updatedHistory, updatedReviewItems] = await Promise.all([
        mobileDb.saveExamHistoryEntry(entry),
        autoReviewIds.length > 0
          ? mobileDb.markManyNeedsReview(autoReviewIds, now)
          : Promise.resolve([]),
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
      const remaining = await mobileDb.deleteExamHistoryEntry(id);
      setExamHistory(remaining);
      showToast("Usunięto egzamin z historii");
    },
    [showToast]
  );

  const handleAddExamIncorrectToReview = useCallback(
    async (questionIds: string[]) => {
      if (questionIds.length === 0) return;
      const now = Date.now();
      const updatedItems = await mobileDb.markManyNeedsReview(questionIds, now);
      setProgressMap((prev) => {
        const next = new Map(prev);
        for (const item of updatedItems) {
          next.set(item.questionId, item);
        }
        return next;
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      showToast(`Dodano ${updatedItems.length} błędnych pytań do „Do powtórki”`);
    },
    [showToast]
  );

  const handleToggleReviewById = useCallback(
    (qId: string, nextNeedsReview: boolean) => {
      const now = Date.now();
      Haptics.selectionAsync().catch(() => {});
      const seq = (progressOpSeqRef.current.get(qId) ?? 0) + 1;
      progressOpSeqRef.current.set(qId, seq);

      setProgressMap((prev) => {
        const next = new Map(prev);
        const existing = prev.get(qId);
        next.set(qId, {
          questionId: qId,
          lastAnswer: existing?.lastAnswer ?? null,
          isCorrect: existing?.isCorrect ?? null,
          answeredAt: existing?.answeredAt ?? null,
          firstAnsweredAt: existing?.firstAnsweredAt ?? null,
          attempts: existing?.attempts ?? 0,
          wrongCount: existing?.wrongCount ?? 0,
          needsReview: nextNeedsReview,
          needsExplanation: existing?.needsExplanation ?? false,
          updatedAt: now,
        });
        return next;
      });

      progressWriteChainRef.current = progressWriteChainRef.current
        .catch(() => {})
        .then(() => mobileDb.setNeedsReview(qId, nextNeedsReview, now))
        .then((updated) => {
          if (progressOpSeqRef.current.get(qId) !== seq) return;
          setProgressMap((prev) => {
            const next = new Map(prev);
            next.set(qId, updated);
            return next;
          });
        })
        .catch(() => {
          showToast("Nie udało się zapisać flagi powtórki.");
        });

      showToast(nextNeedsReview ? "Dodano do powtórek" : "Usunięto z powtórek");
    },
    [showToast]
  );

  const handleToggleExplanationById = useCallback(
    (qId: string, nextNeedsExplanation: boolean) => {
      const now = Date.now();
      Haptics.selectionAsync().catch(() => {});
      const seq = (progressOpSeqRef.current.get(qId) ?? 0) + 1;
      progressOpSeqRef.current.set(qId, seq);

      setProgressMap((prev) => {
        const next = new Map(prev);
        const existing = prev.get(qId);
        next.set(qId, {
          questionId: qId,
          lastAnswer: existing?.lastAnswer ?? null,
          isCorrect: existing?.isCorrect ?? null,
          answeredAt: existing?.answeredAt ?? null,
          firstAnsweredAt: existing?.firstAnsweredAt ?? null,
          attempts: existing?.attempts ?? 0,
          wrongCount: existing?.wrongCount ?? 0,
          needsReview: existing?.needsReview ?? false,
          needsExplanation: nextNeedsExplanation,
          updatedAt: now,
        });
        return next;
      });

      progressWriteChainRef.current = progressWriteChainRef.current
        .catch(() => {})
        .then(() => mobileDb.setNeedsExplanation(qId, nextNeedsExplanation, now))
        .then((updated) => {
          if (progressOpSeqRef.current.get(qId) !== seq) return;
          setProgressMap((prev) => {
            const next = new Map(prev);
            next.set(qId, updated);
            return next;
          });
        })
        .catch(() => {
          showToast("Nie udało się zapisać flagi wyjaśnienia.");
        });

      showToast(
        nextNeedsExplanation ? "Oznaczono „Do wyjaśnienia”" : "Usunięto z „Do wyjaśnienia”"
      );
    },
    [showToast]
  );

  const recentResumeQuestionId =
    recentProgress &&
    activeQuestion &&
    recentProgress.questionId !== activeQuestion.id &&
    questionIndex.has(recentProgress.questionId)
      ? recentProgress.questionId
      : null;

  const examPassedCount = useMemo(
    () => examHistory.filter((entry) => entry.passed).length,
    [examHistory]
  );

  const renderSplashContent = (showSpinner: boolean) => (
    <SafeAreaView style={styles.splashSafeArea}>
      <View style={styles.splashCenter}>
        <Image
          source={require("./assets/splash-icon.png")}
          style={styles.splashLogo}
          resizeMode="contain"
        />
        <Text style={styles.splashTitle}>MotoTeoria</Text>
        <Text style={styles.splashSubtitle}>Prawo jazdy kat. A</Text>
        {showSpinner ? (
          <ActivityIndicator
            size="small"
            color={COLORS.amberLight}
            style={styles.splashSpinner}
          />
        ) : null}
      </View>

      <View style={styles.splashFooter}>
        <Text style={styles.splashBrand}>
          By <Text style={styles.splashBrandStrong}>Softica</Text>
        </Text>
      </View>
    </SafeAreaView>
  );

  if (isLoading) {
    return (
      <View style={styles.splashOverlay}>
        <StatusBar style="light" />
        {renderSplashContent(true)}
      </View>
    );
  }

  if (loadError) {
    return (
      <SafeAreaView style={styles.centeredScreen}>
        <StatusBar style="light" />
        <Ionicons name="alert-circle-outline" size={36} color={COLORS.roseLight} />
        <Text style={styles.errorTitle}>Błąd uruchamiania</Text>
        <Text style={styles.errorBody}>{loadError}</Text>
      </SafeAreaView>
    );
  }

  if (appMode === "exam") {
    return (
      <SafeAreaView style={styles.root} edges={["top", "left", "right"]}>
        <StatusBar style="light" />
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

        {toast ? (
          <View style={styles.toastWrap} pointerEvents="none">
            <View style={styles.toastPill}>
              <Text style={styles.toastText}>{toast}</Text>
            </View>
          </View>
        ) : null}
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.root} edges={["top", "left", "right"]}>
      <StatusBar style="light" />

      <Header
        activeFilter={session.activeFilter}
        stats={stats}
        onSelectFilter={handleSelectFilter}
        onOpenExam={() => setAppMode("exam")}
        onOpenStats={() => setIsStatsOpen(true)}
        recentResumeQuestionId={recentResumeQuestionId}
        onJumpToRecent={() => {
          if (recentResumeQuestionId) handleJumpToQuestionId(recentResumeQuestionId);
        }}
        searchQuery={searchQuery}
        onSearchQueryChange={handleSearchQueryChange}
        isSearchOpen={isSearchOpen}
        onSearchOpenChange={setIsSearchOpen}
        searchMatchCount={filteredQuestions.length}
        suggestedTopics={suggestedTopics}
      />

      <View collapsable={false} style={styles.swipeContainer} {...swipePanHandlers}>
        <ScrollView
          ref={scrollRef}
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          {activeQuestion ? (
            <Animated.View style={[styles.questionStage, swipeAnimatedStyle]}>
              <MediaViewer
                mediaPath={activeQuestion.media}
                questionId={activeQuestion.id}
              />
              <QuestionCard
                question={activeQuestion}
                progress={activeProgress}
                searchMeta={activeSearchMeta}
                onSelectAnswer={handleSelectAnswer}
                onRetryAnswer={handleRetryAnswer}
                onToggleReview={handleToggleReview}
                onToggleExplanation={handleToggleExplanation}
                onShare={handleShare}
                onSelectTag={handleSearchQueryChange}
              />
            </Animated.View>
          ) : (
            <View style={styles.emptyState}>
              <Ionicons
                name={trimmedSearch ? "search-outline" : "compass-outline"}
                size={34}
                color={COLORS.textDim}
              />
              <Text style={styles.emptyTitle}>
                {trimmedSearch
                  ? `Brak wyników dla „${trimmedSearch}”`
                  : `Brak pytań w zakładce „${FILTER_LABELS[session.activeFilter]}”`}
              </Text>
              <Text style={styles.emptySub}>
                {trimmedSearch
                  ? "Spróbuj innego słowa kluczowego, kodu znaku (np. B-20) lub wyczyść filtr."
                  : session.activeFilter === "unanswered"
                    ? "Świetna robota! Odpowiedziałeś na wszystkie pytania w tym widoku."
                    : "Oznacz pytania podczas nauki, aby pojawiły się w tej zakładce."}
              </Text>

              <View style={styles.emptyActions}>
                {trimmedSearch ? (
                  <Pressable
                    onPress={() => handleSearchQueryChange("")}
                    style={({ pressed }) => [styles.primaryBtn, pressed && styles.pressed]}
                  >
                    <Text style={styles.primaryBtnText}>Wyczyść wyszukiwanie</Text>
                  </Pressable>
                ) : null}

                {session.activeFilter !== "all" ? (
                  <Pressable
                    onPress={() => handleSelectFilter("all")}
                    style={({ pressed }) => [styles.secondaryBtn, pressed && styles.pressed]}
                  >
                    <Text style={styles.secondaryBtnText}>Pokaż wszystkie</Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
          )}
        </ScrollView>
      </View>

      {activeQuestion && (
        <BottomNav
          currentPosition={activeSessionIndex + 1}
          totalInFilter={filteredQuestions.length}
          questionId={activeQuestion.id}
          hasPrev={activeSessionIndex > 0}
          hasNext={activeSessionIndex < filteredQuestions.length - 1}
          onPrev={handlePrev}
          onNext={handleNext}
          onOpenJump={() => setIsJumpOpen(true)}
        />
      )}

      {toast ? (
        <View style={styles.toastWrap} pointerEvents="none">
          <View style={styles.toastPill}>
            <Text style={styles.toastText}>{toast}</Text>
          </View>
        </View>
      ) : null}

      {isJumpOpen ? (
        <JumpSheet
          isOpen={isJumpOpen}
          onClose={() => setIsJumpOpen(false)}
          activeFilter={session.activeFilter}
          activeSearchQuery={searchQuery}
          filteredQuestions={filteredQuestions}
          allQuestions={questions}
          searchIndex={getOrBuildSearchIndex()}
          currentQuestionId={activeQuestion?.id ?? ""}
          progressMap={progressMap}
          recentProgress={recentProgress}
          onJumpToFilteredIndex={handleJumpToFilteredIndex}
          onJumpToQuestionId={handleJumpToQuestionId}
          onApplySessionSearch={handleSearchQueryChange}
        />
      ) : null}

      {isStatsOpen ? (
        <ProgressModal
          isOpen={isStatsOpen}
          onClose={() => setIsStatsOpen(false)}
          catalogVersion={catalogVersion}
          stats={stats}
          examHistoryCount={examHistory.length}
          examPassedCount={examPassedCount}
          recentProgress={recentProgress}
          onBuildExportJson={handleBuildExportJson}
          onParseImport={parseAndValidateExport}
          onConfirmImport={handleConfirmImport}
          onResetAll={handleResetAll}
        />
      ) : null}

      {splashVisible ? (
        <Animated.View
          pointerEvents="none"
          style={[styles.splashOverlay, { opacity: splashOpacity }]}
        >
          {renderSplashContent(false)}
        </Animated.View>
      ) : null}
    </SafeAreaView>
  );
}

class AppErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <SafeAreaView style={styles.centeredScreen}>
          <StatusBar style="light" />
          <Ionicons name="alert-circle-outline" size={36} color={COLORS.roseLight} />
          <Text style={styles.errorTitle}>Wystąpił nieoczekiwany błąd</Text>
          <Text style={styles.errorBody}>
            Twój zapisany postęp w bazie SQLite jest bezpieczny. Uruchom ekran ponownie.
          </Text>
          <Pressable
            onPress={() => this.setState({ hasError: false })}
            style={({ pressed }) => [styles.primaryBtn, pressed && styles.pressed]}
          >
            <Text style={styles.primaryBtnText}>Spróbuj ponownie</Text>
          </Pressable>
        </SafeAreaView>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  return (
    <SafeAreaProvider>
      <AppErrorBoundary>
        <MotoTeoriaApp />
      </AppErrorBoundary>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  splashOverlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: COLORS.bg,
    zIndex: 50,
  },
  splashSafeArea: {
    flex: 1,
    backgroundColor: COLORS.bg,
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 24,
    paddingBottom: 28,
  },
  splashCenter: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  splashLogo: {
    width: 136,
    height: 136,
    marginBottom: 4,
  },
  splashTitle: {
    color: COLORS.text,
    fontSize: 28,
    fontWeight: "800",
    letterSpacing: -0.3,
  },
  splashSubtitle: {
    color: COLORS.amberLight,
    fontSize: 14,
    fontWeight: "600",
    letterSpacing: 0.3,
  },
  splashSpinner: {
    marginTop: 18,
  },
  splashFooter: {
    alignItems: "center",
    paddingVertical: 8,
  },
  splashBrand: {
    color: COLORS.textDim,
    fontSize: 13,
    fontWeight: "500",
    letterSpacing: 0.6,
  },
  splashBrandStrong: {
    color: COLORS.textSecondary,
    fontWeight: "700",
  },
  centeredScreen: {
    flex: 1,
    backgroundColor: COLORS.bg,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 12,
  },
  errorTitle: {
    color: COLORS.roseText,
    fontSize: 17,
    fontWeight: "700",
  },
  errorBody: {
    color: COLORS.textMuted,
    fontSize: 13,
    textAlign: "center",
  },
  swipeContainer: {
    flex: 1,
    overflow: "hidden",
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    padding: 12,
    gap: 12,
    paddingBottom: 24,
  },
  questionStage: {
    gap: 12,
  },
  emptyState: {
    marginTop: 28,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
    padding: 24,
    alignItems: "center",
    gap: 10,
  },
  emptyTitle: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: "700",
    textAlign: "center",
  },
  emptySub: {
    color: COLORS.textMuted,
    fontSize: 13,
    textAlign: "center",
    lineHeight: 19,
  },
  emptyActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: 8,
    marginTop: 6,
  },
  primaryBtn: {
    minHeight: 42,
    paddingHorizontal: 16,
    borderRadius: 10,
    backgroundColor: COLORS.amber,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryBtnText: {
    color: COLORS.bg,
    fontSize: 13,
    fontWeight: "700",
  },
  secondaryBtn: {
    minHeight: 42,
    paddingHorizontal: 16,
    borderRadius: 10,
    backgroundColor: COLORS.elevated,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryBtnText: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: "600",
  },
  toastWrap: {
    position: "absolute",
    left: 16,
    right: 16,
    bottom: 86,
    alignItems: "center",
  },
  toastPill: {
    backgroundColor: "rgba(15, 23, 42, 0.96)",
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 9,
  },
  toastText: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: "600",
  },
  pressed: {
    opacity: 0.78,
  },
});
