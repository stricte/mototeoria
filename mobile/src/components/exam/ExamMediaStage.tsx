import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import { useVideoPlayer, VideoView } from "expo-video";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  type ExamQuestionPhase,
  isVideoQuestion,
} from "../../../../shared/exam-core";
import type { Question } from "../../../../shared/types";
import { resolveMobileMediaUrl } from "../../lib/config";
import { COLORS } from "../../theme";

interface ExamMediaStageProps {
  question: Question;
  phase: ExamQuestionPhase;
  phaseRemainingSec: number;
  isBuffering: boolean;
  onStartEarly: () => void;
  onVideoEnded: () => void;
  onBufferingChange: (isBuffering: boolean) => void;
}

function ExamVideoStage({
  uri,
  phase,
  phaseRemainingSec,
  isBuffering,
  onStartEarly,
  onVideoEnded,
  onBufferingChange,
}: {
  uri: string;
  phase: ExamQuestionPhase;
  phaseRemainingSec: number;
  isBuffering: boolean;
  onStartEarly: () => void;
  onVideoEnded: () => void;
  onBufferingChange: (isBuffering: boolean) => void;
}) {
  const [hasError, setHasError] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [surfaceKey, setSurfaceKey] = useState(0);

  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const isReplacingRef = useRef(true);
  const hasStartedRef = useRef(false);
  const hasEndedRef = useRef(false);
  const appStateRef = useRef<string>(AppState.currentState ?? "active");

  const player = useVideoPlayer(null, (p) => {
    p.loop = false;
    p.muted = true;
  });

  useEffect(() => {
    const statusSub = player.addListener("statusChange", (payload) => {
      if (isReplacingRef.current && payload.status === "idle") return;
      if (payload.status === "error") {
        setHasError(true);
        if (phaseRef.current === "playing") {
          onBufferingChange(true);
        }
        return;
      }
      setHasError(false);
      if (phaseRef.current === "playing") {
        if (payload.status === "loading") {
          onBufferingChange(true);
        } else if (payload.status === "readyToPlay" && !hasStartedRef.current && !hasEndedRef.current) {
          try {
            hasStartedRef.current = true;
            player.play();
          } catch {
            // Retry button handles unexpected native play errors
          }
        }
      }
    });

    const playingSub = player.addListener("playingChange", (payload) => {
      if (isReplacingRef.current) return;
      if (payload.isPlaying && phaseRef.current === "playing") {
        hasStartedRef.current = true;
        onBufferingChange(false);
      }
    });

    const endSub = player.addListener("playToEnd", () => {
      if (isReplacingRef.current || !hasStartedRef.current || hasEndedRef.current) return;
      hasEndedRef.current = true;
      onBufferingChange(false);
      onVideoEnded();
    });

    return () => {
      statusSub.remove();
      playingSub.remove();
      endSub.remove();
    };
  }, [onBufferingChange, onVideoEnded, player]);

  // Preload video source whenever uri or retryCount changes
  useEffect(() => {
    let cancelled = false;
    isReplacingRef.current = true;
    hasStartedRef.current = false;
    hasEndedRef.current = false;
    setHasError(false);

    try {
      player.pause();
    } catch {
      // Ignore before first load
    }

    player
      .replaceAsync({ uri, useCaching: true })
      .then(() => {
        if (cancelled) return;
        isReplacingRef.current = false;
        if (phaseRef.current === "playing" && !hasEndedRef.current) {
          try {
            hasStartedRef.current = true;
            player.play();
          } catch {
            setHasError(true);
            onBufferingChange(true);
          }
        }
      })
      .catch(() => {
        if (cancelled) return;
        isReplacingRef.current = false;
        setHasError(true);
        if (phaseRef.current === "playing") {
          onBufferingChange(true);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [onBufferingChange, player, retryCount, uri]);

  // Trigger playback immediately when phase transitions from reading -> playing
  useEffect(() => {
    if (phase === "reading") {
      onBufferingChange(false);
      return;
    }
    if (phase === "playing" && !hasEndedRef.current) {
      if (isReplacingRef.current) {
        onBufferingChange(true);
        return;
      }
      if (player.status === "readyToPlay" && !hasStartedRef.current) {
        onBufferingChange(true);
        try {
          hasStartedRef.current = true;
          player.play();
        } catch {
          setHasError(true);
          onBufferingChange(true);
        }
      } else if (player.status === "loading") {
        onBufferingChange(true);
      } else if (player.status === "error") {
        setHasError(true);
        onBufferingChange(true);
      }
    }
  }, [onBufferingChange, phase, player]);

  // Recover surface when returning from Android background
  useEffect(() => {
    const sub = AppState.addEventListener("change", (nextState) => {
      const prev = appStateRef.current;
      appStateRef.current = nextState;
      if (prev !== "active" && nextState === "active") {
        setSurfaceKey((k) => k + 1);
      }
    });
    return () => sub.remove();
  }, []);

  const handleRetry = () => {
    setHasError(false);
    onBufferingChange(true);
    setRetryCount((c) => c + 1);
  };

  return (
    <View style={styles.mediaFrame}>
      <View style={styles.videoWrap}>
        <VideoView
          key={surfaceKey}
          player={player}
          style={[styles.video, phase === "reading" && styles.hiddenVideo]}
          nativeControls={false}
          contentFit="contain"
          surfaceType="textureView"
        />

        {phase === "reading" ? (
          <View style={styles.readingOverlay}>
            <View style={styles.infoPill}>
              <Ionicons name="videocam-outline" size={14} color={COLORS.sky} />
              <Text style={styles.infoPillText}>Film odtworzy się raz — bez pauzy i powtórki</Text>
            </View>
            <Text style={styles.readingHint}>
              Przeczytaj treść pytania poniżej. Możesz zacząć od razu lub poczekać{" "}
              <Text style={styles.readingHintStrong}>{phaseRemainingSec} s</Text>.
            </Text>
            <Pressable
              onPress={onStartEarly}
              style={({ pressed }) => [styles.startBtn, pressed && styles.pressed]}
            >
              <Ionicons name="play" size={16} color={COLORS.bg} />
              <Text style={styles.startBtnText}>START</Text>
            </Pressable>
          </View>
        ) : null}

        {phase !== "reading" && isBuffering && !hasError ? (
          <View style={styles.overlayBox} pointerEvents="none">
            <ActivityIndicator size="large" color={COLORS.amberLight} />
            <Text style={styles.overlayTitle}>Ładowanie filmu…</Text>
            <Text style={styles.overlaySub}>Czas egzaminu wstrzymany na czas pobierania</Text>
          </View>
        ) : null}

        {phase !== "reading" && hasError ? (
          <View style={styles.overlayBox}>
            <Ionicons name="cloud-offline-outline" size={28} color={COLORS.amberLight} />
            <Text style={styles.overlayTitle}>Nie udało się wczytać filmu</Text>
            <Text style={styles.overlaySub}>Czas egzaminu jest wstrzymany.</Text>
            <View style={styles.errorActions}>
              <Pressable
                onPress={handleRetry}
                style={({ pressed }) => [styles.retryBtn, pressed && styles.pressed]}
              >
                <Ionicons name="refresh-outline" size={15} color={COLORS.bg} />
                <Text style={styles.retryBtnText}>Spróbuj ponownie</Text>
              </Pressable>
              {phase === "playing" ? (
                <Pressable
                  onPress={() => {
                    setHasError(false);
                    hasEndedRef.current = true;
                    onBufferingChange(false);
                    onVideoEnded();
                  }}
                  style={({ pressed }) => [styles.skipMediaBtn, pressed && styles.pressed]}
                >
                  <Text style={styles.skipMediaBtnText}>Przejdź do odpowiedzi</Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        ) : null}

        {phase === "playing" && !isBuffering && !hasError ? (
          <View style={styles.playingBadge} pointerEvents="none">
            <View style={styles.playingDot} />
            <Text style={styles.playingBadgeText}>Odtwarzanie (1×)</Text>
          </View>
        ) : null}

        {phase === "answering" && !hasError ? (
          <View style={styles.endedBadge} pointerEvents="none">
            <Ionicons name="checkmark-circle-outline" size={13} color={COLORS.amberLight} />
            <Text style={styles.endedBadgeText}>Koniec filmu · wybierz odpowiedź</Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}

export function ExamMediaStage({
  question,
  phase,
  phaseRemainingSec,
  isBuffering,
  onStartEarly,
  onVideoEnded,
  onBufferingChange,
}: ExamMediaStageProps) {
  const [imageError, setImageError] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [isZoomOpen, setIsZoomOpen] = useState(false);

  const isVideo = isVideoQuestion(question);
  const mediaUrl = resolveMobileMediaUrl(question.media);

  useEffect(() => {
    setImageError(false);
    setRetryCount(0);
    setIsZoomOpen(false);
  }, [question.id]);

  useEffect(() => {
    if (!mediaUrl || phase === "reading") {
      onBufferingChange(false);
      return;
    }
    if (!isVideo && phase === "answering") {
      onBufferingChange(true);
    }
  }, [isVideo, mediaUrl, onBufferingChange, phase, question.id, retryCount]);

  if (!mediaUrl) {
    if (phase === "reading") {
      return (
        <View style={styles.noMediaReading}>
          <View style={styles.noMediaRow}>
            <Ionicons name="document-text-outline" size={16} color={COLORS.textMuted} />
            <Text style={styles.noMediaTitle}>Pytanie bez zdjęcia ani filmu</Text>
          </View>
          <Pressable
            onPress={onStartEarly}
            style={({ pressed }) => [styles.startBtn, pressed && styles.pressed]}
          >
            <Ionicons name="play" size={16} color={COLORS.bg} />
            <Text style={styles.startBtnText}>START · Odpowiedz ({phaseRemainingSec} s)</Text>
          </Pressable>
        </View>
      );
    }
    return (
      <View style={styles.noMediaBox}>
        <Ionicons name="document-text-outline" size={15} color={COLORS.textDim} />
        <Text style={styles.noMediaText}>Pytanie bez zdjęcia ani filmu</Text>
      </View>
    );
  }

  if (isVideo) {
    return (
      <ExamVideoStage
        key={question.id}
        uri={mediaUrl}
        phase={phase}
        phaseRemainingSec={phaseRemainingSec}
        isBuffering={isBuffering}
        onStartEarly={onStartEarly}
        onVideoEnded={onVideoEnded}
        onBufferingChange={onBufferingChange}
      />
    );
  }

  return (
    <>
      <View style={styles.mediaFrame}>
        <View style={styles.imageBox}>
          {phase === "reading" ? (
            <View style={styles.readingOverlay}>
              <View style={styles.infoPill}>
                <Ionicons name="image-outline" size={14} color={COLORS.sky} />
                <Text style={styles.infoPillText}>Zdjęcie pojawi się po kliknięciu START</Text>
              </View>
              <Text style={styles.readingHint}>
                Przeczytaj treść pytania poniżej. Możesz zacząć od razu lub poczekać{" "}
                <Text style={styles.readingHintStrong}>{phaseRemainingSec} s</Text>.
              </Text>
              <Pressable
                onPress={onStartEarly}
                style={({ pressed }) => [styles.startBtn, pressed && styles.pressed]}
              >
                <Ionicons name="play" size={16} color={COLORS.bg} />
                <Text style={styles.startBtnText}>START</Text>
              </Pressable>
            </View>
          ) : imageError ? (
            <View style={styles.overlayBox}>
              <Ionicons name="image-outline" size={26} color={COLORS.amberLight} />
              <Text style={styles.overlayTitle}>Nie udało się wczytać zdjęcia</Text>
              <Pressable
                onPress={() => {
                  setImageError(false);
                  onBufferingChange(true);
                  setRetryCount((c) => c + 1);
                }}
                style={({ pressed }) => [styles.retryBtn, pressed && styles.pressed]}
              >
                <Ionicons name="refresh-outline" size={15} color={COLORS.bg} />
                <Text style={styles.retryBtnText}>Ponów</Text>
              </Pressable>
            </View>
          ) : (
            <Pressable
              onPress={() => setIsZoomOpen(true)}
              style={styles.fullFill}
              accessibilityLabel="Powiększ zdjęcie"
            >
              <Image
                key={`${question.id}-${retryCount}`}
                source={{ uri: mediaUrl }}
                style={styles.fullFill}
                contentFit="contain"
                cachePolicy="disk"
                onLoad={() => onBufferingChange(false)}
                onError={() => {
                  setImageError(true);
                  onBufferingChange(true);
                }}
              />
              {isBuffering ? (
                <View style={styles.overlayBox} pointerEvents="none">
                  <ActivityIndicator size="small" color={COLORS.amberLight} />
                  <Text style={styles.overlaySub}>Ładowanie zdjęcia…</Text>
                </View>
              ) : (
                <View style={styles.zoomBadge}>
                  <Ionicons name="expand-outline" size={12} color={COLORS.text} />
                  <Text style={styles.zoomBadgeText}>Powiększ</Text>
                </View>
              )}
            </Pressable>
          )}
        </View>
      </View>

      <Modal
        visible={isZoomOpen}
        transparent={false}
        animationType="fade"
        onRequestClose={() => setIsZoomOpen(false)}
        statusBarTranslucent
      >
        <SafeAreaView style={styles.zoomModal}>
          <Pressable
            onPress={() => setIsZoomOpen(false)}
            style={styles.zoomCloseBtn}
            accessibilityLabel="Zamknij powiększenie"
          >
            <Ionicons name="close" size={22} color={COLORS.text} />
          </Pressable>
          <Image
            source={{ uri: mediaUrl }}
            style={styles.fullFill}
            contentFit="contain"
            cachePolicy="disk"
          />
        </SafeAreaView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  mediaFrame: {
    borderRadius: 16,
    overflow: "hidden",
    backgroundColor: "#000000",
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  videoWrap: {
    width: "100%",
    aspectRatio: 16 / 9,
    backgroundColor: "#090e1a",
    position: "relative",
  },
  imageBox: {
    width: "100%",
    aspectRatio: 16 / 10,
    backgroundColor: "#000000",
    position: "relative",
  },
  video: {
    width: "100%",
    height: "100%",
    backgroundColor: "#090e1a",
  },
  hiddenVideo: {
    opacity: 0,
  },
  fullFill: {
    width: "100%",
    height: "100%",
  },
  readingOverlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: "rgba(2, 6, 23, 0.96)",
    alignItems: "center",
    justifyContent: "center",
    padding: 16,
    gap: 10,
  },
  infoPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: COLORS.skySoft,
    borderWidth: 1,
    borderColor: COLORS.skyBorder,
  },
  infoPillText: {
    color: COLORS.skyText,
    fontSize: 11,
    fontWeight: "600",
  },
  readingHint: {
    color: COLORS.textSecondary,
    fontSize: 12,
    textAlign: "center",
    lineHeight: 18,
    maxWidth: 290,
  },
  readingHintStrong: {
    color: COLORS.text,
    fontWeight: "700",
  },
  startBtn: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    paddingHorizontal: 22,
    borderRadius: 12,
    backgroundColor: COLORS.amber,
  },
  startBtnText: {
    color: COLORS.bg,
    fontSize: 14,
    fontWeight: "800",
  },
  overlayBox: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: "rgba(2, 6, 23, 0.85)",
    alignItems: "center",
    justifyContent: "center",
    padding: 16,
    gap: 8,
  },
  overlayTitle: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: "700",
    textAlign: "center",
  },
  overlaySub: {
    color: COLORS.textMuted,
    fontSize: 11,
    textAlign: "center",
  },
  errorActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: 8,
    marginTop: 4,
  },
  retryBtn: {
    minHeight: 38,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: COLORS.amber,
  },
  retryBtnText: {
    color: COLORS.bg,
    fontSize: 12,
    fontWeight: "700",
  },
  skipMediaBtn: {
    minHeight: 38,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: COLORS.elevated,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
  },
  skipMediaBtnText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: "600",
  },
  playingBadge: {
    position: "absolute",
    top: 10,
    left: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: "rgba(225, 29, 72, 0.9)",
  },
  playingDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: "#ffffff",
  },
  playingBadgeText: {
    color: "#ffffff",
    fontSize: 11,
    fontWeight: "700",
  },
  endedBadge: {
    position: "absolute",
    top: 10,
    left: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: "rgba(2, 6, 23, 0.82)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.16)",
  },
  endedBadgeText: {
    color: COLORS.text,
    fontSize: 11,
    fontWeight: "600",
  },
  zoomBadge: {
    position: "absolute",
    right: 10,
    bottom: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: "rgba(2, 6, 23, 0.78)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.16)",
  },
  zoomBadgeText: {
    color: COLORS.text,
    fontSize: 11,
    fontWeight: "600",
  },
  noMediaReading: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
    padding: 18,
    alignItems: "center",
    gap: 12,
  },
  noMediaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  noMediaTitle: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: "600",
  },
  noMediaBox: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  noMediaText: {
    color: COLORS.textDim,
    fontSize: 12,
    fontWeight: "500",
  },
  zoomModal: {
    flex: 1,
    backgroundColor: "#000000",
  },
  zoomCloseBtn: {
    position: "absolute",
    top: 48,
    right: 16,
    zIndex: 10,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: COLORS.elevated,
    alignItems: "center",
    justifyContent: "center",
  },
  pressed: {
    opacity: 0.78,
  },
});
