import Ionicons from "@expo/vector-icons/Ionicons";
import { type ComponentRef, useEffect, useRef } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { FILTER_LABELS } from "../../../shared/catalog-core";
import type { SuggestedTopic } from "../../../shared/search";
import type { CatalogStats, FilterMode } from "../../../shared/types";
import { APP_DISPLAY_NAME } from "../lib/config";
import { COLORS } from "../theme";

interface HeaderProps {
  activeFilter: FilterMode;
  stats: CatalogStats;
  onSelectFilter: (filter: FilterMode) => void;
  onOpenExam: () => void;
  onOpenStats: () => void;
  recentResumeQuestionId: string | null;
  onJumpToRecent: () => void;
  searchQuery: string;
  onSearchQueryChange: (query: string) => void;
  isSearchOpen: boolean;
  onSearchOpenChange: (open: boolean) => void;
  searchMatchCount: number;
  suggestedTopics: SuggestedTopic[];
}

const FILTER_ORDER: FilterMode[] = [
  "all",
  "unanswered",
  "podstawowy",
  "specjalistyczny",
  "review",
  "explanation",
];

function getFilterCount(filter: FilterMode, stats: CatalogStats): number {
  switch (filter) {
    case "all":
      return stats.total;
    case "unanswered":
      return Math.max(0, stats.total - stats.answered);
    case "podstawowy":
      return stats.basicTotal;
    case "specjalistyczny":
      return stats.specialistTotal;
    case "review":
      return stats.reviewCount;
    case "explanation":
      return stats.explanationCount;
  }
}

