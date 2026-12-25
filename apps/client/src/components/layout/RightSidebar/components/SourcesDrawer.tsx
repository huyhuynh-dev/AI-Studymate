"use client";

import React, { useEffect, useId, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import Lightbox from "yet-another-react-lightbox";
import Zoom from "yet-another-react-lightbox/plugins/zoom";
import Captions from "yet-another-react-lightbox/plugins/captions";
import "yet-another-react-lightbox/styles.css";
import "yet-another-react-lightbox/plugins/captions.css";
import {
  ArrowUpRight,
  BookOpen,
  ChevronDown,
  FileText,
  Globe,
  Image as ImageIcon,
  Layers,
  X,
} from "lucide-react";
import { useCitationNavigation } from "@/contexts/CitationNavigationContext";
import { useOptionalWebSourcesContext } from "@/contexts/WebSourcesContext";
import { formatCitationLocationLabel } from "@/lib/citation-label.helper";
import {
  formatCitationRankingMeta,
  type CitationBadgeMeta,
  type DocumentCitationItem,
  type WebCitationItem,
} from "@/lib/citation-parser";
import { resolveCitationWebHtmlMeta } from "@/lib/web-citation-meta.helper";
import { useSidebarPopoverCoordinator } from "../hooks/useSidebarPopoverCoordinator";
import {
  formatAssetCaptionWithPage,
  type DocumentImageAssetMeta,
} from "../utils/chat-asset.helper";
import { sanitizeCitationSnippet } from "../utils/citation-snippet.helper";
import { SaveWebSourceButton } from "./SaveWebSourceButton";

interface SourcesDrawerProps {
  drawerKey: string;
  citedList: CitationBadgeMeta[];
  relatedAssets?: DocumentImageAssetMeta[];
}

/**
 * Ngăn trượt (Drawer/Sheet) chuyên biệt hiển thị toàn bộ danh sách nguồn trích dẫn của một câu trả lời AI.
 * - Trên Fullscreen rộng: trượt thành Drawer cạnh phải không làm gián đoạn mạch đọc.
 * - Trên RightSidebar hẹp hoặc Mobile: mở gọn thành Sheet nội khung RightSidebar để không che tài liệu chính.
 */
export function SourcesDrawer({
  drawerKey,
  citedList,
  relatedAssets = [],
}: SourcesDrawerProps) {
  const { activePopover, activeCitationKey, closePopover, getContainerRect } =
    useSidebarPopoverCoordinator();
  const { navigateToCitation, navigateToWebCitation } = useCitationNavigation();
  const webSources = useOptionalWebSourcesContext();
  const titleId = useId();
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const isOpen =
    activePopover === "sources-drawer" && activeCitationKey === drawerKey;

  const stats = useMemo(() => {
    let docCount = 0;
    let webCount = 0;
    for (const c of citedList) {
      if (c.sourceType === "document") docCount++;
      else webCount++;
    }
    return {
      total: citedList.length,
      docCount,
      webCount,
      imageCount: relatedAssets.length,
    };
  }, [citedList, relatedAssets.length]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (lightboxIndex !== null) return;
        event.stopPropagation();
        closePopover("sources-drawer");
      }
    };
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [isOpen, lightboxIndex, closePopover]);

  if (
    !isOpen ||
    typeof document === "undefined" ||
    (citedList.length === 0 && relatedAssets.length === 0)
  ) {
    return null;
  }

  const containerRect = getContainerRect();
  const vw = typeof window !== "undefined" ? window.innerWidth : 400;
  const vh = typeof window !== "undefined" ? window.innerHeight : 800;

  const isWideContainer = Boolean(containerRect && containerRect.width >= 760);
  const boundsLeft = isWideContainer
    ? Math.max(0, Math.round(containerRect!.left))
    : containerRect
      ? Math.max(0, Math.round(containerRect.left))
      : 0;
  const boundsWidth = containerRect
    ? Math.min(vw - boundsLeft, Math.round(containerRect.width))
    : vw;
  const boundsTop = containerRect ? Math.max(0, Math.round(containerRect.top)) : 0;
  const boundsBottom = containerRect
    ? Math.max(0, Math.round(vh - containerRect.bottom))
    : 0;

  const handleOpenSource = (meta: CitationBadgeMeta) => {
    closePopover("sources-drawer");

    if (meta.sourceType === "web") {
      const webItem = meta.item as WebCitationItem | undefined;
      if (webItem?.url) {
        navigateToWebCitation(webItem.url);
      }
      return;
    }

    const docItem = meta.item as DocumentCitationItem | undefined;
    const resolvedWebHtml = resolveCitationWebHtmlMeta(
      docItem,
      webSources?.webHtmlSourceById,
    );
    if (resolvedWebHtml.isWebHtml && resolvedWebHtml.sourceUrl) {
      navigateToWebCitation(resolvedWebHtml.sourceUrl);
      return;
    }

    if (meta.item) {
      navigateToCitation(meta.item);
    } else {
      navigateToCitation({
        documentId: "",
        pageNo: 1,
        citationId: meta.citationId,
      });
    }
  };

  return createPortal(
    <div
      style={{
        position: "fixed",
        left: `${boundsLeft}px`,
        width: `${boundsWidth}px`,
        top: `${boundsTop}px`,
        bottom: `${boundsBottom}px`,
      }}
      className={`z-[85] flex pointer-events-auto ${
        isWideContainer ? "justify-end" : "flex-col justify-end"
      }`}
    >
      {/* Backdrop */}
      <div
        aria-hidden="true"
        onClick={(e) => {
          e.stopPropagation();
          closePopover("sources-drawer");
        }}
        className="absolute inset-0 bg-[#0B1C30]/25 backdrop-blur-[1px] animate-in fade-in duration-150 motion-reduce:animate-none"
      />

      {/* Drawer / Sheet Panel */}
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(e) => e.stopPropagation()}
        className={`relative z-10 flex flex-col border-[#E5EEFF] dark:border-white/[0.12] bg-white/98 dark:bg-[#161922]/98 backdrop-blur-xl shadow-2xl select-none ${
          isWideContainer
            ? "h-full w-full max-w-[380px] border-l animate-in slide-in-from-right-6 duration-200 motion-reduce:animate-none"
            : "max-h-[78%] w-full rounded-t-3xl border-t pb-[env(safe-area-inset-bottom)] animate-in slide-in-from-bottom-5 duration-200 motion-reduce:animate-none"
        }`}
      >
        {!isWideContainer && (
          <div
            aria-hidden="true"
            className="mx-auto mt-2.5 h-1 w-9 shrink-0 rounded-full bg-black/15 dark:bg-white/20"
          />
        )}

        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[#E5EEFF] dark:border-white/[0.08] px-4 py-3">
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#EEF2FF] dark:bg-[#4F46E5]/20 text-[#4F46E5] dark:text-[#A5B4FC]">
              <BookOpen aria-hidden="true" className="h-3.5 w-3.5" />
            </span>
            <div className="min-w-0">
              <h3
                id={titleId}
                className="truncate text-xs font-bold font-heading text-[#0B1C30] dark:text-white"
              >
                Nguồn tham khảo ({stats.total})
              </h3>
              <p className="text-[11px] tabular-nums text-[#777587] dark:text-[#9DA3AF]">
                {stats.docCount > 0 ? `${stats.docCount} đoạn tài liệu` : null}
                {stats.docCount > 0 && stats.webCount > 0 ? " · " : null}
                {stats.webCount > 0 ? `${stats.webCount} trang web` : null}
                {(stats.docCount > 0 || stats.webCount > 0) && stats.imageCount > 0
                  ? " · "
                  : null}
                {stats.imageCount > 0 ? `${stats.imageCount} hình ảnh` : null}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => closePopover("sources-drawer")}
            aria-label="Đóng danh sách nguồn"
            className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#777587] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] hover:text-[#0B1C30] dark:hover:text-white focus-visible:outline-2 focus-visible:outline-[#4F46E5]"
          >
            <X aria-hidden="true" className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain divide-y divide-[#E5EEFF]/80 dark:divide-white/[0.07] px-4 py-1.5">
          {citedList.map((meta) => {
            const isWeb = meta.sourceType === "web";
            const docItem = !isWeb
              ? (meta.item as DocumentCitationItem | undefined)
              : undefined;
            const webItem = isWeb
              ? (meta.item as WebCitationItem | undefined)
              : undefined;
            const resolvedWebHtml = !isWeb
              ? resolveCitationWebHtmlMeta(docItem, webSources?.webHtmlSourceById)
              : {
                  isWebHtml: false as const,
                  sourceUrl: undefined,
                  sourceDomain: undefined,
                };
            const isWebHtmlDoc = Boolean(resolvedWebHtml.isWebHtml);
            const legacyPageNo = (docItem as { pageNo?: number } | undefined)
              ?.pageNo;
            const pageNo =
              (Array.isArray(docItem?.pageNumbers) &&
              docItem!.pageNumbers.length > 0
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

            const snippet = sanitizeCitationSnippet(
              docItem?.previewSnippet ||
                docItem?.rawContent ||
                docItem?.content ||
                webItem?.previewSnippet ||
                "",
              220,
            );

            const rankingMeta = !isWeb
              ? formatCitationRankingMeta(docItem)
              : null;

            const titleText = isWeb
              ? webItem?.title || webItem?.domain || "Nguồn Web"
              : docItem?.fileName || "Tài liệu học tập";

            return (
              <div key={meta.citationId} className="py-3 first:pt-2 last:pb-3">
                <button
                  type="button"
                  onClick={() => handleOpenSource(meta)}
                  className="group flex w-full min-w-0 cursor-pointer flex-col gap-1.5 text-left rounded-lg focus-visible:outline-2 focus-visible:outline-[#4F46E5]"
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="flex min-w-0 flex-1 items-center gap-2">
                      <span className="flex h-5 min-w-[20px] shrink-0 items-center justify-center rounded-full bg-[#F1F5F9] dark:bg-white/[0.1] px-1.5 text-[10.5px] font-bold tabular-nums text-[#334155] dark:text-[#E2E8F0]">
                        {meta.displayNumber}
                      </span>

                      {isWeb ? (
                        webItem?.favicon ? (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img
                            src={webItem.favicon}
                            alt=""
                            width={14}
                            height={14}
                            className="h-3.5 w-3.5 shrink-0 rounded-xs object-contain"
                            onError={(e) => {
                              (e.currentTarget as HTMLElement).style.display =
                                "none";
                            }}
                          />
                        ) : (
                          <Globe
                            aria-hidden="true"
                            className="h-3.5 w-3.5 shrink-0 text-slate-500 dark:text-slate-400"
                          />
                        )
                      ) : isWebHtmlDoc ? (
                        <Globe
                          aria-hidden="true"
                          className="h-3.5 w-3.5 shrink-0 text-[#4F46E5] dark:text-[#818CF8]"
                        />
                      ) : (
                        <FileText
                          aria-hidden="true"
                          className="h-3.5 w-3.5 shrink-0 text-[#4F46E5] dark:text-[#818CF8]"
                        />
                      )}

                      <span
                        title={titleText}
                        className="truncate text-xs font-semibold text-[#0B1C30] dark:text-white group-hover:text-[#4F46E5] dark:group-hover:text-[#A5B4FC] transition-colors"
                      >
                        {titleText}
                      </span>
                    </span>

                    <ArrowUpRight
                      aria-hidden="true"
                      className="h-3.5 w-3.5 shrink-0 text-[#777587] group-hover:text-[#4F46E5] dark:group-hover:text-[#A5B4FC] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                    />
                  </div>

                  {heading && (
                    <span className="block truncate pl-7 text-[11px] font-medium text-[#5E5C6E] dark:text-[#9DA3AF]">
                      {heading}
                    </span>
                  )}

                  {snippet && (
                    <span className="block line-clamp-3 pl-7 text-[11.5px] leading-relaxed text-[#464555] dark:text-neutral-300 select-text">
                      “{snippet}…”
                    </span>
                  )}
                </button>

                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 pl-7">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {!isWeb ? (
                      isWebHtmlDoc && resolvedWebHtml.sourceDomain ? (
                        <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 dark:bg-white/[0.06] px-1.5 py-0.5 text-[10.5px] font-medium text-[#464555] dark:text-[#CBD5E1]">
                          <Globe aria-hidden="true" className="h-2.5 w-2.5" />
                          <span>{resolvedWebHtml.sourceDomain}</span>
                        </span>
                      ) : (
                        <span className="rounded-md bg-slate-100 dark:bg-white/[0.06] px-1.5 py-0.5 text-[10.5px] font-medium text-[#464555] dark:text-[#CBD5E1]">
                          {locationLabel}
                        </span>
                      )
                    ) : (
                      <>
                        {webItem?.domain && (
                          <span className="rounded-md bg-slate-100 dark:bg-white/[0.06] px-1.5 py-0.5 text-[10.5px] font-medium text-[#464555] dark:text-[#CBD5E1]">
                            {webItem.domain}
                          </span>
                        )}
                        {webItem?.url && (
                          <SaveWebSourceButton
                            url={webItem.url}
                            title={webItem.title}
                            favicon={webItem.favicon}
                            publishedDate={webItem.publishedDate}
                            compact
                          />
                        )}
                      </>
                    )}
                  </div>

                  {rankingMeta && (
                    <details className="group/rank text-[10.5px] text-[#777587] dark:text-[#9DA3AF]">
                      <summary className="inline-flex cursor-pointer items-center gap-1 rounded px-1 py-0.5 hover:text-[#4F46E5] focus-visible:outline-2 focus-visible:outline-[#4F46E5] list-none [&::-webkit-details-marker]:hidden">
                        <Layers aria-hidden="true" className="h-2.5 w-2.5" />
                        <span>Chi tiết</span>
                        <ChevronDown
                          aria-hidden="true"
                          className="h-2.5 w-2.5 transition-transform duration-150 group-open/rank:rotate-180"
                        />
                      </summary>
                      <p className="mt-1 text-right tabular-nums">
                        {rankingMeta.label}
                      </p>
                    </details>
                  )}
                </div>
              </div>
            );
          })}

          {relatedAssets.length > 0 ? (
            <section className="py-3">
              <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#777587] dark:text-[#9DA3AF]">
                <ImageIcon aria-hidden="true" className="h-3.5 w-3.5 text-[#4F46E5]" />
                <span>Hình ảnh từ tài liệu ({relatedAssets.length})</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {relatedAssets.map((asset, idx) => {
                  const label = formatAssetCaptionWithPage(
                    asset.caption ?? undefined,
                    asset,
                  );
                  return (
                    <button
                      key={asset.assetId}
                      type="button"
                      onClick={() => setLightboxIndex(idx)}
                      aria-label={`Xem phóng to ${label || asset.imageRef}`}
                      className="group/thumb flex flex-col overflow-hidden rounded-xl border border-[#E5EEFF] dark:border-white/[0.1] bg-[#F8FAFC] dark:bg-[#0D1017] text-left cursor-pointer hover:border-[#4F46E5]/50 focus-visible:outline-2 focus-visible:outline-[#4F46E5] transition-colors"
                    >
                      <div className="aspect-[4/3] w-full overflow-hidden bg-slate-100 dark:bg-white/[0.04]">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={asset.previewUrl}
                          alt={label || asset.imageRef}
                          loading="lazy"
                          decoding="async"
                          className="h-full w-full object-cover transition-transform duration-200 motion-reduce:transition-none group-hover/thumb:scale-[1.03]"
                        />
                      </div>
                      <span className="truncate px-2 py-1.5 text-[10.5px] font-medium text-[#464555] dark:text-[#CBD5E1]">
                        {asset.sourceKind === "web"
                          ? asset.sourceDomain || "Web"
                          : asset.sourceKind === "generated"
                            ? "Ảnh AI"
                            : typeof asset.pageNo === "number"
                              ? `Trang ${asset.pageNo}`
                              : asset.imageRef}
                        {asset.caption ? ` · ${asset.caption}` : ""}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          ) : null}
        </div>
      </div>

      {relatedAssets.length > 0 ? (
        <Lightbox
          open={lightboxIndex !== null}
          index={lightboxIndex ?? 0}
          close={() => setLightboxIndex(null)}
          plugins={[Zoom, Captions]}
          slides={relatedAssets.map((asset) => {
            const label = formatAssetCaptionWithPage(
              asset.caption ?? undefined,
              asset,
            );
            return {
              src: asset.previewUrl,
              alt: label || asset.imageRef,
              title: label || undefined,
            };
          })}
          zoom={{ scrollToZoom: true, maxZoomPixelRatio: 5 }}
        />
      ) : null}
    </div>,
    document.body,
  );
}
