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
  FileEdit,
  FileQuestion,
  FileText,
  GitPullRequest,
  Globe,
  Layers,
  Loader2,
  NotebookPen,
  ShieldCheck,
  X,
} from "lucide-react";
import { getDisplayDocumentTitle } from "@/components/conversations/DocumentsTab/shared/document-filename.helper";
import { WebSourceFavicon } from "@/components/conversations/DocumentsTab/shared/WebSourceFavicon";
import { useCitationNavigation } from "@/contexts/CitationNavigationContext";
import { useOptionalWebSourcesContext } from "@/contexts/WebSourcesContext";
import type { WordAgentChangeMode } from "@/contexts/WordAgentContext";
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
import type { DocumentItem } from "@/types/document";
import { useSidebarPopoverCoordinator } from "../hooks/useSidebarPopoverCoordinator";
import {
  computeBoundedPopoverPosition,
  type BoundedPopoverPosition,
} from "../utils/popover-clamp.helper";
import { ToggleSwitch } from "./ToggleSwitch";

export interface ComposerContextHeaderProps {
  isWordActive?: boolean;
  wordDocument?: DocumentItem | null;
  wordChangeMode?: WordAgentChangeMode;
  onWordChangeMode?: (mode: WordAgentChangeMode) => void;
  wordSelectedText?: string | null;
  onClearWordSelection?: () => void;
}

