"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Clock,
  History,
  Loader2,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  PanelLeftOpen,
  Plus,
  X,
} from "lucide-react";
import {
  computeFloatingMenuPosition,
  FloatingActionMenu,
  FloatingActionMenuItem,
  type FloatingMenuPosition,
} from "@/components/ui/FloatingActionMenu";
import { useSidebarPopoverCoordinator } from "../hooks/useSidebarPopoverCoordinator";
import type { ChatSessionItem } from "../types";
import { HistoryMenu } from "./HistoryMenu";
import { IconButton } from "./IconButton";

interface ChatHeaderProps {
  headerRef?: React.Ref<HTMLElement>;
  title: string;
  sessions: ChatSessionItem[];
  isLoading: boolean;
  activeChatId: string | null;
  onSelectChat: (id: string) => void;
  onRenameChat: (id: string, newTitle: string) => Promise<void>;
  onDeleteChat: (id: string) => Promise<void>;
  onNewChat: () => void;
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
  isFullscreenHistoryOpen?: boolean;
  onToggleFullscreenHistory?: () => void;
  jobsCount?: number;
  activeJobsCount?: number;
  hasFailedJobs?: boolean;
  /** Slot bổ sung bên phải (ví dụ khay tác vụ nền) */
  headerRightSlot?: React.ReactNode;
  /** Nếu không truyền, nút đóng sẽ được ẩn */
  onClose?: () => void;
}

