"use client";

import React from "react";
import { StudyMateAiIcon } from "@/components/ui/StudyMateAiIcon";

export interface FloatingAiAgentButtonProps {
  onClick: () => void;
  isFocusMode?: boolean;
  compact?: boolean;
}

/**
 * Nút nổi kích hoạt Trợ lý StudyMate AI theo chuẩn Apple Liquid Glass:
 * - Cấu trúc đồng tâm (`h-10` capsule + `h-7 w-7` medallion trên desktop, `44×44px` orb trên mobile hoặc chế độ thu gọn).
 * - Tương thích Light/Dark thủ công (`.dark`), `prefers-reduced-motion`, `prefers-reduced-transparency`, `prefers-contrast`.
 * - Duy trì hiện diện kể cả khi trình xem/soạn thảo tài liệu ở chế độ Toàn màn hình (Focus Mode).
 */
export function FloatingAiAgentButton({
  onClick,
  isFocusMode = false,
  compact = false,
}: FloatingAiAgentButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Mở trợ lý AI"
      title={compact ? undefined : "Mở Trợ lý StudyMate AI"}
      className={`apple-floating-ai-trigger group fixed right-5 sm:right-7 z-[60] inline-flex items-center rounded-full hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.96] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4F46E5] cursor-pointer select-none ${
        compact
          ? "h-11 w-11 justify-center p-0"
          : "h-11 w-11 sm:h-10 sm:w-auto justify-center sm:justify-start gap-2.5 p-0 sm:pl-1.5 sm:pr-3.5"
      } ${
        isFocusMode
          ? "bottom-[max(1.25rem,env(safe-area-inset-bottom))]"
          : "bottom-[max(1.125rem,env(safe-area-inset-bottom))]"
      }`}
    >
      {compact && (
        <span
          role="tooltip"
          className="pointer-events-none absolute right-full top-1/2 mr-2.5 -translate-y-1/2 translate-x-1 rounded-lg bg-[#0B1C30]/95 dark:bg-white/95 backdrop-blur-md px-2.5 py-1 text-[0.6875rem] font-medium text-white dark:text-[#0B1C30] shadow-xl whitespace-nowrap opacity-0 transition-[opacity,transform] duration-150 ease-[var(--ease-out)] group-hover:opacity-100 group-hover:translate-x-0 group-focus-visible:opacity-100 group-focus-visible:translate-x-0 motion-reduce:transition-none"
        >
          Mở trợ lý AI
        </span>
      )}

      <span
        aria-hidden="true"
        className={`relative flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#4F46E5] via-[#5B4CEB] to-[#7C3AED] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.45),0_2px_8px_-1px_rgba(79,70,229,0.5)] transition-transform duration-150 ease-[var(--ease-out)] group-hover:scale-[1.05] group-active:scale-95 motion-reduce:transition-none motion-reduce:transform-none ${
          compact ? "h-8 w-8" : "h-8 w-8 sm:h-7 sm:w-7"
        }`}
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-[1px] rounded-full bg-gradient-to-b from-white/25 to-transparent opacity-80"
        />
        <StudyMateAiIcon variant="simple" className="relative h-4 w-4" />
      </span>

      {!compact && (
        <span className="hidden sm:inline text-[13px] font-semibold tracking-[-0.01em] whitespace-nowrap">
          Trợ lý AI
        </span>
      )}
    </button>
  );
}