export function Header({
  activeFilter,
  stats,
  onSelectFilter,
  onOpenExam,
  onOpenStats,
  recentResumeQuestionId,
  onJumpToRecent,
  searchQuery,
  onSearchQueryChange,
  isSearchOpen,
  onSearchOpenChange,
  searchMatchCount,
  suggestedTopics,
}: HeaderProps) {
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);

  const hasActiveSearch = searchQuery.trim().length > 0;
  const showSearchPanel = isSearchOpen || hasActiveSearch;

  useEffect(() => {
    if (isSearchOpen) {
      const timer = setTimeout(() => {
        inputRef.current?.focus();
      }, 60);
      return () => clearTimeout(timer);
    }
  }, [isSearchOpen]);

  const handleToggleSearch = () => {
    onSearchOpenChange(!isSearchOpen);
  };

  const handleClearSearch = () => {
    onSearchQueryChange("");
    inputRef.current?.focus();
  };

  const handleCloseSearch = () => {
    onSearchQueryChange("");
    onSearchOpenChange(false);
  };

  return (
    <View style={styles.wrapper}>
      <View style={styles.topRow}>
        <View style={styles.brandRow}>
          <View style={styles.badgeBox}>
            <Text style={styles.badgeText}>A</Text>
          </View>
          <View style={styles.titleCol}>
            <Text style={styles.title} numberOfLines={1}>
              {APP_DISPLAY_NAME}
            </Text>
            <Text style={styles.subtitle} numberOfLines={1}>
              Rozwiązano {stats.answered} / {stats.total}
            </Text>
          </View>
        </View>

        <View style={styles.actionsRow}>
          {recentResumeQuestionId && (
            <Pressable
              onPress={onJumpToRecent}
              style={({ pressed }) => [
                styles.recentBtn,
                pressed && styles.pressed,
              ]}
              accessibilityLabel={`Wróć do ostatnio rozwiązanego pytania numer ${recentResumeQuestionId}`}
            >
              <Ionicons name="time-outline" size={14} color={COLORS.sky} />
              <Text style={styles.recentBtnText}>#{recentResumeQuestionId}</Text>
            </Pressable>
          )}

          <Pressable
            onPress={onOpenExam}
            style={({ pressed }) => [
              styles.actionBtn,
              styles.actionBtnAmber,
              pressed && styles.pressed,
            ]}
            accessibilityLabel="Otwórz tryb egzaminu państwowego"
          >
            <Ionicons name="school-outline" size={16} color={COLORS.amberLight} />
            <Text style={styles.examBtnText}>Egzamin</Text>
          </Pressable>

          <Pressable
            onPress={handleToggleSearch}
            style={({ pressed }) => [
              styles.actionBtn,
              hasActiveSearch && styles.actionBtnAmber,
              !hasActiveSearch && isSearchOpen && styles.actionBtnActive,
              pressed && styles.pressed,
            ]}
            accessibilityLabel="Szukaj pytań po słowach kluczowych"
          >
            <Ionicons name="search-outline" size={16} color={COLORS.amberLight} />
            {hasActiveSearch && (
              <View style={styles.matchPill}>
                <Text style={styles.matchPillText}>{searchMatchCount}</Text>
              </View>
            )}
          </Pressable>

          <Pressable
            onPress={onOpenStats}
            style={({ pressed }) => [styles.actionBtn, pressed && styles.pressed]}
            accessibilityLabel="Postęp nauki i kopia zapasowa"
          >
            <Ionicons name="stats-chart-outline" size={16} color={COLORS.amberLight} />
          </Pressable>
        </View>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filterList}
      >
        {FILTER_ORDER.map((filter) => {
          const active = activeFilter === filter;
          const count = getFilterCount(filter, stats);
          return (
            <Pressable
              key={filter}
              onPress={() => onSelectFilter(filter)}
              style={({ pressed }) => [
                styles.filterPill,
                active && styles.filterPillActive,
                pressed && styles.pressed,
              ]}
            >
              <Text style={[styles.filterPillText, active && styles.filterPillTextActive]}>
                {FILTER_LABELS[filter]}
              </Text>
              <View style={[styles.countBadge, active && styles.countBadgeActive]}>
                <Text style={[styles.countText, active && styles.countTextActive]}>
                  {count}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </ScrollView>

      {showSearchPanel && (
        <View style={styles.searchPanel}>
          <View style={styles.searchInputRow}>
            <View style={styles.inputBox}>
              <Ionicons
                name="search-outline"
                size={16}
                color={COLORS.textDim}
                style={styles.inputIcon}
              />
              <TextInput
                ref={inputRef}
                value={searchQuery}
                onChangeText={onSearchQueryChange}
                maxLength={120}
                placeholder="Szukaj po temacie lub znaku (np. policjant, B-20)..."
                placeholderTextColor={COLORS.textDim}
                returnKeyType="search"
                autoCapitalize="none"
                autoCorrect={false}
                style={styles.textInput}
              />
              {hasActiveSearch && (
                <Pressable
                  onPress={handleClearSearch}
                  hitSlop={8}
                  style={styles.clearIconBtn}
                  accessibilityLabel="Wyczyść frazę"
                >
                  <Ionicons name="close-circle" size={18} color={COLORS.textMuted} />
                </Pressable>
              )}
            </View>

            <Pressable
              onPress={handleCloseSearch}
              style={({ pressed }) => [styles.closeSearchBtn, pressed && styles.pressed]}
            >
              <Text style={styles.closeSearchText}>Zamknij</Text>
            </Pressable>
          </View>

          {hasActiveSearch ? (
            <View style={styles.searchStatusRow}>
              <Text style={styles.searchStatusText}>
                Wyniki dla „{searchQuery.trim()}”:{" "}
                <Text style={styles.searchStatusStrong}>{searchMatchCount}</Text>
              </Text>
              <Pressable onPress={handleCloseSearch} hitSlop={8}>
                <Text style={styles.clearLink}>Wyczyść filtr</Text>
              </Pressable>
            </View>
          ) : (
            suggestedTopics.length > 0 && (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.chipsList}
              >
                {suggestedTopics.map((topic) => (
                  <Pressable
                    key={topic.query}
                    onPress={() => onSearchQueryChange(topic.query)}
                    style={({ pressed }) => [styles.topicChip, pressed && styles.pressed]}
                  >
                    <Text style={styles.topicChipLabel}>{topic.label}</Text>
                    <Text style={styles.topicChipCount}>{topic.count}</Text>
                  </Pressable>
                ))}
              </ScrollView>
            )
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    backgroundColor: COLORS.bg,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 8,
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  brandRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flexShrink: 1,
  },
  badgeBox: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: COLORS.amberSoft,
    borderWidth: 1,
    borderColor: COLORS.amberBorder,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeText: {
    color: COLORS.amberLight,
    fontSize: 15,
    fontWeight: "800",
  },
  titleCol: {
    flexShrink: 1,
  },
  title: {
    color: COLORS.text,
    fontSize: 15,
    fontWeight: "700",
  },
  subtitle: {
    color: COLORS.textMuted,
    fontSize: 11,
  },
  actionsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  recentBtn: {
    minHeight: 36,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    borderRadius: 9,
    backgroundColor: COLORS.skySoft,
    borderWidth: 1,
    borderColor: COLORS.skyBorder,
  },
  recentBtnText: {
    color: COLORS.skyText,
    fontSize: 12,
    fontWeight: "600",
  },
  actionBtn: {
    minHeight: 36,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    borderRadius: 9,
    backgroundColor: COLORS.elevated,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
  },
  actionBtnAmber: {
    backgroundColor: COLORS.amberSoft,
    borderColor: COLORS.amberBorder,
  },
  actionBtnActive: {
    backgroundColor: COLORS.borderStrong,
  },
  actionBtnText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: "600",
  },
  examBtnText: {
    color: COLORS.amberLight,
    fontSize: 12,
    fontWeight: "700",
  },
  matchPill: {
    backgroundColor: "rgba(245, 158, 11, 0.3)",
    borderRadius: 999,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  matchPillText: {
    color: "#fef3c7",
    fontSize: 10,
    fontWeight: "700",
  },
  filterList: {
    paddingTop: 10,
    gap: 6,
  },
  filterPill: {
    minHeight: 34,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 11,
    borderRadius: 999,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  filterPillActive: {
    backgroundColor: COLORS.amber,
    borderColor: COLORS.amber,
  },
  filterPillText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: "600",
  },
  filterPillTextActive: {
    color: COLORS.bg,
  },
  countBadge: {
    borderRadius: 999,
    backgroundColor: COLORS.elevated,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  countBadgeActive: {
    backgroundColor: "rgba(2, 6, 23, 0.18)",
  },
  countText: {
    color: COLORS.textMuted,
    fontSize: 10,
    fontWeight: "700",
  },
  countTextActive: {
    color: COLORS.bg,
  },
  searchPanel: {
    marginTop: 8,
    gap: 8,
  },
  searchInputRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  inputBox: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    minHeight: 40,
    borderRadius: 10,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    paddingHorizontal: 10,
  },
  inputIcon: {
    marginRight: 6,
  },
  textInput: {
    flex: 1,
    color: COLORS.text,
    fontSize: 14,
    paddingVertical: 6,
  },
  clearIconBtn: {
    paddingLeft: 6,
  },
  closeSearchBtn: {
    minHeight: 40,
    justifyContent: "center",
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  closeSearchText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: "600",
  },
  searchStatusRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 2,
  },
  searchStatusText: {
    color: COLORS.textMuted,
    fontSize: 12,
  },
  searchStatusStrong: {
    color: COLORS.amberLight,
    fontWeight: "700",
  },
  clearLink: {
    color: COLORS.amberLight,
    fontSize: 12,
    fontWeight: "600",
  },
  chipsList: {
    gap: 6,
    paddingBottom: 2,
  },
  topicChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  topicChipLabel: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: "500",
  },
  topicChipCount: {
    color: COLORS.textDim,
    fontSize: 11,
    fontWeight: "600",
  },
  pressed: {
    opacity: 0.78,
  },
});
