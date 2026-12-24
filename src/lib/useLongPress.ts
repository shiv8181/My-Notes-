import { useRef } from 'react';

interface UseLongPressOptions {
  onLongPress: () => void;
  delayMs?: number;
  moveThresholdPx?: number;
}

/**
 * Returns touch + context-menu handlers that trigger `onLongPress` on a
 * sustained press (450ms) or right-click, while cancelling if the user scrolls
 * and suppressing the trailing click fired after a long press finishes.
 */
export function useLongPress({
  onLongPress,
  delayMs = 450,
  moveThresholdPx = 10,
}: UseLongPressOptions) {
  const timerRef = useRef<number | null>(null);
  const startPosRef = useRef<{ x: number; y: number } | null>(null);
  const triggeredRef = useRef(false);

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    startPosRef.current = null;
  };

  return {
    onTouchStart: (e: React.TouchEvent) => {
      triggeredRef.current = false;
      const touch = e.touches[0];
      if (!touch) return;
      startPosRef.current = { x: touch.clientX, y: touch.clientY };
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        triggeredRef.current = true;
        try {
          navigator.vibrate?.(12);
        } catch {
          // ignore if vibrate is unavailable
        }
        onLongPress();
      }, delayMs);
    },
    onTouchMove: (e: React.TouchEvent) => {
      const start = startPosRef.current;
      const touch = e.touches[0];
      if (!start || !touch) return;
      const dx = Math.abs(touch.clientX - start.x);
      const dy = Math.abs(touch.clientY - start.y);
      if (dx > moveThresholdPx || dy > moveThresholdPx) {
        clearTimer();
      }
    },
    onTouchEnd: () => {
      clearTimer();
    },
    onTouchCancel: () => {
      clearTimer();
    },
    onContextMenu: (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      clearTimer();
      onLongPress();
    },
    onClickCapture: (e: React.MouseEvent) => {
      if (triggeredRef.current) {
        triggeredRef.current = false;
        e.preventDefault();
        e.stopPropagation();
      }
    },
  };
}
