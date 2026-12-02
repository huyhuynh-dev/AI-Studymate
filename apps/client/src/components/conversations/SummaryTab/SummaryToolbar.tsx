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
  ZoomIn,
  ZoomOut,
  Maximize2,
  Minimize2,
  List,
  NotebookText,
  SquarePen,
  Sparkles,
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
  onSelectSummary,
  onCreateManual,
  onOpenAiModal,
  onOpenRefineModal,
  isCreatingNote = false,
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
        menuWidth: 224,
        menuHeight: isNarrow
          ? onOpenRefineModal
            ? 300
            : 256
          : onOpenRefineModal
            ? 156
            : 112,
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

        {/* Trạng thái Auto-save — luôn hiển thị ở mọi độ rộng */}
        <div
          role="status"
          aria-live="polite"
          title={
            autoSaveStatus === "saving"
              ? "Đang tự động lưu…"
              : autoSaveStatus === "unsaved"
                ? "Có thay đổi chưa lưu"
                : "Đã lưu tự động"
          }
          className="flex items-center gap-1.5 text-[11px] text-text-muted pl-0.5 sm:pl-1 shrink-0"
        >
          {autoSaveStatus === "saving" && (
            <>
              <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none text-indigo-500" />
              <span className="hidden md:inline text-indigo-600 dark:text-indigo-400">
                Đang lưu…
              </span>
            </>
          )}
          {autoSaveStatus === "saved" && (
            <>
              <Check aria-hidden="true" className="h-3.5 w-3.5 text-emerald-500" />
              <span className="hidden md:inline">Đã lưu</span>
            </>
          )}
          {autoSaveStatus === "unsaved" && (
            <>
              <span aria-hidden="true" className="h-2 w-2 rounded-full bg-amber-400" />
              <span className="hidden md:inline text-amber-600 dark:text-amber-400">
                Chưa lưu
              </span>
            </>
          )}
        </div>
      </div>

      {/* Cụm Bên Phải: Zoom (md+) + Tinh chỉnh AI + Focus Mode (md+) + TTS + Tải PDF (md+) + Menu 3 chấm */}
      <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
        {/* Zoom Segmented Control (hiển thị từ tablet/desktop; trên mobile nằm trong Menu 3 chấm) */}
        <div className="hidden md:flex items-center rounded-full border border-border-default bg-bg-subtle/80 p-0.5 shadow-2xs">
          <button
            type="button"
            onClick={onZoomOut}
            disabled={zoomPercent <= 75}
            aria-label="Thu nhỏ cỡ chữ"
            title="Thu nhỏ cỡ chữ"
            className="flex h-7 w-7 items-center justify-center rounded-full text-text-secondary hover:bg-surface-card hover:text-indigo-600 dark:hover:text-indigo-400 active:scale-[0.97] transition-[background-color,color,transform] duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
          >
            <ZoomOut aria-hidden="true" className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={onZoomReset}
            aria-label={`Cỡ chữ ${zoomPercent}%, nhấn để đặt lại 100%`}
            title="Nhấn để đặt lại 100%"
            className="px-1.5 sm:px-2 rounded-full text-[11px] font-semibold text-text-primary hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer min-w-[38px] text-center tabular-nums"
          >
            {zoomPercent}%
          </button>

          <button
            type="button"
            onClick={onZoomIn}
            disabled={zoomPercent >= 175}
            aria-label="Phóng to cỡ chữ"
            title="Phóng to cỡ chữ"
            className="flex h-7 w-7 items-center justify-center rounded-full text-text-secondary hover:bg-surface-card hover:text-indigo-600 dark:hover:text-indigo-400 active:scale-[0.97] transition-[background-color,color,transform] duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
          >
            <ZoomIn aria-hidden="true" className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Nút Tinh chỉnh AI */}
        {onOpenRefineModal && (
          <button
            type="button"
            onClick={onOpenRefineModal}
            disabled={!activeSummary || isRefining}
            aria-label="Tinh chỉnh ghi chú với AI"
            title="Yêu cầu AI viết lại hoặc tinh chỉnh trang ghi chú này"
            className="hidden sm:inline-flex h-8.5 items-center gap-1.5 rounded-full border border-indigo-500/25 bg-indigo-500/10 px-2.5 sm:px-3 text-xs font-semibold text-indigo-700 dark:text-indigo-300 shadow-2xs hover:bg-indigo-500/18 active:scale-[0.97] transition-[background-color,transform] duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer disabled:opacity-50"
          >
            {isRefining ? (
              <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" />
            ) : (
              <Sparkles aria-hidden="true" className="h-3.5 w-3.5" />
            )}
            <span className="hidden xl:inline">Tinh chỉnh AI</span>
          </button>
        )}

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
          onClick={handleStartRename}
        >
          Đổi tên ghi chú
        </FloatingActionMenuItem>

        {onOpenRefineModal && (
          <FloatingActionMenuItem
            icon={<Sparkles aria-hidden="true" className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />}
            disabled={!activeSummary || isRefining}
            onClick={() => {
              setOptionsMenuPos(null);
              onOpenRefineModal();
            }}
          >
            Tinh chỉnh với AI
          </FloatingActionMenuItem>
        )}

        <div className="md:hidden">
          <div role="separator" className="my-1 border-t border-border-subtle" />

          <FloatingActionMenuItem
            icon={<ZoomIn aria-hidden="true" className="h-3.5 w-3.5" />}
            disabled={zoomPercent >= 175}
            onClick={() => {
              setOptionsMenuPos(null);
              onZoomIn();
            }}
          >
            Phóng to chữ ({zoomPercent}%)
          </FloatingActionMenuItem>

          <FloatingActionMenuItem
            icon={<ZoomOut aria-hidden="true" className="h-3.5 w-3.5" />}
            disabled={zoomPercent <= 75}
            onClick={() => {
              setOptionsMenuPos(null);
              onZoomOut();
            }}
          >
            Thu nhỏ chữ
          </FloatingActionMenuItem>

          {zoomPercent !== 100 && (
            <FloatingActionMenuItem
              onClick={() => {
                setOptionsMenuPos(null);
                onZoomReset();
              }}
            >
              Đặt lại cỡ chữ 100%
            </FloatingActionMenuItem>
          )}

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
            disabled={isExportingPdf}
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
