"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, ArrowDown, CornerDownRight, RotateCw, X } from "lucide-react";
import { StudyMateAiIcon } from "@/components/ui/StudyMateAiIcon";
import { ASSISTANT_NAME } from "../constants";
import type { AgentStatusEvent, ChatMessage } from "../types";
import { localizeAgentActivityText } from "../utils/agent-activity.helper";
import { AiMessage } from "./AiMessage";
import { InlineMathMarkdown } from "./MarkdownRenderer";
import { UserMessage } from "./UserMessage";

interface MessageListProps {
  messages: ChatMessage[];
  isLoading?: boolean;
  liveAgentStatus?: AgentStatusEvent | null;
  chatError?: Error | null;
  onRetryError?: () => void;
  onDismissError?: () => void;
  onEditUserPrompt?: (promptText: string) => void;
  suggestions?: string[];
  isLoadingSuggestions?: boolean;
  onSelectSuggestion?: (suggestion: string) => void;
  onAddToolOutput?: (params: {
    tool: string;
    toolCallId: string;
    output: unknown;
  }) => void;
  onApproveTool?: (params: {
    id: string;
    approved: boolean;
    reason?: string;
  }) => void;
  onUndoAction?: (actionLogId: string) => Promise<void>;
  onOpenSummary?: (summaryId: string) => void;
  onOpenFlashcardDeck?: (deckId: string) => void;
  onOpenQuiz?: (quizId: string) => void;
  onOpenCanvas?: (artifactId: string) => void;
  onPromoteToCanvas?: (payload: {
    messageId: string;
    title: string;
    content: string;
  }) => void;
  /** Chế độ phóng to dùng cụm Floating Pill nên cần đệm đỉnh lớn hơn */
  isFullscreen?: boolean;
}

const NEAR_BOTTOM_THRESHOLD_PX = 96;

