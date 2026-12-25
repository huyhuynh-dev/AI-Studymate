"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  BookOpen,
  Check,
  Copy,
  PanelRightOpen,
  ThumbsDown,
  ThumbsUp,
} from "lucide-react";

interface MessageActionsProps {
  content: string;
  /** Luôn hiện rõ ở tin nhắn AI cuối cùng; các tin nhắn cũ chỉ hiện nhẹ cho đến khi hover/focus */
  alwaysVisible?: boolean;
  /** Số lượng nguồn trích dẫn được gắn ở nút mở Drawer cuối dòng */
  sourcesCount?: number;
  isSourcesOpen?: boolean;
  onToggleSources?: () => void;
  /** Tùy chọn mở nhanh nội dung tin nhắn dài sang không gian làm việc Canvas */
  onOpenInCanvas?: () => void;
}

const ghostBtnBase =
  "inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-[#777587] dark:text-[#9DA3AF] transition-[color,background-color,transform] duration-150 motion-reduce:transition-none select-none hover:bg-black/[0.05] dark:hover:bg-white/[0.07] hover:text-[#0B1C30] dark:hover:text-white active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#4F46E5]";

export function MessageActions({
  content,
  alwaysVisible = true,
  sourcesCount = 0,
  isSourcesOpen = false,
  onToggleSources,
  onOpenInCanvas,
}: MessageActionsProps) {
  const [copied, setCopied] = useState(false);
  const [feedback, setFeedback] = useState<"up" | "down" | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      if (timerRef.current) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Trình duyệt chặn clipboard – bỏ qua
    }
  };

  const toggleFeedback = (value: "up" | "down") =>
    setFeedback((prev) => (prev === value ? null : value));

  const visibilityClass =
    alwaysVisible || feedback !== null || copied || isSourcesOpen
      ? "opacity-100"
      : "opacity-65 group-hover/ai-msg:opacity-100 group-focus-within/ai-msg:opacity-100 [@media(pointer:coarse)]:opacity-100 transition-opacity duration-150 motion-reduce:transition-none";

  return (
    <div
      className={`flex flex-wrap items-center gap-1 pt-0.5 ${visibilityClass}`}
    >
      <button
        type="button"
        onClick={handleCopy}
        title={copied ? "Đã sao chép" : "Sao chép"}
        aria-label={copied ? "Đã sao chép nội dung" : "Sao chép nội dung"}
        className={ghostBtnBase}
      >
        {copied ? (
          <Check
            aria-hidden="true"
            className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400"
          />
        ) : (
          <Copy aria-hidden="true" className="h-3.5 w-3.5" />
        )}
        {copied && (
          <span className="text-emerald-600 dark:text-emerald-400">
            Đã chép
          </span>
        )}
      </button>

      <button
        type="button"
        title="Hữu ích"
        aria-label="Hữu ích"
        aria-pressed={feedback === "up"}
        onClick={() => toggleFeedback("up")}
        className={`${ghostBtnBase} px-1.5 ${
          feedback === "up"
            ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:text-emerald-700"
            : "hover:text-emerald-600 dark:hover:text-emerald-400"
        }`}
      >
        <ThumbsUp aria-hidden="true" className="h-3.5 w-3.5" />
      </button>

      <button
        type="button"
        title="Chưa chính xác"
        aria-label="Chưa chính xác"
        aria-pressed={feedback === "down"}
        onClick={() => toggleFeedback("down")}
        className={`${ghostBtnBase} px-1.5 ${
          feedback === "down"
            ? "bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:text-rose-700"
            : "hover:text-rose-600 dark:hover:text-rose-400"
        }`}
      >
        <ThumbsDown aria-hidden="true" className="h-3.5 w-3.5" />
      </button>

      {onOpenInCanvas && (
        <button
          type="button"
          onClick={onOpenInCanvas}
          title="Mở nội dung này trong Canvas để chỉnh sửa tách biệt"
          aria-label="Mở nội dung trong Canvas"
          className={`${ghostBtnBase} text-[#4F46E5] dark:text-[#A5B4FC] hover:bg-[#EEF2FF] dark:hover:bg-indigo-500/15 hover:text-[#4338CA] dark:hover:text-[#C7D2FE]`}
        >
          <PanelRightOpen aria-hidden="true" className="h-3.5 w-3.5" />
          <span>Mở Canvas</span>
        </button>
      )}

      {sourcesCount > 0 && onToggleSources && (
        <>
          <span
            aria-hidden="true"
            className="mx-0.5 text-xs text-slate-300 dark:text-neutral-700 select-none"
          >
            ·
          </span>
          <button
            type="button"
            onClick={onToggleSources}
            aria-expanded={isSourcesOpen}
            aria-haspopup="dialog"
            className={`inline-flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium tabular-nums transition-[color,background-color,border-color,transform] duration-150 motion-reduce:transition-none active:scale-95 focus-visible:outline-2 focus-visible:outline-[#4F46E5] select-none ${
              isSourcesOpen
                ? "border-[#4F46E5]/40 bg-[#EEF2FF] text-[#4F46E5] dark:bg-[#4F46E5]/20 dark:text-[#A5B4FC]"
                : "border-[#E5EEFF] dark:border-white/[0.1] bg-[#F8FAFC] dark:bg-white/[0.04] text-[#464555] dark:text-[#CBD5E1] hover:border-[#4F46E5]/40 hover:text-[#4F46E5] dark:hover:text-[#A5B4FC]"
            }`}
          >
            <BookOpen aria-hidden="true" className="h-3 w-3 shrink-0" />
            <span>{sourcesCount} nguồn</span>
            <ArrowUpRight aria-hidden="true" className="h-3 w-3 shrink-0 opacity-75" />
          </button>
        </>
      )}
    </div>
  );
}
