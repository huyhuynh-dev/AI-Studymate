"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

export type SidebarPopoverId =
  | "jobs"
  | "history"
  | "overflow"
  | "attach"
  | "mention"
  | "sources"
  | "sources-drawer"
  | "model"
  | "citation"
  | "citation-sheet";

interface SidebarPopoverContextValue {
  activePopover: SidebarPopoverId | null;
  activeCitationKey: string | null;
  openPopover: (id: SidebarPopoverId, citationKey?: string | null) => void;
  closePopover: (id?: SidebarPopoverId) => void;
  togglePopover: (id: SidebarPopoverId) => void;
  sidebarRef: React.RefObject<HTMLElement | null>;
  headerRef: React.RefObject<HTMLElement | null>;
  getContainerRect: () => DOMRect | null;
  getHeaderBottom: () => number;
}

const SidebarPopoverContext = createContext<SidebarPopoverContextValue | null>(
  null,
);

function useLocalPopoverState() {
  const [activePopover, setActivePopover] = useState<SidebarPopoverId | null>(
    null,
  );
  const [activeCitationKey, setActiveCitationKey] = useState<string | null>(
    null,
  );
  const activePopoverRef = useRef<SidebarPopoverId | null>(null);
  activePopoverRef.current = activePopover;

  const openPopover = useCallback(
    (id: SidebarPopoverId, citationKey: string | null = null) => {
      setActivePopover(id);
      setActiveCitationKey(citationKey);
    },
    [],
  );

  const closePopover = useCallback((id?: SidebarPopoverId) => {
    if (!id || activePopoverRef.current === id) {
      setActivePopover(null);
      setActiveCitationKey(null);
    }
  }, []);

  const togglePopover = useCallback((id: SidebarPopoverId) => {
    const next = activePopoverRef.current === id ? null : id;
    setActivePopover(next);
    setActiveCitationKey(null);
  }, []);

  return {
    activePopover,
    activeCitationKey,
    openPopover,
    closePopover,
    togglePopover,
  };
}

export function SidebarPopoverProvider({
  sidebarRef,
  headerRef,
  children,
}: {
  sidebarRef: React.RefObject<HTMLElement | null>;
  headerRef: React.RefObject<HTMLElement | null>;
  children: React.ReactNode;
}) {
  const {
    activePopover,
    activeCitationKey,
    openPopover,
    closePopover,
    togglePopover,
  } = useLocalPopoverState();

  // Nhấn Escape luôn ưu tiên đóng popover đang mở trước khi kích hoạt phím tắt khác
  useEffect(() => {
    if (!activePopover) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        closePopover();
      }
    };
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [activePopover, closePopover]);

  const getContainerRect = useCallback(() => {
    return sidebarRef.current?.getBoundingClientRect() ?? null;
  }, [sidebarRef]);

  const getHeaderBottom = useCallback(() => {
    const headerRect = headerRef.current?.getBoundingClientRect();
    if (headerRect) return headerRect.bottom;
    const containerRect = sidebarRef.current?.getBoundingClientRect();
    return (containerRect?.top ?? 0) + 52;
  }, [headerRef, sidebarRef]);

  const value = useMemo<SidebarPopoverContextValue>(
    () => ({
      activePopover,
      activeCitationKey,
      openPopover,
      closePopover,
      togglePopover,
      sidebarRef,
      headerRef,
      getContainerRect,
      getHeaderBottom,
    }),
    [
      activePopover,
      activeCitationKey,
      openPopover,
      closePopover,
      togglePopover,
      sidebarRef,
      headerRef,
      getContainerRect,
      getHeaderBottom,
    ],
  );

  return (
    <SidebarPopoverContext.Provider value={value}>
      {children}
    </SidebarPopoverContext.Provider>
  );
}

/**
 * Truy cập điều phối viên popover trong RightSidebar; trả về fallback an toàn
 * nếu component được render độc lập trong test hoặc preview ngoài RightSidebar.
 */
export function useSidebarPopoverCoordinator(): SidebarPopoverContextValue {
  const ctx = useContext(SidebarPopoverContext);
  const fallbackSidebarRef = useRef<HTMLElement | null>(null);
  const fallbackHeaderRef = useRef<HTMLElement | null>(null);
  const local = useLocalPopoverState();

  const fallbackGetRect = useCallback(() => null, []);
  const fallbackGetHeaderBottom = useCallback(() => 52, []);

  return useMemo(
    () =>
      ctx ?? {
        ...local,
        sidebarRef: fallbackSidebarRef,
        headerRef: fallbackHeaderRef,
        getContainerRect: fallbackGetRect,
        getHeaderBottom: fallbackGetHeaderBottom,
      },
    [ctx, local, fallbackGetRect, fallbackGetHeaderBottom],
  );
}
