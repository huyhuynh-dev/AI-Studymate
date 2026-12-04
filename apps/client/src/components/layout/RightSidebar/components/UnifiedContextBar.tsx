"use client";

import React, {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";
import {
  BarChart3,
  ChevronDown,
  ExternalLink,
  Eye,
  EyeOff,
  FileQuestion,
  FileText,
  Globe,
  Layers,
  Loader2,
  NotebookPen,
  ShieldCheck,
} from "lucide-react";
import { getDisplayDocumentTitle } from "@/components/conversations/DocumentsTab/shared/document-filename.helper";
import { WebSourceFavicon } from "@/components/conversations/DocumentsTab/shared/WebSourceFavicon";
import { useCitationNavigation } from "@/contexts/CitationNavigationContext";
import { useOptionalWebSourcesContext } from "@/contexts/WebSourcesContext";
import {
  useWorkspaceContextBadge,
  useWorkspaceContextStore,
} from "@/contexts/WorkspaceContextProvider";
import type { ConversationTabId } from "@/contexts/workspace-context.types";
import {
  getWebSourceDomain,
  getWebSourceUrl,
  isWebHtmlPageDocument,
} from "@/lib/web-source-url.helper";
import { useSidebarPopoverCoordinator } from "../hooks/useSidebarPopoverCoordinator";
import {
  computeBoundedPopoverPosition,
  type BoundedPopoverPosition,
} from "../utils/popover-clamp.helper";

function renderTabIcon(tab: ConversationTabId | "global", isExamGuard: boolean) {
  if (isExamGuard) {
    return <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
  }
  switch (tab) {
    case "documents":
      return <FileText className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
    case "summary":
      return <NotebookPen className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
    case "flashcard":
      return <Layers className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
    case "quiz":
      return <FileQuestion className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
    case "analytics":
      return <BarChart3 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
    default:
      return <FileText className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
  }
}

const emptySubscribe = () => () => {};

/**
 * Thanh ngữ cảnh hợp nhất gồm vị trí màn hình đang xem, nút bật/tắt ngữ cảnh
 * và danh sách nguồn web trong phiên (thay thế 2 thanh chồng nhau cũ).
 */
export function UnifiedContextBar({
  hideWhenWordActive = false,
}: {
  hideWhenWordActive?: boolean;
}) {
  const badge = useWorkspaceContextBadge();
  const store = useWorkspaceContextStore();
  const webSources = useOptionalWebSourcesContext();
  const { navigateToCitation } = useCitationNavigation();
  const {
    activePopover,
    openPopover,
    closePopover,
    getContainerRect,
    getHeaderBottom,
  } = useSidebarPopoverCoordinator();

  const isClient = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

  const isSourcesOpen = activePopover === "sources";
  const sourcesBtnRef = useRef<HTMLButtonElement>(null);
  const sourcesPopoverRef = useRef<HTMLDivElement>(null);
  const [popoverPos, setPopoverPos] = useState<BoundedPopoverPosition | null>(
    null,
  );

  const updatePopoverPosition = useCallback(() => {
    if (typeof window === "undefined" || !sourcesBtnRef.current) return;
    const triggerRect = sourcesBtnRef.current.getBoundingClientRect();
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
        estimatedHeight: 280,
        headerBottom: getHeaderBottom(),
        preferredPlacement: "top",
        align: "left",
      }),
    );
  }, [getContainerRect, getHeaderBottom]);

  useEffect(() => {
    if (!isSourcesOpen) return;

    const raf = window.requestAnimationFrame(() => {
      updatePopoverPosition();
    });

    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;
      if (
        sourcesPopoverRef.current?.contains(target) ||
        sourcesBtnRef.current?.contains(target)
      ) {
        return;
      }
      closePopover("sources");
    };

    const handleViewportChange = () => updatePopoverPosition();
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("touchstart", handlePointerDown);
    window.addEventListener("resize", handleViewportChange);

    return () => {
      window.cancelAnimationFrame(raf);
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("touchstart", handlePointerDown);
      window.removeEventListener("resize", handleViewportChange);
    };
  }, [isSourcesOpen, closePopover, updatePopoverPosition]);

  const showWorkspaceContext =
    Boolean(badge && store) &&
    !(hideWhenWordActive && badge?.isWordActive && badge?.enabled);

  const webDocs = webSources?.webSourceDocuments ?? [];
  const activeBatch = webSources?.activeBatch ?? null;
  const progressSummary = webSources?.backgroundProgressSummary ?? {
    active: 0,
    done: 0,
    total: 0,
  };
  const showWebSources = Boolean(
    webSources?.conversationId && (webDocs.length > 0 || activeBatch),
  );

  if (!showWorkspaceContext && !showWebSources) {
    return null;
  }

  const isWorkingBatch = progressSummary.active > 0;
  const toneClass =
    badge && !badge.enabled
      ? "border-black/[0.08] dark:border-white/[0.1] bg-neutral-100/80 dark:bg-white/[0.04] text-neutral-500 dark:text-neutral-400"
      : badge?.isExamGuard
        ? "border-amber-500/30 bg-amber-50/90 dark:bg-amber-500/10 text-amber-800 dark:text-amber-300"
        : "border-indigo-500/20 bg-indigo-50/75 dark:bg-[#4F46E5]/15 text-[#4F46E5] dark:text-[#A5B4FC]";

  return (
    <div className="mx-4 mb-1.5 flex flex-wrap items-center justify-between gap-1.5 select-none">
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
        {showWebSources && (
          <button
            ref={sourcesBtnRef}
            type="button"
            onClick={() => {
              if (isSourcesOpen) {
                closePopover("sources");
              } else {
                updatePopoverPosition();
                openPopover("sources");
              }
            }}
            aria-expanded={isSourcesOpen}
            aria-haspopup="dialog"
            className="inline-flex h-7 max-w-full cursor-pointer items-center gap-1.5 rounded-full border border-black/[0.08] dark:border-white/[0.1] bg-white/85 dark:bg-white/[0.05] px-2.5 text-[11px] font-medium text-[#464555] dark:text-[#CBD5E1] transition-[background-color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none hover:bg-neutral-50 dark:hover:bg-white/[0.09] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5]"
          >
            {isWorkingBatch ? (
              <Loader2
                aria-hidden="true"
                className="h-3.5 w-3.5 shrink-0 animate-spin motion-reduce:animate-none text-[#4F46E5] dark:text-[#818CF8]"
              />
            ) : (
              <Globe
                aria-hidden="true"
                className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
              />
            )}
            <span className="truncate tabular-nums">
              {webDocs.length} nguồn web
            </span>
            {isWorkingBatch ? (
              <span className="shrink-0 font-semibold tabular-nums text-[#4F46E5] dark:text-[#818CF8]">
                · {progressSummary.done}/{progressSummary.total}
              </span>
            ) : null}
            <ChevronDown
              aria-hidden="true"
              className={`h-3 w-3 shrink-0 opacity-60 transition-transform duration-150 motion-reduce:transition-none ${
                isSourcesOpen ? "rotate-180" : ""
              }`}
            />
          </button>
        )}

        {showWorkspaceContext && badge && (
          <div
            title={
              badge.enabled
                ? `${badge.title} (AI tự nhận biết vị trí này khi bạn gửi câu hỏi)`
                : "Đã tạm tắt gửi ngữ cảnh màn hình cho AI"
            }
            className={`inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${toneClass}`}
          >
            {renderTabIcon(badge.tab, badge.enabled && badge.isExamGuard)}
            <span
              className={`truncate ${!badge.enabled ? "line-through opacity-75" : ""}`}
            >
              {badge.enabled ? badge.label : "Đã tắt ngữ cảnh màn hình"}
            </span>
            {badge.enabled && badge.isExamGuard && (
              <span className="shrink-0 rounded-full bg-amber-500/15 px-1.5 py-0.2 text-[9.5px] font-bold uppercase tracking-wide">
                Exam Guard
              </span>
            )}
          </div>
        )}
      </div>

      {showWorkspaceContext && badge && store && (
        <button
          type="button"
          onClick={() => store.setEnabled(!badge.enabled)}
          aria-pressed={badge.enabled}
          aria-label={
            badge.enabled
              ? "Tạm tắt gửi ngữ cảnh màn hình cho AI"
              : "Bật gửi ngữ cảnh màn hình cho AI"
          }
          title={
            badge.enabled
              ? "Nhấn để tạm tắt gửi ngữ cảnh màn hình"
              : "Nhấn để bật lại ngữ cảnh màn hình"
          }
          className="inline-flex h-6.5 shrink-0 cursor-pointer items-center gap-1 rounded-full border border-black/[0.08] dark:border-white/[0.1] bg-white/85 dark:bg-white/[0.05] px-2 text-[10.5px] font-semibold text-neutral-600 dark:text-neutral-300 hover:border-indigo-400/50 hover:text-[#4F46E5] dark:hover:text-[#818CF8] active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-[#4F46E5] transition-[color,border-color,transform] duration-150 motion-reduce:transition-none"
        >
          {badge.enabled ? (
            <>
              <Eye className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span className="@[360px]/sidebar:hidden">Đang bật</span>
              <span className="hidden @[360px]/sidebar:inline">
                Ngữ cảnh: Bật
              </span>
            </>
          ) : (
            <>
              <EyeOff className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span className="@[360px]/sidebar:hidden">Đã tắt</span>
              <span className="hidden @[360px]/sidebar:inline">
                Ngữ cảnh: Tắt
              </span>
            </>
          )}
        </button>
      )}

      {/* Popover danh sách nguồn web qua Portal (giới hạn gọn trong sidebar) */}
      {isSourcesOpen &&
        isClient &&
        popoverPos &&
        createPortal(
          <div
            ref={sourcesPopoverRef}
            role="dialog"
            aria-label="Nguồn web trong phiên học"
            style={{
              position: "fixed",
              top: `${popoverPos.top}px`,
              left: `${popoverPos.left}px`,
              width: `${popoverPos.width}px`,
              transformOrigin: popoverPos.transformOrigin,
            }}
            className="z-[80] rounded-2xl border border-black/[0.08] dark:border-white/[0.12] bg-white/95 dark:bg-[#161922]/95 backdrop-blur-xl p-1.5 shadow-xl vt-sidebar-popover select-none"
          >
            <div className="px-2.5 py-1.5 text-[11px] font-semibold tabular-nums uppercase tracking-[0.06em] text-neutral-500 dark:text-neutral-400">
              Nguồn web trong phiên ({webDocs.length})
            </div>

            {webDocs.length === 0 ? (
              <div className="px-2.5 py-4 text-center text-xs text-[#777587] dark:text-neutral-400">
                Đang nạp nguồn web…
              </div>
            ) : (
              <ul
                style={{
                  maxHeight: `${Math.min(240, Math.max(120, popoverPos.maxHeight - 40))}px`,
                }}
                className="divide-y divide-black/[0.05] dark:divide-white/[0.06] overflow-y-auto overscroll-contain"
              >
                {webDocs.map((doc) => {
                  const domain = getWebSourceDomain(doc);
                  const rawUrl = getWebSourceUrl(doc);
                  const displayTitle = getDisplayDocumentTitle(doc.file_name);
                  const isHtmlPage = isWebHtmlPageDocument(doc);

                  const itemInner = (
                    <>
                      <WebSourceFavicon
                        doc={doc}
                        className="h-7 w-7 rounded-lg"
                      />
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
                          onClick={() => closePopover("sources")}
                          className="group flex items-center gap-2.5 rounded-xl px-2 py-2 hover:bg-neutral-50 dark:hover:bg-white/[0.05] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5]"
                        >
                          {itemInner}
                        </a>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            closePopover("sources");
                            navigateToCitation({
                              documentId: doc.id,
                              fileName: doc.file_name,
                              pageNo: 1,
                            });
                          }}
                          className="group flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-2 py-2 text-left hover:bg-neutral-50 dark:hover:bg-white/[0.05] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5]"
                        >
                          {itemInner}
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>,
          document.body,
        )}
    </div>
  );
}
