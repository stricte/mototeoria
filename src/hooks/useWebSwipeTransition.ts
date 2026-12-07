import { type TouchEvent, useCallback, useEffect, useLayoutEffect, useRef } from "react";

const EDGE_GUARD_PX = 28;
const ACTIVATE_DX = 10;
const HORIZONTAL_RATIO = 1.35;
const COMMIT_DX = 55;
const FLICK_MIN_DX = 30;
const FLICK_MAX_MS = 280;
const EASING = "cubic-bezier(0.22, 1, 0.36, 1)";

export type TransitionDirection = "next" | "prev";

interface UseWebSwipeTransitionOptions {
  enabled: boolean;
  activeKey: string | null;
  hasPrev: boolean;
  hasNext: boolean;
  onPrev: () => void;
  onNext: () => void;
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Interactive horizontal touch swipe + directional card transition for Web:
 * - Tracks finger smoothly at 60/120 fps via direct DOM transform (zero React re-renders)
 * - Slides the old card off-screen and glides the new card in from the opposite edge on swipe
 * - Also animates a crisp directional slide-in when navigating via Prev/Next buttons or arrow keys
 * - Clears `transform` after settling so `position: fixed` modals (e.g. image zoom) are never trapped
 */
export function useWebSwipeTransition({
  enabled,
  activeKey,
  hasPrev,
  hasNext,
  onPrev,
  onNext,
}: UseWebSwipeTransitionOptions) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const touchRef = useRef<{
    x: number;
    y: number;
    time: number;
    axis: "pending" | "horizontal" | "vertical";
  } | null>(null);
  const pendingEnterRef = useRef<{ dir: TransitionDirection; fullTravel: boolean } | null>(null);
  const isAnimatingOutRef = useRef(false);
  const exitTimerRef = useRef<number | null>(null);
  const cleanupTimerRef = useRef<number | null>(null);

  const clearTimers = useCallback(() => {
    if (exitTimerRef.current !== null) {
      window.clearTimeout(exitTimerRef.current);
      exitTimerRef.current = null;
    }
    if (cleanupTimerRef.current !== null) {
      window.clearTimeout(cleanupTimerRef.current);
      cleanupTimerRef.current = null;
    }
  }, []);

