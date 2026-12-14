"use client";

import React, { createContext, useContext, useState, useCallback, useMemo } from "react";
import { usePathname } from "next/navigation";
import { useIsMobileViewport } from "@/hooks/useIsMobileViewport";

interface FocusModeContextValue {
  /** Trạng thái Chế độ tập trung (Focus Mode / Partial Fullscreen) */
  isFocusMode: boolean;
  setFocusMode: (value: boolean) => void;
  toggleFocusMode: () => void;
  /** Trạng thái đang mở trình xem tài liệu chi tiết (PDF / Ảnh) để tối ưu padding chống Box-in-box */
  isViewingDocument: boolean;
  setIsViewingDocument: (value: boolean) => void;
  /** Trạng thái thu gọn RightSidebar (Trợ lý AI) theo từng loại màn hình Desktop vs Mobile */
  isRightSidebarCollapsed: boolean;
  setIsRightSidebarCollapsed: (value: boolean) => void;
  hydrateDesktopRightSidebarCollapsed: (value: boolean) => void;
  toggleRightSidebar: () => void;
}

const FocusModeContext = createContext<FocusModeContextValue>({
  isFocusMode: false,
  setFocusMode: () => {},
  toggleFocusMode: () => {},
  isViewingDocument: false,
  setIsViewingDocument: () => {},
  isRightSidebarCollapsed: false,
  setIsRightSidebarCollapsed: () => {},
  hydrateDesktopRightSidebarCollapsed: () => {},
  toggleRightSidebar: () => {},
});

export function FocusModeProvider({ children }: { children: React.ReactNode }) {
  const [isFocusMode, setIsFocusMode] = useState(false);
  const [isViewingDocument, setIsViewingDocumentState] = useState(false);
  const [isDesktopRightCollapsed, setIsDesktopRightCollapsed] = useState(false);
  const [mobileOpenPathname, setMobileOpenPathname] = useState<string | null>(null);
  const isMobileViewport = useIsMobileViewport();
  const pathname = usePathname();
  const currentPathKey = pathname ?? "";

  const isRightSidebarCollapsed = isMobileViewport
    ? mobileOpenPathname !== currentPathKey
    : isDesktopRightCollapsed;

  const setIsRightSidebarCollapsed = useCallback(
    (value: boolean) => {
      if (isMobileViewport) {
        setMobileOpenPathname(value ? null : currentPathKey);
      } else {
        setIsDesktopRightCollapsed(value);
      }
    },
    [isMobileViewport, currentPathKey]
  );

  const hydrateDesktopRightSidebarCollapsed = useCallback((value: boolean) => {
    setIsDesktopRightCollapsed(value);
  }, []);

  const toggleRightSidebar = useCallback(() => {
    if (isMobileViewport) {
      setMobileOpenPathname((prev) =>
        prev === currentPathKey ? null : currentPathKey
      );
    } else {
      setIsDesktopRightCollapsed((prev) => !prev);
    }
  }, [isMobileViewport, currentPathKey]);

  const setFocusMode = useCallback((value: boolean) => {
    setIsFocusMode(value);
  }, []);

  const toggleFocusMode = useCallback(() => {
    setIsFocusMode((prev) => !prev);
  }, []);

  const setIsViewingDocument = useCallback((value: boolean) => {
    setIsViewingDocumentState(value);
    if (!value) {
      setIsFocusMode(false);
    }
  }, []);

  const contextValue = useMemo(
    () => ({
      isFocusMode,
      setFocusMode,
      toggleFocusMode,
      isViewingDocument,
      setIsViewingDocument,
      isRightSidebarCollapsed,
      setIsRightSidebarCollapsed,
      hydrateDesktopRightSidebarCollapsed,
      toggleRightSidebar,
    }),
    [
      isFocusMode,
      setFocusMode,
      toggleFocusMode,
      isViewingDocument,
      setIsViewingDocument,
      isRightSidebarCollapsed,
      setIsRightSidebarCollapsed,
      hydrateDesktopRightSidebarCollapsed,
      toggleRightSidebar,
    ]
  );

  return (
    <FocusModeContext.Provider value={contextValue}>
      {children}
    </FocusModeContext.Provider>
  );
}

export function useFocusMode() {
  return useContext(FocusModeContext);
}
