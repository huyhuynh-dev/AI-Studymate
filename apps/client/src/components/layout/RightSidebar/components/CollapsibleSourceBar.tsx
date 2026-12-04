"use client";

import React, { useMemo, useState } from "react";
import {
  ArrowUpRight,
  BookOpen,
  ChevronDown,
  FileText,
  Globe,
  Layers,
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
import { sanitizeCitationSnippet } from "../utils/citation-snippet.helper";
import { SaveWebSourceButton } from "./SaveWebSourceButton";

interface CollapsibleSourceBarProps {
  citedList: CitationBadgeMeta[];
  className?: string;
}

export const CollapsibleSourceBar = React.memo(function CollapsibleSourceBar({
  citedList,
  className = "",
}: CollapsibleSourceBarProps) {
  const { navigateToCitation, navigateToWebCitation } = useCitationNavigation();
  const webSources = useOptionalWebSourcesContext();
  const [isExpanded, setIsExpanded] = useState(false);

  const stats = useMemo(() => {
    let docSnippetsCount = 0;
    const distinctDocs = new Set<string>();
    let webSourcesCount = 0;

    for (const c of citedList) {
      if (c.sourceType === "document") {
        docSnippetsCount++;
        const docItem = c.item as DocumentCitationItem | undefined;
        if (docItem?.documentId) {
          distinctDocs.add(docItem.documentId);
        } else if (docItem?.fileName) {
          distinctDocs.add(docItem.fileName);
        }
      } else {
        webSourcesCount++;
      }
    }

    const docCount = distinctDocs.size || (docSnippetsCount > 0 ? 1 : 0);
    const totalSources = docSnippetsCount + webSourcesCount;

    let summaryText = "";
    if (webSourcesCount === 0) {
      summaryText = `Đã tham khảo ${docSnippetsCount} đoạn trích từ ${docCount} tài liệu`;
    } else if (docSnippetsCount === 0) {
      summaryText = `Đã tham khảo ${webSourcesCount} nguồn từ Internet`;
    } else {
      summaryText = `Đã tham khảo ${totalSources} nguồn (${docSnippetsCount} đoạn trích, ${webSourcesCount} trang web)`;
    }

    return {
      totalSources,
      docSnippetsCount,
      docCount,
      webSourcesCount,
      summaryText,
    };
  }, [citedList]);

  if (!citedList || citedList.length === 0) {
    return null;
  }

  const toggleExpand = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsExpanded((prev) => !prev);
  };

  const handleCardClick = (
    e: React.MouseEvent | React.KeyboardEvent,
    meta: CitationBadgeMeta,
  ) => {
    e.preventDefault();
    e.stopPropagation();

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

  return (
    <div
      className={`my-2 overflow-hidden rounded-2xl border border-black/[0.06] dark:border-white/[0.08] bg-[#F8FAFF] dark:bg-white/[0.02] shadow-2xs transition-[background-color,border-color,box-shadow] duration-150 motion-reduce:transition-none ${className}`}
    >
      {/* Header thanh tóm tắt */}
      <button
        type="button"
        aria-expanded={isExpanded}
        onClick={toggleExpand}
        className="flex w-full cursor-pointer items-center justify-between gap-2 px-3.5 py-2.5 text-left text-xs transition-[background-color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#4F46E5] hover:bg-neutral-100/60 dark:hover:bg-white/[0.04]"
      >
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-indigo-500/20 bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
            <BookOpen aria-hidden="true" className="h-3.5 w-3.5" />
          </span>
          <span className="truncate tabular-nums font-semibold text-neutral-800 dark:text-neutral-200">
            {stats.summaryText}
          </span>
        </div>

        <ChevronDown
          aria-hidden="true"
          className={`h-4 w-4 shrink-0 text-neutral-400 transition-transform duration-150 motion-reduce:transition-none ${
            isExpanded ? "rotate-180 text-indigo-600 dark:text-indigo-400" : ""
          }`}
        />
      </button>

      {/* Danh sách thẻ nguồn mở rộng (bố cục 2 tầng tránh bóp nghẹt tiêu đề) */}
      {isExpanded && (
        <div className="space-y-2 border-t border-black/[0.05] dark:border-white/[0.06] p-3 animate-in fade-in slide-in-from-top-1 duration-150 motion-reduce:animate-none">
          <div className="grid grid-cols-1 gap-2">
            {citedList.map((meta) => {
              const isWeb = meta.sourceType === "web";
              const docItem = !isWeb
                ? (meta.item as DocumentCitationItem | undefined)
                : undefined;
              const webItem = isWeb
                ? (meta.item as WebCitationItem | undefined)
                : undefined;
              const resolvedWebHtml = !isWeb
                ? resolveCitationWebHtmlMeta(
                    docItem,
                    webSources?.webHtmlSourceById,
                  )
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
                200,
              );

              const rankingMeta = !isWeb
                ? formatCitationRankingMeta(docItem)
                : null;

              const titleText = isWeb
                ? webItem?.title || webItem?.domain || "Nguồn Web"
                : docItem?.fileName || "Tài liệu học tập";

              return (
                <div
                  key={meta.citationId}
                  className="group relative flex flex-col gap-1.5 rounded-xl border border-black/[0.06] dark:border-white/[0.08] bg-white dark:bg-[#12151C] p-2.5 transition-[border-color,box-shadow] duration-150 motion-reduce:transition-none hover:border-indigo-500/40 hover:shadow-xs focus-within:ring-2 focus-within:ring-[#4F46E5]/40"
                >
                  {/* Tầng 1: Tiêu đề đầy đủ chiều ngang + mũi tên mở */}
                  <button
                    type="button"
                    onClick={(e) => handleCardClick(e, meta)}
                    className="flex w-full min-w-0 flex-col gap-1.5 text-left active:scale-[0.99] transition-transform duration-150 motion-reduce:transition-none focus-visible:outline-none cursor-pointer"
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="flex min-w-0 flex-1 items-center gap-1.5">
                        <span
                          className={`flex h-5 min-w-[20px] shrink-0 items-center justify-center rounded border px-1 text-[10px] font-bold tabular-nums ${
                            isWeb
                              ? "border-emerald-200/60 dark:border-emerald-800/40 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300"
                              : "border-indigo-200/60 dark:border-indigo-800/40 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300"
                          }`}
                        >
                          {meta.displayNumber}
                        </span>

                        {isWeb ? (
                          webItem?.favicon ? (
                            /* eslint-disable-next-line @next/next/no-img-element */
                            <img
                              src={webItem.favicon}
                              alt=""
                              width={12}
                              height={12}
                              className="h-3 w-3 shrink-0 rounded-xs object-contain"
                              onError={(e) => {
                                (e.currentTarget as HTMLElement).style.display =
                                  "none";
                              }}
                            />
                          ) : (
                            <Globe
                              aria-hidden="true"
                              className="h-3 w-3 shrink-0 text-emerald-600 dark:text-emerald-400"
                            />
                          )
                        ) : isWebHtmlDoc ? (
                          <Globe
                            aria-hidden="true"
                            className="h-3 w-3 shrink-0 text-indigo-600 dark:text-indigo-400"
                          />
                        ) : (
                          <FileText
                            aria-hidden="true"
                            className="h-3 w-3 shrink-0 text-indigo-600 dark:text-indigo-400"
                          />
                        )}

                        <span
                          title={titleText}
                          className="truncate text-xs font-bold text-neutral-800 dark:text-neutral-100 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors"
                        >
                          {titleText}
                        </span>
                      </span>

                      <ArrowUpRight
                        aria-hidden="true"
                        className="h-3.5 w-3.5 shrink-0 text-neutral-400 transition-transform duration-150 motion-reduce:transition-none [@media(hover:hover)_and_(pointer:fine)]:group-hover:translate-x-0.5 [@media(hover:hover)_and_(pointer:fine)]:group-hover:-translate-y-0.5 group-hover:text-indigo-600 dark:group-hover:text-indigo-400"
                      />
                    </div>

                    {heading ? (
                      <span className="block truncate text-[10.5px] font-medium text-neutral-500 dark:text-neutral-400">
                        {heading}
                      </span>
                    ) : null}

                    {snippet ? (
                      <span className="block line-clamp-2 text-[11px] leading-relaxed text-neutral-600 dark:text-neutral-400 italic">
                        “{snippet}…”
                      </span>
                    ) : null}
                  </button>

                  {/* Tầng 2: Thẻ vị trí / tên miền / nút lưu web (không đè lên tiêu đề) */}
                  <div className="flex flex-wrap items-center justify-between gap-1.5 pt-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {!isWeb ? (
                        isWebHtmlDoc && resolvedWebHtml.sourceDomain ? (
                          <span className="inline-flex items-center gap-1 rounded border border-indigo-200/50 dark:border-indigo-800/30 bg-indigo-50 dark:bg-indigo-950/40 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-600 dark:text-indigo-400">
                            <Globe aria-hidden="true" className="h-2.5 w-2.5" />
                            <span>{resolvedWebHtml.sourceDomain}</span>
                          </span>
                        ) : (
                          <span className="rounded border border-indigo-200/50 dark:border-indigo-800/30 bg-indigo-50 dark:bg-indigo-950/40 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-600 dark:text-indigo-400">
                            {locationLabel}
                          </span>
                        )
                      ) : (
                        <>
                          {webItem?.domain ? (
                            <span className="rounded border border-emerald-200/50 dark:border-emerald-800/30 bg-emerald-50 dark:bg-emerald-950/40 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                              {webItem.domain}
                            </span>
                          ) : null}
                          {webItem?.url ? (
                            <SaveWebSourceButton
                              url={webItem.url}
                              title={webItem.title}
                              favicon={webItem.favicon}
                              publishedDate={webItem.publishedDate}
                              compact
                            />
                          ) : null}
                        </>
                      )}
                    </div>

                    {rankingMeta ? (
                      <details className="text-[10px] text-[#777587] dark:text-[#9DA3AF]">
                        <summary className="inline-flex cursor-pointer items-center gap-0.5 rounded px-1 py-0.5 hover:text-[#4F46E5] focus-visible:outline-2 focus-visible:outline-[#4F46E5] select-none">
                          <Layers aria-hidden="true" className="h-2.5 w-2.5" />
                          <span>Chi tiết tra cứu</span>
                        </summary>
                        <p className="mt-1 tabular-nums text-right">
                          {rankingMeta.label}
                        </p>
                      </details>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
});

CollapsibleSourceBar.displayName = "CollapsibleSourceBar";
