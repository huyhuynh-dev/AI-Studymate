"use client";

import React, { useState, useRef } from "react";
import {
  Volume2,
  FileDown,
  Plus,
  ChevronDown,
  Check,
  Loader2,
  MoreVertical,
  Trash2,
  Edit2,
  ChevronLeft,
  Minus,
  Maximize2,
  Minimize2,
  List,
  NotebookText,
  SquarePen,
  Cloud,
  CloudOff,
} from "lucide-react";
import type { SummaryItem } from "@/types";
import type { AutoSaveStatus } from "@/hooks/useSummaries";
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
import { useIsFinePointer } from "@/hooks/useIsFinePointer";
import { StudyMateAiIcon } from "@/components/ui/StudyMateAiIcon";
import { getNoteDisplayTitle } from "./noteHelpers";

interface SummaryToolbarProps {
  summaries: SummaryItem[];
  activeSummary: SummaryItem | null;
  isDraft?: boolean;
  onSelectSummary: (summaryId: string) => void;
  onCreateManual: () => void;
  onOpenAiModal: () => void;
  onOpenRefineModal?: () => void;
  isCreatingNote?: boolean;
  isRefining?: boolean;
  hasDocuments?: boolean;
  hasReadyDocuments?: boolean;
  onBackToList?: () => void;
  onToggleTts: () => void;
  isTtsOpen: boolean;
  onExportPdf: () => void;
  isExportingPdf: boolean;
  onRenameSummary: (summaryId: string, newTitle: string) => void | Promise<void>;
  onDeleteSummary: (summaryId: string) => void | Promise<void>;
  onNotify?: (variant: "success" | "error", message: string) => void;
  autoSaveStatus: AutoSaveStatus;
  onRetrySave?: () => void;
  // Zoom controls
  zoomPercent: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onZoomReset: () => void;
  // Expanded view / Focus mode controls
  isFocusMode: boolean;
  onToggleFocusMode: () => void;
}

