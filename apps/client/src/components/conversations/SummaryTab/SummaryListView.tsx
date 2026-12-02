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
  };

  const handleSaveRename = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = renameTitle.trim();
    if (renameTarget && trimmed) {
      await onRenameSummary(renameTarget.id, trimmed);
      onNotify?.("success", "Đã đổi tên ghi chú.");
    }
    setRenameTarget(null);
  };

  const handleOpenDelete = (item: SummaryItem) => {
    setActiveMenu(null);
    setDeleteTarget(item);
  };

  const handleConfirmDelete = async () => {
    if (deleteTarget) {
      const targetId = deleteTarget.id;
      setDeleteTarget(null);
      await onDeleteSummary(targetId);
      onNotify?.("success", "Đã xóa ghi chú.");
    }
  };

  const aiButtonTooltip = !hasDocuments
    ? "Cần tải tài liệu lên trước để AI tóm tắt"
    : !hasReadyDocuments
      ? "Đang chờ tài liệu hoàn tất trích xuất văn bản"
      : "Tạo bản tóm tắt tự động từ tài liệu bằng AI";

  const isFinePointer = useMemo(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia("(pointer: fine)").matches,
    [],
  );

  return (
    <div
      onScroll={() => {
        if (activeMenu) setActiveMenu(null);
      }}
      className="flex min-h-0 w-full flex-1 flex-col overflow-y-auto overscroll-y-contain p-4 sm:p-6"
    >
      <div className="flex flex-col gap-6">
        <ConversationTabHeader
          sticky
          className="-mt-4 pt-4 sm:-mt-6 sm:pt-6"
          title="Ghi chú & Tóm tắt"
          count={filteredSummaries.length}
          description={
            sourceFilter !== "all"
              ? `Hiển thị ${filteredSummaries.length} của ${summaries.length} mục`
              : "Tạo trang ghi chú tự do hoặc tổng hợp kiến thức từ tài liệu với AI"
          }
          search={{
            value: searchQuery,
            onChange: setSearchQuery,
            placeholder: "Tìm kiếm ghi chú…",
            ariaLabel: "Tìm kiếm ghi chú",
          }}
          filterSlot={
            <div className="inline-flex max-w-full flex-wrap items-center gap-0.5 rounded-full border border-border-default bg-bg-subtle/80 p-1 shadow-2xs">
              <button
                type="button"
                onClick={() => setSourceFilter("all")}
                aria-pressed={sourceFilter === "all"}
                className={`flex h-8 items-center gap-1.5 rounded-full px-2.5 sm:px-3 text-[11px] sm:text-xs font-semibold transition-[background-color,color,box-shadow] duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer ${
                  sourceFilter === "all"
                    ? "bg-surface-card text-indigo-600 dark:text-indigo-400 shadow-2xs"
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
                    ? "bg-surface-card text-emerald-700 dark:text-emerald-400 shadow-2xs"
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
                    ? "bg-surface-card text-indigo-600 dark:text-indigo-400 shadow-2xs"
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
                title={aiButtonTooltip}
                className="inline-flex h-10 sm:h-9 items-center gap-1.5 rounded-full border border-border-default bg-surface-card hover:bg-indigo-50/70 dark:hover:bg-indigo-950/30 hover:border-indigo-300 dark:hover:border-indigo-700 px-3.5 text-xs sm:text-sm font-semibold text-text-primary shadow-2xs active:scale-[0.97] transition-[background-color,border-color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer shrink-0 disabled:opacity-45 disabled:pointer-events-none"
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
                className="inline-flex h-10 sm:h-9 items-center gap-1.5 rounded-full bg-[#4F46E5] hover:bg-[#4338CA] px-4 text-xs sm:text-sm font-semibold text-white shadow-xs active:scale-[0.97] transition-[background-color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] focus-visible:ring-offset-2 cursor-pointer shrink-0 disabled:opacity-60 disabled:pointer-events-none"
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
          <div className="flex h-64 flex-col items-center justify-center rounded-[22px] border border-dashed border-border-default bg-bg-subtle/30 p-8 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-[16px] bg-bg-subtle text-text-muted mb-3">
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
                className="mt-3 rounded-full px-3 py-1 text-xs font-semibold text-[#4F46E5] dark:text-[#818CF8] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer"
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
              const docLabel =
                item.document?.fileName ||
                (item.documentId ? documentNameById.get(item.documentId) : undefined) ||
                item.sourceMeta?.documentNames?.[0] ||
                (item.sourceMeta?.scope === "conversation"
                  ? "Toàn bộ tài liệu"
                  : undefined);

              return (
                <article
                  key={item.id}
                  className="cv-auto group relative flex flex-col justify-between rounded-[20px] border border-border-default bg-surface-card p-5 shadow-2xs hover:border-indigo-400/60 hover:shadow-md transition-[border-color,box-shadow,background-color] duration-200 ease-[var(--ease-out)] motion-reduce:transition-none"
                >
                  {/* Stretched accessible card trigger */}
                  <button
                    type="button"
                    onClick={() => onSelectSummary(item.id)}
                    aria-label={`Mở ${isAi ? "tóm tắt AI" : "ghi chú"} ${displayTitle}`}
                    className="absolute inset-0 rounded-[20px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer"
                  />

                  <div className="pointer-events-none">
                    {/* Top row: Icon + Phân loại + Menu 3 chấm */}
                    <div className="flex items-start justify-between gap-2 mb-3">
                      <div className="flex items-center gap-2 min-w-0">
                        <div
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[14px] border transition-colors ${
                            isAi
                              ? "border-indigo-500/20 bg-indigo-50 dark:bg-indigo-950/50 text-[#4F46E5] dark:text-[#818CF8] group-hover:bg-[#4F46E5] group-hover:text-white"
                              : "border-emerald-500/20 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 group-hover:bg-emerald-600 group-hover:text-white"
                          }`}
                        >
                          {isAi ? (
                            <StudyMateAiIcon variant="simple" className="h-4.5 w-4.5" />
                          ) : (
                            <NotebookPen aria-hidden="true" className="h-4.5 w-4.5" />
                          )}
                        </div>

                        <span
                          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold tracking-tight ${
                            isAi
                              ? "border-indigo-500/20 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300"
                              : "border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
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
                        className="pointer-events-auto relative z-10 flex h-9 w-9 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-full text-text-muted hover:bg-bg-subtle hover:text-text-primary active:scale-[0.97] transition-[background-color,color,transform] duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer"
                      >
                        <MoreVertical aria-hidden="true" className="h-4 w-4" />
                      </button>
                    </div>

                    {/* Title */}
                    <h3
                      title={displayTitle}
                      className="text-sm sm:text-[15px] font-bold leading-snug text-text-primary group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors line-clamp-2 [overflow-wrap:anywhere]"
                    >
                      {displayTitle}
                    </h3>

                    {/* AI source metadata & document badge */}
                    {isAi && (modeLabel || docLabel) && (
                      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-text-muted">
                        {modeLabel && (
                          <span className="inline-flex items-center rounded-md bg-bg-subtle px-1.5 py-0.5 font-medium text-text-secondary">
                            {modeLabel}
                          </span>
                        )}
                        {docLabel && (
                          <span className="inline-flex min-w-0 max-w-full items-center gap-1 rounded-md bg-bg-subtle/70 px-1.5 py-0.5 text-text-muted">
                            <FileText aria-hidden="true" className="h-3 w-3 shrink-0" />
                            <span className="truncate">{docLabel}</span>
                          </span>
                        )}
                      </div>
                    )}

                    {/* Preview snippet */}
                    <p className="mt-2 text-xs leading-relaxed text-text-muted line-clamp-3 [overflow-wrap:anywhere]">
                      {preview}
                    </p>
                  </div>

                  {/* Card Footer: Cập nhật gần nhất + Nút mở */}
                  <div className="pointer-events-none mt-4 flex items-center justify-between border-t border-border-subtle pt-3 text-[11px] text-text-muted">
                    <div className="flex items-center gap-1.5 tabular-nums">
                      <Clock aria-hidden="true" className="h-3.5 w-3.5" />
                      <span>
                        {new Date(item.updatedAt).toLocaleDateString("vi-VN", {
                          hour: "2-digit",
                          minute: "2-digit",
                          day: "2-digit",
                          month: "2-digit",
                        })}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 font-semibold text-indigo-600 dark:text-indigo-400 opacity-90 group-hover:opacity-100 group-hover:translate-x-0.5 transition-[opacity,transform] duration-150 motion-reduce:transition-none">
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
        onClose={() => setRenameTarget(null)}
        role="dialog"
        size="sm"
        initialFocusRef={isFinePointer ? renameInputRef : undefined}
        labelledBy="summary-list-rename-title"
      >
        <ModalHeader
          titleId="summary-list-rename-title"
          title="Đổi tên ghi chú"
          subtitle="Nhập tiêu đề mới cho trang ghi chú của bạn"
          icon={<Edit2 aria-hidden="true" className="h-4.5 w-4.5" />}
          onClose={() => setRenameTarget(null)}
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
              value={renameTitle}
              onChange={(e) => setRenameTitle(e.target.value)}
              placeholder="Nhập tiêu đề ghi chú…"
              className="w-full rounded-xl border border-border-default bg-surface-card px-3.5 py-2.5 text-sm text-text-primary outline-none transition-[border-color,box-shadow] duration-150 focus:border-[#4F46E5] focus:ring-2 focus:ring-[#4F46E5]/20"
            />
          </div>

          <ModalFooter>
            <button
              type="button"
              onClick={() => setRenameTarget(null)}
              className="h-10 sm:h-9 rounded-full border border-border-default px-4 text-xs font-semibold text-text-secondary hover:bg-bg-subtle active:scale-[0.97] transition-[background-color,transform] duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={!renameTitle.trim()}
              className="h-10 sm:h-9 rounded-full bg-[#4F46E5] hover:bg-[#4338CA] px-5 text-xs font-semibold text-white active:scale-[0.97] transition-[background-color,transform] duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] disabled:opacity-50 shadow-xs cursor-pointer"
            >
              Lưu thay đổi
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
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  );
}
