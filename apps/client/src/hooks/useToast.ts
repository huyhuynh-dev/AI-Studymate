"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type ToastVariant = "success" | "error";
export type ToastPhase = "enter" | "visible" | "exit";

export interface ToastState {
  id: number;
  variant: ToastVariant;
  message: string;
  phase: ToastPhase;
}

const EXIT_DURATION_MS = 160;

/**
 * Quản lý vòng đời một toast đơn: enter → visible → exit.
 * - Tạm dừng đồng hồ khi người dùng hover/focus vào toast (WCAG 2.2.1).
 * - Gộp thông điệp trùng nội dung thay vì chồng nhiều toast.
 * - Dọn sạch mọi timer khi unmount.
 */
export function useToast({ duration = 4500 }: { duration?: number } = {}) {
  const [toast, setToast] = useState<ToastState | null>(null);
  const remainingRef = useRef(duration);
  const startedAtRef = useRef(0);
  const hideTimerRef = useRef<number | null>(null);
  const unmountTimerRef = useRef<number | null>(null);
  const nextIdRef = useRef(0);
  const isPausedRef = useRef(false);

  const clearHideTimer = useCallback(() => {
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  const dismiss = useCallback(() => {
    clearHideTimer();
    startedAtRef.current = 0;
    remainingRef.current = duration;
    isPausedRef.current = false;

    setToast((current) =>
      current && current.phase !== "exit" ? { ...current, phase: "exit" } : current,
    );

    if (unmountTimerRef.current !== null) {
      window.clearTimeout(unmountTimerRef.current);
    }
    unmountTimerRef.current = window.setTimeout(() => {
      unmountTimerRef.current = null;
      setToast(null);
    }, EXIT_DURATION_MS);
  }, [clearHideTimer, duration]);

  const scheduleHide = useCallback(
    (ms: number) => {
      clearHideTimer();
      startedAtRef.current = Date.now();
      remainingRef.current = ms;
      hideTimerRef.current = window.setTimeout(() => {
        hideTimerRef.current = null;
        dismiss();
      }, ms);
    },
    [clearHideTimer, dismiss],
  );

  const show = useCallback(
    (variant: ToastVariant, message: string) => {
      if (unmountTimerRef.current !== null) {
        window.clearTimeout(unmountTimerRef.current);
        unmountTimerRef.current = null;
      }

      setToast((current) => {
        if (current && current.variant === variant && current.message === message) {
          return current.phase === "exit" ? { ...current, phase: "enter" } : current;
        }
        nextIdRef.current += 1;
        return { id: nextIdRef.current, variant, message, phase: "enter" };
      });

      isPausedRef.current = false;
      scheduleHide(duration);
    },
    [duration, scheduleHide],
  );

  const pause = useCallback(() => {
    if (isPausedRef.current) return;
    isPausedRef.current = true;
    const elapsed = startedAtRef.current ? Date.now() - startedAtRef.current : 0;
    remainingRef.current = Math.max(remainingRef.current - elapsed, 0);
    clearHideTimer();
  }, [clearHideTimer]);

  const resume = useCallback(() => {
    if (!isPausedRef.current) return;
    isPausedRef.current = false;
    scheduleHide(Math.max(remainingRef.current, 1500));
  }, [scheduleHide]);

  /* Chuyển enter → visible ở frame kế tiếp để transition thực sự chạy. */
  useEffect(() => {
    if (!toast || toast.phase !== "enter") return;
    const frame = window.requestAnimationFrame(() => {
      setToast((current) =>
        current && current.phase === "enter" ? { ...current, phase: "visible" } : current,
      );
    });
    return () => window.cancelAnimationFrame(frame);
  }, [toast]);

  useEffect(
    () => () => {
      if (hideTimerRef.current !== null) window.clearTimeout(hideTimerRef.current);
      if (unmountTimerRef.current !== null) window.clearTimeout(unmountTimerRef.current);
    },
    [],
  );

  return { toast, show, dismiss, pause, resume };
}