function renderTabIcon(tab: ConversationTabId | "global", isExamGuard: boolean) {
  if (isExamGuard) {
    return (
      <ShieldCheck
        className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400"
        aria-hidden="true"
      />
    );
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
 * Dải Context Header hợp nhất gắn trực tiếp ở mép trên bên trong khung Unified Composer.
 * Tự động thích ứng giữa ngữ cảnh không gian học (Tab + Nguồn web + Công tắc ngữ cảnh)
 * và ngữ cảnh soạn thảo Word (.docx + chế độ Đề xuất / Sửa trực tiếp + đoạn đang chọn).
 */
export function ComposerContextHeader({
  isWordActive = false,
  wordDocument = null,
  wordChangeMode = "tracked",
  onWordChangeMode,
  wordSelectedText,
  onClearWordSelection,
}: ComposerContextHeaderProps) {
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

  const showWordMode = Boolean(
    isWordActive && wordDocument && onWordChangeMode,
  );
  const showWorkspaceContext = Boolean(badge && store) && !showWordMode;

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

  if (!showWordMode && !showWorkspaceContext && !showWebSources) {
    return null;
  }

  const isWorkingBatch = progressSummary.active > 0;
  const clippedSelection = wordSelectedText?.trim() ?? "";

  const webSourcesButton = showWebSources ? (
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
      title="Xem danh sách nguồn web trong phiên học"
      className="inline-flex h-5 max-w-full shrink-0 cursor-pointer items-center gap-1 rounded-md px-1.5 text-[10.5px] font-medium text-[#5E5C6E] dark:text-[#9DA3AF] transition-colors hover:bg-black/[0.04] dark:hover:bg-white/[0.07] hover:text-[#0B1C30] dark:hover:text-white focus-visible:outline-2 focus-visible:outline-[#4F46E5]"
    >
      {isWorkingBatch ? (
        <Loader2
          aria-hidden="true"
          className="h-3 w-3 shrink-0 animate-spin motion-reduce:animate-none text-[#4F46E5] dark:text-[#818CF8]"
        />
      ) : (
        <Globe
          aria-hidden="true"
          className="h-3 w-3 shrink-0 text-slate-500 dark:text-slate-400"
        />
      )}
      <span className="truncate tabular-nums">
        {webDocs.length} web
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
  ) : null;

  return (
    <div className="rounded-t-[17px] border-b border-[#E5EEFF]/90 dark:border-white/[0.08] bg-[#F8FAFC] dark:bg-white/[0.025] px-2.5 py-1 select-none">
      {showWordMode && wordDocument && onWordChangeMode ? (
        <div className="space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
            <div className="flex min-w-[175px] flex-1 items-center gap-1.5 text-[11px]">
              <FileText
                className="h-3.5 w-3.5 shrink-0 text-[#4F46E5] dark:text-[#818CF8]"
                aria-hidden="true"
              />
              <span
                title={`AI Agent đang kết nối trực tiếp với ${wordDocument.file_name}`}
                className="truncate font-semibold text-[#0B1C30] dark:text-neutral-100"
              >
                {wordDocument.file_name}
              </span>
              {badge?.isWordActive && badge.pageLabel && (
                <span className="shrink-0 tabular-nums text-[10.5px] font-medium text-[#777587] dark:text-[#9DA3AF]">
                  · {badge.pageLabel}
                </span>
              )}
              {webSourcesButton && (
                <>
                  <span className="text-slate-300 dark:text-neutral-700" aria-hidden="true">
                    ·
                  </span>
                  {webSourcesButton}
                </>
              )}
            </div>

            <div
              role="group"
              aria-label="Chế độ AI chỉnh sửa tài liệu Word"
              className="inline-flex shrink-0 items-center rounded-lg border border-black/[0.07] dark:border-white/[0.1] bg-white dark:bg-[#12151C] p-0.5"
            >
              <button
                type="button"
                onClick={() => onWordChangeMode("tracked")}
                aria-pressed={wordChangeMode === "tracked"}
                title="Mọi thay đổi được đánh dấu Tracked Changes để bạn Chấp nhận hoặc Từ chối"
                className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10.5px] font-semibold transition-[color,background-color] duration-150 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-[#4F46E5] cursor-pointer ${
                  wordChangeMode === "tracked"
                    ? "bg-[#4F46E5] text-white"
                    : "text-[#5E5C6E] dark:text-neutral-300 hover:text-[#0B1C30] dark:hover:text-white"
                }`}
              >
                <GitPullRequest className="h-3 w-3" aria-hidden="true" />
                <span>Đề xuất</span>
              </button>

              <button
                type="button"
                onClick={() => onWordChangeMode("direct")}
                aria-pressed={wordChangeMode === "direct"}
                title="AI áp dụng trực tiếp vào nội dung bản nháp (bấm Lưu để ghi đè)"
                className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10.5px] font-semibold transition-[color,background-color] duration-150 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-[#4F46E5] cursor-pointer ${
                  wordChangeMode === "direct"
                    ? "bg-emerald-600 text-white"
                    : "text-[#5E5C6E] dark:text-neutral-300 hover:text-[#0B1C30] dark:hover:text-white"
                }`}
              >
                <FileEdit className="h-3 w-3" aria-hidden="true" />
                <span className="hidden @[340px]/sidebar:inline">Sửa trực tiếp</span>
                <span className="@[340px]/sidebar:hidden">Trực tiếp</span>
              </button>
            </div>
          </div>

          {clippedSelection && (
            <div className="flex items-center justify-between gap-2 border-l-2 border-[#4F46E5] bg-white/80 dark:bg-white/[0.04] pl-2 pr-1 py-0.5 text-[11px] text-[#464555] dark:text-neutral-200 rounded-r-md">
              <p className="min-w-0 truncate">
                <span className="font-semibold text-[#4F46E5] dark:text-[#A5B4FC]">
                  Đoạn đang chọn:{" "}
                </span>
                <span className="italic">“{clippedSelection}”</span>
              </p>
              {onClearWordSelection && (
                <button
                  type="button"
                  onClick={onClearWordSelection}
                  aria-label="Bỏ ngữ cảnh đoạn đang chọn"
                  title="Bỏ đoạn đang chọn"
                  className="shrink-0 rounded-md p-0.5 text-neutral-400 hover:bg-black/[0.05] dark:hover:bg-white/[0.08] hover:text-neutral-700 dark:hover:text-neutral-200 focus-visible:outline-2 focus-visible:outline-[#4F46E5] cursor-pointer"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="flex items-center justify-between gap-2 min-h-5">
          <div className="flex min-w-0 flex-1 items-center gap-1.5 text-[10.5px] text-[#464555] dark:text-[#CBD5E1]">
            {showWorkspaceContext && badge && (
              <div
                title={
                  badge.enabled
                    ? `${badge.title} (AI tự nhận biết vị trí này khi bạn gửi câu hỏi)`
                    : "Đã tạm tắt gửi ngữ cảnh màn hình cho AI"
                }
                className={`inline-flex min-w-0 items-center gap-1.5 font-medium ${
                  !badge.enabled ? "opacity-55" : ""
                }`}
              >
                <span className="text-[#5E5C6E] dark:text-[#9DA3AF]">
                  {renderTabIcon(badge.tab, badge.enabled && badge.isExamGuard)}
                </span>
                <span
                  className={`truncate ${
                    !badge.enabled
                      ? "line-through text-[#777587] dark:text-neutral-500"
                      : badge.isExamGuard
                        ? "text-amber-700 dark:text-amber-300 font-semibold"
                        : "text-[#0B1C30] dark:text-[#EFF0F6]"
                  }`}
                >
                  {badge.enabled ? badge.label : "Đã tắt ngữ cảnh"}
                </span>
                {badge.enabled && badge.isExamGuard && (
                  <span className="shrink-0 rounded-full bg-amber-500/15 px-1.5 py-0.2 text-[9.5px] font-bold uppercase tracking-wide text-amber-700 dark:text-amber-300">
                    Exam
                  </span>
                )}
              </div>
            )}

            {showWorkspaceContext && badge && showWebSources && (
              <span
                aria-hidden="true"
                className="shrink-0 text-slate-300 dark:text-neutral-700"
              >
                ·
              </span>
            )}

            {webSourcesButton}
          </div>

          {showWorkspaceContext && badge && store && (
            <div className="flex shrink-0 items-center gap-1.5">
              <span className="hidden @[360px]/sidebar:inline text-[10.5px] font-medium text-[#5E5C6E] dark:text-[#9DA3AF]">
                Ngữ cảnh
              </span>
              <ToggleSwitch
                size="sm"
                checked={badge.enabled}
                onChange={() => store.setEnabled(!badge.enabled)}
                label={
                  badge.enabled
                    ? "Tạm tắt gửi ngữ cảnh màn hình cho AI"
                    : "Bật gửi ngữ cảnh màn hình cho AI"
                }
              />
            </div>
          )}
        </div>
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
