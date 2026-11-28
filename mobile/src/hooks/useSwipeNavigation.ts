import * as Haptics from "expo-haptics";
import { useMemo, useRef } from "react";
import { Animated, PanResponder, useWindowDimensions } from "react-native";

const EDGE_GUARD_PX = 28;
const ACTIVATE_DX = 18;
const HORIZONTAL_RATIO = 1.6;
const COMMIT_DX = 60;
const FLICK_MIN_DX = 30;
const FLICK_VELOCITY = 0.45;

interface UseSwipeNavigationOptions {
  enabled: boolean;
  hasPrev: boolean;
  hasNext: boolean;
  onPrev: () => void;
  onNext: () => void;
}

/**
 * Native-driver horizontal swipe navigation for question cards:
 * - Swipe left (←)  -> Next question
 * - Swipe right (→) -> Previous question
 *
 * Preserves vertical ScrollView scrolling, tap targets, and Android's edge Back gesture.
 */
export function useSwipeNavigation({
  enabled,
  hasPrev,
  hasNext,
  onPrev,
  onNext,
}: UseSwipeNavigationOptions) {
  const { width: screenWidth } = useWindowDimensions();
  const swipeX = useRef(new Animated.Value(0)).current;
  const isAnimatingRef = useRef(false);

  const stateRef = useRef({
    enabled,
    hasPrev,
    hasNext,
    onPrev,
    onNext,
    screenWidth,
  });
  stateRef.current = {
    enabled,
    hasPrev,
    hasNext,
    onPrev,
    onNext,
    screenWidth,
  };

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponderCapture: (_, gesture) => {
          const { enabled: isEnabled, screenWidth: width } = stateRef.current;
          if (!isEnabled || isAnimatingRef.current) return false;
          if (gesture.numberActiveTouches !== 1) return false;
          if (gesture.x0 < EDGE_GUARD_PX || gesture.x0 > width - EDGE_GUARD_PX) {
            return false;
          }
          const absDx = Math.abs(gesture.dx);
          const absDy = Math.abs(gesture.dy);
          return absDx > ACTIVATE_DX && absDx > absDy * HORIZONTAL_RATIO;
        },
        onPanResponderTerminationRequest: () => false,
        onPanResponderMove: (_, gesture) => {
          const { hasPrev: canPrev, hasNext: canNext } = stateRef.current;
          const canMove = gesture.dx < 0 ? canNext : canPrev;
          const offset = canMove
            ? Math.max(-160, Math.min(160, gesture.dx * 0.85))
            : Math.max(-36, Math.min(36, gesture.dx * 0.22));
          swipeX.setValue(offset);
        },
        onPanResponderRelease: (_, gesture) => {
          const {
            hasPrev: canPrev,
            hasNext: canNext,
            onPrev: goPrevFn,
            onNext: goNextFn,
          } = stateRef.current;

          const shouldGoNext =
            canNext &&
            (gesture.dx < -COMMIT_DX ||
              (gesture.dx < -FLICK_MIN_DX && gesture.vx < -FLICK_VELOCITY));
          const shouldGoPrev =
            canPrev &&
            (gesture.dx > COMMIT_DX ||
              (gesture.dx > FLICK_MIN_DX && gesture.vx > FLICK_VELOCITY));

          if (shouldGoNext || shouldGoPrev) {
            isAnimatingRef.current = true;
            Haptics.selectionAsync().catch(() => {});

            const exitTo = shouldGoNext ? -110 : 110;
            const enterFrom = shouldGoNext ? 48 : -48;

            Animated.timing(swipeX, {
              toValue: exitTo,
              duration: 100,
              useNativeDriver: true,
            }).start(() => {
              if (shouldGoNext) goNextFn();
              else goPrevFn();

              swipeX.setValue(enterFrom);
              Animated.spring(swipeX, {
                toValue: 0,
                speed: 26,
                bounciness: 0,
                useNativeDriver: true,
              }).start(() => {
                isAnimatingRef.current = false;
              });
            });
            return;
          }

          Animated.spring(swipeX, {
            toValue: 0,
            speed: 24,
            bounciness: 4,
            useNativeDriver: true,
          }).start();
        },
        onPanResponderTerminate: () => {
          Animated.spring(swipeX, {
            toValue: 0,
            speed: 24,
            bounciness: 4,
            useNativeDriver: true,
          }).start();
        },
      }),
    [swipeX]
  );

  const swipeOpacity = useMemo(
    () =>
      swipeX.interpolate({
        inputRange: [-140, 0, 140],
        outputRange: [0.55, 1, 0.55],
        extrapolate: "clamp",
      }),
    [swipeX]
  );

  return {
    panHandlers: panResponder.panHandlers,
    animatedStyle: {
      transform: [{ translateX: swipeX }],
      opacity: swipeOpacity,
    },
  };
}
