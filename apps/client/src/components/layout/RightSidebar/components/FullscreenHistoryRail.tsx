"use client";

import React, { useMemo, useState } from "react";
import { MessageSquare, PanelLeftClose, Plus, Search, X } from "lucide-react";
import type { ChatSessionItem } from "../types";
import { HistorySessionRow } from "./HistorySessionRow";
import { IconButton } from "./IconButton";

interface FullscreenHistoryRailProps {
  isOpen: boolean;
  onClose: () => void;
  sessions: ChatSessionItem[];
  isLoading: boolean;
  activeChatId: string | null;
  onSelectChat: (id: string) => void;
  onRenameChat: (id: string, newTitle: string) => Promise<void>;
  onDeleteChat: (id: string) => Promise<void>;
  onNewChat: () => void;
}

/**
 * Cột lịch sử bên trái dành cho chế độ Fullscreen (kiểu ChatGPT / Claude),
 * cho phép chuyển phiên nhanh, tìm kiếm và quản lý đoạn chat mà không che nội dung.
 */
export function FullscreenHistoryRail({
  isOpen,
  onClose,
  sessions,
  isLoading,
  activeChatId,
  onSelectChat,
  onRenameChat,
  onDeleteChat,
  onNewChat,
}: FullscreenHistoryRailProps) {
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return sessions;
    return sessions.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        s.lastMessage.toLowerCase().includes(q),
    );
  }, [sessions, query]);

  if (!isOpen) return null;

  return (
    <>
      {/* Scrim nhẹ trên màn hình Fullscreen cỡ hẹp (< lg) */}
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 z-20 bg-[#0B1C30]/30 backdrop-blur-xs lg:hidden"
      />

      <aside
        aria-label="Lịch sử trò chuyện"
        className="fixed inset-y-0 left-0 z-30 flex w-72 shrink-0 flex-col border-r border-[#E5EEFF] dark:border-white/[0.08] bg-[#F8FAFF]/95 dark:bg-[#0E1118]/95 backdrop-blur-xl lg:static lg:z-auto select-none overscroll-contain"
      >
        <div className="flex h-13 shrink-0 items-center justify-between gap-2 border-b border-[#E5EEFF] dark:border-white/[0.08] px-3">
          <span className="text-xs font-bold font-heading uppercase tracking-wider text-[#5E5C6E] dark:text-[#9DA3AF]">
            Lịch sử trò chuyện
          </span>
          <div className="flex items-center gap-1">
            <IconButton label="Tạo đoạn chat mới" size="sm" onClick={onNewChat}>
              <Plus aria-hidden="true" className="h-4 w-4" />
            </IconButton>
            <IconButton
              label="Thu gọn danh sách lịch sử"
              size="sm"
              onClick={onClose}
            >
              <PanelLeftClose aria-hidden="true" className="h-4 w-4" />
            </IconButton>
          </div>
        </div>

        <div className="p-2.5 pb-1.5">
          <div className="relative">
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
              className="w-full rounded-xl border border-[#E5EEFF] dark:border-white/[0.1] bg-white dark:bg-white/[0.04] py-1.5 pl-8 pr-7 text-xs text-[#0B1C30] dark:text-white placeholder-[#777587] focus-visible:outline-2 focus-visible:outline-[#4F46E5] transition-colors"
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
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2 space-y-0.5 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
          {isLoading && sessions.length === 0 ? (
            <div className="animate-pulse motion-reduce:animate-none space-y-1.5 p-1">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="flex items-center gap-2.5 px-2 py-2">
                  <div className="h-4 w-4 rounded-md bg-[#E5EEFF] dark:bg-white/[0.08]" />
                  <div className="h-3 flex-1 rounded-md bg-[#E5EEFF] dark:bg-white/[0.08]" />
                </div>
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-3 py-8 text-center">
              <MessageSquare
                aria-hidden="true"
                className="h-6 w-6 text-[#C7C4D8] dark:text-neutral-600"
              />
              <p className="text-xs text-[#777587] dark:text-neutral-400">
                {query
                  ? "Không tìm thấy đoạn chat nào"
                  : "Chưa có lịch sử trò chuyện"}
              </p>
            </div>
          ) : (
            filtered.map((session) => (
              <div key={session.id} className="cv-auto">
                <HistorySessionRow
                  session={session}
                  isActive={session.id === activeChatId}
                  onSelect={() => {
                    onSelectChat(session.id);
                    if (
                      typeof window !== "undefined" &&
                      window.innerWidth < 1024
                    ) {
                      onClose();
                    }
                  }}
                  onRename={(newTitle) => onRenameChat(session.id, newTitle)}
                  onDelete={() => onDeleteChat(session.id)}
                />
              </div>
            ))
          )}
        </div>
      </aside>
    </>
  );
}
