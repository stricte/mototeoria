import Ionicons from "@expo/vector-icons/Ionicons";
import * as Haptics from "expo-haptics";
import { type ComponentRef, useEffect, useRef } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  type ExamSessionState,
  formatExamClockMmSs,
  formatExamSeconds,
  getExamSectionProgress,
} from "../../../../shared/exam-core";
import { COLORS } from "../../theme";
import { ExamMediaStage } from "./ExamMediaStage";

interface ExamActiveSessionProps {
  session: ExamSessionState;
  confirmExitOpen: boolean;
  onSetConfirmExitOpen: (open: boolean) => void;
  onStartEarly: () => void;
  onVideoEnded: () => void;
  onBufferingChange: (isBuffering: boolean) => void;
  onSelectChoice: (choiceKey: string) => void;
  onConfirmNext: () => void;
  onFinishEarly: () => void;
}

export function ExamActiveSession({
  session,
  confirmExitOpen,
  onSetConfirmExitOpen,
  onStartEarly,
  onVideoEnded,
  onBufferingChange,
  onSelectChoice,
  onConfirmNext,
  onFinishEarly,
}: ExamActiveSessionProps) {
  const insets = useSafeAreaInsets();
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [session.currentIndex]);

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
    <View style={styles.root}>
      {/* Top WORD exam status header */}
      <View style={styles.header}>
        <View style={styles.topRow}>
          <View style={styles.badgesRow}>
            <View
              style={[
                styles.sectionPill,
                section === "podstawowy" ? styles.basicPill : styles.specPill,
              ]}
            >
              <Text
                style={[
                  styles.sectionPillText,
                  section === "podstawowy" ? styles.basicPillText : styles.specPillText,
                ]}
              >
                {section === "podstawowy" ? "Podst." : "Spec."} {positionInSection}/
                {totalInSection}
              </Text>
            </View>
            <View style={styles.pointsPill}>
              <Text style={styles.pointsPillText}>{question.points} pkt</Text>
            </View>
          </View>

          <View style={styles.rightRow}>
            <View
              style={[
                styles.clockPill,
                session.isBuffering
                  ? styles.clockPaused
                  : isUrgentGlobal
                    ? styles.clockUrgent
                    : isLowGlobal
                      ? styles.clockLow
                      : null,
              ]}
            >
              <Ionicons
                name="time-outline"
                size={13}
                color={
                  session.isBuffering
                    ? COLORS.textMuted
                    : isUrgentGlobal
                      ? COLORS.roseLight
                      : isLowGlobal
                        ? COLORS.amberLight
                        : COLORS.text
                }
              />
              <Text
                style={[
                  styles.clockText,
                  session.isBuffering
                    ? { color: COLORS.textMuted }
                    : isUrgentGlobal
                      ? { color: COLORS.roseLight }
                      : isLowGlobal
                        ? { color: COLORS.amberLight }
                        : null,
                ]}
              >
                {formatExamClockMmSs(session.globalRemainingMs)}
              </Text>
            </View>

            <Pressable
              onPress={() => onSetConfirmExitOpen(true)}
              style={({ pressed }) => [styles.finishBtn, pressed && styles.pressed]}
            >
              <Ionicons name="flag-outline" size={14} color={COLORS.textSecondary} />
              <Text style={styles.finishBtnText}>Zakończ</Text>
            </Pressable>
          </View>
        </View>

        <View style={styles.phaseBarWrap}>
          <View style={styles.phaseLabelRow}>
            <Text style={styles.phaseLabel} numberOfLines={1}>
              {session.isBuffering
                ? "Buforowanie materiału — zegar wstrzymany"
                : session.phase === "reading"
                  ? "Czas na zapoznanie się z pytaniem"
                  : session.phase === "playing"
                    ? "Odtwarzanie filmu (15 s ruszy po zakończeniu)"
                    : "Czas na udzielenie odpowiedzi"}
            </Text>
            <Text
              style={[
                styles.phaseValue,
                session.isBuffering
                  ? { color: COLORS.textMuted }
                  : session.phase === "reading"
                    ? { color: COLORS.sky }
                    : session.phase === "playing"
                      ? { color: COLORS.roseLight }
                      : isUrgentPhase
                        ? { color: COLORS.roseLight }
                        : { color: COLORS.amberLight },
              ]}
            >
              {session.isBuffering
                ? "PAUZA"
                : session.phase === "playing"
                  ? "FILM"
                  : `${phaseSec} s`}
            </Text>
          </View>

          <View style={styles.progressTrack}>
            <View
              style={[
                styles.progressFill,
                {
                  width: session.phase === "playing" ? "100%" : `${phaseProgressPct}%`,
                  backgroundColor: session.isBuffering
                    ? COLORS.textDim
                    : session.phase === "reading"
                      ? COLORS.sky
                      : session.phase === "playing"
                        ? COLORS.rose
                        : isUrgentPhase
                          ? COLORS.rose
                          : COLORS.amber,
                },
              ]}
            />
          </View>
        </View>
      </View>

      <ScrollView
        ref={scrollRef}
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <ExamMediaStage
          question={question}
          phase={session.phase}
          phaseRemainingSec={phaseSec}
          isBuffering={session.isBuffering}
          onStartEarly={() => {
            Haptics.selectionAsync().catch(() => {});
            onStartEarly();
          }}
          onVideoEnded={onVideoEnded}
          onBufferingChange={onBufferingChange}
        />

        <View style={styles.card}>
          <Text style={styles.questionText}>{question.text}</Text>

          <View style={choices.length === 2 ? styles.choicesRow : styles.choicesCol}>
            {choices.map(([key, label]) => {
              const isSelected = session.selectedChoice === key;
              return (
                <Pressable
                  key={key}
                  disabled={choicesDisabled}
                  onPress={() => {
                    Haptics.selectionAsync().catch(() => {});
                    onSelectChoice(key);
                  }}
                  style={({ pressed }) => [
                    styles.choiceBtn,
                    choices.length === 2 && styles.choiceBtnHalf,
                    isSelected && styles.choiceBtnSelected,
                    choicesDisabled && styles.choiceBtnDisabled,
                    pressed && !choicesDisabled && styles.pressed,
                  ]}
                >
                  <View style={[styles.choiceKeyBox, isSelected && styles.choiceKeyBoxSelected]}>
                    <Text
                      style={[styles.choiceKeyText, isSelected && styles.choiceKeyTextSelected]}
                    >
                      {key}
                    </Text>
                  </View>
                  <Text style={styles.choiceLabel}>{label}</Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={styles.helperText}>
            {choicesDisabled
              ? "Odpowiedzi odblokują się po kliknięciu START lub upływie czasu na zapoznanie."
              : session.selectedChoice
                ? `Wybrano odpowiedź ${session.selectedChoice}. Możesz ją jeszcze zmienić przed przejściem dalej.`
                : "Wybierz jedną odpowiedź i przejdź do następnego pytania."}
          </Text>
        </View>
      </ScrollView>

      {/* Bottom forward-only exam control */}
      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 10) }]}>
        {session.phase === "reading" ? (
          <Pressable
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              onStartEarly();
            }}
            style={({ pressed }) => [styles.primaryFooterBtn, pressed && styles.pressed]}
          >
            <Ionicons name="play" size={16} color={COLORS.bg} />
            <Text style={styles.primaryFooterText}>START · Pokaż materiał ({phaseSec} s)</Text>
          </Pressable>
        ) : (
          <Pressable
            disabled={!canClickNext}
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              onConfirmNext();
            }}
            style={({ pressed }) => [
              session.selectedChoice ? styles.primaryFooterBtn : styles.secondaryFooterBtn,
              !canClickNext && styles.disabledBtn,
              pressed && canClickNext && styles.pressed,
            ]}
          >
            <Text
              style={
                session.selectedChoice ? styles.primaryFooterText : styles.secondaryFooterText
              }
            >
              {isLastQuestion
                ? "Zakończ egzamin i sprawdź wynik"
                : session.selectedChoice
                  ? "Następne pytanie"
                  : "Pomiń pytanie (bez odpowiedzi)"}
            </Text>
            <Ionicons
              name="arrow-forward"
              size={17}
              color={session.selectedChoice ? COLORS.bg : COLORS.textSecondary}
            />
          </Pressable>
        )}

        <Text style={styles.footerCaption}>
          Pytanie {session.currentIndex + 1} z {session.questions.length} · Brak powrotu do
          poprzednich pytań
        </Text>
      </View>

      <Modal
        visible={confirmExitOpen}
        transparent
        animationType="fade"
        onRequestClose={() => onSetConfirmExitOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Ionicons name="warning-outline" size={24} color={COLORS.roseLight} />
              <Text style={styles.modalTitle}>Zakończyć egzamin teraz?</Text>
            </View>
            <Text style={styles.modalBody}>
              {remainingUnansweredCount > 0
                ? `Pozostało ${remainingUnansweredCount} nieodpowiedzianych pytań (otrzymają 0 pkt). Wynik zostanie obliczony i zapisany w historii.`
                : "Wszystkie pytania zostały rozwiązane. Wynik zostanie obliczony i zapisany w historii."}
            </Text>

            <View style={styles.modalActions}>
              <Pressable
                onPress={() => onSetConfirmExitOpen(false)}
                style={({ pressed }) => [styles.modalCancelBtn, pressed && styles.pressed]}
              >
                <Text style={styles.modalCancelText}>Wróć do egzaminu</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  onSetConfirmExitOpen(false);
                  onFinishEarly();
                }}
                style={({ pressed }) => [styles.modalConfirmBtn, pressed && styles.pressed]}
              >
                <Text style={styles.modalConfirmText}>Zakończ egzamin</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  header: {
    backgroundColor: COLORS.bg,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 10,
    gap: 8,
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  badgesRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  sectionPill: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 7,
    borderWidth: 1,
  },
  basicPill: {
    backgroundColor: COLORS.indigoSoft,
    borderColor: COLORS.indigoBorder,
  },
  specPill: {
    backgroundColor: COLORS.purpleSoft,
    borderColor: COLORS.purpleBorder,
  },
  sectionPillText: {
    fontSize: 12,
    fontWeight: "700",
  },
  basicPillText: {
    color: COLORS.indigoText,
  },
  specPillText: {
    color: COLORS.purpleText,
  },
  pointsPill: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 7,
    backgroundColor: COLORS.elevated,
  },
  pointsPillText: {
    color: COLORS.amberLight,
    fontSize: 12,
    fontWeight: "700",
  },
  rightRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  clockPill: {
    minHeight: 34,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 9,
    borderRadius: 8,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
  },
  clockPaused: {
    borderColor: COLORS.border,
  },
  clockLow: {
    backgroundColor: COLORS.amberSoft,
    borderColor: COLORS.amberBorder,
  },
  clockUrgent: {
    backgroundColor: COLORS.roseSoft,
    borderColor: COLORS.roseBorder,
  },
  clockText: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
  finishBtn: {
    minHeight: 34,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 9,
    borderRadius: 8,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
  },
  finishBtnText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: "600",
  },
  phaseBarWrap: {
    gap: 4,
  },
  phaseLabelRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  phaseLabel: {
    flex: 1,
    color: COLORS.textSecondary,
    fontSize: 11,
    fontWeight: "500",
  },
  phaseValue: {
    fontSize: 12,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
  progressTrack: {
    height: 7,
    borderRadius: 999,
    backgroundColor: COLORS.elevated,
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    borderRadius: 999,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    padding: 12,
    gap: 12,
    paddingBottom: 24,
  },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
    padding: 14,
    gap: 12,
  },
  questionText: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: "600",
    lineHeight: 23,
  },
  choicesRow: {
    flexDirection: "row",
    gap: 10,
  },
  choicesCol: {
    gap: 8,
  },
  choiceBtn: {
    minHeight: 54,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.elevated,
  },
  choiceBtnHalf: {
    flex: 1,
  },
  choiceBtnSelected: {
    borderColor: COLORS.sky,
    backgroundColor: COLORS.skySoft,
  },
  choiceBtnDisabled: {
    opacity: 0.42,
  },
  choiceKeyBox: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: "rgba(2, 6, 23, 0.65)",
    alignItems: "center",
    justifyContent: "center",
  },
  choiceKeyBoxSelected: {
    backgroundColor: COLORS.sky,
  },
  choiceKeyText: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: "800",
  },
  choiceKeyTextSelected: {
    color: COLORS.bg,
  },
  choiceLabel: {
    flex: 1,
    color: COLORS.text,
    fontSize: 14,
    fontWeight: "600",
    lineHeight: 19,
  },
  helperText: {
    color: COLORS.textMuted,
    fontSize: 11,
    lineHeight: 16,
  },
  footer: {
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    backgroundColor: COLORS.bg,
    paddingHorizontal: 12,
    paddingTop: 10,
    gap: 6,
  },
  primaryFooterBtn: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: 12,
    backgroundColor: COLORS.amber,
    paddingHorizontal: 16,
  },
  primaryFooterText: {
    color: COLORS.bg,
    fontSize: 14,
    fontWeight: "800",
  },
  secondaryFooterBtn: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: 12,
    backgroundColor: COLORS.elevated,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    paddingHorizontal: 16,
  },
  secondaryFooterText: {
    color: COLORS.textSecondary,
    fontSize: 14,
    fontWeight: "700",
  },
  disabledBtn: {
    opacity: 0.42,
  },
  footerCaption: {
    color: COLORS.textDim,
    fontSize: 11,
    textAlign: "center",
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.78)",
    alignItems: "center",
    justifyContent: "center",
    padding: 20,
  },
  modalCard: {
    width: "100%",
    maxWidth: 360,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surface,
    padding: 18,
    gap: 12,
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  modalTitle: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: "800",
  },
  modalBody: {
    color: COLORS.textMuted,
    fontSize: 13,
    lineHeight: 19,
  },
  modalActions: {
    flexDirection: "row",
    gap: 8,
    marginTop: 4,
  },
  modalCancelBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 10,
    backgroundColor: COLORS.elevated,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 10,
  },
  modalCancelText: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: "700",
  },
  modalConfirmBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 10,
    backgroundColor: COLORS.rose,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 10,
  },
  modalConfirmText: {
    color: "#ffffff",
    fontSize: 12,
    fontWeight: "800",
  },
  pressed: {
    opacity: 0.78,
  },
});
