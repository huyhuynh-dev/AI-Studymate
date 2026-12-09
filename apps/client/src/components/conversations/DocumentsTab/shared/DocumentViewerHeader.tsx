"use client";

import React, { useState } from "react";
import { ChevronLeft, MoreVertical } from "lucide-react";
import {
  FloatingActionMenu,
  FloatingActionMenuItem,
  computeFloatingMenuPosition,
  type FloatingMenuPosition,
} from "@/components/ui/FloatingActionMenu";

export interface DocumentViewerOverflowItem {
  id: string;
  label: string;
  description?: string;
  icon?: React.ReactNode;
  tone?: "default" | "danger";
  disabled?: boolean;
  onSelect: () => void;
}

export interface DocumentViewerHeaderProps {
  onBack: () => void;
  backLabel?: string;
  backAriaLabel?: string;
  backTitle?: string;
  badgeLabel: string;
  badgeClassName?: string;
  fileName: string;
  fileNameAdornment?: React.ReactNode;
  statusSlot?: React.ReactNode;
  centerSlot?: React.ReactNode;
  actionsSlot?: React.ReactNode;
  overflowItems?: DocumentViewerOverflowItem[];
  overflowMenuLabel?: string;
  overflowMenuWidthClass?: string;
  overflowMenuOpaque?: boolean;
  className?: string;
}

/**
 * Header thống nhất chuẩn Apple Liquid Glass cho toàn bộ 5 trình xem/soạn thảo tài liệu
 * (PDF, Ảnh, Markdown/Text/Structured, Word SuperDoc, Legacy DOC/ODT).
 */
export default function DocumentViewerHeader({
  onBack,
  backLabel = "Quay lại",
  backAriaLabel,
  backTitle,
  badgeLabel,
  badgeClassName = "border-indigo-500/20 bg-indigo-500/10 text-indigo-600 dark:text-indigo-400",
  fileName,
  fileNameAdornment,
  statusSlot,
  centerSlot,
  actionsSlot,
  overflowItems = [],
  overflowMenuLabel = "Tùy chọn tài liệu",
  overflowMenuWidthClass = "w-56",
  overflowMenuOpaque = false,
  className = "",
}: DocumentViewerHeaderProps) {
  const [menuPosition, setMenuPosition] = useState<FloatingMenuPosition | null>(
    null,
  );

  const visibleOverflowItems = overflowItems.filter(Boolean);

  const handleToggleOverflowMenu = (
    event: React.MouseEvent<HTMLButtonElement>,
  ) => {
    event.stopPropagation();
    if (menuPosition) {
      setMenuPosition(null);
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const estimatedWidth = overflowMenuWidthClass.includes("w-72")
      ? 288
      : overflowMenuWidthClass.includes("w-64")
        ? 256
        : 224;
    const estimatedHeight = Math.max(88, visibleOverflowItems.length * 46 + 16);
    setMenuPosition(
      computeFloatingMenuPosition(rect, {
        menuWidth: estimatedWidth,
        menuHeight: estimatedHeight,
      }),
    );
  };

  return (
    <header
      className={`relative z-20 flex min-h-11 shrink-0 items-center justify-between gap-2 border-b border-black/[0.06] dark:border-white/[0.08] apple-liquid-glass border-x-0 border-t-0 rounded-none px-3 py-1.5 sm:px-4 select-none ${className}`.trim()}
    >
      {/* Cụm Trái: Nút Quay lại + Badge định dạng + Tên tệp */}
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <button
          type="button"
          onClick={onBack}
          aria-label={backAriaLabel ?? backLabel}
          title={backTitle ?? backAriaLabel ?? backLabel}
          className="relative inline-flex h-9 sm:h-8 shrink-0 items-center gap-1.5 rounded-full border border-black/[0.08] dark:border-white/[0.1] bg-white/80 dark:bg-white/[0.06] px-2.5 sm:px-3 text-xs font-semibold text-[#0B1C30] dark:text-[#EFF0F6] shadow-2xs transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none hover:bg-white dark:hover:bg-white/[0.1] hover:text-[#4F46E5] dark:hover:text-[#818CF8] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer whitespace-nowrap after:content-[''] after:absolute after:-inset-1 [@media(pointer:fine)]:after:hidden"
        >
          <ChevronLeft aria-hidden="true" className="h-4 w-4 shrink-0" />
          <span className="hidden min-[420px]:inline">{backLabel}</span>
        </button>

        <span
          className={`inline-flex shrink-0 items-center rounded-md border px-1.5 py-0.5 text-[10px] font-bold tracking-wider ${badgeClassName}`}
        >
          {badgeLabel}
        </span>

        <h2
          title={fileName}
          className="min-w-0 truncate font-heading text-xs sm:text-sm font-semibold text-[#0B1C30] dark:text-[#EFF0F6]"
        >
          {fileName}
        </h2>

        {fileNameAdornment}
      </div>

      {/* Cụm Giữa (tùy chọn cho Mode Switcher của Word...) */}
      {centerSlot ? <div className="shrink-0">{centerSlot}</div> : null}

      {/* Cụm Phải: Trạng thái + Nút chính + Overflow FloatingActionMenu */}
      <div className="flex shrink-0 items-center gap-1.5">
        {statusSlot}
        {actionsSlot}

        {visibleOverflowItems.length > 0 && (
          <>
            <button
              type="button"
              data-menu-trigger="true"
              onClick={handleToggleOverflowMenu}
              aria-haspopup="menu"
              aria-expanded={Boolean(menuPosition)}
              aria-label={overflowMenuLabel}
              title={overflowMenuLabel}
              className="relative flex h-9 w-9 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-full border border-black/[0.08] dark:border-white/[0.1] bg-white/80 dark:bg-white/[0.06] text-[#464555] dark:text-[#EFF0F6] shadow-2xs transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none hover:bg-white dark:hover:bg-white/[0.1] hover:text-[#4F46E5] dark:hover:text-[#818CF8] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer after:content-[''] after:absolute after:-inset-1 [@media(pointer:fine)]:after:hidden"
            >
              <MoreVertical aria-hidden="true" className="h-4 w-4" />
            </button>

            <FloatingActionMenu
              isOpen={Boolean(menuPosition)}
              position={menuPosition}
              onClose={() => setMenuPosition(null)}
              ariaLabel={overflowMenuLabel}
              widthClass={overflowMenuWidthClass}
              opaque={overflowMenuOpaque}
            >
              {visibleOverflowItems.map((item) => (
                <FloatingActionMenuItem
                  key={item.id}
                  icon={item.icon}
                  tone={item.tone}
                  disabled={item.disabled}
                  description={item.description}
                  onClick={() => {
                    setMenuPosition(null);
                    item.onSelect();
                  }}
                >
                  {item.label}
                </FloatingActionMenuItem>
              ))}
            </FloatingActionMenu>
          </>
        )}
      </div>
    </header>
  );
}
