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

  return (
    <header
      ref={headerRef}
      className="relative z-20 flex min-h-13 shrink-0 items-center justify-between gap-2 border-b border-[#E5EEFF] dark:border-white/[0.08] bg-white/85 dark:bg-[#12151C]/85 backdrop-blur-md px-3.5 py-1.5 select-none"
    >
      <div className="min-w-0 flex-1 flex items-center gap-1.5">
        {isFullscreen &&
          !isFullscreenHistoryOpen &&
          onToggleFullscreenHistory && (
            <IconButton
              label="Mở danh sách lịch sử"
              onClick={onToggleFullscreenHistory}
            >
              <PanelLeftOpen aria-hidden="true" className="h-4 w-4" />
            </IconButton>
          )}
        <h2
          className="truncate text-[14px] font-bold font-heading text-[#0B1C30] dark:text-[#EFF0F6] tracking-tight leading-tight"
          title={title}
        >
          {title}
        </h2>
      </div>

      <div className="flex shrink-0 items-center gap-1">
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
        />

        <IconButton label="Tạo đoạn chat mới" onClick={onNewChat}>
          <Plus aria-hidden="true" className="h-4 w-4" />
        </IconButton>

        {onToggleFullscreen && (
          <span className="hidden @[440px]/sidebar:inline-flex">
            <IconButton
              label={
                isFullscreen
                  ? "Thu nhỏ về mặc định (ESC)"
                  : "Phóng to toàn màn hình"
              }
              onClick={onToggleFullscreen}
            >
              {isFullscreen ? (
                <Minimize2 aria-hidden="true" className="h-4 w-4" />
              ) : (
                <Maximize2 aria-hidden="true" className="h-4 w-4" />
              )}
            </IconButton>
          </span>
        )}

        {/* Menu gọn gom History + Fullscreen + Tác vụ nền khi khung hẹp (<440px) */}
        <span className="inline-flex @[440px]/sidebar:hidden">
          <IconButton
            label="Tùy chọn khác"
            data-menu-trigger="true"
            aria-haspopup="menu"
            aria-expanded={overflowOpen}
            isActive={overflowOpen}
            onClick={handleToggleOverflow}
          >
            <MoreHorizontal aria-hidden="true" className="h-4 w-4" />
          </IconButton>
        </span>

        {onClose && (
          <IconButton label="Thu gọn trợ lý AI" onClick={onClose}>
            <X aria-hidden="true" className="h-4 w-4" />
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
