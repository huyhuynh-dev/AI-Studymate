"use client";

import React, {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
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
} from "lucide-react";
import { useCitationNavigation } from "@/contexts/CitationNavigationContext";
import { useOptionalWebSourcesContext } from "@/contexts/WebSourcesContext";
import {
  formatCitationActionLabel,
  formatCitationLocationLabel,
} from "@/lib/citation-label.helper";
import {
  formatCitationRankingMeta,
  type CitationItem,
  type DocumentCitationItem,
  type RetrievedChunkAsset,
  type WebCitationItem,
} from "@/lib/citation-parser";
import { resolveCitationWebHtmlMeta } from "@/lib/web-citation-meta.helper";
import { useSidebarPopoverCoordinator } from "../hooks/useSidebarPopoverCoordinator";
import { sanitizeCitationSnippet } from "../utils/citation-snippet.helper";
import {
  computeBoundedPopoverPosition,
  type BoundedPopoverPosition,
} from "../utils/popover-clamp.helper";
import { CitationPreviewSheet } from "./CitationPreviewSheet";
import { SaveWebSourceButton } from "./SaveWebSourceButton";

interface CitationBadgeProps {
  displayNumber: string | number;
  citationId: string;
  item?: CitationItem;
  className?: string;
}

const emptySubscribe = () => () => {};

function subscribeCoarsePointer(callback: () => void): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => {};
  }
  const mq = window.matchMedia("(pointer: coarse)");
  mq.addEventListener("change", callback);
  return () => mq.removeEventListener("change", callback);
}

function getIsCoarsePointer(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(pointer: coarse)").matches;
}