export function MessageList({
  messages,
  isLoading,
  liveAgentStatus = null,
  chatError = null,
  onRetryError,
  onDismissError,
  onEditUserPrompt,
  suggestions = [],
  isLoadingSuggestions = false,
  onSelectSuggestion,
  onAddToolOutput,
  onApproveTool,
  onUndoAction,
  onOpenSummary,
  onOpenFlashcardDeck,
  onOpenQuiz,
  onOpenCanvas,
  onPromoteToCanvas,
  isFullscreen = false,
}: MessageListProps) {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const isNearBottomRef = useRef<boolean>(true);
  const prevMessageCountRef = useRef<number>(messages.length);
  const [showScrollDownPill, setShowScrollDownPill] = useState(false);

  const handleScroll = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceToBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distanceToBottom <= NEAR_BOTTOM_THRESHOLD_PX;
    isNearBottomRef.current = nearBottom;
    setShowScrollDownPill((prev) =>
      prev !== !nearBottom ? !nearBottom : prev,
    );
  }, []);

  const scrollToLatest = useCallback((behavior: ScrollBehavior = "smooth") => {
    isNearBottomRef.current = true;
    setShowScrollDownPill(false);
    endRef.current?.scrollIntoView({ behavior });
  }, []);

  // Tự cuộn thông minh: chỉ cuộn khi người dùng đang ở gần cuối hoặc vừa gửi tin nhắn mới
  useEffect(() => {
    const lastMsg = messages[messages.length - 1];
    const hasNewUserTurn =
      messages.length > prevMessageCountRef.current && lastMsg?.role === "user";
    prevMessageCountRef.current = messages.length;

    if (hasNewUserTurn || isNearBottomRef.current) {
      endRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, isLoading, liveAgentStatus, suggestions, isLoadingSuggestions]);

  // Xác định vị trí của tin nhắn AI cuối cùng để hiển thị Follow-up Chips bên dưới
  const lastAssistantIndex = (() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role !== "user") {
        return i;
      }
    }
    return -1;
  })();

  const localizedPendingStatus =
    localizeAgentActivityText(liveAgentStatus?.label) ||
    "Đang xem ngữ cảnh và suy nghĩ…";

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div
        ref={scrollContainerRef}
        onScroll={handleScroll}
        className={`min-h-0 flex-1 select-text space-y-5 overflow-y-auto overscroll-contain px-4 pb-6 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden ${
          isFullscreen ? "pt-16" : "pt-4"
        }`}
      >
        {messages.map((msg, index) => {
          const isLastAssistantMessage =
            msg.role !== "user" &&
            index === lastAssistantIndex &&
            index === messages.length - 1;

          return (
            <div key={msg.id} className="space-y-2.5">
              {msg.role === "user" ? (
                <UserMessage message={msg} onEdit={onEditUserPrompt} />
              ) : (
                <AiMessage
                  message={msg}
                  isStreaming={Boolean(isLoading && isLastAssistantMessage)}
                  isLastAssistantMessage={isLastAssistantMessage}
                  liveAgentStatus={
                    isLastAssistantMessage ? liveAgentStatus : null
                  }
                  onAddToolOutput={onAddToolOutput}
                  onApproveTool={onApproveTool}
                  onUndoAction={onUndoAction}
                  onOpenSummary={onOpenSummary}
                  onOpenFlashcardDeck={onOpenFlashcardDeck}
                  onOpenQuiz={onOpenQuiz}
                  onOpenCanvas={onOpenCanvas}
                  onPromoteToCanvas={onPromoteToCanvas}
                />
              )}

              {/* Hiển thị Follow-up Pill Chips ngay bên dưới tin nhắn Assistant cuối cùng */}
              {isLastAssistantMessage && !isLoading && (
                <div className="pt-1.5 select-none">
                  {isLoadingSuggestions && (
                    <div
                      role="status"
                      aria-label="Đang tạo câu hỏi gợi ý…"
                      className="flex items-center gap-1.5 px-2 py-1 text-[#777587] dark:text-neutral-500"
                    >
                      <span className="h-1.5 w-1.5 rounded-full bg-[#4F46E5] animate-bounce motion-reduce:animate-none [animation-delay:-0.3s]" />
                      <span className="h-1.5 w-1.5 rounded-full bg-[#4F46E5] animate-bounce motion-reduce:animate-none [animation-delay:-0.15s]" />
                      <span className="h-1.5 w-1.5 rounded-full bg-[#4F46E5] animate-bounce motion-reduce:animate-none" />
                    </div>
                  )}

                  {!isLoadingSuggestions &&
                    suggestions.length > 0 &&
                    onSelectSuggestion && (
                      <div className="space-y-1.5 pt-1">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-[#777587] dark:text-[#9DA3AF]">
                          Gợi ý tiếp theo
                        </p>
                        <div className="divide-y divide-[#E5EEFF]/70 dark:divide-white/[0.06]">
                          {suggestions.map((item, sIdx) => (
                            <button
                              key={`${item}-${sIdx}`}
                              type="button"
                              onClick={() => onSelectSuggestion(item)}
                              className="group flex w-full cursor-pointer items-start gap-2 rounded-lg px-1.5 py-2 text-left text-[12.5px] font-medium text-[#464555] dark:text-[#CBD5E1] transition-colors hover:bg-[#F8FAFC] dark:hover:bg-white/[0.04] hover:text-[#4F46E5] dark:hover:text-[#A5B4FC] active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-[#4F46E5]"
                            >
                              <CornerDownRight
                                aria-hidden="true"
                                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#777587] group-hover:text-[#4F46E5] dark:group-hover:text-[#A5B4FC]"
                              />
                              <span className="leading-snug">
                                <InlineMathMarkdown content={item} />
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                </div>
              )}
            </div>
          );
        })}

        {isLoading &&
          messages.length > 0 &&
          messages[messages.length - 1]?.role === "user" && (
            <div className="space-y-2 select-none">
              <div className="flex items-center gap-2">
                <StudyMateAiIcon variant="full" className="h-6 w-6 shrink-0" />
                <span className="text-xs font-bold text-[#0B1C30] dark:text-[#EFF0F6]">
                  {ASSISTANT_NAME}
                </span>
              </div>
              <div className="flex items-center gap-2.5 py-1 text-xs font-medium text-[#5E5C6E] dark:text-[#9DA3AF]">
                <span
                  aria-hidden="true"
                  className="inline-block h-2 w-2 rounded-full bg-[#4F46E5] animate-pulse motion-reduce:animate-none"
                />
                <span>{localizedPendingStatus}</span>
              </div>
            </div>
          )}

        {chatError && !isLoading && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-amber-200 dark:border-amber-800/50 bg-amber-50/85 dark:bg-amber-950/30 px-3.5 py-2.5 text-xs text-amber-900 dark:text-amber-200"
          >
            <div className="flex min-w-0 flex-1 items-start gap-2">
              <AlertCircle
                aria-hidden="true"
                className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400"
              />
              <div className="min-w-0">
                <p className="font-semibold">
                  Không thể nhận phản hồi từ StudyMate AI
                </p>
                <p className="mt-0.5 truncate text-[11px] opacity-85">
                  {chatError.message || "Kết nối bị gián đoạn. Vui lòng thử lại."}
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              {onRetryError && (
                <button
                  type="button"
                  onClick={onRetryError}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#4F46E5] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#3525CD] active:scale-95 focus-visible:outline-2 focus-visible:outline-[#4F46E5] transition-colors"
                >
                  <RotateCw aria-hidden="true" className="h-3 w-3" />
                  <span>Thử lại</span>
                </button>
              )}
              {onDismissError && (
                <button
                  type="button"
                  onClick={onDismissError}
                  aria-label="Đóng thông báo lỗi"
                  className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-lg text-amber-700/80 hover:bg-amber-200/50 dark:text-amber-300 dark:hover:bg-amber-900/50 focus-visible:outline-2 focus-visible:outline-[#4F46E5]"
                >
                  <X aria-hidden="true" className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        )}

        <div ref={endRef} />
      </div>

      {/* Nút tròn nhỏ nổi cuộn xuống cuối khi người dùng đang đọc lịch sử phía trên */}
      {showScrollDownPill && messages.length > 0 && (
        <div className="pointer-events-none absolute inset-x-0 bottom-3.5 z-20 flex justify-center">
          <button
            type="button"
            onClick={() => scrollToLatest("smooth")}
            aria-label="Cuộn xuống tin nhắn mới nhất"
            title="Xuống cuối"
            className="pointer-events-auto flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-[#E5EEFF] dark:border-white/[0.15] bg-white/95 dark:bg-[#1B1F2A]/95 backdrop-blur-md text-[#0B1C30] dark:text-white shadow-md hover:border-[#4F46E5]/50 hover:text-[#4F46E5] dark:hover:text-[#A5B4FC] active:scale-95 focus-visible:outline-2 focus-visible:outline-[#4F46E5] transition-[color,border-color,transform] duration-150 motion-reduce:transition-none"
          >
            <ArrowDown aria-hidden="true" className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}
