import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { formatTimestampPl } from "../../../shared/catalog-core";
import type { Question, QuestionProgress, QuestionSearchMeta } from "../../../shared/types";
import { COLORS } from "../theme";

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
  const isTwoChoices = choices.length === 2;

  return (
    <View style={styles.card}>
      <View style={styles.metaRow}>
        <View style={styles.badgesRow}>
          <View
            style={[
              styles.sectionBadge,
              question.section === "podstawowy"
                ? styles.sectionBasic
                : styles.sectionSpecialist,
            ]}
          >
            <Text
              style={[
                styles.sectionBadgeText,
                question.section === "podstawowy"
                  ? styles.sectionBasicText
                  : styles.sectionSpecialistText,
              ]}
            >
              {sectionLabel}
            </Text>
          </View>

          <View style={styles.neutralBadge}>
            <Text style={styles.neutralBadgeText}>{question.points} pkt</Text>
          </View>

          <View style={styles.idBadge}>
            <Text style={styles.idBadgeText}>Nr #{question.id}</Text>
          </View>
        </View>

        {progress?.answeredAt ? (
          <View style={styles.timeRow}>
            <Ionicons name="time-outline" size={12} color={COLORS.textMuted} />
            <Text style={styles.timeText}>{formatTimestampPl(progress.answeredAt)}</Text>
          </View>
        ) : null}
      </View>

      <Text style={styles.questionText}>{question.text}</Text>

      <View style={isTwoChoices ? styles.choicesRow : styles.choicesCol}>
        {choices.map(([key, label]) => {
          const isSelected = selectedChoice === key;
          const isRightChoice = question.answer === key;

          const stateStyle = !showFeedback
            ? styles.choiceDefault
            : isRightChoice
              ? styles.choiceCorrect
              : isSelected
                ? styles.choiceWrong
                : styles.choiceMuted;

          const textStyle = !showFeedback
            ? styles.choiceTextDefault
            : isRightChoice
              ? styles.choiceTextCorrect
              : isSelected
                ? styles.choiceTextWrong
                : styles.choiceTextMuted;

          return (
            <Pressable
              key={key}
              disabled={showFeedback}
              onPress={() => onSelectAnswer(key)}
              style={({ pressed }) => [
                styles.choiceBtn,
                isTwoChoices && styles.choiceBtnHalf,
                stateStyle,
                pressed && !showFeedback && styles.pressed,
              ]}
            >
              <View style={styles.choiceLeft}>
                <View style={styles.choiceKeyBox}>
                  <Text style={[styles.choiceKeyText, textStyle]}>{key}</Text>
                </View>
                <Text style={[styles.choiceLabel, textStyle]}>{label}</Text>
              </View>

              {showFeedback && isRightChoice && (
                <Ionicons name="checkmark-circle" size={20} color={COLORS.emeraldLight} />
              )}
              {showFeedback && isSelected && !isRightChoice && (
                <Ionicons name="close-circle" size={20} color={COLORS.roseLight} />
              )}
            </Pressable>
          );
        })}
      </View>

      {showFeedback && (
        <View
          style={[
            styles.feedbackBox,
            isCorrect ? styles.feedbackCorrect : styles.feedbackWrong,
          ]}
        >
          <Text
            style={[
              styles.feedbackText,
              isCorrect ? styles.feedbackTextCorrect : styles.feedbackTextWrong,
            ]}
          >
            {isCorrect
              ? "Poprawna odpowiedź!"
              : `Błędna odpowiedź. Poprawna: ${question.answer} (${question.choices[question.answer] ?? ""})`}
          </Text>

          <Pressable
            onPress={onRetryAnswer}
            style={({ pressed }) => [styles.retryBtn, pressed && styles.pressed]}
          >
            <Ionicons name="refresh-outline" size={14} color={COLORS.textSecondary} />
            <Text style={styles.retryBtnText}>Spróbuj ponownie</Text>
          </Pressable>
        </View>
      )}

      {/* Never display tags/signs before answering (no spoilers) */}
      {showFeedback &&
        searchMeta &&
        (searchMeta.signs.length > 0 || searchMeta.tags.length > 0) && (
          <View style={styles.tagsRow}>
            <Ionicons name="pricetag-outline" size={13} color={COLORS.textDim} />
            {searchMeta.signs.slice(0, 5).map((sign) => (
              <Pressable
                key={`sign-${sign}`}
                onPress={() => onSelectTag?.(sign)}
                style={({ pressed }) => [styles.signChip, pressed && styles.pressed]}
              >
                <Text style={styles.signChipText}>{sign}</Text>
              </Pressable>
            ))}
            {searchMeta.tags.slice(0, 6).map((tag) => (
              <Pressable
                key={`tag-${tag}`}
                onPress={() => onSelectTag?.(tag)}
                style={({ pressed }) => [styles.tagChip, pressed && styles.pressed]}
              >
                <Text style={styles.tagChipText}>{tag}</Text>
              </Pressable>
            ))}
          </View>
        )}

      <View style={styles.actionsBar}>
        <Pressable
          onPress={() => onToggleExplanation(!needsExplanation)}
          style={({ pressed }) => [
            styles.flagBtn,
            needsExplanation && styles.flagBtnExplanationActive,
            pressed && styles.pressed,
          ]}
        >
          <Ionicons
            name={needsExplanation ? "help-circle" : "help-circle-outline"}
            size={15}
            color={needsExplanation ? COLORS.amberLight : COLORS.textSecondary}
          />
          <Text
            style={[styles.flagBtnText, needsExplanation && styles.flagBtnTextExplanation]}
            numberOfLines={1}
          >
            {needsExplanation ? "Do wyjaśnienia ✓" : "Do wyjaśnienia"}
          </Text>
        </Pressable>

        <Pressable
          onPress={() => onToggleReview(!needsReview)}
          style={({ pressed }) => [
            styles.flagBtn,
            needsReview && styles.flagBtnReviewActive,
            pressed && styles.pressed,
          ]}
        >
          <Ionicons
            name={needsReview ? "bookmark" : "bookmark-outline"}
            size={15}
            color={needsReview ? COLORS.roseLight : COLORS.textSecondary}
          />
          <Text
            style={[styles.flagBtnText, needsReview && styles.flagBtnTextReview]}
            numberOfLines={1}
          >
            {needsReview ? "Oznacz jako opanowane" : "Dodaj do powtórek"}
          </Text>
        </Pressable>

        <Pressable
          onPress={onShare}
          style={({ pressed }) => [styles.shareBtn, pressed && styles.pressed]}
          accessibilityLabel="Udostępnij link do pytania"
        >
          <Ionicons name="share-social-outline" size={16} color={COLORS.textSecondary} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
    gap: 12,
  },
  metaRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 6,
  },
  badgesRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 6,
  },
  sectionBadge: {
    borderRadius: 6,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  sectionBasic: {
    backgroundColor: COLORS.indigoSoft,
    borderColor: COLORS.indigoBorder,
  },
  sectionSpecialist: {
    backgroundColor: COLORS.purpleSoft,
    borderColor: COLORS.purpleBorder,
  },
  sectionBadgeText: {
    fontSize: 11,
    fontWeight: "600",
  },
  sectionBasicText: {
    color: COLORS.indigoText,
  },
  sectionSpecialistText: {
    color: COLORS.purpleText,
  },
  neutralBadge: {
    borderRadius: 6,
    backgroundColor: COLORS.elevated,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  neutralBadgeText: {
    color: COLORS.textSecondary,
    fontSize: 11,
    fontWeight: "600",
  },
  idBadge: {
    borderRadius: 6,
    backgroundColor: "rgba(30, 41, 59, 0.75)",
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  idBadgeText: {
    color: COLORS.textMuted,
    fontSize: 11,
    fontFamily: "monospace",
  },
  timeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  timeText: {
    color: COLORS.textMuted,
    fontSize: 11,
  },
  questionText: {
    color: COLORS.text,
    fontSize: 16,
    lineHeight: 23,
    fontWeight: "600",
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
    justifyContent: "space-between",
    gap: 10,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  choiceBtnHalf: {
    flex: 1,
  },
  choiceDefault: {
    backgroundColor: COLORS.elevated,
    borderColor: COLORS.borderStrong,
  },
  choiceCorrect: {
    backgroundColor: COLORS.emeraldSoft,
    borderColor: COLORS.emerald,
  },
  choiceWrong: {
    backgroundColor: COLORS.roseSoft,
    borderColor: COLORS.rose,
  },
  choiceMuted: {
    backgroundColor: "rgba(15, 23, 42, 0.6)",
    borderColor: COLORS.border,
    opacity: 0.72,
  },
  choiceLeft: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  choiceKeyBox: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: "rgba(2, 6, 23, 0.6)",
    alignItems: "center",
    justifyContent: "center",
  },
  choiceKeyText: {
    fontSize: 12,
    fontWeight: "700",
  },
  choiceLabel: {
    flex: 1,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "500",
  },
  choiceTextDefault: {
    color: COLORS.text,
  },
  choiceTextCorrect: {
    color: COLORS.emeraldText,
  },
  choiceTextWrong: {
    color: COLORS.roseText,
  },
  choiceTextMuted: {
    color: COLORS.textMuted,
  },
  feedbackBox: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 10,
    gap: 8,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
  },
  feedbackCorrect: {
    backgroundColor: "rgba(6, 78, 59, 0.35)",
    borderColor: COLORS.emeraldBorder,
  },
  feedbackWrong: {
    backgroundColor: "rgba(136, 19, 55, 0.35)",
    borderColor: COLORS.roseBorder,
  },
  feedbackText: {
    flexShrink: 1,
    fontSize: 13,
    fontWeight: "600",
    lineHeight: 18,
  },
  feedbackTextCorrect: {
    color: COLORS.emeraldText,
  },
  feedbackTextWrong: {
    color: COLORS.roseText,
  },
  retryBtn: {
    minHeight: 34,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: "rgba(15, 23, 42, 0.85)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.12)",
  },
  retryBtnText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: "600",
  },
  tagsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 6,
  },
  signChip: {
    borderRadius: 6,
    borderWidth: 1,
    borderColor: COLORS.skyBorder,
    backgroundColor: COLORS.skySoft,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  signChipText: {
    color: COLORS.skyText,
    fontSize: 11,
    fontWeight: "600",
  },
  tagChip: {
    borderRadius: 6,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.elevated,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  tagChipText: {
    color: COLORS.textSecondary,
    fontSize: 11,
    fontWeight: "500",
  },
  actionsBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingTop: 10,
  },
  flagBtn: {
    flex: 1,
    minHeight: 40,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderRadius: 10,
    backgroundColor: COLORS.elevated,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    paddingHorizontal: 10,
  },
  flagBtnReviewActive: {
    backgroundColor: COLORS.roseSoft,
    borderColor: COLORS.roseBorder,
  },
  flagBtnExplanationActive: {
    backgroundColor: COLORS.amberSoft,
    borderColor: COLORS.amberBorder,
  },
  flagBtnText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: "600",
  },
  flagBtnTextReview: {
    color: COLORS.roseText,
  },
  flagBtnTextExplanation: {
    color: "#fde68a",
  },
  shareBtn: {
    width: 42,
    minHeight: 40,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 10,
    backgroundColor: COLORS.elevated,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
  },
  pressed: {
    opacity: 0.78,
  },
});
