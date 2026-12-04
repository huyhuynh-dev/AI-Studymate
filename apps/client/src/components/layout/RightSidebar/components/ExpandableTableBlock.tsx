"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { Check, Copy, Maximize2 } from "lucide-react";
import { ModalHeader, ModalShell } from "@/components/ui/ModalShell";
import {
  extractTableMatrix,
  formatTableAsMarkdown,
} from "../utils/markdown-table.helper";

interface ExpandableTableBlockProps {
  children: React.ReactNode;
}

/**
 * Khung bảng Markdown tối ưu cho cả Sidebar hẹp và Fullscreen:
 * cung cấp thanh công cụ nhỏ (Sao chép Markdown, Phóng to toàn màn hình)
 * giúp không bị che tiêu đề cột và xem trọn bảng nhiều cột khi cần.
 */
export function ExpandableTableBlock({ children }: ExpandableTableBlockProps) {
  const tableRef = useRef<HTMLTableElement>(null);
  const timerRef = useRef<number | null>(null);
  const [copied, setCopied] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const modalTitleId = useId();

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  const handleCopyTable = async () => {
    if (!tableRef.current) return;
    try {
      const matrix = extractTableMatrix(tableRef.current);
      const markdown = formatTableAsMarkdown(matrix);
      if (!markdown) return;
      await navigator.clipboard.writeText(markdown);
      setCopied(true);
      if (timerRef.current) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Bỏ qua lỗi clipboard bị trình duyệt chặn
    }
  };

  return (
    <>
      <div className="group/table my-3 overflow-hidden rounded-xl border border-[#E5EEFF] dark:border-white/[0.1] bg-white dark:bg-[#12151C]">
        <div className="flex items-center justify-between gap-2 border-b border-[#E5EEFF]/80 dark:border-white/[0.08] bg-[#F8FAFC] dark:bg-white/[0.03] px-2.5 py-1 select-none">
          <span className="text-[10.5px] font-medium text-[#777587] dark:text-[#9DA3AF]">
            Bảng dữ liệu
          </span>
          <div className="flex items-center gap-1 opacity-75 group-hover/table:opacity-100 group-focus-within/table:opacity-100 [@media(pointer:coarse)]:opacity-100 transition-opacity">
            <button
              type="button"
              onClick={handleCopyTable}
              title={copied ? "Đã sao chép bảng" : "Sao chép bảng (Markdown)"}
              aria-label={copied ? "Đã sao chép bảng" : "Sao chép bảng"}
              className="inline-flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 text-[10.5px] font-medium text-[#5E5C6E] dark:text-[#9DA3AF] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] hover:text-[#0B1C30] dark:hover:text-white focus-visible:outline-2 focus-visible:outline-[#4F46E5]"
            >
              {copied ? (
                <>
                  <Check
                    aria-hidden="true"
                    className="h-3 w-3 text-emerald-600 dark:text-emerald-400"
                  />
                  <span className="text-emerald-600 dark:text-emerald-400">
                    Đã chép
                  </span>
                </>
              ) : (
                <>
                  <Copy aria-hidden="true" className="h-3 w-3" />
                  <span className="hidden @[360px]/sidebar:inline">Sao chép</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setIsExpanded(true)}
              title="Phóng to bảng toàn màn hình"
              aria-label="Phóng to bảng"
              className="inline-flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 text-[10.5px] font-medium text-[#5E5C6E] dark:text-[#9DA3AF] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] hover:text-[#4F46E5] dark:hover:text-[#A5B4FC] focus-visible:outline-2 focus-visible:outline-[#4F46E5]"
            >
              <Maximize2 aria-hidden="true" className="h-3 w-3" />
              <span className="hidden @[360px]/sidebar:inline">Phóng to</span>
            </button>
          </div>
        </div>

        <div className="overflow-x-auto overscroll-x-contain studymate-scroll-x-fade">
          <table
            ref={tableRef}
            className="w-full border-collapse text-left text-xs text-[#0B1C30] dark:text-[#EFF0F6]"
          >
            {children}
          </table>
        </div>
      </div>

      <ModalShell
        isOpen={isExpanded}
        onClose={() => setIsExpanded(false)}
        size="xl"
        noPadding
        labelledBy={modalTitleId}
        className="w-[94vw] max-h-[85dvh]"
      >
        <div className="flex flex-col min-h-0 max-h-[85dvh] p-5">
          <ModalHeader
            titleId={modalTitleId}
            title="Xem chi tiết bảng dữ liệu"
            subtitle="Bạn có thể cuộn ngang thoải mái hoặc sao chép nhanh sang Markdown"
            onClose={() => setIsExpanded(false)}
          />

          <div className="mt-3 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={handleCopyTable}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#E5EEFF] dark:border-white/[0.1] bg-[#F8FAFC] dark:bg-white/[0.05] px-3 py-1.5 text-xs font-semibold text-[#0B1C30] dark:text-white hover:border-[#4F46E5]/50 hover:text-[#4F46E5] focus-visible:outline-2 focus-visible:outline-[#4F46E5]"
            >
              {copied ? (
                <>
                  <Check aria-hidden="true" className="h-3.5 w-3.5 text-emerald-600" />
                  <span>Đã sao chép Markdown</span>
                </>
              ) : (
                <>
                  <Copy aria-hidden="true" className="h-3.5 w-3.5" />
                  <span>Sao chép bảng (Markdown)</span>
                </>
              )}
            </button>
          </div>

          <div className="mt-3 min-h-0 flex-1 overflow-auto overscroll-contain rounded-xl border border-[#E5EEFF] dark:border-white/[0.1]">
            <table className="w-full border-collapse text-left text-[13px] text-[#0B1C30] dark:text-[#EFF0F6]">
              {children}
            </table>
          </div>
        </div>
      </ModalShell>
    </>
  );
}
