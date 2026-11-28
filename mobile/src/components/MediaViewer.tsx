import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import { useVideoPlayer, VideoView } from "expo-video";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  AppState,
  Modal,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { resolveMobileMediaUrl } from "../lib/config";
import { COLORS } from "../theme";

interface MediaViewerProps {
  mediaPath: string | null;
  questionId: string;
}

function VideoPlayerBox({
  uri,
  retryCount,
  onRetry,
}: {
  uri: string;
  retryCount: number;
  onRetry: () => void;
}) {
  const [status, setStatus] = useState<"idle" | "loading" | "readyToPlay" | "error">("loading");
  const [showSpinner, setShowSpinner] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [hasEnded, setHasEnded] = useState(false);
  const [surfaceKey, setSurfaceKey] = useState(0);

  useEffect(() => {
    if (status !== "loading") {
      setShowSpinner(false);
      return;
    }
    const timer = setTimeout(() => setShowSpinner(true), 180);
    return () => clearTimeout(timer);
  }, [status, uri, retryCount]);

  const hasEndedRef = useRef(false);
  const hasStartedPlaybackRef = useRef(false);
  const isReplacingRef = useRef(true);
  const appStateRef = useRef<string>(AppState.currentState ?? "active");

  // Create player once and swap sources via replaceAsync to avoid UI-thread ExoPlayer teardown/recreation lag
  const player = useVideoPlayer(null, (p) => {
    p.loop = false;
  });

  useEffect(() => {
    const statusSub = player.addListener("statusChange", (payload) => {
      // Ignore transient IDLE/status events emitted while swapping out the previous source
      if (isReplacingRef.current && payload.status === "idle") return;
      setStatus(payload.status);
      if (payload.status === "error") {
        setErrorMsg(payload.error?.message ?? "Nie udało się załadować filmu.");
        setIsPlaying(false);
      } else {
        setErrorMsg(null);
      }
    });

    const playingSub = player.addListener("playingChange", (payload) => {
      if (isReplacingRef.current) return;
      setIsPlaying(payload.isPlaying);
      if (payload.isPlaying) {
        hasStartedPlaybackRef.current = true;
        hasEndedRef.current = false;
        setHasEnded(false);
      }
    });

    const endSub = player.addListener("playToEnd", () => {
      // ExoPlayer enters STATE_ENDED on empty initial prepare() and can emit a stale
      // playToEnd while replaceAsync swaps sources — only mark ended if the user actually
      // started playback of the current video.
      if (isReplacingRef.current || !hasStartedPlaybackRef.current) return;
      setIsPlaying(false);
      hasEndedRef.current = true;
      setHasEnded(true);
    });

    return () => {
      statusSub.remove();
      playingSub.remove();
      endSub.remove();
    };
  }, [player]);

  useEffect(() => {
    let cancelled = false;
    isReplacingRef.current = true;
    hasStartedPlaybackRef.current = false;
    hasEndedRef.current = false;
    setStatus("loading");
    setErrorMsg(null);
    setIsPlaying(false);
    setHasEnded(false);

    try {
      player.pause();
    } catch {
      // Ignore pause errors before first source is loaded
    }

    player
      .replaceAsync({ uri, useCaching: true })
      .then(() => {
        if (cancelled) return;
        isReplacingRef.current = false;
        // Re-sync status in case readyToPlay settled right as replaceAsync resolved
        if (player.status === "readyToPlay") {
          setStatus("readyToPlay");
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        isReplacingRef.current = false;
        setStatus("error");
        setErrorMsg(
          err instanceof Error ? err.message : "Nie udało się załadować filmu."
        );
      });

    return () => {
      cancelled = true;
    };
  }, [player, uri, retryCount]);

  // Recover from Android GPU surface/MediaCodec loss when returning from background:
  // remount VideoView so ExoPlayer binds to a fresh TextureView surface and force a frame redraw.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const sub = AppState.addEventListener("change", (nextState) => {
      const prevState = appStateRef.current;
      appStateRef.current = nextState;

      if (prevState !== "active" && nextState === "active") {
        setSurfaceKey((k) => k + 1);
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => {
          try {
            if (player.status === "error" || player.status === "idle") {
              isReplacingRef.current = true;
              hasStartedPlaybackRef.current = false;
              hasEndedRef.current = false;
              setHasEnded(false);
              setStatus("loading");
              player
                .replaceAsync({ uri, useCaching: true })
                .then(() => {
                  isReplacingRef.current = false;
                  if (player.status === "readyToPlay") setStatus("readyToPlay");
                })
                .catch(() => {
                  isReplacingRef.current = false;
                });
            } else if (hasEndedRef.current) {
              hasEndedRef.current = false;
              setHasEnded(false);
              player.currentTime = 0;
            } else {
              player.seekBy(0);
            }
          } catch {
            // Ignore transient native errors while surface settles
          }
        }, 120);
      }
    });

    return () => {
      sub.remove();
      if (timer) clearTimeout(timer);
    };
  }, [player, uri]);

  const handleTogglePlay = () => {
    if (status === "loading" || status === "error") return;
    isReplacingRef.current = false;
    try {
      if (isPlaying) {
        player.pause();
      } else if (hasEnded) {
        hasStartedPlaybackRef.current = true;
        hasEndedRef.current = false;
        setHasEnded(false);
        player.replay();
      } else {
        hasStartedPlaybackRef.current = true;
        player.play();
      }
    } catch {
      onRetry();
    }
  };

  const handleReplay = () => {
    isReplacingRef.current = false;
    try {
      hasStartedPlaybackRef.current = true;
      hasEndedRef.current = false;
      setHasEnded(false);
      player.replay();
    } catch {
      onRetry();
    }
  };

  if (status === "error") {
    return (
      <View style={styles.errorBox}>
        <Ionicons name="cloud-offline-outline" size={28} color={COLORS.roseLight} />
        <Text style={styles.errorTitle}>Nie udało się odtworzyć wideo</Text>
        <Text style={styles.errorSub}>
          {errorMsg || "Sprawdź połączenie z internetem i spróbuj ponownie."}
        </Text>
        <Pressable
          onPress={onRetry}
          style={({ pressed }) => [styles.retryBtn, pressed && styles.pressed]}
        >
          <Ionicons name="refresh-outline" size={16} color={COLORS.bg} />
          <Text style={styles.retryBtnText}>Ponów ładowanie</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.mediaFrame}>
      <View style={styles.videoWrap}>
        {/* Hide all native controls — tap anywhere on the video to play/pause/replay */}
        <VideoView
          key={surfaceKey}
          player={player}
          style={styles.video}
          nativeControls={false}
          contentFit="contain"
          surfaceType="textureView"
        />

        <Pressable
          onPress={handleTogglePlay}
          style={styles.videoTapOverlay}
          accessibilityRole="button"
          accessibilityLabel={
            isPlaying ? "Wstrzymaj film" : hasEnded ? "Odtwórz film ponownie" : "Odtwórz film"
          }
        >
          {!isPlaying && status !== "loading" ? (
            <View style={styles.centerPlayCircle}>
              <Ionicons
                name={hasEnded ? "refresh" : "play"}
                size={26}
                color={COLORS.amberLight}
                style={!hasEnded ? styles.centerPlayIcon : undefined}
              />
            </View>
          ) : null}
        </Pressable>

        {showSpinner && (
          <View style={styles.loadingOverlay} pointerEvents="none">
            <ActivityIndicator size="large" color={COLORS.amberLight} />
            <Text style={styles.loadingText}>Ładowanie filmu...</Text>
          </View>
        )}
      </View>

      <View style={styles.videoFooter}>
        <View style={styles.mediaTypeTag}>
          <Ionicons name="videocam-outline" size={12} color={COLORS.amberLight} />
          <Text style={styles.mediaTypeText}>Materiał wideo</Text>
        </View>
        <Pressable
          onPress={handleReplay}
          style={({ pressed }) => [styles.replayBtn, pressed && styles.pressed]}
        >
          <Ionicons name="play-back-outline" size={13} color={COLORS.textSecondary} />
          <Text style={styles.replayText}>Od początku</Text>
        </Pressable>
      </View>
    </View>
  );
}

