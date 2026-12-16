"use client";

import React, { useMemo, ViewTransition } from "react";
import Link from "next/link";
import {
  ChevronRight,
  MoreVertical,
  Pin,
  Plus,
  MessageSquare,
} from "lucide-react";
import { SubjectIconBadge } from "@/components/ui/SubjectIconBadge";
import { useConversations } from "@/hooks/useConversations";
import type { Conversation, Subject } from "@/types";

export interface SubjectTreeItemProps {
  subject: Subject;
  isActive: boolean;
  isExpanded: boolean;
  isSubjectMenuOpen: boolean;
  activeConversationId?: string | null;
  activeConversationMenuId?: string | null;
  pinnedConversationIds: Set<string>;
  onToggleExpand: (subjectId: string) => void;
  onSelectSubject?: (subject: Subject) => void;
  onNavigateItem?: () => void;
  onCreateConversation: (subject: Subject, e: React.MouseEvent) => void;
  onToggleSubjectMenu: (
    subject: Subject,
    e: React.MouseEvent<HTMLButtonElement>
  ) => void;
  onTogglePinConversation: (conversationId: string, e: React.MouseEvent) => void;
  onToggleConversationMenu: (
    subjectId: string,
    conversation: Conversation,
    e: React.MouseEvent<HTMLButtonElement>
  ) => void;
}

const MAX_RECENT_CONVERSATIONS = 5;

function parseTimestamp(value?: string): number {
  if (!value) return 0;
  const time = Date.parse(value);
  return Number.isNaN(time) ? 0 : time;
}

