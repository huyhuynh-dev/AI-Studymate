"use client";

import React, {
  startTransition,
  useDeferredValue,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Check,
  ChevronDown,
  Clock,
  Edit2,
  FileDown,
  FileText,
  ListFilter,
  Loader2,
  MoreVertical,
  NotebookPen,
  Plus,
  RotateCcw,
  Search,
  SquarePen,
  Trash2,
  X,
} from "lucide-react";
import type { DocumentItem, SummaryItem } from "@/types";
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
import { WorkspaceSearchInput } from "@/components/conversations/shared/WorkspaceSearchInput";
import { WorkspaceSegmentedPills } from "@/components/conversations/shared/WorkspaceSegmentedPills";
import { getDisplayDocumentTitle } from "@/components/conversations/DocumentsTab/shared/document-filename.helper";
import {
  extractNotePreviewText,
  filterAndSortSummaries,
  getNoteDisplayTitle,
  isAiSummaryItem,
  type SummaryModeFilter,
  type SummarySortOption,
  type SummarySourceFilter,
} from "./noteHelpers";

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

const MODE_OPTIONS: ReadonlyArray<{
  id: SummaryModeFilter;
  label: string;
}> = [
  { id: "all", label: "Tất cả kiểu" },
  { id: "study_guide", label: "Hồ sơ ôn thi" },
  { id: "key_takeaways", label: "Dàn ý cốt lõi" },
  { id: "qa_style", label: "Hỏi & Đáp" },
];

const SORT_OPTIONS: ReadonlyArray<{
  id: SummarySortOption;
  label: string;
}> = [
  { id: "newest", label: "Mới nhất" },
  { id: "oldest", label: "Cũ nhất" },
  { id: "name_asc", label: "Tên A → Z" },
  { id: "name_desc", label: "Tên Z → A" },
];

function getModeLabel(mode: SummaryModeFilter): string {
  return MODE_OPTIONS.find((opt) => opt.id === mode)?.label ?? "";
}

