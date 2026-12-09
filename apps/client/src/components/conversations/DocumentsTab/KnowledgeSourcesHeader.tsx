"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  Globe,
  Link2,
  ListFilter,
  Plus,
  RotateCcw,
  Upload,
  X,
} from "lucide-react";
import {
  FloatingActionMenu,
  FloatingActionMenuItem,
  computeFloatingMenuPosition,
  type FloatingMenuPosition,
} from "@/components/ui";
import { WorkspaceSearchInput } from "@/components/conversations/shared/WorkspaceSearchInput";
import { WorkspaceSegmentedPills } from "@/components/conversations/shared/WorkspaceSegmentedPills";
import type {
  DocumentFormatFilter,
  DocumentSortOption,
  KnowledgeSourceCounts,
  KnowledgeSourceFilter,
} from "@/lib/web-source-url.helper";

export interface KnowledgeSourcesHeaderProps {
  sourceFilter: KnowledgeSourceFilter;
  onSourceFilterChange: (next: KnowledgeSourceFilter) => void;
  counts: KnowledgeSourceCounts;
  searchQuery: string;
  onSearchQueryChange: (value: string) => void;
  formatFilter: DocumentFormatFilter;
  onFormatFilterChange: (next: DocumentFormatFilter) => void;
  sortBy: DocumentSortOption;
  onSortByChange: (next: DocumentSortOption) => void;
  onResetAllFilters: () => void;
  onUploadLocal: () => void;
  onOpenAddWebSource?: () => void;
  onOpenImportGoogleDoc?: () => void;
}

const FORMAT_OPTIONS: ReadonlyArray<{
  id: DocumentFormatFilter;
  label: string;
}> = [
  { id: "all", label: "Tất cả định dạng" },
  { id: "pdf", label: "PDF" },
  { id: "word", label: "Word & Docs" },
  { id: "text", label: "Văn bản & Code" },
  { id: "image", label: "Hình ảnh" },
];

const SORT_OPTIONS: ReadonlyArray<{
  id: DocumentSortOption;
  label: string;
}> = [
  { id: "newest", label: "Mới nhất" },
  { id: "oldest", label: "Cũ nhất" },
  { id: "name_asc", label: "Tên A → Z" },
  { id: "name_desc", label: "Tên Z → A" },
];

function getFormatFilterLabel(format: DocumentFormatFilter): string {
  return FORMAT_OPTIONS.find((opt) => opt.id === format)?.label ?? "";
}

function getSortOptionLabel(sort: DocumentSortOption): string {
  return SORT_OPTIONS.find((opt) => opt.id === sort)?.label ?? "";
}

