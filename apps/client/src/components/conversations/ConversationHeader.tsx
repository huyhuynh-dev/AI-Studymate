"use client";

import React from "react";
import { ChevronLeft, Share2, MoreHorizontal } from "lucide-react";
import { useRouter } from "next/navigation";
import Link from "next/link";

export interface ConversationHeaderProps {
  /** Callback khi bấm nút "Quay lại" */
  onBack?: () => void;
  /** Đường dẫn quay lại mặc định nếu không truyền onBack */
  backHref?: string;
  /** Tên môn học / Không gian học tập (Tầng 1 - Eyebrow) */
  subjectName?: string;
  /** Đường dẫn tới trang môn học */
  subjectHref?: string;
  /** Tiêu đề phiên học hiện tại (Tầng 2 - Heading) */
  sessionTitle?: string;
  /** Trạng thái đang tải metadata môn học / phiên học (hiển thị skeleton thay cho placeholder giả) */
  isLoading?: boolean;
  /** Nhãn trạng thái tùy chọn (chỉ hiển thị khi được truyền tường minh) */
  badgeText?: string;
  /**
   * Callback khi bấm nút Chia sẻ.
   * Tạm thời để trống: sẽ triển khai tính năng chia sẻ công khai khi dự án có chức năng Cộng đồng.
   */
  onShare?: () => void;
  /** Callback khi bấm nút Tùy chọn khác */
  onMoreOptions?: (event: React.MouseEvent<HTMLButtonElement>) => void;
  /** Trạng thái đang mở menu tùy chọn khác (đồng bộ aria-expanded) */
  isMoreMenuOpen?: boolean;
  /** Class tùy chọn */
  className?: string;
}

const HEADER_ICON_BTN_CLASS =
  "flex h-10 w-10 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-full border border-black/[0.06] dark:border-white/[0.08] bg-white/80 dark:bg-[#12151C]/80 backdrop-blur-md text-neutral-600 dark:text-neutral-300 shadow-2xs transition-[background-color,border-color,color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--background)]";

