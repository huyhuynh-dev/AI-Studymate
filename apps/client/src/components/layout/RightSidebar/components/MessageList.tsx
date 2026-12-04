"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { ArrowDown, Lightbulb, Loader2 } from "lucide-react";
import { StudyMateAiIcon } from "@/components/ui/StudyMateAiIcon";
import { ASSISTANT_NAME } from "../constants";
import type { AgentStatusEvent, ChatMessage } from "../types";
import { localizeAgentActivityText } from "../utils/agent-activity.helper";
import { AiMessage } from "./AiMessage";
import { UserMessage } from "./UserMessage";

interface MessageListProps {
  messages: ChatMessage[];
  isLoading?: boolean;
  liveAgentStatus?: AgentStatusEvent | null;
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
}

const NEAR_BOTTOM_THRESHOLD_PX = 96;

export function MessageList({
  messages,
  isLoading,
  liveAgentStatus = null,
  suggestions = [],
  isLoadingSuggestions = false,
  onSelectSuggestion,
  onAddToolOutput,
  onApproveTool,
  onUndoAction,
  onOpenSummary,
  onOpenFlashcardDeck,
  onOpenQuiz,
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
        className="min-h-0 flex-1 select-text space-y-5 overflow-y-auto overscroll-contain px-4 pt-4 pb-6 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
      >
        {messages.map((msg, index) => {
          const isLastAssistantMessage =
            msg.role !== "user" &&
            index === lastAssistantIndex &&
            index === messages.length - 1;

          return (
            <div key={msg.id} className="space-y-2.5">
              {msg.role === "user" ? (
                <UserMessage message={msg} />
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
                      <div className="space-y-2">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-[#777587] dark:text-[#9DA3AF]">
                          Gợi ý câu hỏi tiếp theo
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {suggestions.map((item, sIdx) => (
                            <button
                              key={`${item}-${sIdx}`}
                              type="button"
                              onClick={() => onSelectSuggestion(item)}
                              className="flex cursor-pointer items-center gap-1.5 rounded-full border border-[#C7D2FE] dark:border-[#4F46E5]/30 bg-[#EEF2FF] dark:bg-[#4F46E5]/15 px-3.5 py-1.5 text-left text-xs font-semibold text-[#4F46E5] dark:text-[#818CF8] shadow-2xs transition-[background-color,border-color,transform] duration-150 motion-reduce:transition-none hover:bg-[#E0E7FF] dark:hover:bg-[#4F46E5]/25 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-[#4F46E5]"
                            >
                              <Lightbulb
                                aria-hidden="true"
                                className="h-3.5 w-3.5 shrink-0 text-[#4F46E5] dark:text-[#818CF8]"
                              />
                              <span>{item}</span>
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
              <div className="inline-flex items-center gap-2 rounded-[20px] rounded-tl-[4px] border border-[#E5EEFF] dark:border-white/[0.08] bg-white dark:bg-[#161922] px-4 py-2.5 text-xs font-medium text-[#4F46E5] dark:text-[#818CF8] shadow-xs">
                <Loader2
                  aria-hidden="true"
                  className="h-3.5 w-3.5 shrink-0 animate-spin motion-reduce:animate-none"
                />
                <span>{localizedPendingStatus}</span>
              </div>
            </div>
          )}

        <div ref={endRef} />
      </div>

      {/* Nút nổi cuộn xuống cuối khi người dùng đang đọc lịch sử phía trên */}
      {showScrollDownPill && messages.length > 0 && (
        <div className="pointer-events-none absolute inset-x-0 bottom-3 z-10 flex justify-center">
          <button
            type="button"
            onClick={() => scrollToLatest("smooth")}
            aria-label="Cuộn xuống tin nhắn mới nhất"
            className="pointer-events-auto inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#E5EEFF] dark:border-white/[0.15] bg-white/95 dark:bg-[#161922]/95 backdrop-blur-md px-3 py-1.5 text-[11px] font-semibold text-[#0B1C30] dark:text-white shadow-lg hover:border-[#4F46E5]/50 hover:text-[#4F46E5] dark:hover:text-[#A5B4FC] active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-[#4F46E5] transition-[color,border-color,transform] duration-150 motion-reduce:transition-none"
          >
            <ArrowDown aria-hidden="true" className="h-3 w-3" />
            <span>Xuống cuối</span>
          </button>
        </div>
      )}
    </div>
  );
}
