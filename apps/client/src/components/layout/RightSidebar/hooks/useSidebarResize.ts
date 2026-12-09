"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { ActiveCitationTarget } from "@/contexts/CitationNavigationContext";

const DEFAULT_SIDEBAR_WIDTH = 384;
const MIN_SIDEBAR_WIDTH = 320;
const MAX_WIDTH_RATIO = 0.6;

function subscribeViewportWidth(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("resize", callback);
  return () => window.removeEventListener("resize", callback);
}

function getIsMobileViewport(): boolean {
  if (typeof window === "undefined") return false;
  return window.innerWidth < 768;
}

function getMaxSidebarWidth(): number {
  if (typeof window === "undefined") return 720;
  return Math.max(MIN_SIDEBAR_WIDTH, Math.floor(window.innerWidth * MAX_WIDTH_RATIO));
}

export interface UseSidebarResizeOptions {
  sidePanelTarget: ActiveCitationTarget | null;
}

export function useSidebarResize({ sidePanelTarget }: UseSidebarResizeOptions) {
  const [sidebarWidth, setSidebarWidth] = useState<number>(DEFAULT_SIDEBAR_WIDTH);
  const sidebarWidthRef = useRef<number>(DEFAULT_SIDEBAR_WIDTH);
  sidebarWidthRef.current = sidebarWidth;

  const prePdfWidthRef = useRef<number | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const separatorRef = useRef<HTMLDivElement | null>(null);
  const [isDragging, setIsDragging] = useState<boolean>(false);

  const isMobileViewport = useSyncExternalStore(
    subscribeViewportWidth,
    getIsMobileViewport,
    () => false,
  );

  const maxSidebarWidth = useSyncExternalStore(
    subscribeViewportWidth,
    getMaxSidebarWidth,
    () => 720,
  );

  // Tự động nới rộng cột phải (~480–540px) trên Desktop khi mở xem nguồn PDF/DOCX và trả về độ rộng cũ khi đóng
  useEffect(() => {
    if (isMobileViewport) return;
    if (sidePanelTarget) {
      if (prePdfWidthRef.current === null) {
        prePdfWidthRef.current = sidebarWidthRef.current;
      }
      const targetWidth =
        typeof window !== "undefined"
          ? Math.min(Math.max(480, Math.floor(window.innerWidth * 0.44)), 540)
          : 500;
      if (sidebarWidthRef.current < targetWidth) {
        setSidebarWidth(targetWidth);
      }
    } else if (prePdfWidthRef.current !== null) {
      setSidebarWidth(prePdfWidthRef.current);
      prePdfWidthRef.current = null;
    }
  }, [sidePanelTarget, isMobileViewport]);

  // Đảm bảo chiều rộng không vượt quá 60% khi resize cửa sổ
  useEffect(() => {
    const handleResize = () => {
      const maxWidth = getMaxSidebarWidth();
      setSidebarWidth((prev) => Math.min(prev, maxWidth));
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  const handleSeparatorPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      e.preventDefault();
      activePointerIdRef.current = e.pointerId;
      separatorRef.current = e.currentTarget;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Bỏ qua nếu trình duyệt không hỗ trợ capture cho phần tử này
      }
      setIsDragging(true);
    },
    [],
  );

  useEffect(() => {
    if (!isDragging) return;

    const handlePointerMove = (e: PointerEvent) => {
      if (
        activePointerIdRef.current !== null &&
        e.pointerId !== activePointerIdRef.current
      ) {
        return;
      }
      const maxWidth = getMaxSidebarWidth();
      const newWidth = Math.min(
        maxWidth,
        Math.max(MIN_SIDEBAR_WIDTH, window.innerWidth - e.clientX),
      );
      setSidebarWidth(newWidth);
    };

    const finishDrag = (e: PointerEvent) => {
      if (
        activePointerIdRef.current !== null &&
        e.pointerId !== activePointerIdRef.current
      ) {
        return;
      }
      if (separatorRef.current && activePointerIdRef.current !== null) {
        try {
          if (separatorRef.current.hasPointerCapture(activePointerIdRef.current)) {
            separatorRef.current.releasePointerCapture(activePointerIdRef.current);
          }
        } catch {
          // ignore
        }
        // Xóa trạng thái focus sau khi thả chuột để tránh đường viền tím bị kẹt sáng
        separatorRef.current.blur();
      }
      activePointerIdRef.current = null;
      setIsDragging(false);
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", finishDrag);
    window.addEventListener("pointercancel", finishDrag);
    document.body.style.userSelect = "none";
    document.body.style.cursor = "col-resize";

    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", finishDrag);
      window.removeEventListener("pointercancel", finishDrag);
      document.body.style.userSelect = "";
      document.body.style.cursor = "";
    };
  }, [isDragging]);

  const handleSeparatorKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      const step = e.shiftKey ? 48 : 24;
      const maxWidth = getMaxSidebarWidth();
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        setSidebarWidth((prev) => Math.min(maxWidth, prev + step));
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        setSidebarWidth((prev) => Math.max(MIN_SIDEBAR_WIDTH, prev - step));
      }
    },
    [],
  );

  return {
    sidebarWidth,
    minSidebarWidth: MIN_SIDEBAR_WIDTH,
    maxSidebarWidth,
    isDragging,
    isMobileViewport,
    handleSeparatorPointerDown,
    handleSeparatorKeyDown,
  };
}
