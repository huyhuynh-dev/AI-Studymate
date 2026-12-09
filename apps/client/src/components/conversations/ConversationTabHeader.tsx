"use client";

import React from "react";
import { Search, X } from "lucide-react";

export interface ConversationTabSearchConfig {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  ariaLabel?: string;
}

export interface ConversationTabHeaderProps {
  /** Tiêu đề chính của Tab (render thống nhất bằng thẻ <h2> dưới <h1> của ConversationHeader) */
  title: string;
  /** Số lượng mục hiển thị dạng pill tabular-nums */
  count?: number | string;
  /** Nhãn đếm tùy chỉnh thay cho pill tròn (ví dụ: "5 đề trong không gian học tập") */
  countText?: string;
  /** Mô tả ngắn dưới tiêu đề */
  description?: string;
  /** Biểu tượng tùy chọn bên trái tiêu đề */
  leading?: React.ReactNode;
  /** Cấu hình thanh tìm kiếm Spotlight chuẩn Apple */
  search?: ConversationTabSearchConfig;
  /** Slot bộ lọc phụ (ví dụ: Segmented Filter hoặc chọn khoảng thời gian) */
  filterSlot?: React.ReactNode;
  /** Nhóm nút hành động bên phải */
  actions?: React.ReactNode;
  /** Tùy chọn ghim đầu danh sách với lớp kính mờ */
  sticky?: boolean;
  className?: string;
}

/**
 * Header thống nhất chuẩn Apple HIG cho các Tab trong Conversation Workspace.
 * Đảm bảo phân cấp tiêu đề (<h2>), khoảng đệm đồng bộ, touch target ≥ 40px trên mobile
 * và khả năng co giãn chống tràn trên mọi kích thước màn hình.
 */
export default function ConversationTabHeader({
  title,
  count,
  countText,
  description,
  leading,
  search,
  filterSlot,
  actions,
  sticky = false,
  className = "",
}: ConversationTabHeaderProps) {
  return (
    <div
      className={`flex flex-col gap-3.5 border-b border-black/[0.06] dark:border-white/[0.08] pb-4 lg:flex-row lg:items-center lg:justify-between ${
        sticky
          ? "sticky top-0 z-20 -mx-4 px-4 pt-1 sm:-mx-6 sm:px-6 apple-liquid-glass border-x-0 border-t-0 rounded-none"
          : ""
      } ${className}`.trim()}
    >
      {/* Cụm Tiêu đề + Huy hiệu đếm */}
      <div className="flex min-w-0 items-center gap-3">
        {leading && <div className="shrink-0">{leading}</div>}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="min-w-0 font-heading text-lg sm:text-[19px] font-bold leading-snug tracking-[-0.02em] text-[#0B1C30] dark:text-[#EFF0F6] [overflow-wrap:anywhere] text-balance">
              {title}
            </h2>
            {count !== undefined && (
              <span className="tabular-nums shrink-0 inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-indigo-500/10 dark:bg-indigo-500/20 px-2.5 text-xs font-bold text-[#4F46E5] dark:text-[#A5B4FC]">
                {count}
              </span>
            )}
          </div>
          {countText && !description && (
            <p className="mt-0.5 text-xs sm:text-[13px] leading-snug tabular-nums text-[#5E5C6E] dark:text-[#9DA3AF] [overflow-wrap:anywhere]">
              {countText}
            </p>
          )}
          {description && (
            <p className="mt-0.5 text-xs sm:text-[13px] leading-snug text-[#5E5C6E] dark:text-[#9DA3AF] line-clamp-2 [overflow-wrap:anywhere]">
              {description}
            </p>
          )}
        </div>
      </div>

      {/* Cụm Tìm kiếm + Bộ lọc + Nút hành động */}
      {(search || filterSlot || actions) && (
        <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2 sm:gap-2.5 lg:justify-end">
          {search && (
            <div className="relative min-w-[160px] flex-1 sm:w-52 sm:flex-none">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5E5C6E] dark:text-[#9DA3AF]"
              />
              <input
                type="search"
                enterKeyHint="search"
                value={search.value}
                onChange={(e) => search.onChange(e.target.value)}
                placeholder={search.placeholder ?? "Tìm kiếm…"}
                aria-label={search.ariaLabel ?? search.placeholder ?? "Tìm kiếm"}
                autoComplete="off"
                className="h-10 sm:h-9 w-full rounded-full border border-black/[0.08] dark:border-white/[0.1] bg-black/[0.025] dark:bg-white/[0.04] pl-9.5 pr-8 text-[13.5px] text-[#0B1C30] dark:text-[#EFF0F6] placeholder:text-[#5E5C6E] dark:placeholder:text-[#9DA3AF] transition-[border-color,background-color,box-shadow] duration-150 focus:border-[#4F46E5] focus:bg-white dark:focus:bg-[#1A1E29] focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/20"
              />
              {search.value && (
                <button
                  type="button"
                  onClick={() => search.onChange("")}
                  aria-label="Xóa từ khóa tìm kiếm"
                  title="Xóa từ khóa tìm kiếm"
                  className="absolute right-2 top-1/2 -translate-y-1/2 flex h-7 w-7 sm:h-6 sm:w-6 items-center justify-center rounded-full text-[#5E5C6E] dark:text-[#9DA3AF] hover:bg-black/[0.06] dark:hover:bg-white/[0.1] hover:text-[#0B1C30] dark:hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer"
                >
                  <X aria-hidden="true" className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}

          {filterSlot}

          {actions && (
            <div className="flex flex-wrap items-center gap-2">{actions}</div>
          )}
        </div>
      )}
    </div>
  );
}
