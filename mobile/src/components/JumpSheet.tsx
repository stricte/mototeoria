import Ionicons from "@expo/vector-icons/Ionicons";
import { memo, useCallback, useDeferredValue, useMemo, useState } from "react";
import {
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { FILTER_LABELS, formatTimestampPl } from "../../../shared/catalog-core";
import { type SearchIndex, searchQuestions } from "../../../shared/search";
import type {
  FilterMode,
  Question,
  QuestionProgress,
  QuestionSearchMeta,
} from "../../../shared/types";
import { COLORS } from "../theme";

interface JumpSheetProps {
  isOpen: boolean;
  onClose: () => void;
  activeFilter: FilterMode;
  activeSearchQuery: string;
  filteredQuestions: Question[];
  allQuestions: Question[];
  searchIndex: SearchIndex;
  currentQuestionId: string;
  progressMap: Map<string, QuestionProgress>;
  recentProgress: QuestionProgress | null;
  onJumpToFilteredIndex: (index: number) => void;
  onJumpToQuestionId: (questionId: string) => void;
  onApplySessionSearch: (query: string) => void;
}

function getStatusDotColor(progress: QuestionProgress | undefined): string {
  if (!progress) return COLORS.textDim;
  if (progress.needsExplanation) return COLORS.amberLight;
  if (progress.needsReview) return COLORS.rose;
  if (progress.isCorrect === true) return COLORS.emeraldLight;
  if (progress.isCorrect === false) return COLORS.rose;
  return COLORS.textDim;
}

interface JumpSheetRowProps {
  question: Question;
  idxInFilter: number;
  dotColor: string;
  isCurrent: boolean;
  showMetaTags: boolean;
  meta: QuestionSearchMeta | null | undefined;
  onSelect: (index: number) => void;
}

const JumpSheetRow = memo(function JumpSheetRow({
  question,
  idxInFilter,
  dotColor,
  isCurrent,
  showMetaTags,
  meta,
  onSelect,
}: JumpSheetRowProps) {
  return (
    <Pressable
      onPress={() => onSelect(idxInFilter)}
      style={({ pressed }) => [
        styles.itemCard,
        isCurrent && styles.itemCardCurrent,
        pressed && styles.pressed,
      ]}
    >
      <View style={[styles.statusDot, { backgroundColor: dotColor }]} />
      <View style={styles.itemBody}>
        <View style={styles.itemMetaRow}>
          <Text style={styles.itemMetaText}>
            Poz. {idxInFilter + 1} · #{question.id}
          </Text>
          <Text style={styles.itemMetaText}>
            {question.section === "podstawowy" ? "Podst." : "Spec."} · {question.points} pkt
          </Text>
        </View>
        <Text style={styles.itemText} numberOfLines={2}>
          {question.text}
        </Text>
        {showMetaTags && meta && (meta.signs.length > 0 || meta.tags.length > 0) ? (
          <View style={styles.itemTags}>
            {meta.signs.slice(0, 2).map((sign) => (
              <View key={sign} style={styles.itemSignPill}>
                <Text style={styles.itemSignText}>{sign}</Text>
              </View>
            ))}
            {meta.tags.slice(0, 3).map((tag) => (
              <View key={tag} style={styles.itemTagPill}>
                <Text style={styles.itemTagText}>{tag}</Text>
              </View>
            ))}
          </View>
        ) : null}
      </View>
    </Pressable>
  );
});

export function JumpSheet({
  isOpen,
  onClose,
  activeFilter,
  activeSearchQuery,
  filteredQuestions,
  allQuestions,
  searchIndex,
  currentQuestionId,
  progressMap,
  recentProgress,
  onJumpToFilteredIndex,
  onJumpToQuestionId,
  onApplySessionSearch,
}: JumpSheetProps) {
  const [positionInput, setPositionInput] = useState("");
  const [officialIdInput, setOfficialIdInput] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const allIdSet = useMemo(() => new Set(allQuestions.map((q) => q.id)), [allQuestions]);

  const filteredIdxById = useMemo(() => {
    const map = new Map<string, number>();
    filteredQuestions.forEach((q, idx) => map.set(q.id, idx));
    return map;
  }, [filteredQuestions]);

  const trimmedSearch = searchInput.trim();
  const deferredSearch = useDeferredValue(trimmedSearch);

  const listItems = useMemo(() => {
    if (!deferredSearch) return filteredQuestions;
    return searchQuestions(filteredQuestions, deferredSearch, searchIndex).map(
      (m) => m.question
    );
  }, [deferredSearch, filteredQuestions, searchIndex]);

  const handlePositionSubmit = () => {
    setErrorMsg(null);
    const num = Number.parseInt(positionInput.trim(), 10);
    if (Number.isNaN(num) || num < 1 || num > filteredQuestions.length) {
      setErrorMsg(`Podaj pozycję od 1 do ${filteredQuestions.length}.`);
      return;
    }
    setPositionInput("");
    onJumpToFilteredIndex(num - 1);
    onClose();
  };

  const handleOfficialIdSubmit = () => {
    setErrorMsg(null);
    const cleaned = officialIdInput.trim().replace(/^#/, "");
    if (!cleaned || !allIdSet.has(cleaned)) {
      setErrorMsg(`Nie znaleziono pytania o numerze urzędowym #${cleaned || "?"}.`);
      return;
    }
    setOfficialIdInput("");
    onJumpToQuestionId(cleaned);
    onClose();
  };

  const handleApplyAsSessionFilter = () => {
    if (!trimmedSearch) return;
    onApplySessionSearch(trimmedSearch);
    setSearchInput("");
    onClose();
  };

  const handleSelectRow = useCallback(
    (idxInFilter: number) => {
      onJumpToFilteredIndex(idxInFilter);
      onClose();
    },
    [onClose, onJumpToFilteredIndex]
  );

  const showMetaTags = deferredSearch.length > 0;

  const renderItem = useCallback(
    ({ item: q }: { item: Question }) => {
      const idxInFilter = filteredIdxById.get(q.id) ?? 0;
      const prog = progressMap.get(q.id);
      const isCurrent = q.id === currentQuestionId;
      const meta = showMetaTags ? searchIndex.byId.get(q.id)?.meta : null;

      return (
        <JumpSheetRow
          question={q}
          idxInFilter={idxInFilter}
          dotColor={getStatusDotColor(prog)}
          isCurrent={isCurrent}
          showMetaTags={showMetaTags}
          meta={meta}
          onSelect={handleSelectRow}
        />
      );
    },
    [
      currentQuestionId,
      filteredIdxById,
      handleSelectRow,
      progressMap,
      searchIndex,
      showMetaTags,
    ]
  );

  return (
    <Modal
      visible={isOpen}
      animationType="slide"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <View style={styles.headerTitleCol}>
            <Text style={styles.headerTitle}>Skocz do pytania</Text>
            <Text style={styles.headerSub} numberOfLines={1}>
              Widok: {FILTER_LABELS[activeFilter]}
              {activeSearchQuery.trim() ? ` · „${activeSearchQuery.trim()}”` : ""} (
              {filteredQuestions.length})
            </Text>
          </View>
          <Pressable
            onPress={onClose}
            style={({ pressed }) => [styles.closeBtn, pressed && styles.pressed]}
            accessibilityLabel="Zamknij nawigację"
          >
            <Ionicons name="close" size={22} color={COLORS.textSecondary} />
          </Pressable>
        </View>

        <View style={styles.controls}>
          {recentProgress && recentProgress.answeredAt ? (
            <Pressable
              onPress={() => {
                onJumpToQuestionId(recentProgress.questionId);
                onClose();
              }}
              style={({ pressed }) => [styles.recentCard, pressed && styles.pressed]}
            >
              <View style={styles.recentLeft}>
                <Ionicons name="time-outline" size={16} color={COLORS.sky} />
                <Text style={styles.recentText} numberOfLines={1}>
                  Ostatnio rozwiązane:{" "}
                  <Text style={styles.recentStrong}>#{recentProgress.questionId}</Text> ·{" "}
                  {formatTimestampPl(recentProgress.answeredAt)}
                </Text>
              </View>
              <Ionicons name="arrow-forward" size={16} color={COLORS.sky} />
            </Pressable>
          ) : null}

          <View style={styles.jumpRow}>
            <View style={styles.jumpGroup}>
              <TextInput
                value={positionInput}
                onChangeText={setPositionInput}
                onSubmitEditing={handlePositionSubmit}
                keyboardType="number-pad"
                returnKeyType="go"
                placeholder={`Pozycja (1–${filteredQuestions.length})`}
                placeholderTextColor={COLORS.textDim}
                style={styles.smallInput}
              />
              <Pressable
                onPress={handlePositionSubmit}
                style={({ pressed }) => [styles.secondaryBtn, pressed && styles.pressed]}
              >
                <Text style={styles.secondaryBtnText}>Idź</Text>
              </Pressable>
            </View>

            <View style={styles.jumpGroup}>
              <TextInput
                value={officialIdInput}
                onChangeText={setOfficialIdInput}
                onSubmitEditing={handleOfficialIdSubmit}
                keyboardType="number-pad"
                returnKeyType="go"
                placeholder="Nr (np. 6471)"
                placeholderTextColor={COLORS.textDim}
                style={styles.smallInput}
              />
              <Pressable
                onPress={handleOfficialIdSubmit}
                style={({ pressed }) => [styles.primaryBtn, pressed && styles.pressed]}
              >
                <Text style={styles.primaryBtnText}>Otwórz</Text>
              </Pressable>
            </View>
          </View>

          {errorMsg ? (
            <View style={styles.errorBanner}>
              <Text style={styles.errorBannerText}>{errorMsg}</Text>
            </View>
          ) : null}

          <View style={styles.searchBox}>
            <Ionicons name="search-outline" size={16} color={COLORS.textDim} />
            <TextInput
              value={searchInput}
              onChangeText={setSearchInput}
              maxLength={120}
              placeholder="Szukaj po temacie, znaku, treści lub numerze..."
              placeholderTextColor={COLORS.textDim}
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="search"
              style={styles.searchInput}
            />
            {trimmedSearch.length > 0 && (
              <Pressable onPress={() => setSearchInput("")} hitSlop={8}>
                <Ionicons name="close-circle" size={18} color={COLORS.textMuted} />
              </Pressable>
            )}
          </View>

          {trimmedSearch.length > 0 && listItems.length > 0 && (
            <Pressable
              onPress={handleApplyAsSessionFilter}
              style={({ pressed }) => [styles.applyFilterBtn, pressed && styles.pressed]}
            >
              <Ionicons name="funnel-outline" size={14} color="#fde68a" />
              <Text style={styles.applyFilterText}>
                Filtruj sesję nauki dla „{trimmedSearch}” ({listItems.length})
              </Text>
            </Pressable>
          )}
        </View>

        <FlatList
          data={listItems}
          keyExtractor={(item) => item.id}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.listContent}
          initialNumToRender={14}
          maxToRenderPerBatch={16}
          windowSize={7}
          removeClippedSubviews
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Text style={styles.emptyText}>Brak pasujących pytań w tym widoku.</Text>
            </View>
          }
          renderItem={renderItem}
        />
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  headerTitleCol: {
    flex: 1,
  },
  headerTitle: {
    color: COLORS.text,
    fontSize: 17,
    fontWeight: "700",
  },
  headerSub: {
    color: COLORS.textMuted,
    fontSize: 12,
    marginTop: 2,
  },
  closeBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: "center",
    justifyContent: "center",
  },
  controls: {
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 10,
    gap: 10,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  recentCard: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: COLORS.skySoft,
    borderWidth: 1,
    borderColor: COLORS.skyBorder,
  },
  recentLeft: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  recentText: {
    flex: 1,
    color: COLORS.skyText,
    fontSize: 12,
  },
  recentStrong: {
    fontWeight: "700",
  },
  jumpRow: {
    flexDirection: "row",
    gap: 8,
  },
  jumpGroup: {
    flex: 1,
    flexDirection: "row",
    gap: 6,
  },
  smallInput: {
    flex: 1,
    minHeight: 40,
    borderRadius: 10,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    paddingHorizontal: 10,
    color: COLORS.text,
    fontSize: 13,
  },
  secondaryBtn: {
    minHeight: 40,
    paddingHorizontal: 11,
    borderRadius: 10,
    backgroundColor: COLORS.elevated,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryBtnText: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: "700",
  },
  primaryBtn: {
    minHeight: 40,
    paddingHorizontal: 11,
    borderRadius: 10,
    backgroundColor: COLORS.amber,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryBtnText: {
    color: COLORS.bg,
    fontSize: 12,
    fontWeight: "700",
  },
  errorBanner: {
    borderRadius: 10,
    backgroundColor: COLORS.roseSoft,
    borderWidth: 1,
    borderColor: COLORS.roseBorder,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  errorBannerText: {
    color: COLORS.roseText,
    fontSize: 12,
  },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 42,
    borderRadius: 10,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    paddingHorizontal: 12,
  },
  searchInput: {
    flex: 1,
    color: COLORS.text,
    fontSize: 14,
    paddingVertical: 6,
  },
  applyFilterBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    minHeight: 38,
    borderRadius: 10,
    backgroundColor: COLORS.amberSoft,
    borderWidth: 1,
    borderColor: COLORS.amberBorder,
    paddingHorizontal: 12,
  },
  applyFilterText: {
    color: "#fde68a",
    fontSize: 12,
    fontWeight: "700",
  },
  listContent: {
    padding: 14,
    gap: 8,
  },
  itemCard: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
    padding: 12,
  },
  itemCardCurrent: {
    borderColor: COLORS.amber,
    backgroundColor: COLORS.amberSoft,
  },
  statusDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginTop: 5,
  },
  itemBody: {
    flex: 1,
    gap: 4,
  },
  itemMetaRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 8,
  },
  itemMetaText: {
    color: COLORS.textMuted,
    fontSize: 11,
    fontWeight: "600",
  },
  itemText: {
    color: COLORS.text,
    fontSize: 13,
    lineHeight: 18,
  },
  itemTags: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 4,
    marginTop: 2,
  },
  itemSignPill: {
    borderRadius: 4,
    backgroundColor: COLORS.skySoft,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  itemSignText: {
    color: COLORS.skyText,
    fontSize: 10,
    fontWeight: "600",
  },
  itemTagPill: {
    borderRadius: 4,
    backgroundColor: COLORS.elevated,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  itemTagText: {
    color: COLORS.textSecondary,
    fontSize: 10,
  },
  emptyBox: {
    paddingVertical: 32,
    alignItems: "center",
  },
  emptyText: {
    color: COLORS.textMuted,
    fontSize: 13,
  },
  pressed: {
    opacity: 0.78,
  },
});