function getSortLabel(sort: SummarySortOption): string {
  return SORT_OPTIONS.find((opt) => opt.id === sort)?.label ?? "";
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
  const filterPopoverId = useId();
  const filterTriggerRef = useRef<HTMLButtonElement>(null);
  const filterPopoverRef = useRef<HTMLDivElement>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const [sourceFilter, setSourceFilter] = useState<SummarySourceFilter>("all");
  const [modeFilter, setModeFilter] = useState<SummaryModeFilter>("all");
  const [sortBy, setSortBy] = useState<SummarySortOption>("newest");
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [createMenuPos, setCreateMenuPos] = useState<FloatingMenuPosition | null>(
    null,
  );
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

  const activeAdvancedCount =
    (modeFilter !== "all" ? 1 : 0) + (sortBy !== "newest" ? 1 : 0);

  useEffect(() => {
    if (!isFilterOpen) return;

    const handleMouseDown = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (
        filterPopoverRef.current?.contains(target) ||
        filterTriggerRef.current?.contains(target)
      ) {
        return;
      }
      setIsFilterOpen(false);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        setIsFilterOpen(false);
        filterTriggerRef.current?.focus();
      }
    };

    window.addEventListener("mousedown", handleMouseDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("mousedown", handleMouseDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isFilterOpen]);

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

  const pillOptions = useMemo(
    () => [
      { id: "all" as const, label: "Tất cả", count: summaries.length },
      { id: "manual" as const, label: "Ghi chú", count: manualCount },
      { id: "ai" as const, label: "Tóm tắt AI", count: aiCount },
    ],
    [aiCount, manualCount, summaries.length],
  );

  const filteredSummaries = useMemo(
    () =>
      filterAndSortSummaries(summaries, {
        sourceFilter,
        modeFilter,
        searchQuery: deferredSearchQuery,
        sortBy,
        documentNameById,
      }),
    [summaries, sourceFilter, modeFilter, deferredSearchQuery, sortBy, documentNameById],
  );

  const handleResetAllFilters = () => {
    startTransition(() => {
      setSourceFilter("all");
      setModeFilter("all");
      setSortBy("newest");
      setSearchQuery("");
    });
  };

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

  const aiCreateSubtitle = !hasDocuments
    ? "Tải tài liệu lên để AI tóm tắt"
    : !hasReadyDocuments
      ? "Đang chờ tài liệu hoàn tất trích xuất…"
      : "Tổng hợp từ tài liệu học tập";

  const isFinePointer = useIsFinePointer();

  return (
    <div
      onScroll={() => {
        if (activeMenu) setActiveMenu(null);
        if (createMenuPos) setCreateMenuPos(null);
      }}
      className="flex min-h-0 w-full flex-1 flex-col overflow-y-auto overscroll-y-contain p-4 pb-[max(5.5rem,calc(env(safe-area-inset-bottom)+4.5rem))] sm:p-6 sm:pb-24"
    >
      <div className="flex flex-col gap-6">
        {/* Header 2 vế chuẩn Apple HIG — đồng bộ với Tab Nguồn tri thức */}
        <div className="flex flex-col gap-3 border-b border-black/[0.06] dark:border-white/[0.08] pb-4">
          <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
            {/* Bên trái: Tiêu đề + 3 pill trạng thái lọc */}
            <div className="flex min-w-0 flex-wrap items-center gap-3">
              <h2 className="shrink-0 font-heading text-lg sm:text-[19px] font-bold leading-snug tracking-[-0.02em] text-[#0B1C30] dark:text-[#EFF0F6] text-balance">
                Ghi chú &amp; Tóm tắt
              </h2>

              <WorkspaceSegmentedPills
                options={pillOptions}
                value={sourceFilter}
                onChange={(next) =>
                  startTransition(() => {
                    setSourceFilter(next);
                  })
                }
                ariaLabel="Lọc theo loại ghi chú"
                transitionName="summary-source-filter-pill"
              />
            </div>

            {/* Bên phải: Tìm kiếm + Nút Lọc/Sắp xếp + Nút chính Tạo ghi chú (Dropdown) */}
            <div className="flex min-w-0 flex-wrap items-center gap-2 sm:gap-2.5 xl:justify-end">
              <WorkspaceSearchInput
                value={searchQuery}
                onChange={setSearchQuery}
                placeholder="Tìm kiếm…"
                ariaLabel="Tìm kiếm ghi chú"
              />

              {/* Nút Lọc & Sắp xếp */}
              <div className="relative">
                <button
                  ref={filterTriggerRef}
                  type="button"
                  onClick={() => setIsFilterOpen((prev) => !prev)}
                  aria-label="Lọc theo kiểu và sắp xếp ghi chú"
                  aria-expanded={isFilterOpen}
                  aria-haspopup="dialog"
                  aria-controls={filterPopoverId}
                  title="Lọc & sắp xếp"
                  className={`relative inline-flex h-10 sm:h-9 items-center justify-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-[background-color,border-color,color,transform] duration-150 motion-reduce:transition-none active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer ${
                    activeAdvancedCount > 0 || isFilterOpen
                      ? "border-[#4F46E5]/35 bg-[#4F46E5]/10 text-[#4F46E5] dark:border-indigo-400/35 dark:bg-indigo-500/15 dark:text-indigo-300"
                      : "border-black/[0.08] dark:border-white/[0.1] bg-white dark:bg-white/[0.04] text-[#464555] dark:text-[#CBD5E1] hover:bg-black/[0.04] dark:hover:bg-white/[0.08]"
                  }`}
                >
                  <ListFilter aria-hidden="true" className="h-4 w-4" />
                  {activeAdvancedCount > 0 && (
                    <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[#4F46E5] px-1 text-[10px] font-bold tabular-nums text-white">
                      {activeAdvancedCount}
                    </span>
                  )}
                </button>

                {isFilterOpen && (
                  <div
                    ref={filterPopoverRef}
                    id={filterPopoverId}
                    role="dialog"
                    aria-label="Tùy chọn lọc và sắp xếp ghi chú"
                    className="origin-top-right absolute right-0 top-full z-40 mt-2 w-72 rounded-2xl border border-black/[0.08] dark:border-white/[0.12] bg-white/98 dark:bg-[#161922]/98 backdrop-blur-xl p-3.5 shadow-xl shadow-[#0B1C30]/10 dark:shadow-black/50 animate-in fade-in zoom-in-95 duration-150 motion-reduce:animate-none"
                  >
                    <div className="space-y-3.5">
                      <div>
                        <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-neutral-400 dark:text-neutral-500">
                          Kiểu nội dung
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {MODE_OPTIONS.map((option) => {
                            const selected = modeFilter === option.id;
                            return (
                              <button
                                key={option.id}
                                type="button"
                                onClick={() =>
                                  startTransition(() => {
                                    setModeFilter(option.id);
                                  })
                                }
                                aria-pressed={selected}
                                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-[background-color,border-color,color,transform] duration-150 motion-reduce:transition-none active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer ${
                                  selected
                                    ? "border-[#4F46E5]/35 bg-[#4F46E5]/10 text-[#4F46E5] dark:border-indigo-400/40 dark:bg-indigo-500/20 dark:text-indigo-300 font-semibold"
                                    : "border-black/[0.07] dark:border-white/[0.08] bg-neutral-50/70 dark:bg-white/[0.04] text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-white/[0.08]"
                                }`}
                              >
                                {selected && <Check aria-hidden="true" className="h-3 w-3" />}
                                <span>{option.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="border-t border-black/[0.06] dark:border-white/[0.08]" />

                      <div>
                        <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-neutral-400 dark:text-neutral-500">
                          Sắp xếp theo
                        </p>
                        <div className="grid grid-cols-2 gap-1.5">
                          {SORT_OPTIONS.map((option) => {
                            const selected = sortBy === option.id;
                            return (
                              <button
                                key={option.id}
                                type="button"
                                onClick={() =>
                                  startTransition(() => {
                                    setSortBy(option.id);
                                  })
                                }
                                aria-pressed={selected}
                                className={`inline-flex items-center justify-between rounded-xl border px-2.5 py-1.5 text-xs font-medium transition-[background-color,border-color,color,transform] duration-150 motion-reduce:transition-none active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer ${
                                  selected
                                    ? "border-[#4F46E5]/35 bg-[#4F46E5]/10 text-[#4F46E5] dark:border-indigo-400/40 dark:bg-indigo-500/20 dark:text-indigo-300 font-semibold"
                                    : "border-black/[0.07] dark:border-white/[0.08] bg-neutral-50/70 dark:bg-white/[0.04] text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-white/[0.08]"
                                }`}
                              >
                                <span>{option.label}</span>
                                {selected && <Check aria-hidden="true" className="h-3 w-3 shrink-0" />}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {activeAdvancedCount > 0 && (
                        <div className="border-t border-black/[0.06] dark:border-white/[0.08] pt-2.5 flex justify-end">
                          <button
                            type="button"
                            onClick={() => {
                              startTransition(() => {
                                setModeFilter("all");
                                setSortBy("newest");
                              });
                              setIsFilterOpen(false);
                            }}
                            className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 cursor-pointer"
                          >
                            <RotateCcw aria-hidden="true" className="h-3 w-3" />
                            <span>Đặt lại bộ lọc</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Nút chính "Tạo ghi chú" mở Dropdown Menu 2 lựa chọn */}
              <button
                type="button"
                data-menu-trigger="true"
                disabled={isCreatingNote}
                aria-haspopup="menu"
                aria-expanded={Boolean(createMenuPos)}
                onClick={(e) => {
                  if (createMenuPos) {
                    setCreateMenuPos(null);
                    return;
                  }
                  const rect = e.currentTarget.getBoundingClientRect();
                  setCreateMenuPos(
                    computeFloatingMenuPosition(rect, {
                      menuWidth: 248,
                      menuHeight: 132,
                      gap: 6,
                    }),
                  );
                }}
                className="inline-flex h-10 sm:h-9 items-center gap-1.5 rounded-full bg-[#4F46E5] hover:bg-[#4338CA] px-4 text-xs sm:text-sm font-semibold text-white shadow-xs shadow-indigo-500/20 active:scale-[0.98] transition-[background-color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] focus-visible:ring-offset-2 cursor-pointer shrink-0 disabled:opacity-60 disabled:pointer-events-none"
              >
                {isCreatingNote ? (
                  <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin motion-reduce:animate-none" />
                ) : (
                  <Plus aria-hidden="true" className="h-4 w-4 stroke-[2.5]" />
                )}
                <span>Tạo ghi chú</span>
                <ChevronDown
                  aria-hidden="true"
                  className={`h-3.5 w-3.5 opacity-85 transition-transform duration-150 motion-reduce:transition-none ${
                    createMenuPos ? "rotate-180" : ""
                  }`}
                />
              </button>
            </div>
          </div>

          {activeAdvancedCount > 0 && (
            <div
              aria-live="polite"
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-indigo-500/[0.05] dark:bg-indigo-500/[0.08] px-3 py-2 text-xs"
            >
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-medium text-[#5E5C6E] dark:text-[#9DA3AF]">
                  Đang áp dụng:
                </span>
                {modeFilter !== "all" && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#4F46E5]/25 bg-white dark:bg-[#1E2330] px-2.5 py-0.5 font-semibold text-[#4F46E5] dark:text-indigo-300">
                    <span>Kiểu: {getModeLabel(modeFilter)}</span>
                    <button
                      type="button"
                      onClick={() =>
                        startTransition(() => {
                          setModeFilter("all");
                        })
                      }
                      aria-label="Tắt lọc kiểu nội dung"
                      className="ml-0.5 rounded-full p-0.5 hover:bg-indigo-500/10 cursor-pointer"
                    >
                      <X aria-hidden="true" className="h-3 w-3" />
                    </button>
                  </span>
                )}
                {sortBy !== "newest" && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#4F46E5]/25 bg-white dark:bg-[#1E2330] px-2.5 py-0.5 font-semibold text-[#4F46E5] dark:text-indigo-300">
                    <span>Sắp xếp: {getSortLabel(sortBy)}</span>
                    <button
                      type="button"
                      onClick={() =>
                        startTransition(() => {
                          setSortBy("newest");
                        })
                      }
                      aria-label="Đặt lại sắp xếp mặc định"
                      className="ml-0.5 rounded-full p-0.5 hover:bg-indigo-500/10 cursor-pointer"
                    >
                      <X aria-hidden="true" className="h-3 w-3" />
                    </button>
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={handleResetAllFilters}
                className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 cursor-pointer"
              >
                <X aria-hidden="true" className="h-3.5 w-3.5" />
                <span>Tắt toàn bộ lọc</span>
              </button>
            </div>
          )}
        </div>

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
                : modeFilter !== "all"
                  ? "Không có bản tóm tắt nào thuộc kiểu nội dung đang chọn."
                  : sourceFilter === "manual"
                    ? "Chưa có trang ghi chú tự viết nào trong phiên học này."
                    : sourceFilter === "ai"
                      ? "Chưa có bản tóm tắt AI nào được tạo trong phiên học này."
                      : "Chưa có ghi chú nào được tạo trong phiên học này."}
            </p>
            {(searchQuery || sourceFilter !== "all" || modeFilter !== "all" || sortBy !== "newest") && (
              <button
                type="button"
                onClick={handleResetAllFilters}
                className="mt-3 rounded-full px-3 py-1.5 text-xs font-semibold text-[#4F46E5] dark:text-[#818CF8] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer"
              >
                Xóa bộ lọc ({summaries.length})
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
              const docNames = item.sourceMeta?.documentNames?.filter(Boolean) ?? [];
              const docTooltip = docNames.length > 0 ? docNames.join(", ") : undefined;
              const rawSingleDocName =
                item.document?.fileName ||
                (item.documentId ? documentNameById.get(item.documentId) : undefined) ||
                (docNames.length === 1 ? docNames[0] : undefined);
              const docLabel = rawSingleDocName
                ? getDisplayDocumentTitle(rawSingleDocName)
                : docNames.length > 1
                  ? `${getDisplayDocumentTitle(docNames[0])} (+${docNames.length - 1})`
                  : item.sourceMeta?.scope === "conversation"
                    ? "Toàn bộ tài liệu"
                    : undefined;

              return (
                <article
                  key={item.id}
                  style={CARD_SQUIRCLE_STYLE}
                  className="cv-auto group relative flex min-w-0 flex-col justify-between rounded-[20px] border border-black/[0.06] dark:border-white/[0.08] bg-white dark:bg-[#161922] p-4.5 shadow-[0_1px_2px_rgba(15,23,42,0.03),0_4px_14px_-4px_rgba(15,23,42,0.05)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] [@media(hover:hover)]:hover:-translate-y-0.5 [@media(hover:hover)]:hover:border-indigo-500/25 dark:[@media(hover:hover)]:hover:border-indigo-400/35 [@media(hover:hover)]:hover:shadow-[0_12px_28px_-8px_rgba(79,70,229,0.12),0_2px_6px_-1px_rgba(15,23,42,0.04)] dark:[@media(hover:hover)]:hover:bg-[#1B1F2A] active:scale-[0.99] transition-[transform,box-shadow,border-color,background-color] duration-200 ease-[var(--ease-apple)] motion-reduce:transition-none motion-reduce:hover:translate-y-0"
                >
                  {/* Stretched accessible card trigger */}
                  <button
                    type="button"
                    onClick={() => onSelectSummary(item.id)}
                    aria-label={`Mở ${isAi ? "tóm tắt AI" : "ghi chú"} ${displayTitle}`}
                    className="absolute inset-0 rounded-[20px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer"
                  />

                  <div className="pointer-events-none min-w-0">
                    {/* Top row: Icon nhỏ phân biệt + Menu 3 chấm (bỏ badge chữ gây nhiễu) */}
                    <div className="flex items-center justify-between gap-2 mb-2.5">
                      <div
                        title={isAi ? "Tóm tắt AI" : "Ghi chú tự viết"}
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl transition-colors duration-150 motion-reduce:transition-none ${
                          isAi
                            ? "bg-indigo-500/[0.09] text-[#4F46E5] dark:bg-indigo-500/15 dark:text-[#A5B4FC] group-hover:bg-[#4F46E5] group-hover:text-white"
                            : "bg-emerald-500/[0.09] text-[#006C49] dark:bg-emerald-500/15 dark:text-[#34D399] group-hover:bg-emerald-600 group-hover:text-white"
                        }`}
                      >
                        {isAi ? (
                          <StudyMateAiIcon variant="simple" className="h-4 w-4" />
                        ) : (
                          <NotebookPen aria-hidden="true" className="h-4 w-4" />
                        )}
                      </div>

                      <button
                        type="button"
                        data-menu-trigger="true"
                        onClick={(e) => handleToggleMenu(item, e)}
                        aria-label={`Tùy chọn cho ${displayTitle}`}
                        aria-haspopup="menu"
                        aria-expanded={isMenuOpen}
                        title="Tùy chọn"
                        className="pointer-events-auto relative z-10 -mr-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-text-muted hover:bg-black/[0.05] dark:hover:bg-white/[0.08] hover:text-text-primary active:scale-[0.95] transition-[background-color,color,transform] duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer"
                      >
                        <MoreVertical aria-hidden="true" className="h-4 w-4" />
                      </button>
                    </div>

                    {/* Title */}
                    <h3
                      title={displayTitle}
                      className="font-heading text-[15px] font-bold leading-[1.4] tracking-[-0.01em] text-text-primary group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors line-clamp-2 [overflow-wrap:anywhere]"
                    >
                      {displayTitle}
                    </h3>

                    {/* Source chip + Preview Snippet */}
                    <div className="mt-2.5 space-y-2">
                      {isAi && docLabel && (
                        <div className="flex min-w-0 items-center">
                          <span
                            title={docTooltip ?? rawSingleDocName ?? docLabel}
                            className="inline-flex min-w-0 max-w-full items-center gap-1 rounded-md bg-black/[0.04] dark:bg-white/[0.06] px-2 py-0.5 text-[11px] font-medium text-text-secondary"
                          >
                            <FileText aria-hidden="true" className="h-3 w-3 shrink-0 text-text-muted" />
                            <span className="truncate">{docLabel}</span>
                          </span>
                        </div>
                      )}

                      <p className="text-xs leading-relaxed text-text-muted line-clamp-3 [overflow-wrap:anywhere]">
                        {preview}
                      </p>
                    </div>
                  </div>

                  {/* Card Footer gọn nhẹ: chỉ giữ thời gian cập nhật (bỏ chữ "Mở ghi chú →") */}
                  <div className="pointer-events-none mt-3.5 flex items-center gap-1.5 border-t border-black/[0.05] dark:border-white/[0.06] pt-2.5 text-[11px] text-text-muted tabular-nums">
                    <Clock aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{formatSummaryDate(item.updatedAt)}</span>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Dropdown Menu nút chính "Tạo ghi chú" */}
      <FloatingActionMenu
        isOpen={Boolean(createMenuPos)}
        position={createMenuPos}
        onClose={() => setCreateMenuPos(null)}
        widthClass="w-62"
        opaque
        ariaLabel="Chọn kiểu tạo ghi chú"
      >
        <FloatingActionMenuItem
          icon={<SquarePen className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />}
          description="Mở trang trắng để tự do ghi chép"
          disabled={isCreatingNote}
          onClick={() => {
            setCreateMenuPos(null);
            onCreateManual();
          }}
        >
          Viết ghi chú mới
        </FloatingActionMenuItem>

        <div role="separator" className="my-1 border-t border-border-subtle" />

        <FloatingActionMenuItem
          icon={<StudyMateAiIcon variant="simple" className="h-4 w-4 text-[#4F46E5] dark:text-[#818CF8]" />}
          description={aiCreateSubtitle}
          disabled={!hasReadyDocuments}
          onClick={() => {
            setCreateMenuPos(null);
            onCreateAi();
          }}
        >
          Tạo bản tóm tắt bằng AI
        </FloatingActionMenuItem>
      </FloatingActionMenu>

      {/* Portal FloatingActionMenu cho từng thẻ */}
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
