import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { COLORS } from "../theme";

interface BottomNavProps {
  currentPosition: number;
  totalInFilter: number;
  questionId: string;
  hasPrev: boolean;
  hasNext: boolean;
  onPrev: () => void;
  onNext: () => void;
  onOpenJump: () => void;
}

export function BottomNav({
  currentPosition,
  totalInFilter,
  questionId,
  hasPrev,
  hasNext,
  onPrev,
  onNext,
  onOpenJump,
}: BottomNavProps) {
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.container, { paddingBottom: Math.max(insets.bottom, 10) }]}>
      <Pressable
        disabled={!hasPrev}
        onPress={onPrev}
        style={({ pressed }) => [
          styles.navBtn,
          !hasPrev && styles.disabled,
          pressed && hasPrev && styles.pressed,
        ]}
        accessibilityLabel="Poprzednie pytanie"
      >
        <Ionicons name="chevron-back" size={18} color={COLORS.textSecondary} />
        <Text style={styles.navBtnText}>Poprz.</Text>
      </Pressable>

      <Pressable
        onPress={onOpenJump}
        style={({ pressed }) => [styles.centerBtn, pressed && styles.pressed]}
        accessibilityLabel="Skocz do numeru lub pozycji"
      >
        <Ionicons name="list-outline" size={16} color={COLORS.amberLight} />
        <Text style={styles.centerBtnText} numberOfLines={1}>
          {currentPosition} / {totalInFilter} · #{questionId}
        </Text>
      </Pressable>

      <Pressable
        disabled={!hasNext}
        onPress={onNext}
        style={({ pressed }) => [
          styles.nextBtn,
          !hasNext && styles.disabled,
          pressed && hasNext && styles.pressed,
        ]}
        accessibilityLabel="Następne pytanie"
      >
        <Text style={styles.nextBtnText}>Nast.</Text>
        <Ionicons name="chevron-forward" size={18} color={COLORS.bg} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 10,
    backgroundColor: COLORS.bg,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  navBtn: {
    minHeight: 46,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  navBtnText: {
    color: COLORS.textSecondary,
    fontSize: 13,
    fontWeight: "600",
  },
  centerBtn: {
    flex: 1,
    minHeight: 46,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 10,
    borderRadius: 12,
    backgroundColor: COLORS.elevated,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
  },
  centerBtnText: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: "700",
  },
  nextBtn: {
    minHeight: 46,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: COLORS.amber,
  },
  nextBtnText: {
    color: COLORS.bg,
    fontSize: 13,
    fontWeight: "700",
  },
  disabled: {
    opacity: 0.4,
  },
  pressed: {
    opacity: 0.8,
  },
});
