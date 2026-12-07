import Ionicons from "@expo/vector-icons/Ionicons";
import * as Haptics from "expo-haptics";
import { type ComponentRef, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Animated,
  BackHandler,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { formatTimestampPl } from "../../../../shared/catalog-core";
import {
  computeExamDetailedStats,
  formatExamClockMmSs,
  WORD_EXAM_CONFIG,
} from "../../../../shared/exam-core";
import type {
  ExamHistoryEntry,
  Question,
  QuestionProgress,
} from "../../../../shared/types";
import { useSwipeNavigation } from "../../hooks/useSwipeNavigation";
import { COLORS } from "../../theme";
import { MediaViewer } from "../MediaViewer";

type ReviewFilter = "all" | "incorrect" | "correct";

interface ExamSummaryProps {
  entry: ExamHistoryEntry;
  questionIndex: Map<string, Question>;
  progressMap: Map<string, QuestionProgress>;
  onAddIncorrectToReview: (questionIds: string[]) => Promise<void>;
  onToggleReviewQuestion: (questionId: string, nextNeedsReview: boolean) => void;
  onToggleExplanationQuestion: (questionId: string, nextNeedsExplanation: boolean) => void;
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
  const insets = useSafeAreaInsets();
  const detailScrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const [filter, setFilter] = useState<ReviewFilter>("all");
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [addingReview, setAddingReview] = useState(false);

  const detailed = useMemo(() => computeExamDetailedStats(entry), [entry]);

  const unreviewedIncorrectIds = useMemo(
    () =>
      detailed.incorrectQuestionIds.filter(
        (qId) => progressMap.get(qId)?.needsReview !== true
      ),
    [detailed.incorrectQuestionIds, progressMap]
  );

  const filteredAnswers = useMemo(
    () =>
      entry.answers
        .map((answer, idx) => ({ answer, idx }))
        .filter(({ answer }) => {
          if (filter === "incorrect") return !answer.isCorrect;
          if (filter === "correct") return answer.isCorrect;
          return true;
        }),
    [entry.answers, filter]
  );

  const inspected =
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

  const handlePrevReview = useCallback(() => {
    if (currentFilteredPos > 0) {
      setSelectedIndex(filteredAnswers[currentFilteredPos - 1].idx);
    }
  }, [currentFilteredPos, filteredAnswers]);

  const handleNextReview = useCallback(() => {
    if (currentFilteredPos >= 0 && currentFilteredPos < filteredAnswers.length - 1) {
      setSelectedIndex(filteredAnswers[currentFilteredPos + 1].idx);
    }
  }, [currentFilteredPos, filteredAnswers]);

  const { panHandlers: reviewSwipePanHandlers, animatedStyle: reviewSwipeStyle } =
    useSwipeNavigation({
      enabled: Boolean(inspected),
      hasPrev: hasPrevReview,
      hasNext: hasNextReview,
      onPrev: handlePrevReview,
      onNext: handleNextReview,
    });

  useEffect(() => {
    if (selectedIndex !== null) {
      detailScrollRef.current?.scrollTo({ y: 0, animated: false });
    }
  }, [selectedIndex]);

  useEffect(() => {
    if (selectedIndex === null) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      setSelectedIndex(null);
      return true;
    });
    return () => sub.remove();
  }, [selectedIndex]);

  const pointDiff = entry.score - entry.passThreshold;
  const finishReasonLabel =
    entry.finishReason === "time_expired"
      ? "Upłynął limit 25 minut"
      : entry.finishReason === "ended_early"
        ? "Zakończono przed czasem"
        : null;

  const handleBulkAdd = async () => {
    if (detailed.incorrectQuestionIds.length === 0) return;
    setAddingReview(true);
    try {
      await onAddIncorrectToReview(detailed.incorrectQuestionIds);
    } finally {
      setAddingReview(false);
    }
  };

  return (
    <View style={styles.container}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        scrollEnabled={!inspected}
        importantForAccessibility={inspected ? "no-hide-descendants" : "auto"}
      >
        <View style={styles.topRow}>
          <Pressable
            onPress={onBackToIntro}
            style={({ pressed }) => [styles.navBtn, pressed && styles.pressed]}
          >
            <Ionicons name="arrow-back" size={16} color={COLORS.textSecondary} />
            <Text style={styles.navBtnText}>Start / Historia</Text>
          </Pressable>

          <Pressable
            onPress={onExitExamMode}
            style={({ pressed }) => [styles.navBtn, pressed && styles.pressed]}
          >
            <Text style={styles.navBtnText}>Wróć do nauki</Text>
          </Pressable>
        </View>

        <View
          style={[
            styles.verdictCard,
            entry.passed ? styles.verdictPassed : styles.verdictFailed,
          ]}
        >
          <View style={styles.verdictHeader}>
            <View style={styles.verdictLeft}>
              <View style={styles.verdictTitleRow}>
                <Ionicons
                  name={entry.passed ? "checkmark-circle" : "close-circle"}
                  size={24}
                  color={entry.passed ? COLORS.emeraldLight : COLORS.roseLight}
                />
                <Text
                  style={[
                    styles.verdictTitle,
                    { color: entry.passed ? COLORS.emeraldLight : COLORS.roseLight },
                  ]}
                >
                  {entry.passed ? "WYNIK POZYTYWNY" : "WYNIK NEGATYWNY"}
                </Text>
              </View>
              <Text style={styles.verdictSub}>
                {entry.passed
                  ? `Egzamin zdany (+${pointDiff} pkt zapasu).`
                  : `Zabrakło ${Math.abs(pointDiff)} pkt do progu ${entry.passThreshold} pkt.`}
              </Text>
              {finishReasonLabel ? (
                <View style={styles.reasonPill}>
                  <Ionicons name="time-outline" size={12} color={COLORS.amberLight} />
                  <Text style={styles.reasonText}>{finishReasonLabel}</Text>
                </View>
              ) : null}
            </View>

            <View style={styles.scoreBox}>
              <Text style={styles.scoreLabel}>Wynik</Text>
              <Text style={styles.scoreBig}>
                {entry.score}
                <Text style={styles.scoreMax}>/{entry.maxScore}</Text>
              </Text>
              <Text style={styles.scoreSub}>próg {entry.passThreshold}</Text>
            </View>
          </View>

          <View style={styles.statsGrid}>
            <View style={styles.statBox}>
              <Text style={styles.statLabel}>Podstawowe</Text>
              <Text style={[styles.statValue, { color: COLORS.indigoText }]}>
                {entry.basicScore} / {entry.basicMaxScore} pkt
              </Text>
              <Text style={styles.statSub}>
                Poprawnych: {entry.basicCorrect}/{entry.basicTotal}
              </Text>
            </View>

            <View style={styles.statBox}>
              <Text style={styles.statLabel}>Specjalistyczne</Text>
              <Text style={[styles.statValue, { color: COLORS.purpleText }]}>
                {entry.specialistScore} / {entry.specialistMaxScore} pkt
              </Text>
              <Text style={styles.statSub}>
                Poprawnych: {entry.specialistCorrect}/{entry.specialistTotal}
              </Text>
            </View>
          </View>

          <View style={styles.metaStrip}>
            <Text style={styles.metaText}>
              Czas: {formatExamClockMmSs(entry.durationMs)} /{" "}
              {formatExamClockMmSs(WORD_EXAM_CONFIG.totalDurationMs)}
            </Text>
            <Text style={styles.metaText}>{formatTimestampPl(entry.finishedAt)}</Text>
          </View>

          <View style={styles.weightsRow}>
            {detailed.byWeight.map((w) => (
              <View key={w.points} style={styles.weightChip}>
                <Text style={styles.weightChipText}>
                  {w.points} pkt: {w.correct}/{w.total}
                </Text>
              </View>
            ))}
            {detailed.totalTimedOut > 0 ? (
              <View style={[styles.weightChip, styles.timeoutChip]}>
                <Text style={styles.timeoutChipText}>Czas: {detailed.totalTimedOut}</Text>
              </View>
            ) : null}
          </View>

          <View style={styles.actionsCol}>
            {detailed.incorrectQuestionIds.length > 0 ? (
              <Pressable
                disabled={addingReview || unreviewedIncorrectIds.length === 0}
                onPress={handleBulkAdd}
                style={({ pressed }) => [
                  styles.reviewAllBtn,
                  unreviewedIncorrectIds.length === 0 && styles.reviewAllBtnDone,
                  pressed && unreviewedIncorrectIds.length > 0 && styles.pressed,
                ]}
              >
                <Ionicons
                  name={
                    unreviewedIncorrectIds.length === 0
                      ? "bookmark"
                      : "bookmark-outline"
                  }
                  size={16}
                  color={
                    unreviewedIncorrectIds.length === 0
                      ? COLORS.emeraldText
                      : COLORS.roseText
                  }
                />
                <Text
                  style={[
                    styles.reviewAllText,
                    unreviewedIncorrectIds.length === 0 && { color: COLORS.emeraldText },
                  ]}
                >
                  {unreviewedIncorrectIds.length === 0
                    ? "Błędne dodane do „Do powtórki”"
                    : entry.finishReason === "ended_early"
                      ? `Dodaj pozostałe pominięte do powtórek (${unreviewedIncorrectIds.length})`
                      : `Dodaj błędne do powtórek (${unreviewedIncorrectIds.length})`}
                </Text>
              </Pressable>
            ) : null}

            <Pressable
              onPress={onStartNewExam}
              style={({ pressed }) => [styles.newExamBtn, pressed && styles.pressed]}
            >
              <Ionicons name="refresh" size={16} color={COLORS.bg} />
              <Text style={styles.newExamBtnText}>Nowy egzamin</Text>
            </Pressable>
          </View>
        </View>

        {/* Questions review list */}
        <View style={styles.listCard}>
          <Text style={styles.listTitle}>Przegląd pytań ({entry.answers.length})</Text>

          <View style={styles.filterRow}>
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
              <Pressable
                key={tab.key}
                onPress={() => setFilter(tab.key)}
                style={[styles.filterChip, filter === tab.key && styles.filterChipActive]}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    filter === tab.key && styles.filterChipTextActive,
                  ]}
                >
                  {tab.label}
                </Text>
              </Pressable>
            ))}
          </View>

          <View style={styles.answerList}>
            {filteredAnswers.length === 0 ? (
              <Text style={styles.emptyListText}>Brak pytań w tym filtrze.</Text>
            ) : (
              filteredAnswers.map(({ answer, idx }) => {
                const q = questionIndex.get(answer.questionId);
                const inReview = progressMap.get(answer.questionId)?.needsReview === true;
                return (
                  <Pressable
                    key={`${answer.questionId}-${idx}`}
                    onPress={() => setSelectedIndex(idx)}
                    style={({ pressed }) => [
                      styles.answerRow,
                      !answer.isCorrect && styles.answerRowWrong,
                      pressed && styles.pressed,
                    ]}
                  >
                    <View
                      style={[
                        styles.indexBadge,
                        answer.isCorrect ? styles.indexBadgeOk : styles.indexBadgeBad,
                      ]}
                    >
                      <Text
                        style={[
                          styles.indexBadgeText,
                          { color: answer.isCorrect ? COLORS.emeraldLight : COLORS.roseLight },
                        ]}
                      >
                        {idx + 1}
                      </Text>
                    </View>

                    <View style={styles.answerBody}>
                      <Text style={styles.answerQuestion} numberOfLines={2}>
                        {q?.text ?? `Pytanie #${answer.questionId}`}
                      </Text>
                      <Text style={styles.answerMeta} numberOfLines={1}>
                        {answer.section === "podstawowy" ? "Podst." : "Spec."} ·{" "}
                        {answer.earnedPoints}/{answer.points} pkt ·{" "}
                        {answer.selectedChoice
                          ? `Twoja: ${answer.selectedChoice}`
                          : answer.timedOut
                            ? "Brak (czas)"
                            : "Brak odp."}
                        {!answer.isCorrect ? ` · Popr.: ${answer.correctAnswer}` : ""}
                        {inReview ? " · Powtórka" : ""}
                      </Text>
                    </View>
                  </Pressable>
                );
              })
            )}
          </View>
        </View>
      </ScrollView>

      {/* Question detail inspection overlay (in-tree so PanResponder swipe & image zoom Modal work cleanly on Android) */}
      {inspected ? (
        <View style={styles.detailModal}>
          <View style={styles.detailHeader}>
            <Text style={styles.detailTitle} numberOfLines={1}>
              {`Pytanie ${inspected.idx + 1}/${entry.answers.length} · #${inspected.answer.questionId} (${inspected.answer.earnedPoints}/${inspected.answer.points} pkt)`}
            </Text>
            <Pressable
              onPress={() => setSelectedIndex(null)}
              style={({ pressed }) => [styles.closeBtn, pressed && styles.pressed]}
              accessibilityLabel="Zamknij podgląd"
            >
              <Ionicons name="close" size={20} color={COLORS.text} />
            </Pressable>
          </View>

          <View
            collapsable={false}
            style={styles.detailSwipeWrap}
            {...reviewSwipePanHandlers}
          >
            <ScrollView
              ref={detailScrollRef}
              style={styles.scroll}
              contentContainerStyle={styles.content}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              <Animated.View style={[styles.detailStage, reviewSwipeStyle]}>
                    {inspected.question ? (
                      <>
                        <MediaViewer
                          mediaPath={inspected.question.media}
                          questionId={inspected.question.id}
                        />

                        <View style={styles.detailCard}>
                          <Text style={styles.detailQuestionText}>
                            {inspected.question.text}
                          </Text>

                          <View style={styles.detailChoices}>
                            {Object.entries(inspected.question.choices).map(([key, label]) => {
                              const isRight = key === inspected.answer.correctAnswer;
                              const isPick = key === inspected.answer.selectedChoice;
                              return (
                                <View
                                  key={key}
                                  style={[
                                    styles.detailChoice,
                                    isRight
                                      ? styles.detailChoiceRight
                                      : isPick
                                        ? styles.detailChoiceWrong
                                        : null,
                                  ]}
                                >
                                  <Text style={styles.detailChoiceKey}>{key}</Text>
                                  <Text style={styles.detailChoiceLabel}>{label}</Text>
                                  {isRight ? (
                                    <Ionicons
                                      name="checkmark-circle"
                                      size={18}
                                      color={COLORS.emeraldLight}
                                    />
                                  ) : isPick ? (
                                    <Ionicons
                                      name="close-circle"
                                      size={18}
                                      color={COLORS.roseLight}
                                    />
                                  ) : null}
                                </View>
                              );
                            })}
                          </View>

                          {inspected.answer.selectedChoice === null ? (
                            <Text style={styles.noAnswerNote}>
                              {inspected.answer.timedOut
                                ? "Nie zaznaczono odpowiedzi przed upływem czasu."
                                : "Brak udzielonej odpowiedzi."}
                            </Text>
                          ) : null}

                          {(() => {
                            const qId = inspected.question.id;
                            const prog = progressMap.get(qId);
                            const needsReview = Boolean(prog?.needsReview);
                            const needsExplanation = Boolean(prog?.needsExplanation);
                            return (
                              <View style={styles.flagRow}>
                                <Pressable
                                  onPress={() =>
                                    onToggleExplanationQuestion(qId, !needsExplanation)
                                  }
                                  style={[
                                    styles.flagBtn,
                                    needsExplanation && styles.flagBtnAmber,
                                  ]}
                                >
                                  <Ionicons
                                    name="help-circle-outline"
                                    size={16}
                                    color={
                                      needsExplanation
                                        ? COLORS.amberLight
                                        : COLORS.textSecondary
                                    }
                                  />
                                  <Text style={styles.flagBtnText}>
                                    {needsExplanation ? "Do wyjaśnienia ✓" : "Do wyjaśnienia"}
                                  </Text>
                                </Pressable>

                                <Pressable
                                  onPress={() => onToggleReviewQuestion(qId, !needsReview)}
                                  style={[styles.flagBtn, needsReview && styles.flagBtnRose]}
                                >
                                  <Ionicons
                                    name={needsReview ? "bookmark" : "bookmark-outline"}
                                    size={16}
                                    color={
                                      needsReview ? COLORS.roseLight : COLORS.textSecondary
                                    }
                                  />
                                  <Text style={styles.flagBtnText}>
                                    {needsReview ? "W powtórkach ✓" : "Do powtórek"}
                                  </Text>
                                </Pressable>
                              </View>
                            );
                          })()}
                        </View>
                      </>
                    ) : (
                      <Text style={styles.emptyListText}>
                        Pytanie #{inspected.answer.questionId} nie istnieje w aktualnej wersji
                        katalogu.
                      </Text>
                    )}
                  </Animated.View>
                </ScrollView>
              </View>

              <View
                style={[styles.detailFooter, { paddingBottom: Math.max(insets.bottom, 10) }]}
              >
                <Pressable
                  disabled={!hasPrevReview}
                  onPress={() => {
                    Haptics.selectionAsync().catch(() => {});
                    handlePrevReview();
                  }}
                  style={({ pressed }) => [
                    styles.detailNavBtn,
                    !hasPrevReview && styles.detailNavDisabled,
                    pressed && hasPrevReview && styles.pressed,
                  ]}
                  accessibilityLabel="Poprzednie pytanie"
                >
                  <Ionicons name="chevron-back" size={18} color={COLORS.textSecondary} />
                  <Text style={styles.detailNavBtnText}>Poprz.</Text>
                </Pressable>

                <Text style={styles.detailNavCenter} numberOfLines={1}>
                  {filter === "all"
                    ? `${currentFilteredPos + 1} / ${filteredAnswers.length}`
                    : `${filter === "incorrect" ? "Błędne" : "Poprawne"} ${currentFilteredPos + 1} / ${filteredAnswers.length}`}
                </Text>

                <Pressable
                  disabled={!hasNextReview}
                  onPress={() => {
                    Haptics.selectionAsync().catch(() => {});
                    handleNextReview();
                  }}
                  style={({ pressed }) => [
                    styles.detailNextBtn,
                    !hasNextReview && styles.detailNavDisabled,
                    pressed && hasNextReview && styles.pressed,
                  ]}
                  accessibilityLabel="Następne pytanie"
                >
                  <Text style={styles.detailNextBtnText}>Nast.</Text>
                  <Ionicons name="chevron-forward" size={18} color={COLORS.bg} />
                </Pressable>
              </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  scroll: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  content: {
    padding: 12,
    gap: 12,
    paddingBottom: 32,
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  navBtn: {
    minHeight: 38,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  navBtnText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: "600",
  },
  verdictCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    gap: 12,
  },
  verdictPassed: {
    backgroundColor: "rgba(16, 185, 129, 0.1)",
    borderColor: COLORS.emeraldBorder,
  },
  verdictFailed: {
    backgroundColor: "rgba(244, 63, 94, 0.1)",
    borderColor: COLORS.roseBorder,
  },
  verdictHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 10,
  },
  verdictLeft: {
    flex: 1,
    gap: 4,
  },
  verdictTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  verdictTitle: {
    fontSize: 17,
    fontWeight: "800",
  },
  verdictSub: {
    color: COLORS.textSecondary,
    fontSize: 12,
    lineHeight: 17,
  },
  reasonPill: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: COLORS.amberSoft,
    borderWidth: 1,
    borderColor: COLORS.amberBorder,
    marginTop: 2,
  },
  reasonText: {
    color: COLORS.amberLight,
    fontSize: 11,
    fontWeight: "600",
  },
  scoreBox: {
    borderRadius: 12,
    backgroundColor: "rgba(2, 6, 23, 0.72)",
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    paddingHorizontal: 12,
    paddingVertical: 8,
    alignItems: "flex-end",
  },
  scoreLabel: {
    color: COLORS.textMuted,
    fontSize: 10,
  },
  scoreBig: {
    color: COLORS.text,
    fontSize: 22,
    fontWeight: "800",
  },
  scoreMax: {
    color: COLORS.textMuted,
    fontSize: 13,
    fontWeight: "600",
  },
  scoreSub: {
    color: COLORS.textMuted,
    fontSize: 10,
  },
  statsGrid: {
    flexDirection: "row",
    gap: 8,
  },
  statBox: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: "rgba(2, 6, 23, 0.65)",
    padding: 10,
  },
  statLabel: {
    color: COLORS.textMuted,
    fontSize: 11,
  },
  statValue: {
    fontSize: 15,
    fontWeight: "800",
    marginTop: 2,
  },
  statSub: {
    color: COLORS.textMuted,
    fontSize: 11,
    marginTop: 2,
  },
  metaStrip: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 8,
  },
  metaText: {
    color: COLORS.textMuted,
    fontSize: 11,
  },
  weightsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  weightChip: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: "rgba(2, 6, 23, 0.7)",
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  weightChipText: {
    color: COLORS.textSecondary,
    fontSize: 11,
    fontWeight: "600",
  },
  timeoutChip: {
    backgroundColor: COLORS.amberSoft,
    borderColor: COLORS.amberBorder,
  },
  timeoutChipText: {
    color: COLORS.amberLight,
    fontSize: 11,
    fontWeight: "700",
  },
  actionsCol: {
    gap: 8,
  },
  reviewAllBtn: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    borderRadius: 11,
    backgroundColor: COLORS.roseSoft,
    borderWidth: 1,
    borderColor: COLORS.roseBorder,
    paddingHorizontal: 14,
  },
  reviewAllBtnDone: {
    backgroundColor: COLORS.emeraldSoft,
    borderColor: COLORS.emeraldBorder,
  },
  reviewAllText: {
    color: COLORS.roseText,
    fontSize: 13,
    fontWeight: "700",
  },
  newExamBtn: {
    minHeight: 46,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    borderRadius: 11,
    backgroundColor: COLORS.amber,
    paddingHorizontal: 14,
  },
  newExamBtnText: {
    color: COLORS.bg,
    fontSize: 14,
    fontWeight: "800",
  },
  listCard: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
    padding: 14,
    gap: 10,
  },
  listTitle: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: "700",
  },
  filterRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  filterChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  filterChipActive: {
    backgroundColor: COLORS.amber,
    borderColor: COLORS.amber,
  },
  filterChipText: {
    color: COLORS.textSecondary,
    fontSize: 11,
    fontWeight: "600",
  },
  filterChipTextActive: {
    color: COLORS.bg,
    fontWeight: "700",
  },
  answerList: {
    gap: 6,
  },
  answerRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bg,
    padding: 10,
  },
  answerRowWrong: {
    borderColor: COLORS.roseBorder,
    backgroundColor: "rgba(244, 63, 94, 0.08)",
  },
  indexBadge: {
    width: 24,
    height: 24,
    borderRadius: 6,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 1,
  },
  indexBadgeOk: {
    backgroundColor: COLORS.emeraldSoft,
  },
  indexBadgeBad: {
    backgroundColor: COLORS.roseSoft,
  },
  indexBadgeText: {
    fontSize: 11,
    fontWeight: "800",
  },
  answerBody: {
    flex: 1,
    gap: 3,
  },
  answerQuestion: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: "600",
    lineHeight: 17,
  },
  answerMeta: {
    color: COLORS.textMuted,
    fontSize: 11,
  },
  emptyListText: {
    color: COLORS.textMuted,
    fontSize: 12,
    textAlign: "center",
    paddingVertical: 16,
  },
  detailModal: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 20,
    backgroundColor: COLORS.bg,
  },
  detailHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  detailTitle: {
    flex: 1,
    marginRight: 8,
    color: COLORS.text,
    fontSize: 13,
    fontWeight: "700",
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: COLORS.elevated,
    alignItems: "center",
    justifyContent: "center",
  },
  detailCard: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
    padding: 14,
    gap: 12,
  },
  detailQuestionText: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: "600",
    lineHeight: 22,
  },
  detailChoices: {
    gap: 8,
  },
  detailChoice: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bg,
    padding: 11,
  },
  detailChoiceRight: {
    borderColor: COLORS.emerald,
    backgroundColor: COLORS.emeraldSoft,
  },
  detailChoiceWrong: {
    borderColor: COLORS.rose,
    backgroundColor: COLORS.roseSoft,
  },
  detailChoiceKey: {
    width: 24,
    textAlign: "center",
    color: COLORS.text,
    fontSize: 12,
    fontWeight: "800",
  },
  detailChoiceLabel: {
    flex: 1,
    color: COLORS.text,
    fontSize: 13,
    fontWeight: "500",
  },
  noAnswerNote: {
    color: COLORS.amberLight,
    fontSize: 12,
  },
  flagRow: {
    flexDirection: "row",
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingTop: 12,
  },
  flagBtn: {
    flex: 1,
    minHeight: 40,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.elevated,
    paddingHorizontal: 8,
  },
  flagBtnAmber: {
    borderColor: COLORS.amberBorder,
    backgroundColor: COLORS.amberSoft,
  },
  flagBtnRose: {
    borderColor: COLORS.roseBorder,
    backgroundColor: COLORS.roseSoft,
  },
  flagBtnText: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: "600",
  },
  detailSwipeWrap: {
    flex: 1,
    overflow: "hidden",
    backgroundColor: COLORS.bg,
  },
  detailStage: {
    gap: 12,
  },
  detailFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 10,
    backgroundColor: COLORS.bg,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  detailNavBtn: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  detailNavBtnText: {
    color: COLORS.textSecondary,
    fontSize: 13,
    fontWeight: "600",
  },
  detailNavCenter: {
    flex: 1,
    textAlign: "center",
    color: COLORS.textMuted,
    fontSize: 12,
    fontWeight: "600",
  },
  detailNextBtn: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: COLORS.amber,
  },
  detailNextBtnText: {
    color: COLORS.bg,
    fontSize: 13,
    fontWeight: "700",
  },
  detailNavDisabled: {
    opacity: 0.4,
  },
  pressed: {
    opacity: 0.78,
  },
});
