"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Copy, FileText, Pencil } from "lucide-react";
import type { ChatMessage } from "../types";
import {
  parseUserSelectionQuote,
  shouldCollapseUserPrompt,
} from "../utils/user-message-quote.helper";

interface UserMessageProps {
  message: ChatMessage;
  onEdit?: (promptText: string) => void;
}

export const UserMessage = React.memo(function UserMessage({
  message,
  onEdit,
}: UserMessageProps) {
  const parts = message.parts;
  const [isExpanded, setIsExpanded] = useState(false);
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  const textContent = useMemo(() => {
    if (parts && parts.length > 0) {
      return parts
        .filter((p) => p.type === "text")
        .map((p) => p.text)
        .join("\n\n");
    }
    return message.content || "";
  }, [parts, message.content]);

  const parsedContent = useMemo(
    () => parseUserSelectionQuote(textContent),
    [textContent],
  );
  const isCollapsible = useMemo(
    () => shouldCollapseUserPrompt(parsedContent.promptText),
    [parsedContent.promptText],
  );

  const attachedFiles = useMemo(() => {
    if (message.attachedFiles && message.attachedFiles.length > 0) {
      return message.attachedFiles;
    }
    const meta = (message as any)?.metadata;
    if (meta?.attachedFiles && Array.isArray(meta.attachedFiles)) {
      return meta.attachedFiles as string[];
    }
    return [];
  }, [message.attachedFiles, (message as any)?.metadata]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(textContent);
      setCopied(true);
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Trình duyệt chặn clipboard
    }
  };

  return (
    <div className="group/user-msg flex flex-col items-end gap-1.5 select-text">
      {/* File badges gọn phía trên tin nhắn người dùng */}
      {attachedFiles.length > 0 && (
        <div className="flex max-w-[88%] flex-wrap justify-end gap-1.5">
          {attachedFiles.map((name, i) => (
            <span
              key={`${name}-${i}`}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#E5EEFF] dark:border-white/[0.1] bg-[#F8FAFC] dark:bg-white/[0.05] px-2.5 py-0.5 text-[11px] font-medium text-[#464555] dark:text-[#CBD5E1]"
            >
              <FileText
                aria-hidden="true"
                className="h-3 w-3 shrink-0 text-[#4F46E5] dark:text-[#818CF8]"
              />
              <span className="max-w-[140px] truncate" title={name}>
                {name}
              </span>
            </span>
          ))}
        </div>
      )}

      {(parsedContent.quote || parsedContent.promptText) && (
        <div className="max-w-[88%] rounded-[18px] rounded-br-[4px] border border-[#E0E7FF]/80 dark:border-white/[0.08] bg-[#EEF2FF]/75 dark:bg-white/[0.07] px-3.5 py-2.5 text-[13.5px] leading-relaxed text-[#0B1C30] dark:text-[#EFF0F6]">
          {parsedContent.quote && (
            <div className="mb-2 border-l-2 border-[#4F46E5] bg-white/75 dark:bg-black/25 rounded-r-lg px-2.5 py-1.5 text-xs text-[#464555] dark:text-[#CBD5E1]">
              {parsedContent.quote.sourceLabel && (
                <div className="mb-0.5 text-[10.5px] font-semibold text-[#4F46E5] dark:text-[#A5B4FC]">
                  {parsedContent.quote.sourceLabel}
                </div>
              )}
              <p className="line-clamp-3 whitespace-pre-wrap break-words leading-relaxed italic">
                “{parsedContent.quote.text}”
              </p>
            </div>
          )}

          {parsedContent.promptText && (
            <div>
              <div
                className={`whitespace-pre-wrap break-words ${
                  isCollapsible && !isExpanded ? "line-clamp-5" : ""
                }`}
              >
                {parsedContent.promptText}
              </div>

              {isCollapsible && (
                <button
                  type="button"
                  onClick={() => setIsExpanded((prev) => !prev)}
                  className="mt-1 inline-flex cursor-pointer items-center gap-0.5 text-[11px] font-semibold text-[#4F46E5] dark:text-[#A5B4FC] hover:underline focus-visible:outline-2 focus-visible:outline-[#4F46E5] rounded select-none"
                >
                  <span>{isExpanded ? "Thu gọn" : "Xem thêm"}</span>
                  <ChevronDown
                    aria-hidden="true"
                    className={`h-3 w-3 transition-transform duration-150 ${
                      isExpanded ? "rotate-180" : ""
                    }`}
                  />
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Hover Actions (Sao chép & Chỉnh sửa xuống ô nhập) + Timestamp */}
      <div className="flex items-center gap-1 pr-0.5 select-none">
        {textContent && (
          <div className="flex items-center gap-0.5 opacity-0 group-hover/user-msg:opacity-100 group-focus-within/user-msg:opacity-100 [@media(pointer:coarse)]:opacity-100 transition-opacity duration-150 motion-reduce:transition-none">
            <button
              type="button"
              onClick={handleCopy}
              title={copied ? "Đã sao chép" : "Sao chép câu hỏi"}
              aria-label={copied ? "Đã sao chép câu hỏi" : "Sao chép câu hỏi"}
              className="inline-flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 text-[10.5px] font-medium text-[#777587] dark:text-[#9DA3AF] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] hover:text-[#0B1C30] dark:hover:text-white focus-visible:outline-2 focus-visible:outline-[#4F46E5]"
            >
              {copied ? (
                <Check
                  aria-hidden="true"
                  className="h-3 w-3 text-emerald-600 dark:text-emerald-400"
                />
              ) : (
                <Copy aria-hidden="true" className="h-3 w-3" />
              )}
            </button>

            {onEdit && (
              <button
                type="button"
                onClick={() => onEdit(textContent)}
                title="Chỉnh sửa và gửi lại"
                aria-label="Chỉnh sửa câu hỏi"
                className="inline-flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 text-[10.5px] font-medium text-[#777587] dark:text-[#9DA3AF] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] hover:text-[#4F46E5] dark:hover:text-[#A5B4FC] focus-visible:outline-2 focus-visible:outline-[#4F46E5]"
              >
                <Pencil aria-hidden="true" className="h-3 w-3" />
              </button>
            )}
          </div>
        )}

        {message.timestamp && (
          <span className="tabular-nums text-[10px] font-medium text-[#777587] dark:text-neutral-500">
            {message.timestamp}
          </span>
        )}
      </div>
    </div>
  );
});

UserMessage.displayName = "UserMessage";