export function ChatHeader({
  headerRef,
  title,
  sessions,
  isLoading,
  activeChatId,
  onSelectChat,
  onRenameChat,
  onDeleteChat,
  onNewChat,
  isFullscreen = false,
  onToggleFullscreen,
  isFullscreenHistoryOpen = true,
  onToggleFullscreenHistory,
  jobsCount = 0,
  activeJobsCount = 0,
  hasFailedJobs = false,
  headerRightSlot,
  onClose,
}: ChatHeaderProps) {
  const { activePopover, openPopover, closePopover } =
    useSidebarPopoverCoordinator();
  const [overflowPos, setOverflowPos] = useState<FloatingMenuPosition | null>(
    null,
  );
  const overflowOpen = activePopover === "overflow" && overflowPos !== null;
  const prevFullscreenRef = useRef(isFullscreen);

  useEffect(() => {
    if (prevFullscreenRef.current !== isFullscreen) {
      prevFullscreenRef.current = isFullscreen;
      closePopover();
    }
  }, [isFullscreen, closePopover]);

  const handleToggleOverflow = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (overflowOpen) {
      closePopover("overflow");
      setOverflowPos(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    setOverflowPos(
      computeFloatingMenuPosition(rect, {
        menuWidth: 212,
        menuHeight: jobsCount > 0 ? 140 : 100,
        gap: 6,
      }),
    );
    openPopover("overflow");
  };

  const showFullscreenHistoryToggle = Boolean(
    isFullscreen && !isFullscreenHistoryOpen && onToggleFullscreenHistory,
  );
  const showLeftGroup = !isFullscreen || showFullscreenHistoryToggle;

  const headerClassName = isFullscreen
    ? `pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center gap-2 px-3 pt-2.5 select-none ${
        showLeftGroup ? "justify-between" : "justify-end"
      }`
    : "relative z-20 flex min-h-10 shrink-0 items-center justify-between gap-1.5 border-b border-[#E5EEFF] dark:border-white/[0.08] bg-white/85 dark:bg-[#12151C]/85 backdrop-blur-md px-2.5 py-1 select-none";

  const leftGroupClassName = isFullscreen
    ? "pointer-events-auto flex min-h-[38px] min-w-0 max-w-[min(420px,55%)] items-center gap-1 rounded-full border border-[#E5EEFF]/90 dark:border-white/[0.12] bg-white/85 dark:bg-[#161922]/85 backdrop-blur-md pl-1.5 pr-3 py-1 shadow-[0_2px_12px_-2px_rgba(11,28,48,0.08)]"
    : "min-w-0 flex-1 flex items-center gap-1";

  const rightGroupClassName = isFullscreen
    ? "pointer-events-auto flex min-h-[38px] shrink-0 items-center gap-0.5 rounded-full border border-[#E5EEFF]/90 dark:border-white/[0.12] bg-white/85 dark:bg-[#161922]/85 backdrop-blur-md px-1.5 py-1 shadow-[0_2px_12px_-2px_rgba(11,28,48,0.08)]"
    : "flex shrink-0 items-center gap-0.5";

  return (
    <header ref={headerRef} className={headerClassName}>
      {showLeftGroup && (
        <div className={leftGroupClassName}>
          {showFullscreenHistoryToggle && onToggleFullscreenHistory && (
            <IconButton
              label="Mở danh sách lịch sử"
              size="sm"
              onClick={onToggleFullscreenHistory}
            >
              <PanelLeftOpen aria-hidden="true" className="h-3.5 w-3.5" />
            </IconButton>
          )}
          <h2
            className={`truncate text-[13px] font-heading text-[#0B1C30] dark:text-[#EFF0F6] tracking-tight leading-tight ${
              isFullscreen ? "font-semibold" : "font-bold"
            }`}
            title={title}
          >
            {title}
          </h2>
        </div>
      )}

      <div className={rightGroupClassName}>
        {headerRightSlot}

        <HistoryMenu
          sessions={sessions}
          isLoading={isLoading}
          activeChatId={activeChatId}
          onSelect={onSelectChat}
          onRename={onRenameChat}
          onDelete={onDeleteChat}
          hideTriggerOnNarrow
          hideTrigger={Boolean(isFullscreen && onToggleFullscreenHistory)}
          compact
        />

        <IconButton label="Tạo đoạn chat mới" size="sm" onClick={onNewChat}>
          <Plus aria-hidden="true" className="h-3.5 w-3.5" />
        </IconButton>

        {onToggleFullscreen && (
          <span className="hidden @[440px]/sidebar:inline-flex">
            <IconButton
              label={
                isFullscreen
                  ? "Thu nhỏ về mặc định (ESC)"
                  : "Phóng to toàn màn hình"
              }
              size="sm"
              onClick={onToggleFullscreen}
            >
              {isFullscreen ? (
                <Minimize2 aria-hidden="true" className="h-3.5 w-3.5" />
              ) : (
                <Maximize2 aria-hidden="true" className="h-3.5 w-3.5" />
              )}
            </IconButton>
          </span>
        )}

        {/* Menu gọn gom History + Fullscreen + Tác vụ nền khi khung hẹp (<440px) */}
        <span className="inline-flex @[440px]/sidebar:hidden">
          <IconButton
            label="Tùy chọn khác"
            size="sm"
            data-menu-trigger="true"
            aria-haspopup="menu"
            aria-expanded={overflowOpen}
            isActive={overflowOpen}
            onClick={handleToggleOverflow}
          >
            <MoreHorizontal aria-hidden="true" className="h-3.5 w-3.5" />
          </IconButton>
        </span>

        {onClose && (
          <IconButton label="Thu gọn trợ lý AI" size="sm" onClick={onClose}>
            <X aria-hidden="true" className="h-3.5 w-3.5" />
          </IconButton>
        )}
      </div>

      <FloatingActionMenu
        isOpen={overflowOpen}
        position={overflowPos}
        onClose={() => closePopover("overflow")}
        ariaLabel="Tùy chọn trợ lý AI"
        widthClass="w-52"
        opaque
      >
        <FloatingActionMenuItem
          icon={<History className="h-3.5 w-3.5" />}
          onClick={() => {
            closePopover("overflow");
            if (isFullscreen && onToggleFullscreenHistory) {
              onToggleFullscreenHistory();
            } else {
              openPopover("history");
            }
          }}
        >
          Lịch sử trò chuyện
        </FloatingActionMenuItem>

        {jobsCount > 0 && (
          <FloatingActionMenuItem
            icon={
              activeJobsCount > 0 ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" />
              ) : hasFailedJobs ? (
                <AlertCircle className="h-3.5 w-3.5 text-rose-500" />
              ) : (
                <Clock className="h-3.5 w-3.5" />
              )
            }
            onClick={() => {
              closePopover("overflow");
              openPopover("jobs");
            }}
          >
            {activeJobsCount > 0
              ? `Tác vụ nền (${activeJobsCount} đang chạy)`
              : `Tác vụ nền (${jobsCount})`}
          </FloatingActionMenuItem>
        )}

        {onToggleFullscreen && (
          <FloatingActionMenuItem
            icon={
              isFullscreen ? (
                <Minimize2 className="h-3.5 w-3.5" />
              ) : (
                <Maximize2 className="h-3.5 w-3.5" />
              )
            }
            onClick={() => {
              closePopover("overflow");
              onToggleFullscreen();
            }}
          >
            {isFullscreen ? "Thu nhỏ màn hình" : "Phóng to toàn màn hình"}
          </FloatingActionMenuItem>
        )}
      </FloatingActionMenu>
    </header>
  );
}
