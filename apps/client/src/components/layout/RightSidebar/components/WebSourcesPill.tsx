"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  ExternalLink,
  Globe,
  Loader2,
} from "lucide-react";
import { useCitationNavigation } from "@/contexts/CitationNavigationContext";
import { useOptionalWebSourcesContext } from "@/contexts/WebSourcesContext";
import {
  getWebSourceDomain,
  getWebSourceUrl,
  isWebHtmlPageDocument,
} from "@/lib/web-source-url.helper";
import { getDisplayDocumentTitle } from "@/components/conversations/DocumentsTab/shared/document-filename.helper";
import { WebSourceFavicon } from "@/components/conversations/DocumentsTab/shared/WebSourceFavicon";
import { useClickOutside } from "../hooks/useClickOutside";

export function WebSourcesPill() {
  const webSources = useOptionalWebSourcesContext();
  const { navigateToCitation } = useCitationNavigation();
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const close = useCallback(() => setIsOpen(false), []);
  useClickOutside(containerRef, close, isOpen);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen]);

  if (!webSources || !webSources.conversationId) {
    return null;
  }

  const { webSourceDocuments, activeBatch, backgroundProgressSummary } = webSources;

  const hasAny = webSourceDocuments.length > 0 || Boolean(activeBatch);
  if (!hasAny) {
    return null;
  }

  const isWorkingBatch = backgroundProgressSummary.active > 0;

  return (
    <div ref={containerRef} className="relative mx-4 mb-1.5 flex items-center select-none">
      <button
        type="button"
        onClick={() => setIsOpen((v) => !v)}
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        className="inline-flex h-7 items-center gap-1.5 rounded-full border border-black/[0.08] dark:border-white/[0.1] bg-white/85 dark:bg-white/[0.05] hover:bg-neutral-50 dark:hover:bg-white/[0.09] px-2.5 text-[11px] font-medium text-[#464555] dark:text-[#CBD5E1] transition-[background-color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer"
      >
        {isWorkingBatch ? (
          <Loader2
            aria-hidden="true"
            className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none text-[#4F46E5] dark:text-[#818CF8]"
          />
        ) : (
          <Globe aria-hidden="true" className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
        )}
        <span className="tabular-nums">
          {webSourceDocuments.length} nguồn web
        </span>
        {isWorkingBatch ? (
          <span className="text-[#4F46E5] dark:text-[#818CF8] font-semibold tabular-nums">
            · Đang thêm {backgroundProgressSummary.done}/{backgroundProgressSummary.total}
          </span>
        ) : null}
        <ChevronDown
          aria-hidden="true"
          className={`h-3 w-3 opacity-60 transition-transform duration-150 motion-reduce:transition-none ${
            isOpen ? "rotate-180" : ""
          }`}
        />
      </button>

      {isOpen ? (
        <div
          role="dialog"
          aria-label="Nguồn web trong phiên học"
          className="origin-bottom-left absolute bottom-full left-0 z-50 mb-2 w-76 max-w-[calc(100vw-32px)] rounded-2xl border border-black/[0.08] dark:border-white/[0.12] bg-white/95 dark:bg-[#161922]/95 backdrop-blur-xl p-1.5 shadow-xl animate-in fade-in-50 zoom-in-95 duration-150 motion-reduce:animate-none"
        >
          <div className="px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-neutral-400 dark:text-neutral-500">
            Nguồn web trong phiên ({webSourceDocuments.length})
          </div>

          {webSourceDocuments.length === 0 ? (
            <div className="px-2.5 py-4 text-center text-xs text-[#777587] dark:text-neutral-400">
              Đang nạp nguồn web…
            </div>
          ) : (
            <ul className="max-h-60 divide-y divide-black/[0.05] dark:divide-white/[0.06] overflow-y-auto overscroll-contain">
              {webSourceDocuments.map((doc) => {
                const domain = getWebSourceDomain(doc);
                const rawUrl = getWebSourceUrl(doc);
                const displayTitle = getDisplayDocumentTitle(doc.file_name);
                const isHtmlPage = isWebHtmlPageDocument(doc);

                const itemInner = (
                  <>
                    <WebSourceFavicon doc={doc} className="h-7 w-7 rounded-lg" />
                    <span className="min-w-0 flex-1">
                      <span
                        title={doc.file_name}
                        className="block truncate text-xs font-medium text-[#0B1C30] dark:text-[#EFF0F6] group-hover:text-[#4F46E5] dark:group-hover:text-[#A5B4FC]"
                      >
                        {displayTitle}
                      </span>
                      {domain ? (
                        <span className="block truncate text-[10.5px] text-[#777587] dark:text-neutral-400">
                          {domain}
                        </span>
                      ) : null}
                    </span>
                    {isHtmlPage && (
                      <ExternalLink
                        aria-hidden="true"
                        className="h-3 w-3 shrink-0 text-neutral-400 opacity-0 group-hover:opacity-100 transition-opacity"
                      />
                    )}
                  </>
                );

                return (
                  <li key={doc.id}>
                    {isHtmlPage && rawUrl ? (
                      <a
                        href={rawUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => setIsOpen(false)}
                        className="group flex items-center gap-2.5 rounded-xl px-2 py-2 hover:bg-neutral-50 dark:hover:bg-white/[0.05] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5]"
                      >
                        {itemInner}
                      </a>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setIsOpen(false);
                          navigateToCitation({
                            documentId: doc.id,
                            fileName: doc.file_name,
                            pageNo: 1,
                          });
                        }}
                        className="group flex w-full items-center gap-2.5 rounded-xl px-2 py-2 text-left hover:bg-neutral-50 dark:hover:bg-white/[0.05] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer"
                      >
                        {itemInner}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}
