"use client";

import React, { useState, useRef, useEffect } from "react";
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
} from "lucide-react";
import type { SummaryItem } from "@/types";
import type { AutoSaveStatus } from "@/hooks/useSummaries";
import { StudyMateAiIcon } from "@/components/ui/StudyMateAiIcon";
import { ModalFooter, ModalHeader, ModalShell } from "@/components/ui/ModalShell";
import DeleteSummaryModal from "./DeleteSummaryModal";
import { getNoteDisplayTitle } from "./noteHelpers";

interface SummaryToolbarProps {
  summaries: SummaryItem[];
  activeSummary: SummaryItem | null;
  onSelectSummary: (summaryId: string) => void;
  onCreateManual: () => void;
  onOpenAiModal: () => void;
  isCreatingNote?: boolean;
  hasDocuments?: boolean;
  hasReadyDocuments?: boolean;
  onBackToList?: () => void;
  onToggleTts: () => void;
  isTtsOpen: boolean;
  onExportPdf: () => void;
  isExportingPdf: boolean;
  onRenameSummary: (summaryId: string, newTitle: string) => void;
  onDeleteSummary: (summaryId: string) => void;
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
  isCreatingNote = false,
  hasDocuments = false,
  hasReadyDocuments = false,
  onBackToList,
  onToggleTts,
  isTtsOpen,
  onExportPdf,
  isExportingPdf,
  onRenameSummary,
  onDeleteSummary,
  autoSaveStatus,
  zoomPercent,
  onZoomIn,
  onZoomOut,
  onZoomReset,
  isFocusMode,
  onToggleFocusMode,
}: SummaryToolbarProps) {
  // Dropdown chọn ghi chú
  const [isVersionDropdownOpen, setIsVersionDropdownOpen] = useState(false);
  // Popover nút tạo mới (Ghi chú trống / Tóm tắt AI)
  const [isCreateMenuOpen, setIsCreateMenuOpen] = useState(false);
  // Menu 3 chấm (Đổi tên / Xóa)
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isRenaming, setIsRenaming] = useState(false);
  const [editTitle, setEditTitle] = useState("");
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);

  const dropdownRef = useRef<HTMLDivElement>(null);
  const createMenuRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const renameInputRef = useRef<HTMLInputElement>(null);

  // Đóng các popover khi click bên ngoài hoặc nhấn Escape
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      const target = event.target as Node;
      if (dropdownRef.current && !dropdownRef.current.contains(target)) {
        setIsVersionDropdownOpen(false);
      }
      if (createMenuRef.current && !createMenuRef.current.contains(target)) {
        setIsCreateMenuOpen(false);
      }
      if (menuRef.current && !menuRef.current.contains(target)) {
        setIsMenuOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsVersionDropdownOpen(false);
        setIsCreateMenuOpen(false);
        setIsMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  const handleStartRename = () => {
    setIsMenuOpen(false);
    setEditTitle(activeSummary?.title || "");
    setIsRenaming(true);
  };

  const handleSaveRename = (e: React.FormEvent) => {
    e.preventDefault();
    if (activeSummary && editTitle.trim()) {
      onRenameSummary(activeSummary.id, editTitle.trim());
    }
    setIsRenaming(false);
  };

  const handleConfirmDelete = () => {
    if (activeSummary) {
      onDeleteSummary(activeSummary.id);
    }
  };

  const aiCreateSubtitle = !hasDocuments
    ? "Tải tài liệu lên để sử dụng"
    : !hasReadyDocuments
      ? "Đang chờ xử lý tài liệu…"
      : "Tổng hợp tự động từ tài liệu";

  const isFinePointer =
    typeof window !== "undefined" &&
    window.matchMedia("(pointer: fine)").matches;

  return (
    <div className="relative z-30 flex min-h-13 items-center justify-between gap-2 border-b border-black/[0.06] dark:border-white/[0.08] bg-white/85 dark:bg-[#12151C]/85 px-3 py-2 sm:px-4 backdrop-blur-md select-none">
      {/* Cụm Bên Trái: Nút Quay lại danh sách + Dropdown Ghi chú + Nút Tạo mới + Trạng thái lưu */}
      <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
        {/* Nút Quay lại danh sách phong cách Apple Pill */}
        {onBackToList && (
          <button
            type="button"
            onClick={onBackToList}
            aria-label="Quay lại danh sách ghi chú"
            title="Quay lại danh sách ghi chú"
            className="flex h-9 w-9 sm:h-8.5 sm:w-8.5 items-center justify-center rounded-full border border-black/[0.06] dark:border-white/[0.08] bg-black/[0.02] dark:bg-white/[0.03] text-neutral-600 dark:text-neutral-300 shadow-2xs hover:bg-black/[0.05] dark:hover:bg-white/[0.06] hover:text-indigo-600 dark:hover:text-indigo-400 active:scale-[0.97] transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer shrink-0"
          >
            <ChevronLeft aria-hidden="true" className="h-4.5 w-4.5" />
          </button>
        )}

        {/* Dropdown danh sách các trang ghi chú */}
        <div className="relative min-w-0" ref={dropdownRef}>
          <button
            type="button"
            onClick={() => setIsVersionDropdownOpen(!isVersionDropdownOpen)}
            aria-haspopup="listbox"
            aria-expanded={isVersionDropdownOpen}
            aria-label="Chuyển đổi trang ghi chú"
            title="Nhấn để chuyển sang ghi chú khác"
            className="flex h-9 sm:h-8.5 items-center gap-1.5 sm:gap-2 rounded-full border border-black/[0.06] dark:border-white/[0.08] bg-black/[0.02] dark:bg-white/[0.03] px-3 sm:px-3.5 text-xs sm:text-sm font-semibold font-heading text-neutral-800 dark:text-neutral-200 shadow-2xs hover:bg-black/[0.05] dark:hover:bg-white/[0.06] hover:border-indigo-300 dark:hover:border-indigo-700 active:scale-[0.97] transition-[background-color,border-color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer max-w-[150px] xs:max-w-[190px] sm:max-w-[260px] md:max-w-[320px]"
          >
            <NotebookText aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-indigo-600 dark:text-indigo-400" />
            <span className="truncate">
              {activeSummary ? getNoteDisplayTitle(activeSummary.title) : "Chọn ghi chú"}
            </span>
            <ChevronDown aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-neutral-400" />
          </button>

          {/* Menu Dropdown - Apple Popover (origin-top-left từ trigger) */}
          {isVersionDropdownOpen && (
            <div className="origin-top-left absolute left-0 top-full mt-1.5 z-50 w-72 sm:w-80 rounded-[20px] border border-black/[0.08] dark:border-white/[0.12] bg-white dark:bg-[#1A1E29] p-2 shadow-2xl animate-in fade-in zoom-in-95 duration-150 motion-reduce:animate-none">
              <div className="flex items-center justify-between px-3 py-2 text-[11px] font-bold font-heading uppercase tracking-wider text-neutral-400 dark:text-neutral-500 border-b border-black/[0.06] dark:border-white/[0.08]">
                <span>Danh sách ghi chú ({summaries.length})</span>
                {onBackToList && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsVersionDropdownOpen(false);
                      onBackToList();
                    }}
                    className="rounded-md text-indigo-600 dark:text-indigo-400 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer flex items-center gap-1 lowercase first-letter:uppercase"
                  >
                    <List aria-hidden="true" className="h-3 w-3" />
                    <span>Xem tất cả</span>
                  </button>
                )}
              </div>

              {/* Danh sách các ghi chú */}
              <div className="max-h-64 overflow-y-auto overscroll-contain space-y-0.5 p-1">
                {summaries.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelectSummary(item.id);
                      setIsVersionDropdownOpen(false);
                    }}
                    className={`flex items-start justify-between w-full rounded-xl px-2.5 py-2 text-left text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer ${
                      item.id === activeSummary?.id
                        ? "bg-indigo-50 dark:bg-indigo-950/40 font-semibold text-indigo-900 dark:text-indigo-300 border border-indigo-200/60 dark:border-indigo-800/50"
                        : "text-neutral-700 dark:text-neutral-300 hover:bg-black/[0.03] dark:hover:bg-white/[0.04] border border-transparent"
                    }`}
                  >
                    <div className="truncate pr-2">
                      <div className="truncate">{getNoteDisplayTitle(item.title)}</div>
                      <div className="text-[10px] text-neutral-400 dark:text-neutral-500 mt-0.5 tabular-nums">
                        {new Date(item.updatedAt).toLocaleDateString("vi-VN", {
                          hour: "2-digit",
                          minute: "2-digit",
                          day: "2-digit",
                          month: "2-digit",
                        })}
                      </div>
                    </div>
                    {item.id === activeSummary?.id && (
                      <Check aria-hidden="true" className="h-4 w-4 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Nút Tạo mới nhanh (Ghi chú mới / Tóm tắt bằng AI) */}
        <div className="relative shrink-0" ref={createMenuRef}>
          <button
            type="button"
            onClick={() => setIsCreateMenuOpen(!isCreateMenuOpen)}
            disabled={isCreatingNote}
            aria-haspopup="menu"
            aria-expanded={isCreateMenuOpen}
            aria-label="Tạo ghi chú mới hoặc tóm tắt bằng AI"
            title="Tạo ghi chú mới hoặc tóm tắt bằng AI"
            className="flex h-9 w-9 sm:h-8.5 sm:w-8.5 items-center justify-center rounded-full border border-black/[0.06] dark:border-white/[0.08] bg-black/[0.02] dark:bg-white/[0.03] text-neutral-600 dark:text-neutral-300 shadow-2xs hover:bg-black/[0.05] dark:hover:bg-white/[0.06] hover:text-indigo-600 dark:hover:text-indigo-400 active:scale-[0.97] transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer disabled:opacity-60"
          >
            {isCreatingNote ? (
              <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin motion-reduce:animate-none text-indigo-600 dark:text-indigo-400" />
            ) : (
              <Plus aria-hidden="true" className="h-4 w-4" />
            )}
          </button>

          {isCreateMenuOpen && (
            <div className="origin-top-left absolute left-0 top-full mt-1.5 z-50 w-64 rounded-[20px] border border-black/[0.08] dark:border-white/[0.12] bg-white dark:bg-[#1A1E29] p-1.5 shadow-2xl animate-in fade-in zoom-in-95 duration-150 motion-reduce:animate-none">
              <button
                type="button"
                onClick={() => {
                  setIsCreateMenuOpen(false);
                  onCreateManual();
                }}
                disabled={isCreatingNote}
                className="flex items-start gap-2.5 w-full rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-indigo-50/70 dark:hover:bg-indigo-950/30 cursor-pointer disabled:opacity-50"
              >
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-indigo-50 dark:bg-indigo-950/50 text-[#4F46E5] dark:text-[#818CF8]">
                  <SquarePen className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                    Ghi chú mới
                  </div>
                  <div className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5">
                    Tạo trang trống để tự do viết
                  </div>
                </div>
              </button>

              <div className="my-1 border-t border-black/[0.06] dark:border-white/[0.08]" />

              <button
                type="button"
                onClick={() => {
                  setIsCreateMenuOpen(false);
                  onOpenAiModal();
                }}
                disabled={!hasReadyDocuments}
                className="flex items-start gap-2.5 w-full rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-black/[0.04] dark:hover:bg-white/[0.05] cursor-pointer disabled:opacity-45 disabled:pointer-events-none"
              >
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-indigo-50 dark:bg-indigo-950/50 text-[#4F46E5] dark:text-[#818CF8]">
                  <StudyMateAiIcon variant="simple" className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                    Tóm tắt bằng AI
                  </div>
                  <div className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5">
                    {aiCreateSubtitle}
                  </div>
                </div>
              </button>
            </div>
          )}
        </div>

        {/* Trạng thái Auto-save */}
        <div role="status" aria-live="polite" className="hidden lg:flex items-center gap-1.5 text-[11px] text-neutral-400 dark:text-neutral-500 pl-1 shrink-0">
          {autoSaveStatus === "saving" && (
            <>
              <Loader2 aria-hidden="true" className="h-3 w-3 animate-spin motion-reduce:animate-none text-indigo-500" />
              <span className="text-indigo-600 dark:text-indigo-400">Đang lưu…</span>
            </>
          )}
          {autoSaveStatus === "saved" && (
            <>
              <Check aria-hidden="true" className="h-3 w-3 text-emerald-500" />
              <span>Đã lưu</span>
            </>
          )}
          {autoSaveStatus === "unsaved" && (
            <>
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-amber-400" />
              <span>Chưa lưu</span>
            </>
          )}
        </div>
      </div>

      {/* Cụm Bên Phải: Zoom Controls + Mở rộng Focus Mode + Icon Đọc ghi chú + Icon Tải PDF + Menu 3 chấm */}
      <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
        {/* Bộ điều khiển Phóng to / Thu nhỏ (Zoom) - Apple Segmented Control */}
        <div className="flex items-center rounded-full border border-black/[0.06] dark:border-white/[0.08] bg-black/[0.04] dark:bg-white/[0.06] p-0.5 shadow-2xs">
          <button
            type="button"
            onClick={onZoomOut}
            disabled={zoomPercent <= 75}
            aria-label="Thu nhỏ cỡ chữ"
            title="Thu nhỏ cỡ chữ"
            className="flex h-7 w-7 items-center justify-center rounded-full text-neutral-600 dark:text-neutral-400 hover:bg-white dark:hover:bg-[#1C2029] hover:text-indigo-600 dark:hover:text-indigo-400 active:scale-[0.97] transition-[background-color,color,transform] duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
          >
            <ZoomOut aria-hidden="true" className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={onZoomReset}
            aria-label={`Cỡ chữ ${zoomPercent}%, nhấn để đặt lại 100%`}
            title="Nhấn để đặt lại 100%"
            className="px-2 rounded-full text-[11px] font-semibold text-neutral-700 dark:text-neutral-300 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer min-w-[40px] text-center tabular-nums"
          >
            {zoomPercent}%
          </button>

          <button
            type="button"
            onClick={onZoomIn}
            disabled={zoomPercent >= 175}
            aria-label="Phóng to cỡ chữ"
            title="Phóng to cỡ chữ"
            className="flex h-7 w-7 items-center justify-center rounded-full text-neutral-600 dark:text-neutral-400 hover:bg-white dark:hover:bg-[#1C2029] hover:text-indigo-600 dark:hover:text-indigo-400 active:scale-[0.97] transition-[background-color,color,transform] duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
          >
            <ZoomIn aria-hidden="true" className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Nút Mở rộng giao diện / Chế độ tập trung (Focus Mode) */}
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
          className={`flex h-9 w-9 sm:h-8.5 sm:w-8.5 items-center justify-center rounded-full border transition-[background-color,border-color,color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer ${
            isFocusMode
              ? "border-indigo-600 bg-indigo-600 text-white shadow-sm hover:bg-indigo-700"
              : "border-black/[0.06] dark:border-white/[0.08] bg-black/[0.02] dark:bg-white/[0.03] text-neutral-600 dark:text-neutral-300 hover:border-indigo-300 hover:text-indigo-600 dark:hover:text-indigo-400"
          }`}
        >
          {isFocusMode ? (
            <Minimize2 aria-hidden="true" className="h-4 w-4" />
          ) : (
            <Maximize2 aria-hidden="true" className="h-4 w-4" />
          )}
        </button>

        {/* Icon Đọc ghi chú (TTS) */}
        <button
          type="button"
          onClick={onToggleTts}
          aria-pressed={isTtsOpen}
          aria-label={isTtsOpen ? "Đóng trình đọc giọng nói" : "Đọc ghi chú bằng giọng nói"}
          title={isTtsOpen ? "Đang mở trình đọc giọng nói (Bấm để đóng)" : "Đọc ghi chú bằng giọng nói"}
          className={`flex h-9 w-9 sm:h-8.5 sm:w-8.5 items-center justify-center rounded-full border transition-[background-color,border-color,color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer ${
            isTtsOpen
              ? "border-indigo-600 bg-indigo-600 text-white shadow-xs"
              : "border-black/[0.06] dark:border-white/[0.08] bg-black/[0.02] dark:bg-white/[0.03] text-neutral-600 dark:text-neutral-300 hover:bg-black/[0.05] dark:hover:bg-white/[0.06] hover:text-indigo-600 dark:hover:text-indigo-400"
          }`}
        >
          <Volume2 aria-hidden="true" className="h-4 w-4" />
        </button>

        {/* Icon Tải về PDF */}
        <button
          type="button"
          onClick={onExportPdf}
          disabled={isExportingPdf}
          aria-label="Tải về ghi chú PDF"
          title={isExportingPdf ? "Đang xuất file PDF…" : "Tải về ghi chú PDF"}
          className="flex h-9 w-9 sm:h-8.5 sm:w-8.5 items-center justify-center rounded-full border border-black/[0.06] dark:border-white/[0.08] bg-black/[0.02] dark:bg-white/[0.03] text-neutral-600 dark:text-neutral-300 shadow-2xs hover:bg-black/[0.05] dark:hover:bg-white/[0.06] hover:text-indigo-600 dark:hover:text-indigo-400 active:scale-[0.97] transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer disabled:opacity-60"
        >
          {isExportingPdf ? (
            <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin motion-reduce:animate-none text-indigo-600 dark:text-indigo-400" />
          ) : (
            <FileDown aria-hidden="true" className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
          )}
        </button>

        {/* Menu 3 chấm (Đổi tên / Xóa) */}
        <div className="relative" ref={menuRef}>
          <button
            type="button"
            onClick={() => setIsMenuOpen(!isMenuOpen)}
            aria-haspopup="menu"
            aria-expanded={isMenuOpen}
            aria-label="Tùy chọn khác cho ghi chú"
            title="Tùy chọn khác"
            className="flex h-9 w-9 sm:h-8.5 sm:w-8.5 items-center justify-center rounded-full border border-black/[0.06] dark:border-white/[0.08] bg-black/[0.02] dark:bg-white/[0.03] text-neutral-600 dark:text-neutral-300 shadow-2xs hover:bg-black/[0.05] dark:hover:bg-white/[0.06] active:scale-[0.97] transition-[background-color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer"
          >
            <MoreVertical aria-hidden="true" className="h-4 w-4" />
          </button>

          {isMenuOpen && (
            <div role="menu" className="origin-top-right absolute right-0 top-full mt-1.5 z-50 w-44 rounded-[20px] border border-black/[0.08] dark:border-white/[0.12] bg-white dark:bg-[#1A1E29] p-1.5 shadow-2xl animate-in fade-in zoom-in-95 duration-150 motion-reduce:animate-none">
              <button
                type="button"
                role="menuitem"
                onClick={handleStartRename}
                className="flex items-center gap-2 w-full rounded-xl px-3 py-2 text-xs font-medium text-neutral-700 dark:text-neutral-300 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] transition-colors cursor-pointer"
              >
                <Edit2 aria-hidden="true" className="h-3.5 w-3.5 text-neutral-400" />
                <span>Đổi tên ghi chú</span>
              </button>
              <div role="separator" className="my-1 border-t border-black/[0.06] dark:border-white/[0.08]" />
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setIsMenuOpen(false);
                  setIsDeleteModalOpen(true);
                }}
                className="flex items-center gap-2 w-full rounded-xl px-3 py-2 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 transition-colors cursor-pointer"
              >
                <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
                <span>Xóa ghi chú</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Modal Rename chuẩn ModalShell */}
      <ModalShell
        isOpen={isRenaming}
        onClose={() => setIsRenaming(false)}
        role="dialog"
        size="sm"
        initialFocusRef={isFinePointer ? renameInputRef : undefined}
        labelledBy="summary-toolbar-rename-title"
      >
        <ModalHeader
          titleId="summary-toolbar-rename-title"
          title="Đổi tên ghi chú"
          subtitle="Nhập tiêu đề mới cho trang ghi chú"
          icon={<Edit2 aria-hidden="true" className="h-4.5 w-4.5" />}
          onClose={() => setIsRenaming(false)}
        />
        <form onSubmit={handleSaveRename} className="mt-4 space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="summary-toolbar-rename-input"
              className="block text-[11px] font-semibold font-heading uppercase tracking-wider text-[#5E5C6E] dark:text-[#9DA3AF]"
            >
              Tiêu đề ghi chú
            </label>
            <input
              ref={renameInputRef}
              id="summary-toolbar-rename-input"
              name="summaryTitle"
              type="text"
              autoComplete="off"
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              placeholder="Nhập tiêu đề ghi chú…"
              className="w-full rounded-xl border border-black/[0.1] dark:border-white/[0.12] bg-white dark:bg-[#1A1E29] px-3.5 py-2.5 text-sm text-[#0B1C30] dark:text-[#EFF0F6] outline-none transition-[border-color,box-shadow] duration-150 focus:border-[#4F46E5] focus:ring-2 focus:ring-[#4F46E5]/20"
            />
          </div>
          <ModalFooter>
            <button
              type="button"
              onClick={() => setIsRenaming(false)}
              className="h-10 sm:h-9 rounded-full border border-black/[0.08] dark:border-white/[0.1] px-4 text-xs font-semibold text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-white/[0.06] active:scale-[0.97] transition-[background-color,transform] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={!editTitle.trim()}
              className="h-10 sm:h-9 rounded-full bg-[#4F46E5] hover:bg-[#4338CA] px-5 text-xs font-semibold text-white disabled:opacity-50 active:scale-[0.97] transition-[background-color,transform] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] shadow-xs cursor-pointer"
            >
              Lưu
            </button>
          </ModalFooter>
        </form>
      </ModalShell>

      {/* Modal Delete */}
      <DeleteSummaryModal
        isOpen={isDeleteModalOpen}
        summaryTitle={activeSummary ? getNoteDisplayTitle(activeSummary.title) : undefined}
        onClose={() => setIsDeleteModalOpen(false)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