  const clearInlineStyles = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    el.style.transition = "";
    el.style.transform = "";
    el.style.opacity = "";
    el.style.willChange = "";
  }, []);

  useEffect(() => {
    if (!enabled) {
      clearTimers();
      touchRef.current = null;
      pendingEnterRef.current = null;
      isAnimatingOutRef.current = false;
      clearInlineStyles(stageRef.current);
    }
  }, [clearInlineStyles, clearTimers, enabled]);

  useEffect(() => {
    return () => {
      clearTimers();
    };
  }, [clearTimers]);

  /**
   * Call right before navigating via Prev/Next buttons or keyboard arrows
   * so the incoming card glides in directionally.
   */
  const markButtonTransition = useCallback((dir: TransitionDirection) => {
    pendingEnterRef.current = { dir, fullTravel: false };
  }, []);

  // Animate the newly rendered question card entering from the direction of travel
  useLayoutEffect(() => {
    const pending = pendingEnterRef.current;
    pendingEnterRef.current = null;
    const el = stageRef.current;
    if (!pending || !el || !activeKey || prefersReducedMotion()) {
      clearInlineStyles(el);
      isAnimatingOutRef.current = false;
      return;
    }

    clearTimers();
    const width = Math.max(320, el.offsetWidth || window.innerWidth || 360);
    const startOffset = pending.fullTravel
      ? pending.dir === "next"
        ? width * 0.9
        : -width * 0.9
      : pending.dir === "next"
        ? 44
        : -44;

    el.style.willChange = "transform, opacity";
    el.style.transition = "none";
    el.style.transform = `translate3d(${startOffset}px, 0, 0)`;
    el.style.opacity = pending.fullTravel ? "1" : "0.55";

    // Force style flush before starting the enter transition
    void el.offsetWidth;

    const duration = pending.fullTravel ? 210 : 190;
    el.style.transition = `transform ${duration}ms ${EASING}, opacity ${duration}ms ease-out`;
    el.style.transform = "translate3d(0, 0, 0)";
    el.style.opacity = "1";

    cleanupTimerRef.current = window.setTimeout(() => {
      clearInlineStyles(stageRef.current);
      isAnimatingOutRef.current = false;
    }, duration + 30);
  }, [activeKey, clearInlineStyles, clearTimers]);

  const snapBack = useCallback(() => {
    const el = stageRef.current;
    if (!el) return;
    clearTimers();
    el.style.transition = `transform 200ms ${EASING}`;
    el.style.transform = "translate3d(0, 0, 0)";
    cleanupTimerRef.current = window.setTimeout(() => {
      clearInlineStyles(stageRef.current);
    }, 220);
  }, [clearInlineStyles, clearTimers]);

  const onTouchStart = useCallback(
    (e: TouchEvent<HTMLElement>) => {
      if (!enabled || isAnimatingOutRef.current || e.touches.length !== 1) {
        touchRef.current = null;
        return;
      }
      const touch = e.touches[0];
      const target = e.target as HTMLElement | null;
      if (target?.closest("input, textarea, select")) {
        touchRef.current = null;
        return;
      }
      const videoEl = target?.closest("video");
      if (videoEl) {
        const rect = videoEl.getBoundingClientRect();
        // Reserve bottom native video controls / timeline scrubber, allow swiping on video frame
        if (rect.height > 0 && touch.clientY >= rect.bottom - 48) {
          touchRef.current = null;
          return;
        }
      }
      if (touch.clientX < EDGE_GUARD_PX || touch.clientX > window.innerWidth - EDGE_GUARD_PX) {
        touchRef.current = null;
        return;
      }
      touchRef.current = {
        x: touch.clientX,
        y: touch.clientY,
        time: Date.now(),
        axis: "pending",
      };
    },
    [enabled]
  );

  const onTouchMove = useCallback(
    (e: TouchEvent<HTMLElement>) => {
      const state = touchRef.current;
      if (!state || e.touches.length !== 1 || state.axis === "vertical") return;

      const touch = e.touches[0];
      const dx = touch.clientX - state.x;
      const dy = touch.clientY - state.y;
      const absDx = Math.abs(dx);
      const absDy = Math.abs(dy);

      if (state.axis === "pending") {
        if (absDx < ACTIVATE_DX && absDy < ACTIVATE_DX) return;
        if (absDx > absDy * HORIZONTAL_RATIO) {
          state.axis = "horizontal";
        } else {
          state.axis = "vertical";
          return;
        }
      }

      if (prefersReducedMotion()) return;
      const el = stageRef.current;
      if (!el) return;

      const canMove = dx < 0 ? hasNext : hasPrev;
      const maxDrag = Math.max(220, (el.offsetWidth || window.innerWidth || 360) * 0.85);
      const offset = canMove
        ? Math.max(-maxDrag, Math.min(maxDrag, dx * 0.9))
        : Math.max(-36, Math.min(36, dx * 0.22));

      clearTimers();
      el.style.willChange = "transform";
      el.style.transition = "none";
      el.style.transform = `translate3d(${offset}px, 0, 0)`;
    },
    [clearTimers, hasNext, hasPrev]
  );

  const onTouchEnd = useCallback(
    (e: TouchEvent<HTMLElement>) => {
      const state = touchRef.current;
      touchRef.current = null;
      if (!state || e.changedTouches.length !== 1) return;

      const touch = e.changedTouches[0];
      const dx = touch.clientX - state.x;
      const dy = touch.clientY - state.y;
      const dt = Date.now() - state.time;
      const absDx = Math.abs(dx);
      const absDy = Math.abs(dy);

      const isHorizontal =
        state.axis === "horizontal" || (state.axis === "pending" && absDx > absDy * 1.5);

      if (!isHorizontal) {
        if (stageRef.current?.style.transform) snapBack();
        return;
      }

      const committed = absDx > COMMIT_DX || (absDx > FLICK_MIN_DX && dt < FLICK_MAX_MS);
      const goNext = committed && dx < 0 && hasNext;
      const goPrev = committed && dx > 0 && hasPrev;

      if (!goNext && !goPrev) {
        snapBack();
        return;
      }

      const dir: TransitionDirection = goNext ? "next" : "prev";
      const navigate = goNext ? onNext : onPrev;

      const el = stageRef.current;
      if (!el || prefersReducedMotion()) {
        clearInlineStyles(el);
        navigate();
        return;
      }

      isAnimatingOutRef.current = true;
      clearTimers();
      const travel = Math.max(320, el.offsetWidth || window.innerWidth || 360);
      const exitTo = goNext ? -travel : travel;

      el.style.willChange = "transform";
      el.style.transition = `transform 135ms ${EASING}`;
      el.style.transform = `translate3d(${exitTo}px, 0, 0)`;

      exitTimerRef.current = window.setTimeout(() => {
        pendingEnterRef.current = { dir, fullTravel: true };
        navigate();
      }, 135);
    },
    [clearInlineStyles, clearTimers, hasNext, hasPrev, onNext, onPrev, snapBack]
  );

  const onTouchCancel = useCallback(() => {
    touchRef.current = null;
    if (stageRef.current?.style.transform) {
      snapBack();
    }
  }, [snapBack]);

  return {
    stageRef,
    markButtonTransition,
    touchHandlers: {
      onTouchStart,
      onTouchMove,
      onTouchEnd,
      onTouchCancel,
    },
  };
}
