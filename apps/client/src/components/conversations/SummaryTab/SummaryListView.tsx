"use client";

import React, { useMemo, useRef, useState } from "react";
import {
  Plus,
  Search,
  Clock,
  MoreVertical,
  Edit2,
  Trash2,
  FileDown,
  ArrowRight,
  NotebookPen,
  Loader2,
  FileText,
  Layers,
} from "lucide-react";
import type { DocumentItem, SummaryItem, SummaryMode } from "@/types";
import { useIsFinePointer } from "@/hooks/useIsFinePointer";
import { StudyMateAiIcon } from "@/components/ui/StudyMateAiIcon";
import {
  ConfirmDialog,
  FloatingActionMenu,
  FloatingActionMenuItem,
  ModalFooter,
  ModalHeader,
  ModalShell,
  computeFloatingMenuPosition,
  type FloatingMenuPosition,
} from "@/components/ui";
import ConversationTabHeader from "@/components/conversations/ConversationTabHeader";
import { extractNotePreviewText, getNoteDisplayTitle } from "./noteHelpers";

const CARD_SQUIRCLE_STYLE: React.CSSProperties = {
  cornerShape: "squircle",
} as React.CSSProperties;

function formatSummaryDate(value?: string): string {
  if (!value) return "Vừa cập nhật";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "Vừa cập nhật";
  return parsed.toLocaleDateString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit",
  });
}

interface SummaryListViewProps {
  summaries: SummaryItem[];
  documents?: DocumentItem[];
  onSelectSummary: (summaryId: string) => void;
  onCreateManual: () => void;
  onCreateAi: () => void;
  onRenameSummary: (summaryId: string, newTitle: string) => void | Promise<void>;
  onDeleteSummary: (summaryId: string) => void | Promise<void>;
  onExportPdf?: (summaryId: string) => void;
  onNotify?: (variant: "success" | "error", message: string) => void;
  isCreatingNote?: boolean;
  isExportingPdf?: boolean;
  hasDocuments?: boolean;
  hasReadyDocuments?: boolean;
}

type SourceFilter = "all" | "manual" | "ai";

const MODE_LABELS: Record<SummaryMode, string> = {
  study_guide: "Hồ sơ ôn thi",
  key_takeaways: "Dàn ý cốt lõi",
  qa_style: "Hỏi & Đáp",
};

function isAiSummaryItem(item: SummaryItem): boolean {
  if (item.source === "manual") return false;
  if (item.source === "ai") return true;
  return Boolean(item.documentId || item.sourceMeta);
}