export default function SummaryToolbar({
  summaries,
  activeSummary,
  isDraft = false,
  onSelectSummary,
  onCreateManual,
  onOpenAiModal,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  onOpenRefineModal,
  isCreatingNote = false,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  isRefining = false,
  hasDocuments = false,
  hasReadyDocuments = false,
  onBackToList,
  onToggleTts,
  isTtsOpen,
  onExportPdf,
  isExportingPdf,
  onRenameSummary,
  onDeleteSummary,
  onNotify,
  autoSaveStatus,
  onRetrySave,
  zoomPercent,
  onZoomIn,
  onZoomOut,
  onZoomReset,
  isFocusMode,
  onToggleFocusMode,
}: SummaryToolbarProps) {
  const [versionMenuPos, setVersionMenuPos] = useState<FloatingMenuPosition | null>(
    null,
  );
  const [createMenuPos, setCreateMenuPos] = useState<FloatingMenuPosition | null>(
    null,
  );
  const [optionsMenuPos, setOptionsMenuPos] = useState<FloatingMenuPosition | null>(
    null,
  );
  const [isRenaming, setIsRenaming] = useState(false);
  const [editTitle, setEditTitle] = useState("");
  const [isSavingRename, setIsSavingRename] = useState(false);
  const [renameError, setRenameError] = useState<string | null>(null);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);

  const renameInputRef = useRef<HTMLInputElement>(null);

  const closeAllMenus = () => {
    setVersionMenuPos(null);
    setCreateMenuPos(null);
    setOptionsMenuPos(null);
  };

  const handleToggleVersionMenu = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (versionMenuPos) {
      setVersionMenuPos(null);
      return;
    }
    closeAllMenus();
    const rect = e.currentTarget.getBoundingClientRect();
    setVersionMenuPos(
      computeFloatingMenuPosition(rect, {
        menuWidth: 300,
        menuHeight: Math.min(320, 76 + summaries.length * 52),
      }),
    );
  };

  const handleToggleCreateMenu = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (createMenuPos) {
      setCreateMenuPos(null);
      return;
    }
    closeAllMenus();
    const rect = e.currentTarget.getBoundingClientRect();
    setCreateMenuPos(
      computeFloatingMenuPosition(rect, {
        menuWidth: 256,
        menuHeight: 136,
      }),
    );
  };

  const handleToggleOptionsMenu = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (optionsMenuPos) {
      setOptionsMenuPos(null);
      return;
    }
    closeAllMenus();
    const rect = e.currentTarget.getBoundingClientRect();
    const isNarrow = window.innerWidth < 768;
    setOptionsMenuPos(
      computeFloatingMenuPosition(rect, {
        menuWidth: 232,
        menuHeight: isNarrow ? 300 : 230,
      }),
    );
  };

  const handleStartRename = () => {
    setOptionsMenuPos(null);
    setEditTitle(activeSummary?.title || "");
    setRenameError(null);
    setIsSavingRename(false);
    setIsRenaming(true);
  };

  const handleSaveRename = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSummary || isSavingRename) return;
    const trimmed = editTitle.trim();
    if (!trimmed) {
      setRenameError("Tiêu đề ghi chú không được để trống.");
      return;
    }

    setIsSavingRename(true);
    setRenameError(null);
    try {
      await onRenameSummary(activeSummary.id, trimmed);
      setIsRenaming(false);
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

  const handleConfirmDelete = async () => {
    if (!activeSummary) return;
    const targetId = activeSummary.id;
    await onDeleteSummary(targetId);
    setIsDeleteModalOpen(false);
    onNotify?.("success", "Đã xóa ghi chú.");
  };

  const aiCreateSubtitle = !hasDocuments
    ? "Tải tài liệu lên để sử dụng"
    : !hasReadyDocuments
      ? "Đang chờ xử lý tài liệu…"
      : "Tổng hợp tự động từ tài liệu";

  const isFinePointer = useIsFinePointer();

  return (
    <div className="apple-liquid-glass border-x-0 border-t-0 rounded-none relative z-20 flex min-h-13 items-center justify-between gap-2 border-b border-border-subtle px-3 py-2 sm:px-4 select-none">
      {/* Cụm Bên Trái: Nút Quay lại + Switcher Ghi chú + Tạo mới + Trạng thái lưu */}
      <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:gap-2">
        {onBackToList && (
          <button
            type="button"
            onClick={onBackToList}
            aria-label="Quay lại danh sách ghi chú"
            title="Quay lại danh sách ghi chú"
            className="flex h-10 w-10 sm:h-8.5 sm:w-8.5 items-center justify-center rounded-full border border-border-default bg-surface-card/85 text-text-secondary shadow-2xs hover:bg-bg-subtle hover:text-indigo-600 dark:hover:text-indigo-400 active:scale-[0.97] transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer shrink-0"
          >
            <ChevronLeft aria-hidden="true" className="h-4.5 w-4.5" />
          </button>
        )}

        {/* Trigger Switcher Ghi chú (Portal FloatingActionMenu) */}
        <button
          type="button"
          data-menu-trigger="true"
          onClick={handleToggleVersionMenu}
          aria-haspopup="menu"
          aria-expanded={Boolean(versionMenuPos)}
          aria-label="Chuyển đổi trang ghi chú"
          title="Nhấn để chuyển sang ghi chú khác"
          className="flex h-10 sm:h-8.5 min-w-0 flex-1 sm:flex-none items-center gap-1.5 sm:gap-2 rounded-full border border-border-default bg-surface-card/85 px-3 sm:px-3.5 text-xs sm:text-sm font-semibold font-heading text-text-primary shadow-2xs hover:bg-bg-subtle hover:border-indigo-300 dark:hover:border-indigo-700 active:scale-[0.97] transition-[background-color,border-color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer max-w-[180px] sm:max-w-[240px] md:max-w-[300px]"
        >
          <NotebookText aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-indigo-600 dark:text-indigo-400" />
          <span className="truncate">
            {activeSummary ? getNoteDisplayTitle(activeSummary.title) : "Chọn ghi chú"}
          </span>
          <ChevronDown aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-text-muted" />
        </button>

        {/* Trigger Tạo mới nhanh (Portal FloatingActionMenu) */}
        <button
          type="button"
          data-menu-trigger="true"
          onClick={handleToggleCreateMenu}
          disabled={isCreatingNote}
          aria-haspopup="menu"
          aria-expanded={Boolean(createMenuPos)}
          aria-label="Tạo ghi chú mới hoặc tóm tắt bằng AI"
          title="Tạo ghi chú mới hoặc tóm tắt bằng AI"
          className="flex h-10 w-10 sm:h-8.5 sm:w-8.5 items-center justify-center rounded-full border border-border-default bg-surface-card/85 text-text-secondary shadow-2xs hover:bg-bg-subtle hover:text-indigo-600 dark:hover:text-indigo-400 active:scale-[0.97] transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer disabled:opacity-60 shrink-0"
        >
          {isCreatingNote ? (
            <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin motion-reduce:animate-none text-indigo-600 dark:text-indigo-400" />
          ) : (
            <Plus aria-hidden="true" className="h-4 w-4" />
          )}
        </button>

        {/* Trạng thái Auto-save tối giản (cho phép nhấn để thử lưu lại khi ngoại tuyến / có thay đổi chưa lưu) */}
        {autoSaveStatus === "error" || autoSaveStatus === "unsaved" ? (
          <button
            type="button"
            onClick={onRetrySave}
            aria-label={
              autoSaveStatus === "error"
                ? "Lưu thất bại do mất kết nối — Nhấn để thử lưu lại"
                : "Có thay đổi chưa lưu — Nhấn để lưu ngay"
            }
            title={
              autoSaveStatus === "error"
                ? "Không thể đồng bộ lên máy chủ (ngoại tuyến). Thay đổi đang được giữ tạm — Nhấn để thử lưu lại"
                : "Có thay đổi chưa lưu — Nhấn để lưu ngay"
            }
            className={`flex h-7 items-center gap-1 rounded-full px-2 text-[11px] font-medium transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] ${
              autoSaveStatus === "error"
                ? "bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/15"
                : "bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-500/15"
            }`}
          >
            {autoSaveStatus === "error" ? (
              <>
                <CloudOff aria-hidden="true" className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Chưa lưu</span>
              </>
            ) : (
              <>
                <span aria-hidden="true" className="h-2 w-2 rounded-full bg-amber-400 ring-2 ring-amber-400/20" />
                <span className="hidden sm:inline">Đang chờ lưu</span>
              </>
            )}
          </button>
        ) : (
          <div
            role="status"
            aria-live="polite"
            aria-label={
              autoSaveStatus === "saving"
                ? "Đang tự động lưu"
                : isDraft
                  ? "Bản nháp — tự động lưu khi bạn bắt đầu viết"
                  : "Đã lưu tự động"
            }
            title={
              autoSaveStatus === "saving"
                ? "Đang tự động lưu…"
                : isDraft
                  ? "Bản nháp — tự động lưu khi bạn bắt đầu viết"
                  : "Đã lưu tự động"
            }
            className="flex h-7 w-7 items-center justify-center rounded-full text-text-muted shrink-0"
          >
            {autoSaveStatus === "saving" ? (
              <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none text-indigo-500" />
            ) : (
              <span className="relative inline-flex items-center justify-center">
                <Cloud aria-hidden="true" className="h-3.5 w-3.5 text-neutral-400 dark:text-neutral-500" />
                <span
                  aria-hidden="true"
                  className={`absolute -bottom-0.5 -right-0.5 h-1.5 w-1.5 rounded-full ring-1 ring-white dark:ring-[#12151C] ${
                    isDraft ? "bg-neutral-300 dark:bg-neutral-600" : "bg-emerald-500"
                  }`}
                />
              </span>
            )}
          </div>
        )}
      </div>

      {/* Cụm Bên Phải: Zoom pill (sm+) + Focus Mode (md+) + TTS + Tải PDF (md+) + Menu 3 chấm */}
      <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
        {/*
          Tạm ẩn nút "Tinh chỉnh AI" trên thanh Toolbar theo yêu cầu:
          {onOpenRefineModal && (
            <button onClick={onOpenRefineModal}>Tinh chỉnh AI</button>
          )}
        */}

        {/* Zoom Segmented Pill (Apple HIG): - | % | + (nhấn % để đặt lại 100%) */}
        <div
          role="group"
          aria-label="Thu phóng nội dung ghi chú"
          className="hidden sm:inline-flex h-8.5 items-center rounded-full border border-border-default bg-surface-card/85 p-0.5 shadow-2xs"
        >
          <button
            type="button"
            onClick={onZoomOut}
            disabled={zoomPercent <= 75}
            aria-label="Thu nhỏ chữ"
            title="Thu nhỏ"
            className="flex h-7 w-7 items-center justify-center rounded-full text-text-secondary hover:bg-bg-subtle hover:text-text-primary active:scale-95 disabled:opacity-35 disabled:pointer-events-none transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer"
          >
            <Minus aria-hidden="true" className="h-3.5 w-3.5" />
          </button>
          <span aria-hidden="true" className="h-3.5 w-px bg-border-subtle" />
          <button
            type="button"
            onClick={onZoomReset}
            disabled={zoomPercent === 100}
            aria-label={`Cỡ chữ ${zoomPercent}% — nhấn để đặt lại 100%`}
            title={
              zoomPercent === 100
                ? "Cỡ chữ mặc định (100%)"
                : "Nhấn để đặt lại mặc định (100%)"
            }
            className={`flex h-7 min-w-[3rem] items-center justify-center rounded-full px-1.5 text-[11.5px] font-semibold tabular-nums tracking-tight transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] ${
              zoomPercent === 100
                ? "text-text-secondary cursor-default"
                : "text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50/80 dark:hover:bg-indigo-500/15 active:scale-95 cursor-pointer"
            }`}
          >
            {zoomPercent}%
          </button>
          <span aria-hidden="true" className="h-3.5 w-px bg-border-subtle" />
          <button
            type="button"
            onClick={onZoomIn}
            disabled={zoomPercent >= 175}
            aria-label="Phóng to chữ"
            title="Phóng to"
            className="flex h-7 w-7 items-center justify-center rounded-full text-text-secondary hover:bg-bg-subtle hover:text-text-primary active:scale-95 disabled:opacity-35 disabled:pointer-events-none transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer"
          >
            <Plus aria-hidden="true" className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Focus Mode */}
        <button
          type="button"
          onClick={onToggleFocusMode}
          aria-pressed={isFocusMode}
          aria-label={isFocusMode ? "Thoát chế độ mở rộng" : "Mở rộng không gian viết ghi chú"}
          title={
            isFocusMode
              ? "Thoát Chế độ mở rộng (Esc)"
              : "Mở rộng không gian viết ghi chú (Chế độ tập trung)"
          }
          className={`hidden md:flex h-8.5 w-8.5 items-center justify-center rounded-full border transition-[background-color,border-color,color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer ${
            isFocusMode
              ? "border-indigo-600 bg-indigo-600 text-white shadow-sm hover:bg-indigo-700"
              : "border-border-default bg-surface-card/85 text-text-secondary hover:border-indigo-300 hover:text-indigo-600 dark:hover:text-indigo-400"
          }`}
        >
          {isFocusMode ? (
            <Minimize2 aria-hidden="true" className="h-4 w-4" />
          ) : (
            <Maximize2 aria-hidden="true" className="h-4 w-4" />
          )}
        </button>

        {/* TTS Player toggle */}
        <button
          type="button"
          onClick={onToggleTts}
          aria-pressed={isTtsOpen}
          aria-label={isTtsOpen ? "Đóng trình đọc giọng nói" : "Đọc ghi chú bằng giọng nói"}
          title={isTtsOpen ? "Đang mở trình đọc giọng nói (Bấm để đóng)" : "Đọc ghi chú bằng giọng nói"}
          className={`flex h-10 w-10 sm:h-8.5 sm:w-8.5 items-center justify-center rounded-full border transition-[background-color,border-color,color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer ${
            isTtsOpen
              ? "border-indigo-600 bg-indigo-600 text-white shadow-xs"
              : "border-border-default bg-surface-card/85 text-text-secondary hover:bg-bg-subtle hover:text-indigo-600 dark:hover:text-indigo-400"
          }`}
        >
          <Volume2 aria-hidden="true" className="h-4 w-4" />
        </button>

        {/* Export PDF */}
        <button
          type="button"
          onClick={onExportPdf}
          disabled={isExportingPdf}
          aria-label="Tải về ghi chú PDF"
          title={isExportingPdf ? "Đang xuất file PDF…" : "Tải về ghi chú PDF"}
          className="hidden md:flex h-8.5 w-8.5 items-center justify-center rounded-full border border-border-default bg-surface-card/85 text-text-secondary shadow-2xs hover:bg-bg-subtle hover:text-indigo-600 dark:hover:text-indigo-400 active:scale-[0.97] transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer disabled:opacity-60"
        >
          {isExportingPdf ? (
            <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin motion-reduce:animate-none text-indigo-600 dark:text-indigo-400" />
          ) : (
            <FileDown aria-hidden="true" className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
          )}
        </button>

        {/* Menu 3 chấm (Portal FloatingActionMenu) */}
        <button
          type="button"
          data-menu-trigger="true"
          onClick={handleToggleOptionsMenu}
          aria-haspopup="menu"
          aria-expanded={Boolean(optionsMenuPos)}
          aria-label="Tùy chọn khác cho ghi chú"
          title="Tùy chọn khác"
          className="flex h-10 w-10 sm:h-8.5 sm:w-8.5 items-center justify-center rounded-full border border-border-default bg-surface-card/85 text-text-secondary shadow-2xs hover:bg-bg-subtle active:scale-[0.97] transition-[background-color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer"
        >
          <MoreVertical aria-hidden="true" className="h-4 w-4" />
        </button>
      </div>

      {/* Portal Menu 1: Switcher danh sách ghi chú */}
      <FloatingActionMenu
        isOpen={Boolean(versionMenuPos)}
        position={versionMenuPos}
        onClose={() => setVersionMenuPos(null)}
        widthClass="w-[min(20rem,calc(100vw-1rem))]"
        ariaLabel="Danh sách các trang ghi chú"
      >
        <div className="flex items-center justify-between px-2.5 py-1.5 text-[11px] font-bold font-heading uppercase tracking-wider text-text-muted border-b border-border-subtle mb-1">
          <span>Danh sách ghi chú ({summaries.length})</span>
          {onBackToList && (
            <button
              type="button"
              onClick={() => {
                setVersionMenuPos(null);
                onBackToList();
              }}
              className="rounded-md text-indigo-600 dark:text-indigo-400 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer flex items-center gap-1 normal-case font-semibold"
            >
              <List aria-hidden="true" className="h-3 w-3" />
              <span>Xem tất cả</span>
            </button>
          )}
        </div>
        <div className="max-h-64 overflow-y-auto overscroll-contain space-y-0.5">
          {summaries.map((item) => {
            const parsedDate = new Date(item.updatedAt);
            const formattedDate = Number.isNaN(parsedDate.getTime())
              ? "Vừa cập nhật"
              : parsedDate.toLocaleDateString("vi-VN", {
                  hour: "2-digit",
                  minute: "2-digit",
                  day: "2-digit",
                  month: "2-digit",
                });
            return (
              <FloatingActionMenuItem
                key={item.id}
                onClick={() => {
                  setVersionMenuPos(null);
                  onSelectSummary(item.id);
                }}
                description={formattedDate}
                icon={
                  item.id === activeSummary?.id ? (
                    <Check className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                  ) : (
                    <NotebookText className="h-3.5 w-3.5 text-text-muted" />
                  )
                }
              >
                {getNoteDisplayTitle(item.title)}
              </FloatingActionMenuItem>
            );
          })}
        </div>
      </FloatingActionMenu>

      {/* Portal Menu 2: Tạo mới nhanh */}
      <FloatingActionMenu
        isOpen={Boolean(createMenuPos)}
        position={createMenuPos}
        onClose={() => setCreateMenuPos(null)}
        widthClass="w-64"
        ariaLabel="Tạo trang mới"
      >
        <FloatingActionMenuItem
          icon={<SquarePen className="h-4 w-4 text-[#4F46E5] dark:text-[#818CF8]" />}
          description="Tạo trang trống để tự do viết"
          disabled={isCreatingNote}
          onClick={() => {
            setCreateMenuPos(null);
            onCreateManual();
          }}
        >
          Ghi chú mới
        </FloatingActionMenuItem>

        <div role="separator" className="my-1 border-t border-border-subtle" />

        <FloatingActionMenuItem
          icon={<StudyMateAiIcon variant="simple" className="h-4 w-4 text-[#4F46E5] dark:text-[#818CF8]" />}
          description={aiCreateSubtitle}
          disabled={!hasReadyDocuments}
          onClick={() => {
            setCreateMenuPos(null);
            onOpenAiModal();
          }}
        >
          Tóm tắt bằng AI
        </FloatingActionMenuItem>
      </FloatingActionMenu>

      {/* Portal Menu 3: Tùy chọn trang hiện tại */}
      <FloatingActionMenu
        isOpen={Boolean(optionsMenuPos)}
        position={optionsMenuPos}
        onClose={() => setOptionsMenuPos(null)}
        widthClass="w-56"
        ariaLabel="Tùy chọn ghi chú hiện tại"
      >
        <FloatingActionMenuItem
          icon={<Edit2 aria-hidden="true" className="h-3.5 w-3.5" />}
          disabled={isDraft}
          onClick={handleStartRename}
        >
          Đổi tên ghi chú
        </FloatingActionMenuItem>

        {/*
          Tạm ẩn mục "Tinh chỉnh với AI" trong menu theo yêu cầu:
          {onOpenRefineModal && (
            <FloatingActionMenuItem onClick={onOpenRefineModal}>Tinh chỉnh với AI</FloatingActionMenuItem>
          )}
        */}

        <div className="md:hidden">
          <div role="separator" className="my-1 border-t border-border-subtle" />

          <FloatingActionMenuItem
            icon={
              isFocusMode ? (
                <Minimize2 aria-hidden="true" className="h-3.5 w-3.5" />
              ) : (
                <Maximize2 aria-hidden="true" className="h-3.5 w-3.5" />
              )
            }
            onClick={() => {
              setOptionsMenuPos(null);
              onToggleFocusMode();
            }}
          >
            {isFocusMode ? "Thoát mở rộng" : "Mở rộng khung viết"}
          </FloatingActionMenuItem>

          <FloatingActionMenuItem
            icon={<FileDown aria-hidden="true" className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />}
            disabled={isDraft || isExportingPdf}
            onClick={() => {
              setOptionsMenuPos(null);
              onExportPdf();
            }}
          >
            {isExportingPdf ? "Đang xuất PDF…" : "Tải về PDF"}
          </FloatingActionMenuItem>
        </div>

        <div role="separator" className="my-1 border-t border-border-subtle" />

        <FloatingActionMenuItem
          tone="danger"
          disabled={isDraft}
          icon={<Trash2 aria-hidden="true" className="h-3.5 w-3.5" />}
          onClick={() => {
            setOptionsMenuPos(null);
            setIsDeleteModalOpen(true);
          }}
        >
          Xóa ghi chú
        </FloatingActionMenuItem>
      </FloatingActionMenu>

      {/* Modal Rename chuẩn ModalShell */}
      <ModalShell
        isOpen={isRenaming}
        onClose={() => {
          if (!isSavingRename) setIsRenaming(false);
        }}
        role="dialog"
        size="sm"
        disableDismiss={isSavingRename}
        initialFocusRef={isFinePointer ? renameInputRef : undefined}
        labelledBy="summary-toolbar-rename-title"
      >
        <ModalHeader
          titleId="summary-toolbar-rename-title"
          title="Đổi tên ghi chú"
          subtitle="Nhập tiêu đề mới cho trang ghi chú"
          icon={<Edit2 aria-hidden="true" className="h-4.5 w-4.5" />}
          onClose={() => {
            if (!isSavingRename) setIsRenaming(false);
          }}
          closeDisabled={isSavingRename}
        />
        <form onSubmit={(e) => void handleSaveRename(e)} className="mt-4 space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="summary-toolbar-rename-input"
              className="block text-[11px] font-semibold font-heading uppercase tracking-wider text-text-muted"
            >
              Tiêu đề ghi chú
            </label>
            <input
              ref={renameInputRef}
              id="summary-toolbar-rename-input"
              name="summaryTitle"
              type="text"
              autoComplete="off"
              disabled={isSavingRename}
              value={editTitle}
              onChange={(e) => {
                setEditTitle(e.target.value);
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
              onClick={() => setIsRenaming(false)}
              className="h-10 sm:h-9 rounded-full border border-border-default px-4 text-xs font-semibold text-text-secondary hover:bg-bg-subtle active:scale-[0.97] transition-[background-color,transform] duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer disabled:opacity-50"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={isSavingRename || !editTitle.trim()}
              className="inline-flex h-10 sm:h-9 items-center gap-1.5 rounded-full bg-[#4F46E5] hover:bg-[#4338CA] px-5 text-xs font-semibold text-white disabled:opacity-50 active:scale-[0.97] transition-[background-color,transform] duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] shadow-xs cursor-pointer"
            >
              {isSavingRename && (
                <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" />
              )}
              <span>{isSavingRename ? "Đang lưu…" : "Lưu"}</span>
            </button>
          </ModalFooter>
        </form>
      </ModalShell>

      {/* Modal Delete chuẩn ConfirmDialog */}
      <ConfirmDialog
        isOpen={isDeleteModalOpen}
        title="Xóa ghi chú"
        description={
          activeSummary
            ? `Bạn có chắc chắn muốn xóa “${getNoteDisplayTitle(activeSummary.title)}” không? Toàn bộ nội dung và định dạng bên trong sẽ bị xóa vĩnh viễn.`
            : ""
        }
        confirmLabel="Xóa vĩnh viễn"
        cancelLabel="Hủy"
        tone="danger"
        onClose={() => setIsDeleteModalOpen(false)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