export const CitationBadge = React.memo(function CitationBadge({
  displayNumber,
  citationId,
  item,
  className = "",
}: CitationBadgeProps) {
  const { navigateToCitation, navigateToWebCitation } = useCitationNavigation();
  const webSources = useOptionalWebSourcesContext();
  const {
    activePopover,
    activeCitationKey,
    openPopover,
    closePopover,
    getContainerRect,
    getHeaderBottom,
  } = useSidebarPopoverCoordinator();

  const uniqueBadgeKey = useId();
  const isClient = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
  const isCoarsePointer = useSyncExternalStore(
    subscribeCoarsePointer,
    getIsCoarsePointer,
    () => false,
  );

  const buttonRef = useRef<HTMLButtonElement>(null);
  const hideTimeoutRef = useRef<number | null>(null);
  const lastPointerTypeRef = useRef<string>("mouse");
  const [popoverPos, setPopoverPos] = useState<BoundedPopoverPosition | null>(
    null,
  );

  const isDesktopOpen =
    activePopover === "citation" && activeCitationKey === uniqueBadgeKey;
  const isTouchSheetOpen =
    activePopover === "citation-sheet" && activeCitationKey === uniqueBadgeKey;

  const isWeb = citationId.startsWith("w") || item?.sourceType === "web";
  const webItem = isWeb ? (item as WebCitationItem | undefined) : undefined;
  const docItem = !isWeb ? (item as DocumentCitationItem | undefined) : undefined;
  const resolvedWebHtml = !isWeb
    ? resolveCitationWebHtmlMeta(docItem, webSources?.webHtmlSourceById)
    : {
        isWebHtml: false as const,
        sourceUrl: undefined,
        sourceDomain: undefined,
      };
  const isWebHtmlDoc = Boolean(resolvedWebHtml.isWebHtml);

  const assets: RetrievedChunkAsset[] = Array.isArray(docItem?.assets)
    ? (docItem!.assets as RetrievedChunkAsset[])
    : [];
  const hasImages = assets.some(
    (a) => a.assetType === "image" || a.assetType === "chart",
  );
  const hasTables = assets.some((a) => a.assetType === "table");

  const legacyPageNo = (docItem as { pageNo?: number } | undefined)?.pageNo;
  const pageNo =
    (Array.isArray(docItem?.pageNumbers) && docItem!.pageNumbers.length > 0
      ? docItem!.pageNumbers[0]
      : legacyPageNo) || 1;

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

  const snippet = sanitizeCitationSnippet(
    docItem?.previewSnippet ||
      docItem?.rawContent ||
      docItem?.content ||
      webItem?.previewSnippet ||
      "",
    240,
  );

  const rankingMeta = !isWeb ? formatCitationRankingMeta(docItem) : null;

  const displayTitle = isWeb
    ? webItem?.title || webItem?.domain || "Nguồn Internet"
    : docItem?.fileName || "Tài liệu học tập";

  const resolvedActionText = isWeb
    ? "Mở bài viết gốc"
    : isWebHtmlDoc && resolvedWebHtml.sourceUrl
      ? "Mở trang gốc"
      : actionLabel;

  const updateDesktopPosition = useCallback(() => {
    if (typeof window === "undefined" || !buttonRef.current) return;
    const triggerRect = buttonRef.current.getBoundingClientRect();
    const containerRect = getContainerRect() ?? {
      top: 0,
      bottom: window.innerHeight,
      left: Math.max(0, window.innerWidth - 384),
      right: window.innerWidth,
      width: Math.min(384, window.innerWidth),
      height: window.innerHeight,
    };

    setPopoverPos(
      computeBoundedPopoverPosition({
        triggerRect,
        containerRect,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        preferredWidth: 320,
        estimatedHeight: 230,
        headerBottom: getHeaderBottom(),
        preferredPlacement: "top",
        align: "center",
      }),
    );
  }, [getContainerRect, getHeaderBottom]);

  useEffect(() => {
    if (!isDesktopOpen) return;
    const handleViewport = () => updateDesktopPosition();
    window.addEventListener("resize", handleViewport);
    window.addEventListener("scroll", handleViewport, true);
    return () => {
      window.removeEventListener("resize", handleViewport);
      window.removeEventListener("scroll", handleViewport, true);
    };
  }, [isDesktopOpen, updateDesktopPosition]);

  useEffect(() => {
    return () => {
      if (hideTimeoutRef.current) window.clearTimeout(hideTimeoutRef.current);
    };
  }, []);

  const clearHideTimer = () => {
    if (hideTimeoutRef.current) {
      window.clearTimeout(hideTimeoutRef.current);
      hideTimeoutRef.current = null;
    }
  };

  const handleOpenDesktopPreview = () => {
    if (isCoarsePointer || lastPointerTypeRef.current === "touch") return;
    clearHideTimer();
    updateDesktopPosition();
    openPopover("citation", uniqueBadgeKey);
  };

  const handleScheduleClosePreview = () => {
    if (isCoarsePointer) return;
    clearHideTimer();
    hideTimeoutRef.current = window.setTimeout(() => {
      closePopover("citation");
    }, 180);
  };

  const navigateToSource = () => {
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
      navigateToCitation({
        documentId: "",
        pageNo: 1,
        citationId,
      });
    }
  };

  const handleClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    const isTouch =
      isCoarsePointer ||
      lastPointerTypeRef.current === "touch" ||
      lastPointerTypeRef.current === "pen";

    if (isTouch && !isTouchSheetOpen) {
      openPopover("citation-sheet", uniqueBadgeKey);
      return;
    }

    closePopover();
    navigateToSource();
  };

  return (
    <span
      className="relative inline-flex items-center align-baseline mx-0.5 select-none"
      onMouseEnter={handleOpenDesktopPreview}
      onMouseLeave={handleScheduleClosePreview}
      onFocus={handleOpenDesktopPreview}
      onBlur={handleScheduleClosePreview}
    >
      <button
        ref={buttonRef}
        type="button"
        onPointerDown={(e) => {
          lastPointerTypeRef.current = e.pointerType;
        }}
        onClick={handleClick}
        aria-label={`Trích dẫn ${displayNumber}: ${isWeb ? webItem?.title || webItem?.domain : docItem?.fileName || citationId}`}
        aria-expanded={isDesktopOpen || isTouchSheetOpen}
        aria-haspopup="dialog"
        className={`group inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-bold tabular-nums transition-[background-color,border-color,color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer shadow-2xs border ${
          isWeb
            ? "border-emerald-200/70 dark:border-emerald-800/40 bg-emerald-50/90 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 hover:border-emerald-300 dark:hover:bg-emerald-900/50"
            : "border-indigo-200/70 dark:border-indigo-800/40 bg-indigo-50/90 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 hover:border-indigo-300 dark:hover:bg-indigo-900/50"
        } ${className}`}
      >
        {isWeb ? (
          webItem?.favicon ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={webItem.favicon}
              alt=""
              width={10}
              height={10}
              className="h-2.5 w-2.5 shrink-0 rounded-xs object-contain"
              onError={(e) => {
                (e.currentTarget as HTMLElement).style.display = "none";
              }}
            />
          ) : (
            <Globe
              aria-hidden="true"
              className="h-2.5 w-2.5 shrink-0 text-emerald-600 dark:text-emerald-400"
            />
          )
        ) : isWebHtmlDoc ? (
          <Globe
            aria-hidden="true"
            className="h-2.5 w-2.5 shrink-0 text-indigo-600 dark:text-indigo-400"
          />
        ) : (
          <FileText
            aria-hidden="true"
            className="h-2.5 w-2.5 shrink-0 text-indigo-600 dark:text-indigo-400"
          />
        )}
        <span>{displayNumber}</span>
      </button>

      {/* Popover Desktop (render qua Portal, giới hạn gọn trong khung RightSidebar) */}
      {isDesktopOpen &&
        isClient &&
        popoverPos &&
        createPortal(
          <div
            role="dialog"
            aria-label={`Xem trước nguồn trích dẫn ${displayNumber}`}
            onMouseEnter={clearHideTimer}
            onMouseLeave={handleScheduleClosePreview}
            onClick={(e) => e.stopPropagation()}
            style={{
              position: "fixed",
              top: `${popoverPos.top}px`,
              left: `${popoverPos.left}px`,
              width: `${popoverPos.width}px`,
              transformOrigin: popoverPos.transformOrigin,
            }}
            className="z-[80] rounded-2xl border border-black/[0.08] dark:border-white/[0.12] bg-white/95 dark:bg-[#161922]/95 backdrop-blur-xl p-3 shadow-xl vt-sidebar-popover text-left pointer-events-auto select-none"
          >
            {/* Header Popover */}
            <div className="flex items-start justify-between gap-2 border-b border-black/[0.05] dark:border-white/[0.08] pb-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <span
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border text-xs font-bold tabular-nums ${
                    isWeb
                      ? "border-emerald-200/60 dark:border-emerald-800/40 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300"
                      : "border-indigo-200/60 dark:border-indigo-800/40 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300"
                  }`}
                >
                  {displayNumber}
                </span>
                <div className="min-w-0">
                  <div className="truncate text-xs font-bold text-neutral-900 dark:text-white">
                    {displayTitle}
                  </div>
                  <div className="flex items-center gap-1.5 text-[10.5px] text-neutral-500 dark:text-neutral-400">
                    {isWeb ? (
                      <>
                        {webItem?.favicon && (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img
                            src={webItem.favicon}
                            alt=""
                            width={12}
                            height={12}
                            className="h-3 w-3 shrink-0 rounded-xs object-contain"
                            onError={(e) => {
                              (e.currentTarget as HTMLElement).style.display = "none";
                            }}
                          />
                        )}
                        <span className="truncate">
                          {webItem?.domain || "Web"}
                        </span>
                        {webItem?.publishedDate && (
                          <>
                            <span>•</span>
                            <span className="flex items-center gap-0.5">
                              <Calendar aria-hidden="true" className="h-2.5 w-2.5" />
                              {webItem.publishedDate}
                            </span>
                          </>
                        )}
                      </>
                    ) : isWebHtmlDoc ? (
                      <>
                        <Globe
                          aria-hidden="true"
                          className="h-2.5 w-2.5 shrink-0 text-indigo-600 dark:text-indigo-400"
                        />
                        <span className="truncate font-semibold text-indigo-600 dark:text-indigo-400">
                          {resolvedWebHtml.sourceDomain || "Web"}
                        </span>
                        {heading ? (
                          <>
                            <span>•</span>
                            <span className="truncate max-w-[140px]">
                              {heading}
                            </span>
                          </>
                        ) : locationLabel && !locationLabel.startsWith("§ ") ? (
                          <>
                            <span>•</span>
                            <span className="truncate max-w-[110px]">
                              {locationLabel}
                            </span>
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
                            <span className="truncate max-w-[140px]">
                              {heading}
                            </span>
                          </>
                        )}
                      </>
                    )}
                  </div>
                </div>
              </div>

              <button
                type="button"
                aria-label={resolvedActionText}
                onClick={() => {
                  closePopover();
                  navigateToSource();
                }}
                title={resolvedActionText}
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-black/[0.06] dark:border-white/[0.08] bg-neutral-100/80 dark:bg-white/[0.05] text-neutral-600 dark:text-neutral-400 transition-colors hover:bg-indigo-500 hover:text-white dark:hover:bg-indigo-600 focus-visible:outline-2 focus-visible:outline-[#4F46E5] cursor-pointer"
              >
                <ArrowUpRight aria-hidden="true" className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Body Snippet */}
            {snippet && (
              <div className="mt-2 line-clamp-3 text-[11.5px] leading-relaxed text-neutral-600 dark:text-neutral-300 italic select-text">
                “{snippet}…”
              </div>
            )}

            {/* Assets & optional disclosure */}
            {!isWeb && (hasImages || hasTables || rankingMeta) && (
              <div className="mt-2 space-y-1">
                {(hasImages || hasTables) && (
                  <div className="flex flex-wrap items-center gap-1">
                    {hasImages && (
                      <span className="inline-flex items-center gap-1 rounded-md border border-amber-200/60 dark:border-amber-800/40 bg-amber-50/80 dark:bg-amber-950/30 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-400">
                        <ImageIcon aria-hidden="true" className="h-3 w-3" />
                        <span>Có hình minh họa</span>
                      </span>
                    )}
                    {hasTables && (
                      <span className="inline-flex items-center gap-1 rounded-md border border-cyan-200/60 dark:border-cyan-800/40 bg-cyan-50/80 dark:bg-cyan-950/30 px-1.5 py-0.5 text-[10px] font-medium text-cyan-700 dark:text-cyan-400">
                        <TableIcon aria-hidden="true" className="h-3 w-3" />
                        <span>Có bảng số liệu</span>
                      </span>
                    )}
                  </div>
                )}

                {rankingMeta && (
                  <details className="group text-[10px] text-[#777587] dark:text-[#9DA3AF]">
                    <summary className="inline-flex cursor-pointer items-center gap-1 rounded hover:text-[#4F46E5] focus-visible:outline-2 focus-visible:outline-[#4F46E5]">
                      <Layers aria-hidden="true" className="h-2.5 w-2.5" />
                      <span>Chi tiết tra cứu</span>
                      <ChevronDown
                        aria-hidden="true"
                        className="h-2.5 w-2.5 transition-transform duration-150 motion-reduce:transition-none group-open:rotate-180"
                      />
                    </summary>
                    <p className="mt-0.5 tabular-nums">
                      {rankingMeta.label} · {rankingMeta.detail}
                    </p>
                  </details>
                )}
              </div>
            )}

            {/* Footer */}
            <div className="mt-2.5 pt-2 border-t border-black/[0.04] dark:border-white/[0.06] flex items-center justify-between gap-2">
              <div>
                {isWeb && webItem?.url ? (
                  <SaveWebSourceButton
                    url={webItem.url}
                    title={webItem.title}
                    favicon={webItem.favicon}
                    publishedDate={webItem.publishedDate}
                    compact
                  />
                ) : null}
              </div>
              <button
                type="button"
                onClick={() => {
                  closePopover();
                  navigateToSource();
                }}
                className={`inline-flex items-center gap-1 text-[11px] font-semibold transition-[color,transform] duration-150 motion-reduce:transition-none active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] rounded cursor-pointer ${
                  isWeb
                    ? "text-emerald-600 dark:text-emerald-400 hover:text-emerald-700"
                    : "text-indigo-600 dark:text-indigo-400 hover:text-indigo-700"
                }`}
              >
                <span>{resolvedActionText}</span>
                <ArrowUpRight aria-hidden="true" className="h-3 w-3" />
              </button>
            </div>
          </div>,
          document.body,
        )}

      {/* Bảng xem trước trích dẫn khi chạm trên Mobile / Touch */}
      <CitationPreviewSheet
        isOpen={isTouchSheetOpen}
        onClose={() => closePopover("citation-sheet")}
        onNavigate={navigateToSource}
        containerRect={isTouchSheetOpen ? getContainerRect() : null}
        displayNumber={displayNumber}
        isWeb={isWeb}
        isWebHtmlDoc={isWebHtmlDoc}
        title={displayTitle}
        locationLabel={locationLabel}
        heading={heading}
        snippet={snippet}
        actionLabel={resolvedActionText}
        domain={isWeb ? webItem?.domain : resolvedWebHtml.sourceDomain}
        publishedDate={webItem?.publishedDate}
        favicon={webItem?.favicon}
        webUrl={webItem?.url}
        hasImages={hasImages}
        hasTables={hasTables}
        rankingMeta={rankingMeta}
      />
    </span>
  );
});

CitationBadge.displayName = "CitationBadge";
