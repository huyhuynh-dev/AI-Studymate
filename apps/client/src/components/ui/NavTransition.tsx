"use client";

import React, { startTransition, addTransitionType, ViewTransition } from "react";

export type NavTransitionDirection = "forward" | "back";

/**
 * Kích hoạt React View Transition theo hướng điều hướng phân cấp (`nav-forward` / `nav-back`).
 * Dùng cho luồng list → detail hoặc detail → list bên trong các tab.
 */
export function navigateWithViewTransition(
  direction: NavTransitionDirection,
  update: () => void,
): void {
  startTransition(() => {
    if (typeof addTransitionType === "function") {
      addTransitionType(direction === "forward" ? "nav-forward" : "nav-back");
    }
    update();
  });
}

/**
 * Kích hoạt React View Transition mờ nhẹ cho chuyển đổi ngang hàng (tab-to-tab).
 */
export function fadeWithViewTransition(update: () => void): void {
  startTransition(() => {
    update();
  });
}

const DIRECTIONAL_ENTER = {
  "nav-forward": "vt-slide-from-right",
  "nav-back": "vt-slide-from-left",
  default: "none",
} as const;

const DIRECTIONAL_EXIT = {
  "nav-forward": "vt-slide-to-left",
  "nav-back": "vt-slide-to-right",
  default: "none",
} as const;

/**
 * Boundary `<ViewTransition>` dùng chung cho các bước tiến/lùi phân cấp (`list ↔ detail`).
 * Đặt ngay trước node DOM con đầu tiên để React kích hoạt enter/exit chuẩn xác.
 */
export function DirectionalViewTransition({
  children,
}: {
  children: React.ReactNode;
}) {
  if (typeof ViewTransition !== "function") {
    return <>{children}</>;
  }
  return (
    <ViewTransition
      enter={DIRECTIONAL_ENTER}
      exit={DIRECTIONAL_EXIT}
      default="none"
    >
      {children}
    </ViewTransition>
  );
}

/**
 * Boundary `<ViewTransition>` dùng cho chuyển tab ngang hàng hoặc Suspense reveal.
 */
export function FadeViewTransition({
  children,
}: {
  children: React.ReactNode;
}) {
  if (typeof ViewTransition !== "function") {
    return <>{children}</>;
  }
  return (
    <ViewTransition enter="vt-fade-in" exit="vt-fade-out" default="none">
      {children}
    </ViewTransition>
  );
}
