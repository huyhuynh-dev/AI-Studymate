"use client";

import React, { useState, useRef } from "react";
import {
  FileText,
  Globe,
  ArrowUpRight,
  Calendar,
  Image as ImageIcon,
  Table as TableIcon,
  Layers,
} from "lucide-react";
import { useCitationNavigation } from "@/contexts/CitationNavigationContext";
import { useOptionalWebSourcesContext } from "@/contexts/WebSourcesContext";
import { resolveCitationWebHtmlMeta } from "@/lib/web-citation-meta.helper";
import {
  formatCitationActionLabel,
  formatCitationLocationLabel,
} from "@/lib/citation-label.helper";
import {
  formatCitationRankingMeta,
  type CitationItem,
  type DocumentCitationItem,
  type WebCitationItem,
  type RetrievedChunkAsset,
} from "@/lib/citation-parser";
import { SaveWebSourceButton } from "./SaveWebSourceButton";

interface CitationBadgeProps {
  displayNumber: string | number;
  citationId: string;
  item?: CitationItem;
  className?: string;
}

export const CitationBadge = React.memo(function CitationBadge({
  displayNumber,
  citationId,
  item,
  className = "",
}: CitationBadgeProps) {
  const { navigateToCitation, navigateToWebCitation } = useCitationNavigation();
  const webSources = useOptionalWebSourcesContext();
  const [isOpen, setIsOpen] = useState(false);
  const hideTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const isWeb = citationId.startsWith("w") || item?.sourceType === "web";
  const webItem = isWeb ? (item as WebCitationItem | undefined) : undefined;
  const docItem = !isWeb ? (item as DocumentCitationItem | undefined) : undefined;
  const resolvedWebHtml = !isWeb
    ? resolveCitationWebHtmlMeta(docItem, webSources?.webHtmlSourceById)
    : { isWebHtml: false as const, sourceUrl: undefined, sourceDomain: undefined };
  const isWebHtmlDoc = Boolean(resolvedWebHtml.isWebHtml);

  // Xử lý assets nếu có (ảnh / biểu đồ / bảng)
  const assets: RetrievedChunkAsset[] = Array.isArray(docItem?.assets)
    ? (docItem!.assets as RetrievedChunkAsset[])
    : [];
  const hasImages = assets.some((a) => a.assetType === "image" || a.assetType === "chart");
  const hasTables = assets.some((a) => a.assetType === "table");

  // Xử lý số trang
  const legacyPageNo = (docItem as { pageNo?: number } | undefined)?.pageNo;
  const pageNo =
    (Array.isArray(docItem?.pageNumbers) && docItem!.pageNumbers.length > 0
      ? docItem!.pageNumbers[0]
      : legacyPageNo) || 1;

  // Xử lý heading
  const heading =
    Array.isArray(docItem?.headings) && docItem!.headings.length > 0
      ? docItem!.headings[docItem!.headings.length - 1]
      : undefined;

  const locationLabel = !isWeb
    ? formatCitationLocationLabel({
        fileName: docItem?.fileName,
        pageNumbers: docItem?.pageNumbers,
        pageNo,
        textAnchor: docItem?.textAnchor,
        headings: docItem?.headings,
        chunkIndex: docItem?.chunkIndex,
        variant: "compact",
      })
    : "";

  const actionLabel = !isWeb
    ? formatCitationActionLabel({
        fileName: docItem?.fileName,
        pageNumbers: docItem?.pageNumbers,
        pageNo,
        textAnchor: docItem?.textAnchor,
        headings: docItem?.headings,
        chunkIndex: docItem?.chunkIndex,
      })
    : "";

  // Đoạn trích dẫn
  const snippet =
    (docItem?.previewSnippet || docItem?.rawContent || docItem?.content || webItem?.previewSnippet || "")
      .trim()
      .slice(0, 240);

  const rankingMeta = !isWeb ? formatCitationRankingMeta(docItem) : null;

  const handleMouseEnter = () => {
    if (hideTimeoutRef.current) {
      clearTimeout(hideTimeoutRef.current);
      hideTimeoutRef.current = null;
    }
    setIsOpen(true);
  };

  const handleMouseLeave = () => {
    hideTimeoutRef.current = setTimeout(() => {
      setIsOpen(false);
    }, 180);
  };

  const handleClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation(); // Ngăn sự kiện click lan ra ngoài gây đóng highlight

    if (isWeb && webItem?.url) {
      navigateToWebCitation(webItem.url);
      return;
    }

    if (isWebHtmlDoc && resolvedWebHtml.sourceUrl) {
      navigateToWebCitation(resolvedWebHtml.sourceUrl);
      return;
    }

    if (docItem) {
      navigateToCitation(docItem);
    } else {
      // Fallback nếu item chưa kịp nạp vào map
      navigateToCitation({
        documentId: "",
        pageNo: 1,
        citationId,
      });
    }
  };

  return (
    <span
      className="relative inline-flex items-center align-baseline mx-0.5 select-none"
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onFocus={handleMouseEnter}
      onBlur={handleMouseLeave}
    >
      <button
        type="button"
        onClick={handleClick}
        aria-label={`Trích dẫn ${displayNumber}: ${isWeb ? webItem?.title || webItem?.domain : docItem?.fileName || citationId}`}
        className={`group inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-bold tabular-nums transition-[background-color,border-color,color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer shadow-2xs border ${
          isWeb
            ? "border-emerald-200/70 dark:border-emerald-800/40 bg-emerald-50/90 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 hover:border-emerald-300 dark:hover:bg-emerald-900/50"
            : "border-indigo-200/70 dark:border-indigo-800/40 bg-indigo-50/90 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 hover:border-indigo-300 dark:hover:bg-indigo-900/50"
        } ${className}`}
      >
        {isWeb ? (
          webItem?.favicon ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={webItem.favicon}
              alt=""
              className="h-2.5 w-2.5 shrink-0 rounded-xs object-contain"
              onError={(e) => {
                (e.currentTarget as HTMLElement).style.display = "none";
              }}
            />
          ) : (
            <Globe aria-hidden="true" className="h-2.5 w-2.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
          )
        ) : isWebHtmlDoc ? (
          <Globe aria-hidden="true" className="h-2.5 w-2.5 shrink-0 text-indigo-600 dark:text-indigo-400" />
        ) : (
          <FileText aria-hidden="true" className="h-2.5 w-2.5 shrink-0 text-indigo-600 dark:text-indigo-400" />
        )}
        <span>{displayNumber}</span>
      </button>

      {/* Popover xem trước nổi chuẩn Apple HIG Glassmorphism */}
      {isOpen && (
        <span
          role="tooltip"
          onClick={(e) => e.stopPropagation()}
          className="origin-bottom absolute bottom-full left-1/2 -translate-x-1/2 mb-2 block w-72 sm:w-80 rounded-2xl border border-black/[0.08] dark:border-white/[0.12] bg-white/95 dark:bg-[#161922]/95 backdrop-blur-xl p-3 shadow-xl z-50 animate-in fade-in zoom-in-95 duration-150 motion-reduce:animate-none text-left pointer-events-auto"
        >
          {/* Header Popover */}
          <span className="flex items-start justify-between gap-2 border-b border-black/[0.05] dark:border-white/[0.08] pb-2">
            <span className="flex items-center gap-1.5 min-w-0">
              <span
                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border text-xs font-bold ${
                  isWeb
                    ? "border-emerald-200/60 dark:border-emerald-800/40 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300"
                    : "border-indigo-200/60 dark:border-indigo-800/40 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300"
                }`}
              >
                {displayNumber}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-xs font-bold text-neutral-900 dark:text-white">
                  {isWeb
                    ? webItem?.title || webItem?.domain || "Nguồn Internet"
                    : docItem?.fileName || "Tài liệu học tập"}
                </span>
                <span className="flex items-center gap-1.5 text-[10.5px] text-neutral-500 dark:text-neutral-400">
                  {isWeb ? (
                    <>
                      {webItem?.favicon && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={webItem.favicon}
                          alt=""
                          className="h-3 w-3 shrink-0 rounded-xs object-contain"
                          onError={(e) => {
                            (e.currentTarget as HTMLElement).style.display = "none";
                          }}
                        />
                      )}
                      <span className="truncate">{webItem?.domain || "Web"}</span>
                      {webItem?.publishedDate && (
                        <>
                          <span>•</span>
                          <span className="flex items-center gap-0.5">
                            <Calendar className="h-2.5 w-2.5" />
                            {webItem.publishedDate}
                          </span>
                        </>
                      )}
                    </>
                  ) : isWebHtmlDoc ? (
                    <>
                      <Globe aria-hidden="true" className="h-2.5 w-2.5 shrink-0 text-indigo-600 dark:text-indigo-400" />
                      <span className="truncate font-semibold text-indigo-600 dark:text-indigo-400">
                        {resolvedWebHtml.sourceDomain || "Web"}
                      </span>
                      {heading ? (
                        <>
                          <span>•</span>
                          <span className="truncate max-w-[140px]">{heading}</span>
                        </>
                      ) : locationLabel && !locationLabel.startsWith("§ ") ? (
                        <>
                          <span>•</span>
                          <span className="truncate max-w-[110px]">{locationLabel}</span>
                        </>
                      ) : null}
                    </>
                  ) : (
                    <>
                      <span className="font-semibold text-indigo-600 dark:text-indigo-400">
                        {locationLabel}
                      </span>
                      {heading && !locationLabel.startsWith("§ ") && (
                        <>
                          <span>•</span>
                          <span className="truncate max-w-[140px]">{heading}</span>
                        </>
                      )}
                    </>
                  )}
                </span>
              </span>
            </span>

            <button
              type="button"
              onClick={handleClick}
              title={
                isWeb
                  ? "Mở liên kết web"
                  : isWebHtmlDoc && resolvedWebHtml.sourceUrl
                    ? "Mở trang gốc"
                    : actionLabel
              }
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-black/[0.06] dark:border-white/[0.08] bg-neutral-100/80 dark:bg-white/[0.05] text-neutral-600 dark:text-neutral-400 transition-colors hover:bg-indigo-500 hover:text-white dark:hover:bg-indigo-600 cursor-pointer"
            >
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </span>

          {/* Body Snippet */}
          {snippet && (
            <span className="mt-2 block line-clamp-3 text-[11.5px] leading-relaxed text-neutral-600 dark:text-neutral-300 italic">
              &ldquo;{snippet}&hellip;&rdquo;
            </span>
          )}

          {/* Badges bổ trợ Assets / Bảng biểu / Điểm xếp hạng RAG */}
          {!isWeb && (hasImages || hasTables || rankingMeta) && (
            <span className="mt-2 flex flex-wrap items-center gap-1">
              {rankingMeta && (
                <span
                  title={rankingMeta.detail}
                  className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${
                    rankingMeta.isReranked
                      ? "border-violet-200/70 dark:border-violet-800/40 bg-violet-50/80 dark:bg-violet-950/30 text-violet-700 dark:text-violet-300"
                      : "border-slate-200/70 dark:border-slate-700/50 bg-slate-50/80 dark:bg-slate-900/40 text-slate-600 dark:text-slate-300"
                  }`}
                >
                  <Layers className="h-2.5 w-2.5" />
                  <span>{rankingMeta.label}</span>
                </span>
              )}
              {hasImages && (
                <span className="inline-flex items-center gap-1 rounded-md border border-amber-200/60 dark:border-amber-800/40 bg-amber-50/80 dark:bg-amber-950/30 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-400">
                  <ImageIcon className="h-3 w-3" />
                  <span>Có hình minh họa</span>
                </span>
              )}
              {hasTables && (
                <span className="inline-flex items-center gap-1 rounded-md border border-cyan-200/60 dark:border-cyan-800/40 bg-cyan-50/80 dark:bg-cyan-950/30 px-1.5 py-0.5 text-[10px] font-medium text-cyan-700 dark:text-cyan-400">
                  <TableIcon className="h-3 w-3" />
                  <span>Có bảng số liệu</span>
                </span>
              )}
            </span>
          )}

          {/* Action Button ở chân Popover */}
          <span className="mt-2.5 pt-2 border-t border-black/[0.04] dark:border-white/[0.06] flex items-center justify-between gap-2">
            <span>
              {isWeb && webItem?.url ? (
                <SaveWebSourceButton
                  url={webItem.url}
                  title={webItem.title}
                  favicon={webItem.favicon}
                  publishedDate={webItem.publishedDate}
                  compact
                />
              ) : null}
            </span>
            <button
              type="button"
              onClick={handleClick}
              className={`inline-flex items-center gap-1 text-[11px] font-semibold transition-[color,transform] duration-150 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] rounded cursor-pointer ${
                isWeb
                  ? "text-emerald-600 dark:text-emerald-400 hover:text-emerald-700"
                  : "text-indigo-600 dark:text-indigo-400 hover:text-indigo-700"
              }`}
            >
              <span>
                {isWeb
                  ? "Mở bài viết gốc"
                  : isWebHtmlDoc && resolvedWebHtml.sourceUrl
                    ? "Mở trang gốc"
                    : actionLabel}
              </span>
              <ArrowUpRight aria-hidden="true" className="h-3 w-3" />
            </button>
          </span>
        </span>
      )}
    </span>
  );
});

CitationBadge.displayName = "CitationBadge";