function ZoomableImageModal({
  visible,
  uri,
  onClose,
}: {
  visible: boolean;
  uri: string;
  onClose: () => void;
}) {
  const { width, height } = useWindowDimensions();
  const [zoomLevel, setZoomLevel] = useState(1);
  const scaleAnim = useRef(new Animated.Value(1)).current;
  const translateX = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(0)).current;

  const scaleRef = useRef(1);
  const panRef = useRef({ x: 0, y: 0 });
  const pinchStartDistance = useRef<number | null>(null);
  const pinchStartScale = useRef(1);
  const panStart = useRef({ x: 0, y: 0 });

  const applyTransform = (nextScale: number, nextX: number, nextY: number) => {
    const clampedScale = Math.min(4, Math.max(1, nextScale));
    const maxOffsetX = ((width * clampedScale) - width) / 2;
    const maxOffsetY = ((height * 0.72 * clampedScale) - height * 0.72) / 2;
    const clampedX =
      clampedScale <= 1 ? 0 : Math.min(maxOffsetX, Math.max(-maxOffsetX, nextX));
    const clampedY =
      clampedScale <= 1 ? 0 : Math.min(maxOffsetY, Math.max(-maxOffsetY, nextY));

    scaleRef.current = clampedScale;
    panRef.current = { x: clampedX, y: clampedY };
    scaleAnim.setValue(clampedScale);
    translateX.setValue(clampedX);
    translateY.setValue(clampedY);
    setZoomLevel(Math.round(clampedScale * 10) / 10);
  };

  const resetZoom = () => {
    applyTransform(1, 0, 0);
  };

  useEffect(() => {
    if (visible) {
      resetZoom();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, uri]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_, gesture) =>
          gesture.numberActiveTouches >= 2 ||
          (scaleRef.current > 1 && (Math.abs(gesture.dx) > 2 || Math.abs(gesture.dy) > 2)),
        onPanResponderGrant: (evt) => {
          const touches = evt.nativeEvent.touches;
          if (touches.length >= 2) {
            const dx = touches[0].pageX - touches[1].pageX;
            const dy = touches[0].pageY - touches[1].pageY;
            pinchStartDistance.current = Math.hypot(dx, dy);
            pinchStartScale.current = scaleRef.current;
          } else {
            pinchStartDistance.current = null;
            panStart.current = { ...panRef.current };
          }
        },
        onPanResponderMove: (evt, gesture) => {
          const touches = evt.nativeEvent.touches;
          if (touches.length >= 2) {
            const dx = touches[0].pageX - touches[1].pageX;
            const dy = touches[0].pageY - touches[1].pageY;
            const dist = Math.hypot(dx, dy);
            if (!pinchStartDistance.current) {
              pinchStartDistance.current = dist;
              pinchStartScale.current = scaleRef.current;
              return;
            }
            const nextScale = pinchStartScale.current * (dist / pinchStartDistance.current);
            applyTransform(nextScale, panRef.current.x, panRef.current.y);
          } else if (scaleRef.current > 1) {
            applyTransform(
              scaleRef.current,
              panStart.current.x + gesture.dx,
              panStart.current.y + gesture.dy
            );
          }
        },
        onPanResponderRelease: () => {
          pinchStartDistance.current = null;
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [width, height]
  );

  return (
    <Modal
      visible={visible}
      transparent={false}
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <SafeAreaView style={styles.zoomContainer}>
        <View style={styles.zoomHeader}>
          <Text style={styles.zoomHint}>Rozsuń palce lub użyj przycisków ({zoomLevel}×)</Text>
          <Pressable
            onPress={onClose}
            style={({ pressed }) => [styles.zoomCloseBtn, pressed && styles.pressed]}
            accessibilityLabel="Zamknij podgląd zdjęcia"
          >
            <Ionicons name="close" size={22} color={COLORS.text} />
          </Pressable>
        </View>

        <View style={styles.zoomStage} {...panResponder.panHandlers}>
          <Animated.View
            style={[
              styles.zoomImageWrap,
              {
                width,
                height: height * 0.72,
                transform: [
                  { translateX },
                  { translateY },
                  { scale: scaleAnim },
                ],
              },
            ]}
          >
            <Image
              source={{ uri }}
              style={styles.zoomImage}
              contentFit="contain"
              cachePolicy="disk"
            />
          </Animated.View>
        </View>

        <View style={styles.zoomControls}>
          <Pressable
            onPress={() => applyTransform(scaleRef.current - 0.5, panRef.current.x, panRef.current.y)}
            style={({ pressed }) => [styles.zoomControlBtn, pressed && styles.pressed]}
          >
            <Ionicons name="remove-outline" size={20} color={COLORS.text} />
          </Pressable>
          <Pressable
            onPress={resetZoom}
            style={({ pressed }) => [styles.zoomResetBtn, pressed && styles.pressed]}
          >
            <Text style={styles.zoomResetText}>Reset (1×)</Text>
          </Pressable>
          <Pressable
            onPress={() => applyTransform(scaleRef.current + 0.5, panRef.current.x, panRef.current.y)}
            style={({ pressed }) => [styles.zoomControlBtn, pressed && styles.pressed]}
          >
            <Ionicons name="add-outline" size={20} color={COLORS.text} />
          </Pressable>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

export const MediaViewer = memo(function MediaViewer({
  mediaPath,
  questionId,
}: MediaViewerProps) {
  const [retryCount, setRetryCount] = useState(0);
  const [imageError, setImageError] = useState(false);
  const [imageLoading, setImageLoading] = useState(true);
  const [showImageSpinner, setShowImageSpinner] = useState(false);
  const [isZoomOpen, setIsZoomOpen] = useState(false);

  const mediaUrl = resolveMobileMediaUrl(mediaPath);
  const isVideo = Boolean(mediaPath?.toLowerCase().endsWith(".mp4"));

  useEffect(() => {
    setRetryCount(0);
    setImageError(false);
    setImageLoading(true);
    setShowImageSpinner(false);
    setIsZoomOpen(false);
  }, [mediaPath, questionId]);

  useEffect(() => {
    if (isVideo || !imageLoading || imageError) {
      setShowImageSpinner(false);
      return;
    }
    const timer = setTimeout(() => setShowImageSpinner(true), 180);
    return () => clearTimeout(timer);
  }, [imageError, imageLoading, isVideo, mediaPath, questionId, retryCount]);

  if (!mediaUrl) {
    return (
      <View style={styles.noMediaBox}>
        <Ionicons name="document-text-outline" size={16} color={COLORS.textDim} />
        <Text style={styles.noMediaText}>Pytanie bez zdjęcia ani filmu</Text>
      </View>
    );
  }

  if (isVideo) {
    return (
      <VideoPlayerBox
        uri={mediaUrl}
        retryCount={retryCount}
        onRetry={() => setRetryCount((c) => c + 1)}
      />
    );
  }

  if (imageError) {
    return (
      <View style={styles.errorBox}>
        <Ionicons name="image-outline" size={28} color={COLORS.roseLight} />
        <Text style={styles.errorTitle}>Nie udało się załadować zdjęcia</Text>
        <Text style={styles.errorSub}>
          Sprawdź połączenie z internetem i spróbuj ponownie.
        </Text>
        <Pressable
          onPress={() => {
            setImageError(false);
            setImageLoading(true);
            setRetryCount((c) => c + 1);
          }}
          style={({ pressed }) => [styles.retryBtn, pressed && styles.pressed]}
        >
          <Ionicons name="refresh-outline" size={16} color={COLORS.bg} />
          <Text style={styles.retryBtnText}>Ponów ładowanie</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <>
      <Pressable
        onPress={() => setIsZoomOpen(true)}
        style={styles.mediaFrame}
        accessibilityLabel="Powiększ zdjęcie"
      >
        <View style={styles.imageBox}>
          <Image
            key={`${questionId}-${mediaUrl}-${retryCount}`}
            source={{ uri: mediaUrl }}
            style={styles.image}
            contentFit="contain"
            cachePolicy="disk"
            transition={80}
            onLoad={() => setImageLoading(false)}
            onError={() => {
              setImageLoading(false);
              setImageError(true);
            }}
          />
          {showImageSpinner && (
            <View style={styles.loadingOverlay} pointerEvents="none">
              <ActivityIndicator size="small" color={COLORS.amberLight} />
            </View>
          )}
          <View style={styles.zoomBadge}>
            <Ionicons name="expand-outline" size={13} color={COLORS.text} />
            <Text style={styles.zoomBadgeText}>Powiększ</Text>
          </View>
        </View>
      </Pressable>

      {isZoomOpen ? (
        <ZoomableImageModal
          visible={isZoomOpen}
          uri={mediaUrl}
          onClose={() => setIsZoomOpen(false)}
        />
      ) : null}
    </>
  );
});

const styles = StyleSheet.create({
  mediaFrame: {
    borderRadius: 16,
    overflow: "hidden",
    backgroundColor: "#090e1a",
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  videoWrap: {
    width: "100%",
    aspectRatio: 16 / 9,
    backgroundColor: "#090e1a",
    position: "relative",
  },
  video: {
    width: "100%",
    height: "100%",
    backgroundColor: "#090e1a",
  },
  videoTapOverlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  centerPlayCircle: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: "rgba(2, 6, 23, 0.72)",
    borderWidth: 1.5,
    borderColor: "rgba(251, 191, 36, 0.75)",
    alignItems: "center",
    justifyContent: "center",
  },
  centerPlayIcon: {
    marginLeft: 3,
  },
  videoFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: COLORS.surface,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  mediaTypeTag: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  mediaTypeText: {
    color: COLORS.textMuted,
    fontSize: 11,
    fontWeight: "600",
  },
  replayBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: COLORS.elevated,
  },
  replayText: {
    color: COLORS.textSecondary,
    fontSize: 11,
    fontWeight: "600",
  },
  imageBox: {
    width: "100%",
    aspectRatio: 16 / 10,
    backgroundColor: "#000000",
    position: "relative",
  },
  image: {
    width: "100%",
    height: "100%",
  },
  loadingOverlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(2, 6, 23, 0.55)",
    gap: 8,
  },
  loadingText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: "500",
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
  errorBox: {
    borderRadius: 16,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.roseBorder,
    padding: 20,
    alignItems: "center",
    gap: 8,
  },
  errorTitle: {
    color: COLORS.roseText,
    fontSize: 14,
    fontWeight: "700",
  },
  errorSub: {
    color: COLORS.textMuted,
    fontSize: 12,
    textAlign: "center",
  },
  retryBtn: {
    marginTop: 4,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: COLORS.amber,
  },
  retryBtnText: {
    color: COLORS.bg,
    fontSize: 13,
    fontWeight: "700",
  },
  zoomContainer: {
    flex: 1,
    backgroundColor: "#000000",
  },
  zoomHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  zoomHint: {
    color: COLORS.textMuted,
    fontSize: 12,
  },
  zoomCloseBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: COLORS.elevated,
    alignItems: "center",
    justifyContent: "center",
  },
  zoomStage: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  zoomImageWrap: {
    alignItems: "center",
    justifyContent: "center",
  },
  zoomImage: {
    width: "100%",
    height: "100%",
  },
  zoomControls: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    paddingVertical: 16,
  },
  zoomControlBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: COLORS.elevated,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    alignItems: "center",
    justifyContent: "center",
  },
  zoomResetBtn: {
    height: 44,
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    alignItems: "center",
    justifyContent: "center",
  },
  zoomResetText: {
    color: COLORS.textSecondary,
    fontSize: 13,
    fontWeight: "600",
  },
  pressed: {
    opacity: 0.78,
  },
});
