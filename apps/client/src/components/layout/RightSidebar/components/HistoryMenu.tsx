"use client";

import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";
import { History, MessageSquare, Search, X } from "lucide-react";
import { useSidebarPopoverCoordinator } from "../hooks/useSidebarPopoverCoordinator";
import type { ChatSessionItem } from "../types";
import { HistorySessionRow } from "./HistorySessionRow";
import { IconButton } from "./IconButton";

/** Chỉ hiện ô tìm kiếm khi có nhiều hơn số đoạn chat này */
const SEARCH_THRESHOLD = 5;

interface HistoryMenuProps {
  sessions: ChatSessionItem[];
  isLoading: boolean;
  activeChatId: string | null;
  onSelect: (id: string) => void;
  onRename: (id: string, newTitle: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  /** Ẩn nút kích hoạt trên header khi độ rộng hẹp (<440px); vẫn giữ dropdown hoạt động từ menu ••• */
  hideTriggerOnNarrow?: boolean;
  /** Ẩn hoàn toàn nút kích hoạt trên header (dùng ở Fullscreen đã có cột lịch sử trái) */
  hideTrigger?: boolean;
  /** Dùng kích thước nhỏ gọn hơn khi đặt trong Header thu gọn */
  compact?: boolean;
}

interface HistoryMenuPosition {
  top: number;
  left: number;
  width: number;
  maxHeight: number;
}

const emptySubscribe = () => () => {};

export function HistoryMenu({
  sessions,
  isLoading,
  activeChatId,
  onSelect,
  onRename,
  onDelete,
  hideTriggerOnNarrow = false,
  hideTrigger = false,
  compact = false,
}: HistoryMenuProps) {
  const {
    activePopover,
    openPopover,
    closePopover,
    getContainerRect,
    getHeaderBottom,
  } = useSidebarPopoverCoordinator();
  const isOpen = activePopover === "history";
  const isClient = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
  const [query, setQuery] = useState("");
  const [menuPos, setMenuPos] = useState<HistoryMenuPosition | null>(null);
  const triggerWrapRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const close = useCallback(() => {
    closePopover("history");
    setQuery("");
  }, [closePopover]);

  const updateMenuPosition = useCallback(() => {
    if (typeof window === "undefined") return;
    const containerRect = getContainerRect();
    const headerBottom = getHeaderBottom();
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    const containerLeft = containerRect
      ? containerRect.left
      : Math.max(0, vw - 384);
    const containerWidth = containerRect
      ? containerRect.width
      : Math.min(384, vw);

    const horizontalPad = 12;
    const left = Math.max(8, Math.round(containerLeft + horizontalPad));
    const width = Math.max(
      240,
      Math.min(vw - left - 8, Math.round(containerWidth - horizontalPad * 2)),
    );
    const top = Math.max(8, Math.round(headerBottom + 6));
    const maxHeight = Math.max(180, Math.min(360, vh - top - 16));

    setMenuPos({ top, left, width, maxHeight });
  }, [getContainerRect, getHeaderBottom]);

  useLayoutEffect(() => {
    if (!isOpen) return;
    updateMenuPosition();
  }, [isOpen, updateMenuPosition]);

  useEffect(() => {
    if (!isOpen) return;

    const raf = window.requestAnimationFrame(() => {
      updateMenuPosition();
    });

    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;
      if (
        popoverRef.current?.contains(target) ||
        triggerWrapRef.current?.contains(target) ||
        target.closest('[data-menu-trigger="true"]')
      ) {
        return;
      }
      close();
    };

    const handleViewportChange = () => updateMenuPosition();
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("touchstart", handlePointerDown);
    window.addEventListener("resize", handleViewportChange);

    return () => {
      window.cancelAnimationFrame(raf);
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("touchstart", handlePointerDown);
      window.removeEventListener("resize", handleViewportChange);
    };
  }, [isOpen, close, updateMenuPosition]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return sessions;
    return sessions.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        s.lastMessage.toLowerCase().includes(q),
    );
  }, [sessions, query]);

  const showSearch = sessions.length > SEARCH_THRESHOLD;

  return (
    <div
      ref={triggerWrapRef}
      onKeyDown={(e) => {
        if (e.key === "Escape" && isOpen) {
          e.stopPropagation();
          close();
        }
      }}
      className="contents"
    >
      {!hideTrigger && (
        <span
          className={
            hideTriggerOnNarrow
              ? "hidden @[440px]/sidebar:inline-flex"
              : "inline-flex"
          }
        >
          <IconButton
            label="Lịch sử trò chuyện"
            size={compact ? "sm" : "md"}
            isActive={isOpen}
            aria-haspopup="menu"
            aria-expanded={isOpen}
            onClick={() => {
              if (isOpen && menuPos) {
                close();
              } else {
                updateMenuPosition();
                openPopover("history");
              }
            }}
          >
            <History
              aria-hidden="true"
              className={compact ? "h-3.5 w-3.5" : "h-4 w-4"}
            />
          </IconButton>
        </span>
      )}

      {isOpen &&
        isClient &&
        menuPos &&
        createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label="Lịch sử trò chuyện"
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.stopPropagation();
                close();
              }
            }}
            style={{
              position: "fixed",
              top: `${menuPos.top}px`,
              left: `${menuPos.left}px`,
              width: `${menuPos.width}px`,
            }}
            className="z-[80] overflow-hidden rounded-[22px] border border-[#E5EEFF] dark:border-white/[0.12] bg-white dark:bg-[#161922] shadow-2xl vt-sidebar-popover select-none"
          >
            <div className="flex items-center justify-between px-4 pb-1 pt-3">
              <p className="text-[11px] font-semibold font-heading uppercase tracking-wider text-[#777587] dark:text-[#9DA3AF]">
                Đoạn chat gần đây
              </p>
              <button
                type="button"
                aria-label="Đóng lịch sử trò chuyện"
                onClick={close}
                className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-lg text-[#777587] hover:bg-[#F3F4F6] dark:hover:bg-white/[0.06] hover:text-[#0B1C30] dark:hover:text-white focus-visible:outline-2 focus-visible:outline-[#4F46E5]"
              >
                <X aria-hidden="true" className="h-3.5 w-3.5" />
              </button>
            </div>

            {showSearch && (
              <div className="relative mx-3 mb-1 mt-1">
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#777587]"
                />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Tìm đoạn chat…"
                  aria-label="Tìm kiếm đoạn chat"
                  autoComplete="off"
                  className="w-full rounded-xl border border-[#E5EEFF] dark:border-white/[0.1] bg-[#F8F9FF] dark:bg-white/[0.04] py-1.5 pl-8 pr-7 text-xs text-[#0B1C30] dark:text-white placeholder-[#777587] transition-colors focus-visible:outline-2 focus-visible:outline-[#4F46E5] focus:border-[#4F46E5] focus:bg-white dark:focus:bg-black"
                />
                {query && (
                  <button
                    type="button"
                    aria-label="Xóa từ khóa"
                    onClick={() => setQuery("")}
                    className="absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer rounded text-[#777587] hover:text-[#0B1C30] dark:hover:text-white focus-visible:outline-2 focus-visible:outline-[#4F46E5]"
                  >
                    <X aria-hidden="true" className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            )}

            <div
              style={{ maxHeight: `${Math.max(140, menuPos.maxHeight - 84)}px` }}
              className="overflow-y-auto overscroll-contain p-1.5 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
            >
              {isLoading && sessions.length === 0 ? (
                <div className="animate-pulse motion-reduce:animate-none space-y-1 p-1">
                  {[1, 2, 3].map((i) => (
                    <div key={i} className="flex items-center gap-2.5 px-2 py-2.5">
                      <div className="h-4 w-4 rounded-md bg-[#E5EEFF] dark:bg-white/[0.08]" />
                      <div className="h-3 flex-1 rounded-md bg-[#E5EEFF] dark:bg-white/[0.08]" />
                    </div>
                  ))}
                </div>
              ) : filtered.length === 0 ? (
                <div className="flex flex-col items-center gap-2 px-3 py-6 text-center">
                  <MessageSquare
                    aria-hidden="true"
                    className="h-6 w-6 text-[#C7C4D8] dark:text-neutral-600"
                  />
                  <p className="text-xs text-[#777587] dark:text-[#9DA3AF]">
                    {query
                      ? "Không tìm thấy đoạn chat nào"
                      : "Chưa có lịch sử trò chuyện"}
                  </p>
                </div>
              ) : (
                <div className="space-y-0.5">
                  {filtered.map((session) => (
                    <HistorySessionRow
                      key={session.id}
                      session={session}
                      isActive={session.id === activeChatId}
                      onSelect={() => {
                        onSelect(session.id);
                        close();
                      }}
                      onRename={(newTitle) => onRename(session.id, newTitle)}
                      onDelete={() => onDelete(session.id)}
                    />
                  ))}
                </div>
              )}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
