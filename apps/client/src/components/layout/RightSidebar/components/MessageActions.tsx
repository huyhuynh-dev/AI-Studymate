"use client";

import React, { useEffect, useRef, useState } from "react";
import { Check, Copy, ThumbsDown, ThumbsUp } from "lucide-react";

interface MessageActionsProps {
  content: string;
  /** Luôn hiện rõ ở tin nhắn AI cuối cùng; các tin nhắn cũ chỉ hiện nhẹ cho đến khi hover/focus */
  alwaysVisible?: boolean;
}

const actionBase =
  "flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-[color,background-color,border-color,transform] duration-150 motion-reduce:transition-none select-none active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#4F46E5]";

export function MessageActions({
  content,
  alwaysVisible = true,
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
    alwaysVisible || feedback !== null || copied
      ? "opacity-100"
      : "opacity-60 group-hover/ai-msg:opacity-100 group-focus-within/ai-msg:opacity-100 [@media(pointer:coarse)]:opacity-100 transition-opacity duration-150 motion-reduce:transition-none";

  return (
    <div className={`flex flex-wrap items-center gap-1.5 pt-1 ${visibilityClass}`}>
      <button
        type="button"
        onClick={handleCopy}
        aria-label={copied ? "Đã sao chép nội dung" : "Sao chép nội dung"}
        className={`${actionBase} border-[#E5EEFF] dark:border-white/[0.08] bg-white dark:bg-[#161922] text-[#777587] dark:text-[#9DA3AF] hover:text-[#0B1C30] dark:hover:text-white hover:bg-[#F8F9FF] dark:hover:bg-white/[0.06] shadow-2xs`}
      >
        {copied ? (
          <Check
            aria-hidden="true"
            className="h-3 w-3 text-emerald-600 dark:text-emerald-400"
          />
        ) : (
          <Copy aria-hidden="true" className="h-3 w-3" />
        )}
        <span>{copied ? "Đã sao chép" : "Sao chép"}</span>
      </button>

      <button
        type="button"
        title="Hữu ích"
        aria-label="Hữu ích"
        aria-pressed={feedback === "up"}
        onClick={() => toggleFeedback("up")}
        className={`${actionBase} px-2 ${
          feedback === "up"
            ? "border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400"
            : "border-[#E5EEFF] dark:border-white/[0.08] bg-white dark:bg-[#161922] text-[#777587] dark:text-[#9DA3AF] hover:bg-[#F8F9FF] dark:hover:bg-white/[0.06] hover:text-emerald-600"
        } shadow-2xs`}
      >
        <ThumbsUp aria-hidden="true" className="h-3 w-3" />
      </button>

      <button
        type="button"
        title="Chưa chính xác"
        aria-label="Chưa chính xác"
        aria-pressed={feedback === "down"}
        onClick={() => toggleFeedback("down")}
        className={`${actionBase} px-2 ${
          feedback === "down"
            ? "border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400"
            : "border-[#E5EEFF] dark:border-white/[0.08] bg-white dark:bg-[#161922] text-[#777587] dark:text-[#9DA3AF] hover:bg-[#F8F9FF] dark:hover:bg-white/[0.06] hover:text-rose-600"
        } shadow-2xs`}
      >
        <ThumbsDown aria-hidden="true" className="h-3 w-3" />
      </button>
    </div>
  );
}