export default function SummaryListView({
  summaries,
  documents = [],
  onSelectSummary,
  onCreateManual,
  onCreateAi,
  onRenameSummary,
  onDeleteSummary,
  onExportPdf,
  onNotify,
  isCreatingNote = false,
  isExportingPdf = false,
  hasDocuments = false,
  hasReadyDocuments = false,
}: SummaryListViewProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>("all");
  const [activeMenu, setActiveMenu] = useState<{
    item: SummaryItem;
    position: FloatingMenuPosition;
  } | null>(null);

  // Modal rename state
  const [renameTarget, setRenameTarget] = useState<SummaryItem | null>(null);
  const [renameTitle, setRenameTitle] = useState("");
  const [isSavingRename, setIsSavingRename] = useState(false);
  const [renameError, setRenameError] = useState<string | null>(null);
  const renameInputRef = useRef<HTMLInputElement>(null);

  // Modal delete state
  const [deleteTarget, setDeleteTarget] = useState<SummaryItem | null>(null);

  const documentNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const doc of documents) {
      map.set(doc.id, doc.file_name);
    }
    return map;
  }, [documents]);

  const { manualCount, aiCount } = useMemo(() => {
    let manual = 0;
    let ai = 0;
    for (const item of summaries) {
      if (isAiSummaryItem(item)) ai += 1;
      else manual += 1;
    }
    return { manualCount: manual, aiCount: ai };
  }, [summaries]);

  // Lọc ghi chú theo phân loại (Ghi chú / Tóm tắt AI) + tiêu đề + nội dung
  const filteredSummaries = useMemo(() => {
    const query = searchQuery.toLowerCase().trim();
    return summaries.filter((item) => {
      const itemIsAi = isAiSummaryItem(item);
      if (sourceFilter === "manual" && itemIsAi) return false;
      if (sourceFilter === "ai" && !itemIsAi) return false;

      if (!query) return true;
      const displayTitle = getNoteDisplayTitle(item.title).toLowerCase();
      const previewText = extractNotePreviewText(item.contentJson).toLowerCase();
      const docName =
        (item.document?.fileName ||
          (item.documentId ? documentNameById.get(item.documentId) : "") ||
          item.sourceMeta?.documentNames?.join(" ") ||
          "").toLowerCase();
      return (
        displayTitle.includes(query) ||
        previewText.includes(query) ||
        docName.includes(query)
      );
    });
  }, [summaries, sourceFilter, searchQuery, documentNameById]);

  const handleToggleMenu = (
    item: SummaryItem,
    event: React.MouseEvent<HTMLButtonElement>,
  ) => {
    event.stopPropagation();
    if (activeMenu?.item.id === item.id) {
      setActiveMenu(null);
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    setActiveMenu({
      item,
      position: computeFloatingMenuPosition(rect, {
        menuWidth: 184,
        menuHeight: onExportPdf ? 140 : 96,
      }),
    });
  };

  const handleOpenRename = (item: SummaryItem) => {
    setActiveMenu(null);
    setRenameTarget(item);
    setRenameTitle(item.title);
    setRenameError(null);
    setIsSavingRename(false);
  };

  const handleSaveRename = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renameTarget || isSavingRename) return;
    const trimmed = renameTitle.trim();
    if (!trimmed) {
      setRenameError("Tiêu đề ghi chú không được để trống.");
      return;
    }

    setIsSavingRename(true);
    setRenameError(null);
    try {
      await onRenameSummary(renameTarget.id, trimmed);
      setRenameTarget(null);
      onNotify?.("success", "Đã đổi tên ghi chú.");
    } catch (err: unknown) {
      setRenameError(
        err instanceof Error && err.message.trim()
          ? err.message
          : "Không thể đổi tên ghi chú. Vui lòng thử lại.",
      );
    } finally {
      setIsSavingRename(false);
    }
  };

  const handleOpenDelete = (item: SummaryItem) => {
    setActiveMenu(null);
    setDeleteTarget(item);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const targetId = deleteTarget.id;
    await onDeleteSummary(targetId);
    setDeleteTarget(null);
    onNotify?.("success", "Đã xóa ghi chú.");
  };

  const aiButtonTooltip = !hasDocuments
    ? "Cần tải tài liệu lên trước để AI tóm tắt"
    : !hasReadyDocuments
      ? "Đang chờ tài liệu hoàn tất trích xuất văn bản"
      : "Tạo bản tóm tắt tự động từ tài liệu bằng AI";

  const isFinePointer = useIsFinePointer();

  return (
    <div
      onScroll={() => {
        if (activeMenu) setActiveMenu(null);
      }}
      className="flex min-h-0 w-full flex-1 flex-col overflow-y-auto overscroll-y-contain p-4 pb-[max(5.5rem,calc(env(safe-area-inset-bottom)+4.5rem))] sm:p-6 sm:pb-24"
    >
      <div className="flex flex-col gap-6">
        <ConversationTabHeader
          title="Ghi chú & Tóm tắt"
          count={filteredSummaries.length}
          description={
            sourceFilter === "manual"
              ? `Hiển thị ${filteredSummaries.length} của ${summaries.length} ghi chú`
              : sourceFilter === "ai"
                ? `Hiển thị ${filteredSummaries.length} của ${summaries.length} bản tóm tắt AI`
                : undefined
          }
          search={{
            value: searchQuery,
            onChange: setSearchQuery,
            placeholder: "Tìm kiếm ghi chú…",
            ariaLabel: "Tìm kiếm ghi chú",
          }}
          filterSlot={
            <div className="inline-flex max-w-full flex-wrap items-center gap-0.5 rounded-full border border-black/[0.06] dark:border-white/[0.08] bg-black/[0.035] dark:bg-white/[0.05] p-1">
              <button
                type="button"
                onClick={() => setSourceFilter("all")}
                aria-pressed={sourceFilter === "all"}
                className={`flex h-8 items-center gap-1.5 rounded-full px-2.5 sm:px-3 text-[11px] sm:text-xs font-semibold transition-[background-color,color,box-shadow] duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer ${
                  sourceFilter === "all"
                    ? "bg-white dark:bg-[#232838] text-indigo-600 dark:text-indigo-400 shadow-[0_1px_3px_rgba(15,23,42,0.08)]"
                    : "text-text-muted hover:text-text-primary"
                }`}
              >
                <Layers aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                <span>Tất cả</span>
              </button>

              <button
                type="button"
                onClick={() => setSourceFilter("manual")}
                aria-pressed={sourceFilter === "manual"}
                className={`flex h-8 items-center gap-1.5 rounded-full px-2.5 sm:px-3 text-[11px] sm:text-xs font-semibold transition-[background-color,color,box-shadow] duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer ${
                  sourceFilter === "manual"
                    ? "bg-white dark:bg-[#232838] text-emerald-700 dark:text-emerald-400 shadow-[0_1px_3px_rgba(15,23,42,0.08)]"
                    : "text-text-muted hover:text-text-primary"
                }`}
              >
                <NotebookPen aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                <span>
                  Ghi chú (<span className="tabular-nums">{manualCount}</span>)
                </span>
              </button>

              <button
                type="button"
                onClick={() => setSourceFilter("ai")}
                aria-pressed={sourceFilter === "ai"}
                className={`flex h-8 items-center gap-1.5 rounded-full px-2.5 sm:px-3 text-[11px] sm:text-xs font-semibold transition-[background-color,color,box-shadow] duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer ${
                  sourceFilter === "ai"
                    ? "bg-white dark:bg-[#232838] text-indigo-600 dark:text-indigo-400 shadow-[0_1px_3px_rgba(15,23,42,0.08)]"
                    : "text-text-muted hover:text-text-primary"
                }`}
              >
                <StudyMateAiIcon variant="simple" className="h-3.5 w-3.5 shrink-0" />
                <span>
                  Tóm tắt AI (<span className="tabular-nums">{aiCount}</span>)
                </span>
              </button>
            </div>
          }
          actions={
            <>
              <button
                type="button"
                onClick={onCreateAi}
                disabled={!hasReadyDocuments}
                aria-label="Tóm tắt bằng AI"
                title={aiButtonTooltip}
                className="inline-flex h-10 sm:h-9 items-center gap-1.5 rounded-full border border-indigo-500/20 bg-indigo-500/[0.08] hover:bg-indigo-500/[0.14] px-3.5 text-xs sm:text-sm font-semibold text-indigo-700 dark:text-indigo-300 shadow-2xs active:scale-[0.97] transition-[background-color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer shrink-0 disabled:opacity-45 disabled:pointer-events-none"
              >
                <StudyMateAiIcon
                  variant="simple"
                  className="h-4 w-4 text-[#4F46E5] dark:text-[#818CF8]"
                />
                <span className="hidden sm:inline">Tóm tắt AI</span>
                <span className="sm:hidden">AI</span>
              </button>

              <button
                type="button"
                onClick={onCreateManual}
                disabled={isCreatingNote}
                className="inline-flex h-10 sm:h-9 items-center gap-1.5 rounded-full bg-[#4F46E5] hover:bg-[#4338CA] px-4 text-xs sm:text-sm font-semibold text-white shadow-xs shadow-indigo-500/20 active:scale-[0.97] transition-[background-color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] focus-visible:ring-offset-2 cursor-pointer shrink-0 disabled:opacity-60 disabled:pointer-events-none"
              >
                {isCreatingNote ? (
                  <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin motion-reduce:animate-none" />
                ) : (
                  <Plus aria-hidden="true" className="h-4 w-4 stroke-[2.25]" />
                )}
                <span className="hidden sm:inline">Tạo ghi chú mới</span>
                <span className="sm:hidden">Tạo mới</span>
              </button>
            </>
          }
        />

        {/* Grid Danh sách các trang ghi chú */}
        {filteredSummaries.length === 0 ? (
          <div className="flex h-64 flex-col items-center justify-center rounded-[22px] border border-dashed border-black/[0.08] dark:border-white/[0.1] bg-black/[0.02] dark:bg-white/[0.02] p-8 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-[16px] bg-white dark:bg-[#1A1E29] shadow-2xs border border-black/[0.05] dark:border-white/[0.08] text-text-muted mb-3">
              <Search aria-hidden="true" className="h-6 w-6" />
            </div>
            <h3 className="text-sm font-semibold text-text-primary">
              Không tìm thấy mục nào
            </h3>
            <p className="mt-1 text-xs text-text-muted max-w-sm">
              {searchQuery
                ? `Không có nội dung nào khớp với từ khóa “${searchQuery}”.`
                : sourceFilter === "manual"
                  ? "Chưa có trang ghi chú tự viết nào trong phiên học này."
                  : sourceFilter === "ai"
                    ? "Chưa có bản tóm tắt AI nào được tạo trong phiên học này."
                    : "Chưa có ghi chú nào được tạo trong phiên học này."}
            </p>
            {(searchQuery || sourceFilter !== "all") && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setSourceFilter("all");
                }}
                className="mt-3 rounded-full px-3 py-1.5 text-xs font-semibold text-[#4F46E5] dark:text-[#818CF8] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer"
              >
                Xem tất cả ({summaries.length})
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filteredSummaries.map((item) => {
              const displayTitle = getNoteDisplayTitle(item.title);
              const preview = extractNotePreviewText(item.contentJson);
              const isMenuOpen = activeMenu?.item.id === item.id;
              const isAi = isAiSummaryItem(item);
              const modeLabel = item.sourceMeta?.mode
                ? MODE_LABELS[item.sourceMeta.mode]
                : null;
              const docNames = item.sourceMeta?.documentNames?.filter(Boolean) ?? [];
              const docTooltip = docNames.length > 0 ? docNames.join(", ") : undefined;
              const docLabel =
                item.document?.fileName ||
                (item.documentId ? documentNameById.get(item.documentId) : undefined) ||
                (docNames.length > 1
                  ? `${docNames[0]} (+${docNames.length - 1})`
                  : docNames[0]) ||
                (item.sourceMeta?.scope === "conversation"
                  ? "Toàn bộ tài liệu"
                  : undefined);

              return (
                <article
                  key={item.id}
                  style={CARD_SQUIRCLE_STYLE}
                  className="cv-auto group relative flex min-w-0 flex-col justify-between rounded-[22px] border border-black/[0.06] dark:border-white/[0.08] bg-white dark:bg-[#161922] p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03),0_4px_16px_-4px_rgba(15,23,42,0.06)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] [@media(hover:hover)]:hover:-translate-y-0.5 [@media(hover:hover)]:hover:border-indigo-500/25 dark:[@media(hover:hover)]:hover:border-indigo-400/35 [@media(hover:hover)]:hover:shadow-[0_12px_28px_-8px_rgba(79,70,229,0.12),0_2px_6px_-1px_rgba(15,23,42,0.04)] dark:[@media(hover:hover)]:hover:bg-[#1B1F2A] active:scale-[0.99] transition-[transform,box-shadow,border-color,background-color] duration-200 ease-[var(--ease-apple)] motion-reduce:transition-none motion-reduce:hover:translate-y-0"
                >
                  {/* Stretched accessible card trigger */}
                  <button
                    type="button"
                    onClick={() => onSelectSummary(item.id)}
                    aria-label={`Mở ${isAi ? "tóm tắt AI" : "ghi chú"} ${displayTitle}`}
                    className="absolute inset-0 rounded-[22px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer"
                  />

                  <div className="pointer-events-none min-w-0">
                    {/* Top row: Concentric Icon Squircle + Source Pill + Menu 3 chấm */}
                    <div className="flex items-start justify-between gap-2 mb-3">
                      <div className="flex items-center gap-2 min-w-0">
                        <div
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px] transition-colors duration-150 motion-reduce:transition-none ${
                            isAi
                              ? "bg-indigo-500/10 text-[#4F46E5] dark:bg-indigo-500/15 dark:text-[#A5B4FC] group-hover:bg-[#4F46E5] group-hover:text-white"
                              : "bg-emerald-500/10 text-[#006C49] dark:bg-emerald-500/15 dark:text-[#34D399] group-hover:bg-emerald-600 group-hover:text-white"
                          }`}
                        >
                          {isAi ? (
                            <StudyMateAiIcon variant="simple" className="h-4.5 w-4.5" />
                          ) : (
                            <NotebookPen aria-hidden="true" className="h-4.5 w-4.5" />
                          )}
                        </div>

                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold tracking-tight ${
                            isAi
                              ? "bg-indigo-500/[0.08] text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300"
                              : "bg-emerald-500/[0.08] text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                          }`}
                        >
                          {isAi ? "Tóm tắt AI" : "Ghi chú"}
                        </span>
                      </div>

                      <button
                        type="button"
                        data-menu-trigger="true"
                        onClick={(e) => handleToggleMenu(item, e)}
                        aria-label={`Tùy chọn cho ${displayTitle}`}
                        aria-haspopup="menu"
                        aria-expanded={isMenuOpen}
                        title="Tùy chọn"
                        className="pointer-events-auto relative z-10 -mr-1 -mt-0.5 flex h-10 w-10 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-full text-text-muted hover:bg-black/[0.05] dark:hover:bg-white/[0.08] hover:text-text-primary active:scale-[0.97] transition-[background-color,color,transform] duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer"
                      >
                        <MoreVertical aria-hidden="true" className="h-4 w-4" />
                      </button>
                    </div>

                    {/* Title — line-height rộng tránh cắt dấu tiếng Việt */}
                    <h3
                      title={displayTitle}
                      className="font-heading text-[15px] font-bold leading-[1.4] tracking-[-0.01em] text-text-primary group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors line-clamp-2 [overflow-wrap:anywhere]"
                    >
                      {displayTitle}
                    </h3>

                    {/* Concentric Apple Tonal Well: Metadata AI + Preview Snippet */}
                    <div className="mt-3 rounded-[14px] bg-[#F8F9FF]/90 dark:bg-white/[0.035] px-3.5 py-2.5">
                      {isAi && (modeLabel || docLabel) && (
                        <div className="mb-1.5 flex min-w-0 flex-wrap items-center gap-1.5 text-[11px] text-text-muted">
                          {modeLabel && (
                            <span className="inline-flex shrink-0 items-center rounded-md bg-white/90 dark:bg-white/[0.06] px-1.5 py-0.5 font-medium text-text-secondary shadow-2xs">
                              {modeLabel}
                            </span>
                          )}
                          {docLabel && (
                            <span
                              title={docTooltip ?? docLabel}
                              className="inline-flex min-w-0 max-w-full items-center gap-1 rounded-md bg-black/[0.035] dark:bg-white/[0.05] px-1.5 py-0.5 text-text-muted"
                            >
                              <FileText aria-hidden="true" className="h-3 w-3 shrink-0" />
                              <span className="truncate">{docLabel}</span>
                            </span>
                          )}
                        </div>
                      )}

                      <p className="text-xs leading-relaxed text-text-muted line-clamp-3 [overflow-wrap:anywhere]">
                        {preview}
                      </p>
                    </div>
                  </div>

                  {/* Card Footer: Cập nhật gần nhất + Nút mở */}
                  <div className="pointer-events-none mt-3.5 flex items-center justify-between gap-2 border-t border-black/[0.05] dark:border-white/[0.06] pt-3 text-[11px] text-text-muted">
                    <div className="flex min-w-0 items-center gap-1.5 tabular-nums">
                      <Clock aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{formatSummaryDate(item.updatedAt)}</span>
                    </div>

                    <div className="flex shrink-0 items-center gap-1 font-semibold text-indigo-600 dark:text-indigo-400 opacity-90 group-hover:opacity-100 group-hover:translate-x-0.5 transition-[opacity,transform] duration-150 motion-reduce:transition-none">
                      <span>{isAi ? "Mở bản tóm tắt" : "Mở ghi chú"}</span>
                      <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Portal FloatingActionMenu — hoạt động ổn định trên cả chuột, touch & bàn phím */}
      <FloatingActionMenu
        isOpen={Boolean(activeMenu)}
        position={activeMenu?.position ?? null}
        onClose={() => setActiveMenu(null)}
        widthClass="w-46"
        ariaLabel="Tùy chọn ghi chú"
      >
        {activeMenu && (
          <>
            <FloatingActionMenuItem
              icon={<Edit2 aria-hidden="true" className="h-3.5 w-3.5" />}
              onClick={() => handleOpenRename(activeMenu.item)}
            >
              Đổi tên ghi chú
            </FloatingActionMenuItem>

            {onExportPdf && (
              <FloatingActionMenuItem
                icon={<FileDown aria-hidden="true" className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />}
                onClick={() => {
                  const id = activeMenu.item.id;
                  setActiveMenu(null);
                  if (!isExportingPdf) onExportPdf(id);
                }}
              >
                Tải về PDF
              </FloatingActionMenuItem>
            )}

            <div role="separator" className="my-1 h-px bg-border-subtle" />

            <FloatingActionMenuItem
              tone="danger"
              icon={<Trash2 aria-hidden="true" className="h-3.5 w-3.5" />}
              onClick={() => handleOpenDelete(activeMenu.item)}
            >
              Xóa ghi chú
            </FloatingActionMenuItem>
          </>
        )}
      </FloatingActionMenu>

      {/* Modal Rename chuẩn ModalShell */}
      <ModalShell
        isOpen={Boolean(renameTarget)}
        onClose={() => {
          if (!isSavingRename) setRenameTarget(null);
        }}
        role="dialog"
        size="sm"
        disableDismiss={isSavingRename}
        initialFocusRef={isFinePointer ? renameInputRef : undefined}
        labelledBy="summary-list-rename-title"
      >
        <ModalHeader
          titleId="summary-list-rename-title"
          title="Đổi tên ghi chú"
          subtitle="Nhập tiêu đề mới cho trang ghi chú của bạn"
          icon={<Edit2 aria-hidden="true" className="h-4.5 w-4.5" />}
          onClose={() => {
            if (!isSavingRename) setRenameTarget(null);
          }}
          closeDisabled={isSavingRename}
        />
        <form onSubmit={(e) => void handleSaveRename(e)} className="mt-4 space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="summary-list-rename-input"
              className="block text-[11px] font-semibold font-heading uppercase tracking-wider text-text-muted"
            >
              Tiêu đề ghi chú
            </label>
            <input
              ref={renameInputRef}
              id="summary-list-rename-input"
              name="summaryTitle"
              type="text"
              autoComplete="off"
              disabled={isSavingRename}
              value={renameTitle}
              onChange={(e) => {
                setRenameTitle(e.target.value);
                if (renameError) setRenameError(null);
              }}
              placeholder="Nhập tiêu đề ghi chú…"
              className="w-full rounded-xl border border-border-default bg-surface-card px-3.5 py-2.5 text-sm text-text-primary outline-none transition-[border-color,box-shadow] duration-150 focus:border-[#4F46E5] focus:ring-2 focus:ring-[#4F46E5]/20 disabled:opacity-60"
            />
            {renameError && (
              <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
                {renameError}
              </p>
            )}
          </div>

          <ModalFooter>
            <button
              type="button"
              disabled={isSavingRename}
              onClick={() => setRenameTarget(null)}
              className="h-10 sm:h-9 rounded-full border border-border-default px-4 text-xs font-semibold text-text-secondary hover:bg-bg-subtle active:scale-[0.97] transition-[background-color,transform] duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer disabled:opacity-50"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={isSavingRename || !renameTitle.trim()}
              className="inline-flex h-10 sm:h-9 items-center gap-1.5 rounded-full bg-[#4F46E5] hover:bg-[#4338CA] px-5 text-xs font-semibold text-white active:scale-[0.97] transition-[background-color,transform] duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] disabled:opacity-50 shadow-xs cursor-pointer"
            >
              {isSavingRename && (
                <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" />
              )}
              <span>{isSavingRename ? "Đang lưu…" : "Lưu thay đổi"}</span>
            </button>
          </ModalFooter>
        </form>
      </ModalShell>

      {/* Modal Delete chuẩn ConfirmDialog */}
      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        title="Xóa ghi chú"
        description={
          deleteTarget
            ? `Bạn có chắc chắn muốn xóa “${getNoteDisplayTitle(deleteTarget.title)}” không? Toàn bộ nội dung và định dạng bên trong sẽ bị xóa vĩnh viễn.`
            : ""
        }
        confirmLabel="Xóa vĩnh viễn"
        cancelLabel="Hủy"
        tone="danger"
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
