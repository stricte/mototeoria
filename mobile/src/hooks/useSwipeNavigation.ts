import * as Haptics from "expo-haptics";
import { useEffect, useMemo, useRef } from "react";
import {
  Animated,
  Easing,
  type GestureResponderEvent,
  PanResponder,
  type PanResponderGestureState,
  useWindowDimensions,
} from "react-native";

const EDGE_GUARD_PX = 28;
const ACTIVATE_DX = 10;
const HORIZONTAL_RATIO = 1.35;
const COMMIT_DX = 55;
const FLICK_MIN_DX = 28;
const FLICK_VELOCITY = 0.4;

interface UseSwipeNavigationOptions {
  enabled: boolean;
  hasPrev: boolean;
  hasNext: boolean;
  onPrev: () => void;
  onNext: () => void;
}

/**
 * Full-card horizontal swipe navigation (MediaViewer + QuestionCard together):
 * - Swipe left (←)  -> Next question
 * - Swipe right (→) -> Previous question
 *
 * Uses pure native-driver `translateX` WITHOUT parent `opacity` animation, because
 * animating `opacity < 1` over an Android hardware TextureView (VideoView) triggers
 * offscreen `saveLayer` flicker. The card slides fully off-screen before swapping the
 * question so ExoPlayer never visibly blanks out mid-screen.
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
  const startPointRef = useRef<{ x: number; y: number } | null>(null);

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

  useEffect(() => {
    if (!enabled) {
      isAnimatingRef.current = false;
      startPointRef.current = null;
      swipeX.stopAnimation();
      swipeX.setValue(0);
    }
  }, [enabled, swipeX]);

  const panResponder = useMemo(() => {
    const shouldClaimHorizontalSwipe = (
      event: GestureResponderEvent,
      gesture: PanResponderGestureState
    ): boolean => {
      const { enabled: isEnabled, screenWidth: width } = stateRef.current;
      if (!isEnabled || isAnimatingRef.current) return false;

      // Reject multi-touch (e.g. pinch) without falsely blocking single-finger drags
      // if RN's pre-grant `gesture.numberActiveTouches` hasn't synced yet.
      if (event.nativeEvent.touches.length > 1 || gesture.numberActiveTouches > 1) {
        return false;
      }

      const start = startPointRef.current;
      const startX = start ? start.x : event.nativeEvent.pageX;
      if (startX < EDGE_GUARD_PX || startX > width - EDGE_GUARD_PX) {
        return false;
      }

      const dx = start ? event.nativeEvent.pageX - start.x : gesture.dx;
      const dy = start ? event.nativeEvent.pageY - start.y : gesture.dy;
      const absDx = Math.abs(dx);
      const absDy = Math.abs(dy);
      return absDx > ACTIVATE_DX && absDx > absDy * HORIZONTAL_RATIO;
    };

    return PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onStartShouldSetPanResponderCapture: (event) => {
        const { pageX, pageY } = event.nativeEvent;
        startPointRef.current = { x: pageX, y: pageY };
        return false;
      },
      onMoveShouldSetPanResponder: shouldClaimHorizontalSwipe,
      onMoveShouldSetPanResponderCapture: shouldClaimHorizontalSwipe,
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (event, gesture) => {
        const { hasPrev: canPrev, hasNext: canNext, screenWidth: width } = stateRef.current;
        const start = startPointRef.current;
        const dx = start ? event.nativeEvent.pageX - start.x : gesture.dx;
        const canMove = dx < 0 ? canNext : canPrev;
        const maxDrag = Math.max(220, width * 0.85);
        const offset = canMove
          ? Math.max(-maxDrag, Math.min(maxDrag, dx * 0.92))
          : Math.max(-38, Math.min(38, dx * 0.22));
        swipeX.setValue(offset);
      },
      onPanResponderRelease: (event, gesture) => {
        const {
          hasPrev: canPrev,
          hasNext: canNext,
          onPrev: goPrevFn,
          onNext: goNextFn,
          screenWidth: width,
        } = stateRef.current;
        const start = startPointRef.current;
        const dx = start ? event.nativeEvent.pageX - start.x : gesture.dx;
        startPointRef.current = null;

        const shouldGoNext =
          canNext &&
          (dx < -COMMIT_DX || (dx < -FLICK_MIN_DX && gesture.vx < -FLICK_VELOCITY));
        const shouldGoPrev =
          canPrev &&
          (dx > COMMIT_DX || (dx > FLICK_MIN_DX && gesture.vx > FLICK_VELOCITY));

        if (shouldGoNext || shouldGoPrev) {
          isAnimatingRef.current = true;
          Haptics.selectionAsync().catch(() => {});

          const travel = Math.max(320, width);
          const exitTo = shouldGoNext ? -travel : travel;
          const enterFrom = shouldGoNext ? travel : -travel;

          Animated.timing(swipeX, {
            toValue: exitTo,
            duration: 145,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }).start(() => {
            if (shouldGoNext) goNextFn();
            else goPrevFn();

            swipeX.setValue(enterFrom);
            // Let React commit the new question/media off-screen before sliding it in
            requestAnimationFrame(() => {
              Animated.timing(swipeX, {
                toValue: 0,
                duration: 200,
                easing: Easing.out(Easing.cubic),
                useNativeDriver: true,
              }).start(() => {
                isAnimatingRef.current = false;
              });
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
        startPointRef.current = null;
        Animated.spring(swipeX, {
          toValue: 0,
          speed: 24,
          bounciness: 4,
          useNativeDriver: true,
        }).start();
      },
    });
  }, [swipeX]);

  return {
    panHandlers: panResponder.panHandlers,
    animatedStyle: {
      transform: [{ translateX: swipeX }],
    },
  };
}