export default function ConversationHeader({
  onBack,
  backHref,
  subjectName = "",
  subjectHref,
  sessionTitle = "",
  isLoading = false,
  badgeText,
  onShare,
  onMoreOptions,
  isMoreMenuOpen = false,
  className = "",
}: ConversationHeaderProps) {
  const router = useRouter();

  const handleBack = () => {
    if (onBack) {
      onBack();
    } else if (backHref) {
      router.push(backHref);
    } else if (subjectHref) {
      router.push(subjectHref);
    } else {
      router.back();
    }
  };

  return (
    <header
      className={`flex items-center justify-between gap-3 select-none w-full min-w-0 ${className}`}
      aria-label="Thanh công cụ phiên học"
    >
      {/* Vùng bên trái: Nút Back + Tiêu đề phân cấp 2 tầng (Hierarchical Title) */}
      <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
        {/* Nút Quay lại chuẩn Apple Pill/Circle Button */}
        <button
          type="button"
          onClick={handleBack}
          aria-label="Quay lại không gian môn học"
          title="Quay lại"
          className={`group ${HEADER_ICON_BTN_CLASS} hover:bg-neutral-100/80 dark:hover:bg-white/[0.08] hover:text-neutral-900 dark:hover:text-white active:scale-[0.97] cursor-pointer`}
        >
          <ChevronLeft
            aria-hidden="true"
            className="h-4.5 w-4.5 text-neutral-500 dark:text-neutral-400 group-hover:text-neutral-800 dark:group-hover:text-neutral-200 transition-colors"
          />
        </button>

        {/* Cụm Tiêu đề 2 tầng macOS / iPadOS */}
        <div className="flex flex-col min-w-0 justify-center leading-tight">
          {/* Tầng 1 (Eyebrow Breadcrumb) */}
          <div className="flex items-center gap-1.5 text-xs text-[#5E5C6E] dark:text-[#9DA3AF] font-medium min-h-4">
            {isLoading && !subjectName ? (
              <span
                aria-hidden="true"
                className="h-3 w-28 rounded-full bg-neutral-200/80 dark:bg-white/[0.08] animate-pulse motion-reduce:animate-none"
              />
            ) : subjectHref ? (
              <Link
                href={subjectHref}
                className="rounded-md hover:text-[#4F46E5] dark:hover:text-[#A5B4FC] transition-colors truncate max-w-[160px] sm:max-w-[260px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5]"
                title={subjectName}
              >
                {subjectName}
              </Link>
            ) : (
              <span className="truncate max-w-[160px] sm:max-w-[260px]" title={subjectName}>
                {subjectName}
              </span>
            )}
          </div>

          {/* Tầng 2 (Heading + Status Indicator tùy chọn) */}
          <div className="flex items-center gap-2 mt-0.5 min-w-0 min-h-5">
            {isLoading && !sessionTitle ? (
              <span
                aria-hidden="true"
                className="h-4 w-44 rounded-full bg-neutral-200/90 dark:bg-white/[0.1] animate-pulse motion-reduce:animate-none"
              />
            ) : (
              <h1
                className="text-sm sm:text-base font-semibold tracking-tight text-[#0B1C30] dark:text-[#EFF0F6] truncate max-w-[180px] sm:max-w-[340px] md:max-w-[460px] text-balance"
                title={sessionTitle}
              >
                {sessionTitle}
              </h1>
            )}

            {badgeText && (
              <div className="hidden xs:inline-flex items-center gap-1 rounded-full bg-emerald-500/10 dark:bg-emerald-500/15 border border-emerald-500/20 px-2 py-0.5 text-[10.5px] font-medium text-emerald-700 dark:text-emerald-400 shrink-0">
                <span
                  className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse motion-reduce:animate-none"
                  aria-hidden="true"
                />
                <span>{badgeText}</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Vùng bên phải: Nhóm nút hành động Apple Toolbar */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        {/* Tạm thời để trống hành vi nút Chia sẻ: sẽ triển khai tính năng chia sẻ công khai khi sau này dự án có chức năng Cộng đồng */}
        <button
          type="button"
          onClick={onShare}
          disabled={!onShare}
          aria-disabled={!onShare}
          title={
            onShare
              ? "Chia sẻ phiên học"
              : "Chia sẻ công khai sẽ được triển khai khi có tính năng Cộng đồng"
          }
          aria-label={
            onShare
              ? "Chia sẻ phiên học"
              : "Chia sẻ phiên học (sắp ra mắt cùng tính năng Cộng đồng)"
          }
          className={`${HEADER_ICON_BTN_CLASS} ${
            onShare
              ? "hover:bg-neutral-100/80 dark:hover:bg-white/[0.08] hover:text-neutral-900 dark:hover:text-white active:scale-[0.97] cursor-pointer"
              : "opacity-45 cursor-not-allowed"
          }`}
        >
          <Share2 aria-hidden="true" className="h-4 w-4" />
        </button>

        <button
          type="button"
          data-menu-trigger="true"
          onClick={(e) => onMoreOptions?.(e)}
          disabled={!onMoreOptions}
          aria-haspopup="menu"
          aria-expanded={isMoreMenuOpen}
          title="Tùy chọn phiên học"
          aria-label="Tùy chọn phiên học"
          className={`${HEADER_ICON_BTN_CLASS} ${
            onMoreOptions
              ? "hover:bg-neutral-100/80 dark:hover:bg-white/[0.08] hover:text-neutral-900 dark:hover:text-white active:scale-[0.97] cursor-pointer"
              : "opacity-45 cursor-not-allowed"
          }`}
        >
          <MoreHorizontal aria-hidden="true" className="h-4 w-4" />
        </button>
      </div>
    </header>
  );
}
