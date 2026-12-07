import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { formatTimestampPl } from "../../../../shared/catalog-core";
import { formatExamClockMmSs, WORD_EXAM_CONFIG } from "../../../../shared/exam-core";
import type { ExamHistoryEntry } from "../../../../shared/types";
import { COLORS } from "../../theme";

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
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.topRow}>
        <Pressable
          onPress={onExitExamMode}
          style={({ pressed }) => [styles.backBtn, pressed && styles.pressed]}
        >
          <Ionicons name="arrow-back" size={16} color={COLORS.textSecondary} />
          <Text style={styles.backBtnText}>Wróć do nauki</Text>
        </Pressable>

        <View style={styles.badge}>
          <Ionicons name="school-outline" size={14} color={COLORS.amberLight} />
          <Text style={styles.badgeText}>WORD · kat. A</Text>
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.title}>Państwowy egzamin teoretyczny</Text>
        <Text style={styles.lead}>
          Losowanie pytań, punktacja i limity czasu 1:1 jak na egzaminie w WORD. Błędne odpowiedzi
          (i pytania z przekroczonym czasem) automatycznie trafiają do „Do powtórki” bez zmiany
          licznika rozwiązanych pytań w trybie nauki.
        </Text>

        <View style={styles.metricsGrid}>
          <View style={styles.metricBox}>
            <Text style={styles.metricLabel}>Pytania</Text>
            <Text style={styles.metricValue}>{WORD_EXAM_CONFIG.totalQuestions}</Text>
            <Text style={styles.metricSub}>20 podst. + 12 spec.</Text>
          </View>
          <View style={styles.metricBox}>
            <Text style={styles.metricLabel}>Próg zaliczenia</Text>
            <Text style={[styles.metricValue, { color: COLORS.emeraldLight }]}>
              {WORD_EXAM_CONFIG.passThreshold} / {WORD_EXAM_CONFIG.maxScore}
            </Text>
            <Text style={styles.metricSub}>punktów</Text>
          </View>
          <View style={styles.metricBox}>
            <Text style={styles.metricLabel}>Czas całkowity</Text>
            <Text style={[styles.metricValue, { color: COLORS.amberLight }]}>25:00</Text>
            <Text style={styles.metricSub}>minut</Text>
          </View>
          <View style={styles.metricBox}>
            <Text style={styles.metricLabel}>Limity pytań</Text>
            <Text style={[styles.metricValue, { color: COLORS.sky }]}>20+15 s / 50 s</Text>
            <Text style={styles.metricSub}>podst. / spec.</Text>
          </View>
        </View>

        <View style={styles.rulesBox}>
          <View style={styles.ruleRow}>
            <Ionicons name="time-outline" size={15} color={COLORS.amberLight} style={styles.ruleIcon} />
            <Text style={styles.ruleText}>
              <Text style={styles.ruleStrong}>Podstawowe (20 TAK/NIE):</Text> 10×3 pkt, 6×2 pkt,
              4×1 pkt. 20 s na przeczytanie (lub START), film 1× bez pauzy/powtórki i 15 s na
              odpowiedź.
            </Text>
          </View>
          <View style={styles.ruleRow}>
            <Ionicons name="ribbon-outline" size={15} color={COLORS.purpleText} style={styles.ruleIcon} />
            <Text style={styles.ruleText}>
              <Text style={styles.ruleStrong}>Specjalistyczne (12 A/B/C):</Text> 6×3 pkt, 4×2
              pkt, 2×1 pkt. Łącznie 50 s na pytanie.
            </Text>
          </View>
          <View style={styles.ruleRow}>
            <Ionicons name="lock-closed-outline" size={15} color={COLORS.roseLight} style={styles.ruleIcon} />
            <Text style={styles.ruleText}>
              <Text style={styles.ruleStrong}>Brak cofania i podpowiedzi:</Text> wynik i analiza
              dopiero po zakończeniu. Zegar wstrzymuje się podczas buforowania wideo.
            </Text>
          </View>
        </View>

        <Pressable
          onPress={onStartExam}
          style={({ pressed }) => [styles.primaryBtn, pressed && styles.pressed]}
        >
          <Ionicons name="play" size={18} color={COLORS.bg} />
          <Text style={styles.primaryBtnText}>Rozpocznij egzamin</Text>
        </Pressable>
      </View>

      {examHistory.length > 0 ? (
        <View style={styles.card}>
          <View style={styles.historyHeader}>
            <View style={styles.historyTitleRow}>
              <Ionicons name="time-outline" size={16} color={COLORS.amberLight} />
              <Text style={styles.historyTitle}>Historia egzaminów ({examHistory.length})</Text>
            </View>
            <Text style={styles.historyMeta}>
              Zdawalność {passRate}% · Śr. {avgScore} · Rekord {bestScore}/74
            </Text>
          </View>

          <View style={styles.historyList}>
            {examHistory.map((entry) => (
              <View key={entry.id} style={styles.historyItem}>
                <Pressable
                  onPress={() => onOpenHistoryEntry(entry)}
                  style={({ pressed }) => [styles.historyItemMain, pressed && styles.pressed]}
                >
                  <Ionicons
                    name={entry.passed ? "checkmark-circle" : "close-circle"}
                    size={22}
                    color={entry.passed ? COLORS.emeraldLight : COLORS.roseLight}
                  />
                  <View style={styles.historyItemBody}>
                    <View style={styles.historyItemTop}>
                      <Text
                        style={[
                          styles.verdictTag,
                          { color: entry.passed ? COLORS.emeraldLight : COLORS.roseLight },
                        ]}
                      >
                        {entry.passed ? "POZYTYWNY" : "NEGATYWNY"}
                      </Text>
                      <View style={styles.scorePill}>
                        <Text style={styles.scorePillText}>
                          {entry.score} / {entry.maxScore} pkt
                        </Text>
                      </View>
                    </View>
                    <Text style={styles.historyItemSub} numberOfLines={1}>
                      {formatTimestampPl(entry.finishedAt)} ·{" "}
                      {formatExamClockMmSs(entry.durationMs)} · P:{entry.basicScore}/
                      {entry.basicMaxScore} S:{entry.specialistScore}/{entry.specialistMaxScore}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={COLORS.textDim} />
                </Pressable>

                <Pressable
                  onPress={() => onDeleteHistoryEntry(entry.id)}
                  hitSlop={8}
                  style={({ pressed }) => [styles.deleteBtn, pressed && styles.pressed]}
                  accessibilityLabel="Usuń egzamin z historii"
                >
                  <Ionicons name="trash-outline" size={16} color={COLORS.textDim} />
                </Pressable>
              </View>
            ))}
          </View>
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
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
  backBtn: {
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
  backBtnText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: "600",
  },
  badge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: COLORS.amberSoft,
    borderWidth: 1,
    borderColor: COLORS.amberBorder,
  },
  badgeText: {
    color: COLORS.amberLight,
    fontSize: 11,
    fontWeight: "700",
  },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
    padding: 14,
    gap: 12,
  },
  title: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: "800",
  },
  lead: {
    color: COLORS.textMuted,
    fontSize: 12,
    lineHeight: 18,
  },
  metricsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  metricBox: {
    width: "48%",
    flexGrow: 1,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bg,
    padding: 10,
  },
  metricLabel: {
    color: COLORS.textMuted,
    fontSize: 11,
  },
  metricValue: {
    color: COLORS.text,
    fontSize: 15,
    fontWeight: "800",
    marginTop: 2,
  },
  metricSub: {
    color: COLORS.textDim,
    fontSize: 10,
    marginTop: 1,
  },
  rulesBox: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bg,
    padding: 11,
    gap: 8,
  },
  ruleRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
  },
  ruleIcon: {
    marginTop: 2,
  },
  ruleText: {
    flex: 1,
    color: COLORS.textSecondary,
    fontSize: 12,
    lineHeight: 17,
  },
  ruleStrong: {
    color: COLORS.text,
    fontWeight: "700",
  },
  primaryBtn: {
    minHeight: 50,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: 12,
    backgroundColor: COLORS.amber,
  },
  primaryBtnText: {
    color: COLORS.bg,
    fontSize: 15,
    fontWeight: "800",
  },
  historyHeader: {
    gap: 4,
  },
  historyTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  historyTitle: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: "700",
  },
  historyMeta: {
    color: COLORS.textMuted,
    fontSize: 11,
  },
  historyList: {
    gap: 8,
  },
  historyItem: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bg,
    paddingVertical: 9,
    paddingLeft: 10,
    paddingRight: 6,
    gap: 6,
  },
  historyItemMain: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  historyItemBody: {
    flex: 1,
    gap: 2,
  },
  historyItemTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  verdictTag: {
    fontSize: 12,
    fontWeight: "800",
  },
  scorePill: {
    borderRadius: 6,
    backgroundColor: COLORS.elevated,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  scorePillText: {
    color: COLORS.text,
    fontSize: 11,
    fontWeight: "700",
  },
  historyItemSub: {
    color: COLORS.textMuted,
    fontSize: 11,
  },
  deleteBtn: {
    width: 34,
    height: 34,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  pressed: {
    opacity: 0.78,
  },
});