export default function KnowledgeSourcesHeader({
  sourceFilter,
  onSourceFilterChange,
  counts,
  searchQuery,
  onSearchQueryChange,
  formatFilter,
  onFormatFilterChange,
  sortBy,
  onSortByChange,
  onResetAllFilters,
  onUploadLocal,
  onOpenAddWebSource,
  onOpenImportGoogleDoc,
}: KnowledgeSourcesHeaderProps) {
  const filterPopoverId = useId();
  const filterTriggerRef = useRef<HTMLButtonElement>(null);
  const filterPopoverRef = useRef<HTMLDivElement>(null);

  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [addMenuPos, setAddMenuPos] = useState<FloatingMenuPosition | null>(null);

  const activeAdvancedCount =
    (formatFilter !== "all" ? 1 : 0) + (sortBy !== "newest" ? 1 : 0);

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

  const pillOptions = useMemo(
    () => [
      { id: "all" as const, label: "Tất cả", count: counts.totalCount },
      { id: "documents" as const, label: "Tài liệu", count: counts.documentsCount },
      { id: "web" as const, label: "Liên kết web", count: counts.webLinksCount },
    ],
    [counts.documentsCount, counts.totalCount, counts.webLinksCount],
  );

  return (
    <div className="flex flex-col gap-3 border-b border-black/[0.06] dark:border-white/[0.08] pb-4">
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        {/* Bên trái: Tiêu đề "Nguồn tri thức" + Cụm 3 Pill trạng thái lọc */}
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          <h2 className="shrink-0 font-heading text-lg sm:text-[19px] font-bold leading-snug tracking-[-0.02em] text-[#0B1C30] dark:text-[#EFF0F6] text-balance">
            Nguồn tri thức
          </h2>

          <WorkspaceSegmentedPills
            options={pillOptions}
            value={sourceFilter}
            onChange={onSourceFilterChange}
            ariaLabel="Lọc theo loại nguồn tri thức"
            transitionName="knowledge-source-filter-pill"
          />
        </div>

        {/* Bên phải: Ô tìm kiếm + Icon Filter + Nút chính "Thêm nguồn" */}
        <div className="flex min-w-0 flex-wrap items-center gap-2 sm:gap-2.5 xl:justify-end">
          <WorkspaceSearchInput
            value={searchQuery}
            onChange={onSearchQueryChange}
            placeholder="Tìm kiếm…"
            ariaLabel="Tìm kiếm nguồn tri thức"
          />

          {/* Biểu tượng Lọc + Menu Filter Popover */}
          <div className="relative">
            <button
              ref={filterTriggerRef}
              type="button"
              onClick={() => setIsFilterOpen((prev) => !prev)}
              aria-label="Lọc theo định dạng và sắp xếp"
              aria-expanded={isFilterOpen}
              aria-haspopup="dialog"
              aria-controls={filterPopoverId}
              title="Lọc định dạng & sắp xếp"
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
                aria-label="Tùy chọn lọc và sắp xếp"
                className="origin-top-right absolute right-0 top-full z-40 mt-2 w-72 rounded-2xl border border-black/[0.08] dark:border-white/[0.12] bg-white/98 dark:bg-[#161922]/98 backdrop-blur-xl p-3.5 shadow-xl shadow-[#0B1C30]/10 dark:shadow-black/50 animate-in fade-in zoom-in-95 duration-150 motion-reduce:animate-none"
              >
                <div className="space-y-3.5">
                  {/* Nhóm 1: Định dạng */}
                  <div>
                    <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-neutral-400 dark:text-neutral-500">
                      Định dạng tài liệu
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {FORMAT_OPTIONS.map((option) => {
                        const selected = formatFilter === option.id;
                        return (
                          <button
                            key={option.id}
                            type="button"
                            onClick={() => onFormatFilterChange(option.id)}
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

                  {/* Nhóm 2: Sắp xếp */}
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
                            onClick={() => onSortByChange(option.id)}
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

                  {/* Nút tắt nhanh bộ lọc trong Popover */}
                  {activeAdvancedCount > 0 && (
                    <div className="border-t border-black/[0.06] dark:border-white/[0.08] pt-2.5 flex justify-end">
                      <button
                        type="button"
                        onClick={() => {
                          onFormatFilterChange("all");
                          onSortByChange("newest");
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

          {/* Nút chính "Thêm nguồn" mở Dropdown Menu */}
          <button
            type="button"
            data-menu-trigger="true"
            aria-haspopup="menu"
            aria-expanded={Boolean(addMenuPos)}
            onClick={(e) => {
              if (addMenuPos) {
                setAddMenuPos(null);
                return;
              }
              const rect = e.currentTarget.getBoundingClientRect();
              setAddMenuPos(
                computeFloatingMenuPosition(rect, {
                  menuWidth: 236,
                  menuHeight: 168,
                  gap: 6,
                }),
              );
            }}
            className="inline-flex h-10 sm:h-9 items-center gap-1.5 rounded-full bg-[#4F46E5] hover:bg-[#4338CA] px-4 text-xs sm:text-sm font-semibold text-white shadow-xs shadow-indigo-500/20 transition-[background-color,transform] duration-150 motion-reduce:transition-none active:scale-[0.98] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] focus-visible:ring-offset-2"
          >
            <Plus aria-hidden="true" className="h-4 w-4 stroke-[2.5]" />
            <span>Thêm nguồn</span>
            <ChevronDown
              aria-hidden="true"
              className={`h-3.5 w-3.5 opacity-85 transition-transform duration-150 motion-reduce:transition-none ${
                addMenuPos ? "rotate-180" : ""
              }`}
            />
          </button>
        </div>
      </div>

      {/* Trực quan hóa bộ lọc đang áp dụng + nút tắt toàn bộ bộ lọc nhanh */}
      {activeAdvancedCount > 0 && (
        <div
          aria-live="polite"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-indigo-500/[0.05] dark:bg-indigo-500/[0.08] px-3 py-2 text-xs"
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-medium text-[#5E5C6E] dark:text-[#9DA3AF]">
              Đang áp dụng:
            </span>

            {formatFilter !== "all" && (
              <span className="inline-flex items-center gap-1 rounded-full border border-[#4F46E5]/25 bg-white dark:bg-[#1E2330] px-2.5 py-0.5 font-semibold text-[#4F46E5] dark:text-indigo-300">
                <span>Định dạng: {getFormatFilterLabel(formatFilter)}</span>
                <button
                  type="button"
                  onClick={() => onFormatFilterChange("all")}
                  aria-label="Tắt lọc định dạng"
                  className="ml-0.5 rounded-full p-0.5 hover:bg-indigo-500/10 cursor-pointer"
                >
                  <X aria-hidden="true" className="h-3 w-3" />
                </button>
              </span>
            )}

            {sortBy !== "newest" && (
              <span className="inline-flex items-center gap-1 rounded-full border border-[#4F46E5]/25 bg-white dark:bg-[#1E2330] px-2.5 py-0.5 font-semibold text-[#4F46E5] dark:text-indigo-300">
                <span>Sắp xếp: {getSortOptionLabel(sortBy)}</span>
                <button
                  type="button"
                  onClick={() => onSortByChange("newest")}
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
            onClick={onResetAllFilters}
            className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 cursor-pointer"
          >
            <X aria-hidden="true" className="h-3.5 w-3.5" />
            <span>Tắt toàn bộ lọc</span>
          </button>
        </div>
      )}

      {/* Dropdown Menu của nút "Thêm nguồn" */}
      <FloatingActionMenu
        isOpen={Boolean(addMenuPos)}
        position={addMenuPos}
        onClose={() => setAddMenuPos(null)}
        widthClass="w-60"
        opaque
        ariaLabel="Chọn cách thêm nguồn tri thức"
      >
        <FloatingActionMenuItem
          icon={<Upload className="h-4 w-4 text-[#4F46E5] dark:text-indigo-400" />}
          description="PDF, Word, Markdown, Ảnh…"
          onClick={() => {
            setAddMenuPos(null);
            onUploadLocal();
          }}
        >
          Tải tệp từ máy (Local)
        </FloatingActionMenuItem>

        {onOpenAddWebSource && (
          <FloatingActionMenuItem
            icon={<Link2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />}
            description="Dán liên kết hoặc tìm bằng AI"
            onClick={() => {
              setAddMenuPos(null);
              onOpenAddWebSource();
            }}
          >
            Thêm từ nguồn Web
          </FloatingActionMenuItem>
        )}

        {onOpenImportGoogleDoc && (
          <FloatingActionMenuItem
            icon={<Globe className="h-4 w-4 text-blue-600 dark:text-blue-400" />}
            description="Nhập liên kết tài liệu Docs"
            onClick={() => {
              setAddMenuPos(null);
              onOpenImportGoogleDoc();
            }}
          >
            Nhập từ Google Docs
          </FloatingActionMenuItem>
        )}
      </FloatingActionMenu>
    </div>
  );
}
