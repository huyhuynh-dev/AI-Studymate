"use client";

import React, { useEffect } from "react";
import { createPortal } from "react-dom";
import {
  ArrowUpRight,
  Calendar,
  ChevronDown,
  FileText,
  Globe,
  Image as ImageIcon,
  Layers,
  Table as TableIcon,
  X,
} from "lucide-react";
import type { formatCitationRankingMeta } from "@/lib/citation-parser";
import { SaveWebSourceButton } from "./SaveWebSourceButton";

export interface CitationPreviewSheetProps {
  isOpen: boolean;
  onClose: () => void;
  onNavigate: () => void;
  containerRect: DOMRect | null;
  displayNumber: string | number;
  isWeb: boolean;
  isWebHtmlDoc: boolean;
  title: string;
  locationLabel?: string;
  heading?: string;
  snippet: string;
  actionLabel: string;
  domain?: string;
  publishedDate?: string;
  favicon?: string;
  webUrl?: string;
  hasImages: boolean;
  hasTables: boolean;
  rankingMeta: ReturnType<typeof formatCitationRankingMeta>;
}

/**
 * Bảng xem trước trích dẫn tối ưu cho màn hình cảm ứng (Mobile / Touch):
 * chạm [1] để đọc đoạn trích đầy đủ bên trong khung RightSidebar trước khi nhảy trang.
 */