export default function SubjectTreeItem({
  subject,
  isActive,
  isExpanded,
  isSubjectMenuOpen,
  activeConversationId,
  activeConversationMenuId,
  pinnedConversationIds,
  onToggleExpand,
  onSelectSubject,
  onNavigateItem,
  onCreateConversation,
  onToggleSubjectMenu,
  onTogglePinConversation,
  onToggleConversationMenu,
}: SubjectTreeItemProps) {
  const subjectColor = subject.color || "#4F46E5";

  // Chỉ tải danh sách phiên học khi môn học đang được mở rộng
  const { conversations, isLoading } = useConversations(
    isExpanded ? subject.id : null
  );

  // Sắp xếp theo: Đã ghim trước -> Thời gian cập nhật gần nhất (updated_at giảm dần), tối đa 5 mục
  const recentConversations = useMemo(() => {
    if (!conversations || conversations.length === 0) return [];
    const sorted = conversations.toSorted((a, b) => {
      const aPinned = pinnedConversationIds.has(a.id) ? 1 : 0;
      const bPinned = pinnedConversationIds.has(b.id) ? 1 : 0;
      if (aPinned !== bPinned) return bPinned - aPinned;

      const aTime = parseTimestamp(a.updated_at || a.created_at);
      const bTime = parseTimestamp(b.updated_at || b.created_at);
      return bTime - aTime;
    });
    return sorted.slice(0, MAX_RECENT_CONVERSATIONS);
  }, [conversations, pinnedConversationIds]);

  return (
    <div className="px-1">
      {/* Subject Row */}
      <div
        className={`group relative flex w-full items-center justify-between rounded-xl px-1.5 py-1.5 transition-colors duration-150 motion-reduce:transition-none ${
          isActive
            ? "bg-[#EEF2FF] dark:bg-white/[0.10] text-[#3525CD] dark:text-white shadow-2xs"
            : "text-[#464555] dark:text-neutral-300 hover:bg-[#F8F9FF] dark:hover:bg-white/[0.04] hover:text-[#0B1C30] dark:hover:text-white"
        }`}
      >
        {/* Left: Expand Chevron + Folder Icon + Subject Link */}
        <div className="flex flex-1 items-center gap-1 min-w-0">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleExpand(subject.id);
            }}
            aria-expanded={isExpanded}
            aria-label={
              isExpanded
                ? `Thu gọn danh sách phiên học của ${subject.name}`
                : `Mở rộng danh sách phiên học của ${subject.name}`
            }
            className="relative flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[#5E5C6E] dark:text-[#9DA3AF] hover:bg-[#E5EEFF]/70 dark:hover:bg-white/[0.08] hover:text-[#0B1C30] dark:hover:text-white active:scale-95 focus-visible:outline-2 focus-visible:outline-[#4F46E5] focus-visible:outline-offset-1 transition-[color,background-color,transform] duration-150 motion-reduce:transition-none cursor-pointer after:content-[''] after:absolute after:-inset-1.5 [@media(pointer:fine)]:after:hidden"
          >
            <ChevronRight
              aria-hidden="true"
              className={`h-3.5 w-3.5 transition-transform duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none ${
                isExpanded ? "rotate-90 text-[#4F46E5] dark:text-[#818CF8]" : ""
              }`}
            />
          </button>

          <Link
            href={`/home/${subject.id}`}
            onClick={() => {
              onSelectSubject?.(subject);
              onNavigateItem?.();
            }}
            className="flex flex-1 items-center gap-2 min-w-0 py-0.5 pr-1 text-left rounded-lg focus-visible:outline-2 focus-visible:outline-[#4F46E5] focus-visible:outline-offset-1"
          >
            <SubjectIconBadge
              color={subjectColor}
              isOpen={isActive || isExpanded}
              size="sm"
              className="border-0 shadow-none transition-transform duration-150 group-hover:scale-105 motion-reduce:transition-none"
            />
            <span
              title={subject.name}
              className={`text-[0.8125rem] truncate leading-snug tracking-tight ${
                isActive ? "font-semibold" : "font-medium"
              }`}
            >
              {subject.name}
            </span>
          </Link>
        </div>

        {/* Right: Quick Create Conversation (+) & Subject 3-dots Menu */}
        <div className="flex items-center gap-1.5 [@media(pointer:fine)]:gap-0.5 shrink-0">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onCreateConversation(subject, e);
            }}
            aria-label={`Tạo phiên học mới trong ${subject.name}`}
            title="Tạo phiên học mới"
            className="relative flex h-6 w-6 items-center justify-center rounded-md text-[#5E5C6E] dark:text-[#9DA3AF] opacity-100 [@media(hover:hover)_and_(pointer:fine)]:opacity-0 [@media(hover:hover)_and_(pointer:fine)]:group-hover:opacity-100 [@media(hover:hover)_and_(pointer:fine)]:group-focus-within:opacity-100 hover:bg-[#E5EEFF] dark:hover:bg-white/[0.1] hover:text-[#4F46E5] dark:hover:text-[#818CF8] active:scale-95 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-[#4F46E5] transition-[color,background-color,opacity,transform] duration-150 motion-reduce:transition-none cursor-pointer after:content-[''] after:absolute after:-inset-1 [@media(pointer:fine)]:after:hidden"
          >
            <Plus aria-hidden="true" className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            data-menu-trigger="true"
            aria-label={`Tùy chọn cho ${subject.name}`}
            title="Tùy chọn môn học"
            onClick={(e) => onToggleSubjectMenu(subject, e)}
            className={`relative flex h-6 w-6 items-center justify-center rounded-md transition-[color,background-color,opacity,transform] duration-150 motion-reduce:transition-none active:scale-95 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-[#4F46E5] cursor-pointer after:content-[''] after:absolute after:-inset-1 [@media(pointer:fine)]:after:hidden ${
              isSubjectMenuOpen
                ? "bg-[#E5EEFF] dark:bg-white/[0.12] text-[#0B1C30] dark:text-white opacity-100"
                : "text-[#5E5C6E] dark:text-[#9DA3AF] opacity-100 [@media(hover:hover)_and_(pointer:fine)]:opacity-0 [@media(hover:hover)_and_(pointer:fine)]:group-hover:opacity-100 [@media(hover:hover)_and_(pointer:fine)]:group-focus-within:opacity-100 hover:bg-[#E5EEFF] dark:hover:bg-white/[0.1] hover:text-[#0B1C30] dark:hover:text-white"
            }`}
          >
            <MoreVertical aria-hidden="true" className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Expanded Conversations List (Max 5 recent by updated_at) */}
      {isExpanded && (
        <ViewTransition enter="vt-fade-in" exit="vt-fade-out" default="none">
          <div className="mt-1 ml-4 pl-2.5 border-l border-[#E5EEFF] dark:border-white/[0.08] space-y-0.5">
            {isLoading && recentConversations.length === 0 ? (
              <div
                aria-busy="true"
                aria-label="Đang tải danh sách phiên học…"
                className="space-y-1 py-1 animate-pulse motion-reduce:animate-none"
              >
                {[1, 2].map((idx) => (
                  <div
                    key={idx}
                    className="h-7 rounded-lg bg-[#F8F9FF] dark:bg-white/[0.04]"
                  />
                ))}
              </div>
            ) : recentConversations.length === 0 ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onCreateConversation(subject, e);
                }}
                className="flex w-full items-center gap-1.5 rounded-lg px-2 py-1.5 text-[0.75rem] text-[#5E5C6E] dark:text-[#9DA3AF] hover:text-[#4F46E5] dark:hover:text-[#818CF8] hover:bg-[#F8F9FF] dark:hover:bg-white/[0.03] focus-visible:outline-2 focus-visible:outline-[#4F46E5] transition-colors duration-150 motion-reduce:transition-none cursor-pointer"
              >
                <Plus aria-hidden="true" className="h-3 w-3 shrink-0" />
                <span className="truncate">Tạo phiên học đầu tiên</span>
              </button>
            ) : (
              recentConversations.map((conv) => {
                const isConvActive = activeConversationId === conv.id;
                const isPinned = pinnedConversationIds.has(conv.id);
                const isConvMenuOpen = activeConversationMenuId === conv.id;

                return (
                  <div
                    key={conv.id}
                    className={`group/conv relative flex items-center justify-between rounded-lg px-2 py-1.5 transition-colors duration-150 motion-reduce:transition-none ${
                      isConvActive
                        ? "bg-[#EEF2FF]/90 dark:bg-white/[0.08] text-[#3525CD] dark:text-white font-medium"
                        : "text-[#464555] dark:text-[#9DA3AF] hover:bg-[#F8F9FF] dark:hover:bg-white/[0.04] hover:text-[#0B1C30] dark:hover:text-neutral-200"
                    }`}
                  >
                      <Link
                        href={`/home/${subject.id}/${conv.id}`}
                        onClick={() => onNavigateItem?.()}
                        className="flex flex-1 items-center gap-2 min-w-0 pr-1 text-left rounded focus-visible:outline-2 focus-visible:outline-[#4F46E5]"
                      >
                        <MessageSquare
                          aria-hidden="true"
                          className={`h-3 w-3 shrink-0 ${
                            isConvActive
                              ? "text-[#4F46E5] dark:text-[#818CF8]"
                              : "text-[#5E5C6E] dark:text-[#9DA3AF]"
                          }`}
                        />
                        <span
                          title={conv.title}
                          className="text-[0.78125rem] truncate leading-snug"
                        >
                          {conv.title}
                        </span>
                      </Link>

                      {/* Conversation Actions: Pin + 3-dots */}
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onTogglePinConversation(conv.id, e);
                          }}
                          aria-label={
                            isPinned
                              ? `Bỏ ghim ${conv.title}`
                              : `Ghim ${conv.title}`
                          }
                          aria-pressed={isPinned}
                          title={isPinned ? "Bỏ ghim" : "Ghim lên đầu"}
                          className={`relative flex h-5 w-5 items-center justify-center rounded transition-[color,background-color,opacity,transform] duration-150 motion-reduce:transition-none active:scale-95 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-[#4F46E5] cursor-pointer after:content-[''] after:absolute after:-inset-1.5 [@media(pointer:fine)]:after:hidden ${
                            isPinned
                              ? "text-[#4F46E5] dark:text-[#818CF8] opacity-100 hover:bg-[#E5EEFF] dark:hover:bg-white/[0.1]"
                              : "text-[#5E5C6E] dark:text-[#9DA3AF] opacity-100 md:opacity-0 md:group-hover/conv:opacity-100 md:group-focus-within/conv:opacity-100 hover:bg-[#E5EEFF] dark:hover:bg-white/[0.1] hover:text-[#0B1C30] dark:hover:text-white"
                          }`}
                        >
                          <Pin
                            aria-hidden="true"
                            className={`h-3 w-3 ${
                              isPinned ? "fill-current" : ""
                            }`}
                          />
                        </button>

                        <button
                          type="button"
                          data-menu-trigger="true"
                          onClick={(e) =>
                            onToggleConversationMenu(subject.id, conv, e)
                          }
                          aria-label={`Tùy chọn cho ${conv.title}`}
                          title="Tùy chọn phiên học"
                          className={`relative flex h-5 w-5 items-center justify-center rounded transition-[color,background-color,opacity,transform] duration-150 motion-reduce:transition-none active:scale-95 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-[#4F46E5] cursor-pointer after:content-[''] after:absolute after:-inset-1.5 [@media(pointer:fine)]:after:hidden ${
                            isConvMenuOpen
                              ? "bg-[#E5EEFF] dark:bg-white/[0.12] text-[#0B1C30] dark:text-white opacity-100"
                              : "text-[#5E5C6E] dark:text-[#9DA3AF] opacity-100 md:opacity-0 md:group-hover/conv:opacity-100 md:group-focus-within/conv:opacity-100 hover:bg-[#E5EEFF] dark:hover:bg-white/[0.1] hover:text-[#0B1C30] dark:hover:text-white"
                          }`}
                        >
                          <MoreVertical
                            aria-hidden="true"
                            className="h-3 w-3"
                          />
                        </button>
                      </div>
                    </div>
                );
              })
            )}
          </div>
        </ViewTransition>
      )}
    </div>
  );
}
