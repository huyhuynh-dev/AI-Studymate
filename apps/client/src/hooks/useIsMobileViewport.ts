"use client";

import { useSyncExternalStore } from "react";

export const MOBILE_VIEWPORT_MAX_WIDTH = 768;

function subscribeViewportWidth(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("resize", callback);
  return () => window.removeEventListener("resize", callback);
}

export function getIsMobileViewportSnapshot(): boolean {
  if (typeof window === "undefined") return false;
  return window.innerWidth < MOBILE_VIEWPORT_MAX_WIDTH;
}

/**
 * Theo dõi đồng bộ chiều rộng khung nhìn nhỏ hơn breakpoint `md` (768px),
 * dùng `useSyncExternalStore` để tránh lỗi hydration và stale state khi resize.
 */
export function useIsMobileViewport(): boolean {
  return useSyncExternalStore(
    subscribeViewportWidth,
    getIsMobileViewportSnapshot,
    () => false,
  );
}