export function CitationPreviewSheet({
  isOpen,
  onClose,
  onNavigate,
  containerRect,
  displayNumber,
  isWeb,
  isWebHtmlDoc,
  title,
  locationLabel,
  heading,
  snippet,
  actionLabel,
  domain,
  publishedDate,
  favicon,
  webUrl,
  hasImages,
  hasTables,
  rankingMeta,
}: CitationPreviewSheetProps) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || typeof document === "undefined") {
    return null;
  }

  const vw = typeof window !== "undefined" ? window.innerWidth : 400;
  const vh = typeof window !== "undefined" ? window.innerHeight : 800;
  const boundsLeft = containerRect ? Math.max(0, Math.round(containerRect.left)) : 0;
  const boundsWidth = containerRect
    ? Math.min(vw - boundsLeft, Math.round(containerRect.width))
    : vw;
  const boundsBottom = containerRect
    ? Math.max(0, Math.round(vh - containerRect.bottom))
    : 0;

  return createPortal(
    <div
      style={{
        position: "fixed",
        left: `${boundsLeft}px`,
        width: `${boundsWidth}px`,
        bottom: `${boundsBottom}px`,
        top: containerRect ? `${Math.max(0, Math.round(containerRect.top))}px` : 0,
      }}
      className="z-[85] flex flex-col justify-end pointer-events-auto"
    >
      <div
        aria-hidden="true"
        onClick={(e) => {
          e.stopPropagation();
          onClose();
        }}
        className="absolute inset-0 bg-[#0B1C30]/25 backdrop-blur-[1px]"
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Chi tiết nguồn trích dẫn ${displayNumber}`}
        onClick={(e) => e.stopPropagation()}
        className="relative z-10 w-full rounded-t-3xl border-t border-[#E5EEFF] dark:border-white/[0.12] bg-white/98 dark:bg-[#161922]/98 backdrop-blur-xl px-4 pt-3 pb-[max(0.875rem,env(safe-area-inset-bottom))] shadow-2xl animate-in slide-in-from-bottom-4 duration-200 motion-reduce:animate-none select-none"
      >
        <div
          aria-hidden="true"
          className="mx-auto mb-2.5 h-1 w-9 rounded-full bg-black/15 dark:bg-white/20"
        />

        {/* Header */}
        <div className="flex items-start justify-between gap-2.5 border-b border-black/[0.06] dark:border-white/[0.08] pb-2.5">
          <div className="flex min-w-0 flex-1 items-start gap-2">
            <span
              className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border text-xs font-bold tabular-nums ${
                isWeb
                  ? "border-emerald-200/70 dark:border-emerald-800/40 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300"
                  : "border-indigo-200/70 dark:border-indigo-800/40 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300"
              }`}
            >
              {displayNumber}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-bold text-[#0B1C30] dark:text-white">
                {title}
              </p>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[#5E5C6E] dark:text-[#9DA3AF]">
                {isWeb ? (
                  <>
                    {favicon ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={favicon}
                        alt=""
                        width={12}
                        height={12}
                        className="h-3 w-3 shrink-0 rounded-xs object-contain"
                      />
                    ) : (
                      <Globe aria-hidden="true" className="h-3 w-3 shrink-0 text-emerald-600" />
                    )}
                    <span className="truncate">{domain || "Web"}</span>
                    {publishedDate && (
                      <span className="inline-flex items-center gap-0.5">
                        · <Calendar aria-hidden="true" className="h-2.5 w-2.5" />
                        {publishedDate}
                      </span>
                    )}
                  </>
                ) : isWebHtmlDoc ? (
                  <>
                    <Globe aria-hidden="true" className="h-3 w-3 shrink-0 text-[#4F46E5]" />
                    <span className="font-semibold text-[#4F46E5] dark:text-[#A5B4FC]">
                      {domain || "Web"}
                    </span>
                  </>
                ) : (
                  <>
                    <FileText aria-hidden="true" className="h-3 w-3 shrink-0 text-[#4F46E5]" />
                    {locationLabel && (
                      <span className="font-semibold text-[#4F46E5] dark:text-[#A5B4FC]">
                        {locationLabel}
                      </span>
                    )}
                  </>
                )}
                {heading && (
                  <span className="truncate text-[#777587] dark:text-[#9DA3AF]">
                    · {heading}
                  </span>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            aria-label="Đóng xem trước trích dẫn"
            onClick={onClose}
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#777587] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] focus-visible:outline-2 focus-visible:outline-[#4F46E5]"
          >
            <X aria-hidden="true" className="h-4 w-4" />
          </button>
        </div>

        {/* Snippet */}
        {snippet && (
          <div className="mt-2.5 max-h-40 overflow-y-auto overscroll-contain rounded-xl bg-[#F8FAFF] dark:bg-white/[0.04] border border-[#E5EEFF] dark:border-white/[0.08] p-2.5 text-xs leading-relaxed text-[#464555] dark:text-neutral-200 italic select-text">
            “{snippet}…”
          </div>
        )}

        {/* Badges & optional technical RAG disclosure */}
        {!isWeb && (hasImages || hasTables || rankingMeta) && (
          <div className="mt-2.5 space-y-1.5">
            {(hasImages || hasTables) && (
              <div className="flex flex-wrap gap-1.5">
                {hasImages && (
                  <span className="inline-flex items-center gap-1 rounded-md border border-amber-200/70 dark:border-amber-800/40 bg-amber-50/80 dark:bg-amber-950/30 px-2 py-0.5 text-[10.5px] font-medium text-amber-700 dark:text-amber-400">
                    <ImageIcon aria-hidden="true" className="h-3 w-3" />
                    <span>Có hình minh họa</span>
                  </span>
                )}
                {hasTables && (
                  <span className="inline-flex items-center gap-1 rounded-md border border-cyan-200/70 dark:border-cyan-800/40 bg-cyan-50/80 dark:bg-cyan-950/30 px-2 py-0.5 text-[10.5px] font-medium text-cyan-700 dark:text-cyan-400">
                    <TableIcon aria-hidden="true" className="h-3 w-3" />
                    <span>Có bảng số liệu</span>
                  </span>
                )}
              </div>
            )}

            {rankingMeta && (
              <details className="group text-[11px] text-[#777587] dark:text-[#9DA3AF]">
                <summary className="inline-flex cursor-pointer items-center gap-1 rounded font-medium hover:text-[#4F46E5] focus-visible:outline-2 focus-visible:outline-[#4F46E5]">
                  <Layers aria-hidden="true" className="h-3 w-3" />
                  <span>Chi tiết tra cứu</span>
                  <ChevronDown
                    aria-hidden="true"
                    className="h-3 w-3 transition-transform duration-150 motion-reduce:transition-none group-open:rotate-180"
                  />
                </summary>
                <p className="mt-1 tabular-nums text-[10.5px]">
                  {rankingMeta.label} · {rankingMeta.detail}
                </p>
              </details>
            )}
          </div>
        )}

        {/* Footer Actions */}
        <div className="mt-3 flex items-center justify-between gap-2 border-t border-black/[0.05] dark:border-white/[0.06] pt-2.5">
          <div>
            {isWeb && webUrl ? (
              <SaveWebSourceButton
                url={webUrl}
                title={title}
                favicon={favicon}
                publishedDate={publishedDate}
                compact
              />
            ) : null}
          </div>

          <button
            type="button"
            onClick={() => {
              onClose();
              onNavigate();
            }}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[#4F46E5] hover:bg-[#4338CA] px-4 py-2 text-xs font-semibold text-white shadow-xs active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4F46E5] transition-[background-color,transform] duration-150 motion-reduce:transition-none"
          >
            <span>{actionLabel}</span>
            <ArrowUpRight aria-hidden="true" className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
