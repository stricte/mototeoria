import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import { useVideoPlayer, VideoView } from "expo-video";
import { type ComponentRef, memo, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  type GestureResponderEvent,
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

function formatVideoTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "0:00";
  const whole = Math.floor(seconds);
  const mins = Math.floor(whole / 60);
  const secs = whole % 60;
  return `${mins}:${secs < 10 ? "0" : ""}${secs}`;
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
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [hasEnded, setHasEnded] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  const videoViewRef = useRef<ComponentRef<typeof VideoView>>(null);
  const seekBarWidthRef = useRef(0);

  // Create player once and swap sources via replaceAsync to avoid UI-thread ExoPlayer teardown/recreation lag
  const player = useVideoPlayer(null, (p) => {
    p.loop = false;
    p.timeUpdateEventInterval = 0.2;
  });

  useEffect(() => {
    const statusSub = player.addListener("statusChange", (payload) => {
      setStatus(payload.status);
      if (payload.status === "error") {
        setErrorMsg(payload.error?.message ?? "Nie udało się załadować filmu.");
        setIsPlaying(false);
      } else {
        setErrorMsg(null);
        if (payload.status === "readyToPlay" && player.duration > 0) {
          setDuration(player.duration);
        }
      }
    });

    const sourceSub = player.addListener("sourceLoad", (payload) => {
      if (payload.duration > 0) {
        setDuration(payload.duration);
      }
    });

    const playingSub = player.addListener("playingChange", (payload) => {
      setIsPlaying(payload.isPlaying);
      if (payload.isPlaying) {
        setHasEnded(false);
      }
    });

    const timeSub = player.addListener("timeUpdate", (payload) => {
      setCurrentTime(payload.currentTime);
      if (player.duration > 0) {
        setDuration(player.duration);
      }
    });

    const endSub = player.addListener("playToEnd", () => {
      setIsPlaying(false);
      setHasEnded(true);
      if (player.duration > 0) {
        setCurrentTime(player.duration);
        setDuration(player.duration);
      }
    });

    return () => {
      statusSub.remove();
      sourceSub.remove();
      playingSub.remove();
      timeSub.remove();
      endSub.remove();
    };
  }, [player]);

  useEffect(() => {
    let cancelled = false;
    setStatus("loading");
    setErrorMsg(null);
    setIsPlaying(false);
    setHasEnded(false);
    setCurrentTime(0);
    setDuration(0);

    try {
      player.pause();
    } catch {
      // Ignore pause errors before first source is loaded
    }

    player
      .replaceAsync({ uri, useCaching: true })
      .catch((err: unknown) => {
        if (cancelled) return;
        setStatus("error");
        setErrorMsg(
          err instanceof Error ? err.message : "Nie udało się załadować filmu."
        );
      });

    return () => {
      cancelled = true;
    };
  }, [player, uri, retryCount]);

  const handleTogglePlay = () => {
    if (status === "loading" || status === "error") return;
    try {
      if (isPlaying) {
        player.pause();
      } else if (hasEnded) {
        setHasEnded(false);
        setCurrentTime(0);
        player.replay();
      } else {
        player.play();
      }
    } catch {
      onRetry();
    }
  };

  const handleReplay = () => {
    try {
      setHasEnded(false);
      setCurrentTime(0);
      player.replay();
    } catch {
      onRetry();
    }
  };

  const handleSeek = (event: GestureResponderEvent) => {
    const barWidth = seekBarWidthRef.current;
    if (barWidth <= 0 || duration <= 0) return;
    const ratio = Math.max(0, Math.min(1, event.nativeEvent.locationX / barWidth));
    const targetSec = ratio * duration;
    try {
      player.currentTime = targetSec;
      setCurrentTime(targetSec);
      setHasEnded(false);
    } catch {
      // Ignore seek errors while loading
    }
  };

  const handleEnterFullscreen = () => {
    videoViewRef.current?.enterFullscreen().catch(() => {});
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

  const progressRatio = duration > 0 ? Math.max(0, Math.min(1, currentTime / duration)) : 0;

  return (
    <View style={styles.mediaFrame}>
      <View style={styles.videoWrap}>
        {/* Disable ExoPlayer's native inline overlay (5s timeout hides short exam clips);
            fullscreen mode still gets native Android controls automatically. */}
        <VideoView
          ref={videoViewRef}
          player={player}
          style={styles.video}
          nativeControls={false}
          contentFit="contain"
          surfaceType="textureView"
          fullscreenOptions={{ enable: true }}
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
            hasEnded ? (
              <View style={styles.centerReplayPill}>
                <Ionicons name="refresh" size={18} color={COLORS.amberLight} />
                <Text style={styles.centerReplayText}>Odtwórz ponownie</Text>
              </View>
            ) : (
              <View style={styles.centerPlayCircle}>
                <Ionicons
                  name="play"
                  size={28}
                  color={COLORS.amberLight}
                  style={styles.centerPlayIcon}
                />
              </View>
            )
          ) : null}
        </Pressable>

        {status === "loading" && (
          <View style={styles.loadingOverlay} pointerEvents="none">
            <ActivityIndicator size="large" color={COLORS.amberLight} />
            <Text style={styles.loadingText}>Ładowanie filmu...</Text>
          </View>
        )}
      </View>

      {/* Dedicated control bar below the video frame so road signs and traffic are never obscured */}
      <View style={styles.videoControlsPanel}>
        <View style={styles.seekRow}>
          <Pressable
            onPress={handleSeek}
            onLayout={(e) => {
              seekBarWidthRef.current = e.nativeEvent.layout.width;
            }}
            style={styles.seekTouchArea}
            accessibilityRole="adjustable"
            accessibilityLabel="Pasek postępu wideo"
          >
            <View style={styles.seekTrack}>
              <View style={[styles.seekFill, { width: `${progressRatio * 100}%` }]} />
              <View style={[styles.seekThumb, { left: `${progressRatio * 100}%` }]} />
            </View>
          </Pressable>
          <Text style={styles.timeText}>
            {formatVideoTime(currentTime)} / {formatVideoTime(duration)}
          </Text>
        </View>

        <View style={styles.videoFooter}>
          <View style={styles.videoFooterLeft}>
            <Pressable
              onPress={handleTogglePlay}
              disabled={status === "loading"}
              style={({ pressed }) => [
                styles.playToggleBtn,
                pressed && styles.pressed,
                status === "loading" && styles.disabledBtn,
              ]}
            >
              <Ionicons
                name={isPlaying ? "pause" : "play"}
                size={13}
                color={COLORS.amberLight}
              />
              <Text style={styles.playToggleText}>{isPlaying ? "Pauza" : "Odtwórz"}</Text>
            </Pressable>

            <Pressable
              onPress={handleReplay}
              disabled={status === "loading"}
              style={({ pressed }) => [
                styles.replayBtn,
                pressed && styles.pressed,
                status === "loading" && styles.disabledBtn,
              ]}
            >
              <Ionicons name="play-back-outline" size={13} color={COLORS.textSecondary} />
              <Text style={styles.replayText}>Od początku</Text>
            </Pressable>
          </View>

          <Pressable
            onPress={handleEnterFullscreen}
            style={({ pressed }) => [styles.replayBtn, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel="Pełny ekran"
          >
            <Ionicons name="expand-outline" size={14} color={COLORS.textSecondary} />
          </Pressable>
        </View>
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
  const [isZoomOpen, setIsZoomOpen] = useState(false);

  const mediaUrl = resolveMobileMediaUrl(mediaPath);
  const isVideo = Boolean(mediaPath?.toLowerCase().endsWith(".mp4"));

  useEffect(() => {
    setRetryCount(0);
    setImageError(false);
    setImageLoading(true);
    setIsZoomOpen(false);
  }, [mediaPath, questionId]);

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
            transition={150}
            onLoad={() => setImageLoading(false)}
            onError={() => {
              setImageLoading(false);
              setImageError(true);
            }}
          />
          {imageLoading && (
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
    backgroundColor: "#000000",
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  videoWrap: {
    width: "100%",
    aspectRatio: 16 / 9,
    backgroundColor: "#000000",
    position: "relative",
  },
  video: {
    width: "100%",
    height: "100%",
    backgroundColor: "#000000",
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
  centerReplayPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: "rgba(2, 6, 23, 0.8)",
    borderWidth: 1,
    borderColor: "rgba(251, 191, 36, 0.65)",
  },
  centerReplayText: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: "700",
  },
  videoControlsPanel: {
    backgroundColor: COLORS.surface,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingHorizontal: 12,
    paddingTop: 6,
    paddingBottom: 8,
    gap: 4,
  },
  seekRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  seekTouchArea: {
    flex: 1,
    paddingVertical: 9,
    justifyContent: "center",
  },
  seekTrack: {
    height: 4,
    borderRadius: 2,
    backgroundColor: COLORS.elevated,
    position: "relative",
    justifyContent: "center",
  },
  seekFill: {
    height: "100%",
    borderRadius: 2,
    backgroundColor: COLORS.amber,
  },
  seekThumb: {
    position: "absolute",
    width: 12,
    height: 12,
    borderRadius: 6,
    marginLeft: -6,
    backgroundColor: COLORS.amberLight,
    borderWidth: 1.5,
    borderColor: COLORS.bg,
  },
  timeText: {
    color: COLORS.textMuted,
    fontSize: 11,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
    minWidth: 66,
    textAlign: "right",
  },
  videoFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  videoFooterLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  playToggleBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: COLORS.amberSoft,
    borderWidth: 1,
    borderColor: COLORS.amberBorder,
  },
  playToggleText: {
    color: COLORS.amberLight,
    fontSize: 11,
    fontWeight: "700",
  },
  replayBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: COLORS.elevated,
  },
  replayText: {
    color: COLORS.textSecondary,
    fontSize: 11,
    fontWeight: "600",
  },
  disabledBtn: {
    opacity: 0.45,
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
