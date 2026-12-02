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
} from "lucide-react";
import type { SummaryItem } from "@/types";
import { StudyMateAiIcon } from "@/components/ui/StudyMateAiIcon";
import {
  FloatingActionMenu,
  FloatingActionMenuItem,
  computeFloatingMenuPosition,
  type FloatingMenuPosition,
} from "@/components/ui/FloatingActionMenu";
import { ModalFooter, ModalHeader, ModalShell } from "@/components/ui/ModalShell";
import ConversationTabHeader from "@/components/conversations/ConversationTabHeader";
import DeleteSummaryModal from "./DeleteSummaryModal";
import { extractNotePreviewText, getNoteDisplayTitle } from "./noteHelpers";

interface SummaryListViewProps {
  summaries: SummaryItem[];
  onSelectSummary: (summaryId: string) => void;
  onCreateManual: () => void;
  onCreateAi: () => void;
  onRenameSummary: (summaryId: string, newTitle: string) => void;
  onDeleteSummary: (summaryId: string) => void;
  onExportPdf?: (summaryId: string) => void;
  isCreatingNote?: boolean;
  isExportingPdf?: boolean;
  hasDocuments?: boolean;
  hasReadyDocuments?: boolean;
}

export default function SummaryListView({
  summaries,
  onSelectSummary,
  onCreateManual,
  onCreateAi,
  onRenameSummary,
  onDeleteSummary,
  onExportPdf,
  isCreatingNote = false,
  isExportingPdf = false,
  hasDocuments = false,
  hasReadyDocuments = false,
}: SummaryListViewProps) {
  const [searchQuery, setSearchQuery] = useState("");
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

  // Lọc ghi chú theo tiêu đề hoặc nội dung trích xuất
  const filteredSummaries = useMemo(() => {
    const query = searchQuery.toLowerCase().trim();
    if (!query) return summaries;
    return summaries.filter((item) => {
      const displayTitle = getNoteDisplayTitle(item.title).toLowerCase();
      const previewText = extractNotePreviewText(item.contentJson).toLowerCase();
      return displayTitle.includes(query) || previewText.includes(query);
    });
  }, [summaries, searchQuery]);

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

  const handleSaveRename = (e: React.FormEvent) => {
    e.preventDefault();
    if (renameTarget && renameTitle.trim()) {
      onRenameSummary(renameTarget.id, renameTitle.trim());
    }
    setRenameTarget(null);
  };

  const handleOpenDelete = (item: SummaryItem) => {
    setActiveMenu(null);
    setDeleteTarget(item);
  };

  const handleConfirmDelete = () => {
    if (deleteTarget) {
      onDeleteSummary(deleteTarget.id);
      setDeleteTarget(null);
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
    <div className="flex min-h-0 w-full flex-1 flex-col overflow-y-auto overscroll-y-contain p-4 sm:p-6">
      <div className="flex flex-col gap-6">
        <ConversationTabHeader
          title="Ghi chú"
          count={summaries.length}
          description="Tạo trang ghi chú tự do hoặc tổng hợp kiến thức từ tài liệu với AI"
          search={{
            value: searchQuery,
            onChange: setSearchQuery,
            placeholder: "Tìm kiếm ghi chú…",
            ariaLabel: "Tìm kiếm ghi chú",
          }}
          actions={
            <>
              <button
                type="button"
                onClick={onCreateAi}
                disabled={!hasReadyDocuments}
                title={aiButtonTooltip}
                className="inline-flex h-10 sm:h-9 items-center gap-1.5 rounded-full border border-black/[0.08] dark:border-white/[0.1] bg-white dark:bg-[#1A1E29] hover:bg-indigo-50/70 dark:hover:bg-indigo-950/30 hover:border-indigo-300 dark:hover:border-indigo-700 px-3.5 text-xs sm:text-sm font-semibold text-neutral-700 dark:text-neutral-200 shadow-2xs active:scale-[0.97] transition-[background-color,border-color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer shrink-0 disabled:opacity-45 disabled:pointer-events-none"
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
          <div className="flex h-64 flex-col items-center justify-center rounded-[22px] border border-dashed border-black/[0.08] dark:border-white/[0.1] bg-neutral-50/50 dark:bg-white/[0.02] p-8 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-[16px] bg-black/[0.03] dark:bg-white/[0.05] text-neutral-400 mb-3">
              <Search aria-hidden="true" className="h-6 w-6" />
            </div>
            <h3 className="text-sm font-semibold text-neutral-800 dark:text-neutral-200">
              Không tìm thấy ghi chú nào
            </h3>
            <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400 max-w-sm">
              {searchQuery
                ? `Không có ghi chú nào khớp với từ khóa “${searchQuery}”. Hãy thử tìm kiếm với từ khóa khác.`
                : "Chưa có ghi chú nào được tạo trong phiên học này."}
            </p>
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="mt-3 rounded-full px-3 py-1 text-xs font-semibold text-[#4F46E5] dark:text-[#818CF8] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer"
              >
                Xóa tìm kiếm
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filteredSummaries.map((item) => {
              const displayTitle = getNoteDisplayTitle(item.title);
              const preview = extractNotePreviewText(item.contentJson);
              const isMenuOpen = activeMenu?.item.id === item.id;

              return (
                <article
                  key={item.id}
                  className="cv-auto group relative flex flex-col justify-between rounded-[20px] border border-black/[0.06] dark:border-white/[0.08] bg-white dark:bg-[#161922] p-5 shadow-2xs hover:border-indigo-300 dark:hover:border-indigo-500/40 hover:shadow-md transition-[border-color,box-shadow,background-color] duration-200 ease-[var(--ease-out)] motion-reduce:transition-none"
                >
                  {/* Stretched accessible card trigger */}
                  <button
                    type="button"
                    onClick={() => onSelectSummary(item.id)}
                    aria-label={`Mở ghi chú ${displayTitle}`}
                    className="absolute inset-0 rounded-[20px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer"
                  />

                  <div className="pointer-events-none">
                    {/* Top row: Icon + Menu 3 chấm */}
                    <div className="flex items-start justify-between gap-2 mb-3">
                      <div className="flex h-9 w-9 items-center justify-center rounded-[14px] bg-indigo-50 dark:bg-indigo-950/50 text-[#4F46E5] dark:text-[#818CF8] transition-colors group-hover:bg-[#4F46E5] group-hover:text-white">
                        <NotebookPen aria-hidden="true" className="h-4.5 w-4.5" />
                      </div>

                      <button
                        type="button"
                        data-menu-trigger="true"
                        onClick={(e) => handleToggleMenu(item, e)}
                        aria-label={`Tùy chọn cho ghi chú ${displayTitle}`}
                        aria-haspopup="menu"
                        aria-expanded={isMenuOpen}
                        title="Tùy chọn"
                        className="pointer-events-auto relative z-10 flex h-9 w-9 sm:h-8 sm:w-8 items-center justify-center rounded-full text-neutral-400 hover:bg-black/[0.05] dark:hover:bg-white/[0.08] hover:text-neutral-700 dark:hover:text-neutral-200 active:scale-[0.97] transition-[background-color,color,transform] duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer"
                      >
                        <MoreVertical aria-hidden="true" className="h-4 w-4" />
                      </button>
                    </div>

                    {/* Title */}
                    <h3
                      title={displayTitle}
                      className="text-sm sm:text-[15px] font-bold leading-snug text-neutral-900 dark:text-neutral-100 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors line-clamp-2 [overflow-wrap:anywhere]"
                    >
                      {displayTitle}
                    </h3>

                    {/* Preview snippet */}
                    <p className="mt-2 text-xs leading-relaxed text-neutral-500 dark:text-neutral-400 line-clamp-3 [overflow-wrap:anywhere]">
                      {preview}
                    </p>
                  </div>

                  {/* Card Footer: Cập nhật gần nhất + Nút mở */}
                  <div className="pointer-events-none mt-4 flex items-center justify-between border-t border-black/[0.05] dark:border-white/[0.06] pt-3 text-[11px] text-neutral-400 dark:text-neutral-500">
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
                      <span>Mở ghi chú</span>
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

            <div role="separator" className="my-1 h-px bg-black/[0.06] dark:bg-white/[0.08]" />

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

      {/* Modal Rename chuẩn ModalShell (focus trap, Escape, khôi phục focus, overscroll-contain) */}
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
        <form onSubmit={handleSaveRename} className="mt-4 space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="summary-list-rename-input"
              className="block text-[11px] font-semibold font-heading uppercase tracking-wider text-[#5E5C6E] dark:text-[#9DA3AF]"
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
              className="w-full rounded-xl border border-black/[0.1] dark:border-white/[0.12] bg-white dark:bg-[#1A1E29] px-3.5 py-2.5 text-sm text-[#0B1C30] dark:text-[#EFF0F6] outline-none transition-[border-color,box-shadow] duration-150 focus:border-[#4F46E5] focus:ring-2 focus:ring-[#4F46E5]/20"
            />
          </div>

          <ModalFooter>
            <button
              type="button"
              onClick={() => setRenameTarget(null)}
              className="h-10 sm:h-9 rounded-full border border-black/[0.08] dark:border-white/[0.1] px-4 text-xs font-semibold text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-white/[0.06] active:scale-[0.97] transition-[background-color,transform] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={!renameTitle.trim()}
              className="h-10 sm:h-9 rounded-full bg-[#4F46E5] hover:bg-[#4338CA] px-5 text-xs font-semibold text-white active:scale-[0.97] transition-[background-color,transform] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] disabled:opacity-50 shadow-xs cursor-pointer"
            >
              Lưu thay đổi
            </button>
          </ModalFooter>
        </form>
      </ModalShell>

      {/* Modal Delete */}
      <DeleteSummaryModal
        isOpen={Boolean(deleteTarget)}
        summaryTitle={deleteTarget ? getNoteDisplayTitle(deleteTarget.title) : undefined}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
