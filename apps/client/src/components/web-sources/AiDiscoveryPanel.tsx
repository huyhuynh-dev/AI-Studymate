"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  FileText,
  Globe,
  GraduationCap,
  Loader2,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { pruneSelectedIdsToSet } from "@/lib/web-source-url.helper";
import type {
  DiscoverWebSourcesParams,
  IngestWebSourceItemInput,
  WebDiscoveryCandidate,
  WebSearchLanguagePreference,
  WebSearchScope,
} from "@/types/web-source";

interface AiDiscoveryPanelProps {
  query: string;
  onQueryChange: (val: string) => void;
  scope: WebSearchScope;
  onScopeChange: (val: WebSearchScope) => void;
  language: WebSearchLanguagePreference;
  onLanguageChange: (val: WebSearchLanguagePreference) => void;
  isDiscovering: boolean;
  warnings: string[];
  candidates: WebDiscoveryCandidate[];
  error: string | null;
  savedUrlMap: Map<string, { documentId: string; fileName: string }>;
  maxBatchUrls?: number;
  isSubmittingIngest: boolean;
  onSearch: (override?: Partial<DiscoverWebSourcesParams>) => Promise<void>;
  onCancelSearch: () => void;
  onIngestSelected: (items: IngestWebSourceItemInput[]) => Promise<void>;
}

const SCOPE_OPTIONS: ReadonlyArray<{ value: WebSearchScope; label: string }> = [
  { value: "auto", label: "Tự động" },
  { value: "academic", label: "Học thuật" },
  { value: "web", label: "Web tổng hợp" },
];

const LANGUAGE_OPTIONS: ReadonlyArray<{
  value: WebSearchLanguagePreference;
  label: string;
}> = [
  { value: "auto", label: "Mọi ngôn ngữ" },
  { value: "vi", label: "Tiếng Việt" },
  { value: "en", label: "Tiếng Anh" },
];

function CandidateFavicon({
  favicon,
  domain,
}: {
  favicon?: string;
  domain: string;
}) {
  const candidates = useMemo(() => {
    const list: string[] = [];
    if (favicon && (favicon.startsWith("https://") || favicon.startsWith("http://"))) {
      list.push(favicon);
    }
    if (domain && domain.includes(".")) {
      const s2 = `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=32`;
      if (!list.includes(s2)) list.push(s2);
    }
    return list;
  }, [favicon, domain]);

  const [attempt, setAttempt] = useState(0);
  const src = candidates[attempt];

  if (!src) {
    return (
      <Globe
        aria-hidden="true"
        className="h-3.5 w-3.5 shrink-0 text-[#4F46E5] dark:text-[#818CF8]"
      />
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      width={14}
      height={14}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setAttempt((prev) => prev + 1)}
      className="h-3.5 w-3.5 shrink-0 rounded-[3px] object-contain"
    />
  );
}

function isAcademicCandidate(candidate: WebDiscoveryCandidate): boolean {
  return (
    candidate.sourceProvider === "arxiv" ||
    candidate.sourceProvider === "semantic_scholar" ||
    candidate.sourceProvider === "openalex" ||
    candidate.credibilityTier === 1
  );
}

export function AiDiscoveryPanel({
  query,
  onQueryChange,
  scope,
  onScopeChange,
  language,
  onLanguageChange,
  isDiscovering,
  warnings,
  candidates,
  error,
  savedUrlMap,
  maxBatchUrls = 20,
  isSubmittingIngest,
  onSearch,
  onCancelSearch,
  onIngestSelected,
}: AiDiscoveryPanelProps) {
  const filterPopoverId = useId();
  const filterBtnRef = useRef<HTMLButtonElement>(null);
  const filterMenuRef = useRef<HTMLDivElement>(null);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [isFilterOpen, setIsFilterOpen] = useState(false);

  const hasCustomFilter = scope !== "auto" || language !== "auto";

  useEffect(() => {
    setSelectedIds(new Set());
  }, [candidates]);

  useEffect(() => {
    if (!isFilterOpen) return;

    let pointerStartedInside = false;

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      pointerStartedInside = Boolean(
        filterMenuRef.current?.contains(target) ||
          filterBtnRef.current?.contains(target),
      );
    };

    const handleOutsideClick = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (
        pointerStartedInside ||
        filterMenuRef.current?.contains(target) ||
        filterBtnRef.current?.contains(target)
      ) {
        pointerStartedInside = false;
        return;
      }
      setIsFilterOpen(false);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        setIsFilterOpen(false);
        filterBtnRef.current?.focus();
      }
    };

    window.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("click", handleOutsideClick);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("click", handleOutsideClick);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isFilterOpen]);

  const selectableCandidates = useMemo(
    () =>
      candidates.filter(
        (c) => !c.alreadyInConversation && !savedUrlMap.has(c.canonicalUrl),
      ),
    [candidates, savedUrlMap],
  );

  const selectableIdSet = useMemo(
    () => new Set(selectableCandidates.map((c) => c.id)),
    [selectableCandidates],
  );

  const effectiveSelectedIds = useMemo(
    () => pruneSelectedIdsToSet(selectedIds, selectableIdSet),
    [selectedIds, selectableIdSet],
  );

  const selectedCandidates = useMemo(
    () => selectableCandidates.filter((c) => effectiveSelectedIds.has(c.id)),
    [selectableCandidates, effectiveSelectedIds],
  );

  const allAllowedCandidates = useMemo(
    () => selectableCandidates.slice(0, maxBatchUrls),
    [maxBatchUrls, selectableCandidates],
  );

  const allSelectableSelected =
    allAllowedCandidates.length > 0 &&
    allAllowedCandidates.every((c) => effectiveSelectedIds.has(c.id));

  const handleSearchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsFilterOpen(false);
    setSelectedIds(new Set());
    await onSearch();
  };

  const toggleCandidate = (id: string) => {
    setSelectedIds((prev) => {
      const pruned = pruneSelectedIdsToSet(prev, selectableIdSet);
      if (pruned.has(id)) {
        pruned.delete(id);
      } else if (pruned.size < maxBatchUrls) {
        pruned.add(id);
      }
      return pruned;
    });
  };

  const handleToggleSelectAll = () => {
    if (allSelectableSelected) {
      setSelectedIds(new Set());
      return;
    }
    setSelectedIds(new Set(allAllowedCandidates.map((c) => c.id)));
  };

  const handleIngest = async () => {
    if (selectedCandidates.length === 0 || isSubmittingIngest) return;
    await onIngestSelected(
      selectedCandidates.map((c) => ({
        url: c.url,
        title: c.title,
        favicon: c.favicon,
        publishedDate: c.publishedDate,
        credibilityTier: c.credibilityTier,
        credibilityScore: c.credibilityScore,
        sourceProvider: c.sourceProvider,
        arxivId: c.arxivId,
        doi: c.doi,
      })),
    );
  };

  return (
    <div className="flex flex-col gap-3.5">
      <form onSubmit={(e) => void handleSearchSubmit(e)} className="relative">
        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#777587]"
            />
            <input
              type="text"
              name="discoveryQuery"
              aria-label="Mô tả chủ đề hoặc tài liệu cần tìm"
              autoComplete="off"
              value={query}
              onChange={(e) => onQueryChange(e.target.value)}
              placeholder="Nhập chủ đề hoặc tên tài liệu cần tìm…"
              className="h-10 w-full rounded-full border border-black/[0.08] dark:border-white/[0.12] bg-[#F8FAFF] dark:bg-white/[0.04] pl-9.5 pr-9 text-[13px] text-[#0B1C30] dark:text-[#EFF0F6] placeholder:text-[#777587] dark:placeholder:text-neutral-500 focus:border-[#4F46E5] focus:bg-white dark:focus:bg-[#161922] focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/20 transition-colors"
            />
            {query.length > 0 && !isDiscovering ? (
              <button
                type="button"
                onClick={() => onQueryChange("")}
                aria-label="Xóa từ khóa tìm kiếm"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 flex h-5 w-5 items-center justify-center rounded-full text-[#777587] hover:bg-black/[0.06] dark:hover:bg-white/[0.1] hover:text-[#0B1C30] dark:hover:text-white active:scale-[0.95] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer"
              >
                <X aria-hidden="true" className="h-3 w-3" />
              </button>
            ) : null}
          </div>

          {/* Nút Lọc thu gọn (Phạm vi & Ngôn ngữ) */}
          <div className="relative shrink-0">
            <button
              ref={filterBtnRef}
              type="button"
              onClick={() => setIsFilterOpen((prev) => !prev)}
              aria-label="Tùy chọn phạm vi và ngôn ngữ tìm kiếm"
              aria-expanded={isFilterOpen}
              aria-haspopup="dialog"
              aria-controls={filterPopoverId}
              title="Phạm vi & Ngôn ngữ"
              className={`relative flex h-10 w-10 items-center justify-center rounded-full border transition-[background-color,border-color,color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer ${
                hasCustomFilter || isFilterOpen
                  ? "border-[#4F46E5]/35 bg-[#4F46E5]/10 text-[#4F46E5] dark:border-indigo-400/35 dark:bg-indigo-500/15 dark:text-indigo-300"
                  : "border-black/[0.08] dark:border-white/[0.12] bg-white dark:bg-white/[0.04] text-[#5E5C6E] dark:text-[#9DA3AF] hover:bg-black/[0.04] dark:hover:bg-white/[0.08]"
              }`}
            >
              <SlidersHorizontal aria-hidden="true" className="h-4 w-4" />
              {hasCustomFilter && (
                <span
                  aria-hidden="true"
                  className="absolute right-2 top-2 h-2 w-2 rounded-full bg-[#4F46E5] dark:bg-indigo-400 ring-2 ring-white dark:ring-[#161922]"
                />
              )}
            </button>

            {isFilterOpen && (
              <div
                ref={filterMenuRef}
                id={filterPopoverId}
                role="dialog"
                aria-label="Bộ lọc tìm kiếm AI"
                className="origin-top-right absolute right-0 top-full z-40 mt-2 w-64 rounded-2xl border border-black/[0.08] dark:border-white/[0.12] bg-white/98 dark:bg-[#161922]/98 backdrop-blur-xl p-3.5 shadow-xl shadow-[#0B1C30]/10 dark:shadow-black/50 animate-in fade-in zoom-in-95 duration-150 motion-reduce:animate-none"
              >
                <div className="space-y-3">
                  <div>
                    <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-neutral-400 dark:text-neutral-500">
                      Loại nguồn
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {SCOPE_OPTIONS.map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => onScopeChange(opt.value)}
                          aria-pressed={scope === opt.value}
                          className={`rounded-full border px-2.5 py-1 text-xs font-medium transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer ${
                            scope === opt.value
                              ? "border-[#4F46E5]/35 bg-[#4F46E5]/10 text-[#4F46E5] dark:text-indigo-300 font-semibold"
                              : "border-black/[0.07] dark:border-white/[0.08] bg-neutral-50/70 dark:bg-white/[0.04] text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-white/[0.08]"
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="border-t border-black/[0.06] dark:border-white/[0.08]" />

                  <div>
                    <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-neutral-400 dark:text-neutral-500">
                      Ngôn ngữ ưu tiên
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {LANGUAGE_OPTIONS.map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => onLanguageChange(opt.value)}
                          aria-pressed={language === opt.value}
                          className={`rounded-full border px-2.5 py-1 text-xs font-medium transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer ${
                            language === opt.value
                              ? "border-[#4F46E5]/35 bg-[#4F46E5]/10 text-[#4F46E5] dark:text-indigo-300 font-semibold"
                              : "border-black/[0.07] dark:border-white/[0.08] bg-neutral-50/70 dark:bg-white/[0.04] text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-white/[0.08]"
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {isDiscovering ? (
            <button
              type="button"
              onClick={onCancelSearch}
              className="inline-flex h-10 shrink-0 items-center justify-center rounded-full border border-rose-500/25 bg-rose-500/10 px-4 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-500/15 transition-[background-color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 cursor-pointer"
            >
              Dừng
            </button>
          ) : (
            <button
              type="submit"
              disabled={query.trim().length < 2}
              className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-full bg-[#4F46E5] hover:bg-[#4338CA] disabled:opacity-45 disabled:pointer-events-none px-4 text-xs font-semibold text-white shadow-xs transition-[background-color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] focus-visible:ring-offset-2 cursor-pointer"
            >
              <Search aria-hidden="true" className="h-3.5 w-3.5" />
              <span>Tìm nguồn</span>
            </button>
          )}
        </div>
      </form>

      {isDiscovering ? (
        <div
          aria-live="polite"
          className="flex items-center gap-2.5 rounded-2xl border border-indigo-500/20 bg-indigo-500/[0.05] dark:bg-indigo-500/[0.09] px-3.5 py-2.5 text-xs font-medium text-indigo-800 dark:text-indigo-200"
        >
          <Loader2
            aria-hidden="true"
            className="h-4 w-4 shrink-0 animate-spin motion-reduce:animate-none"
          />
          <span>Đang tìm kiếm nguồn phù hợp…</span>
        </div>
      ) : null}

      {warnings.length > 0 ? (
        <div
          role="status"
          className="flex items-start gap-2 rounded-xl border border-amber-500/25 bg-amber-500/[0.08] px-3 py-2 text-[11px] text-amber-800 dark:text-amber-300"
        >
          <AlertTriangle aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <div className="space-y-0.5">
            {warnings.map((w, idx) => (
              <div key={idx}>{w}</div>
            ))}
          </div>
        </div>
      ) : null}

      {error ? (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/25 bg-rose-500/[0.08] px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300"
        >
          {error}
        </div>
      ) : null}

      {candidates.length > 0 ? (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-[#0B1C30] dark:text-[#EFF0F6] tabular-nums">
              {candidates.length} kết quả gợi ý
            </span>
            <div className="flex items-center gap-1.5">
              {selectableCandidates.length > 0 ? (
                <button
                  type="button"
                  aria-pressed={allSelectableSelected}
                  onClick={handleToggleSelectAll}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer ${
                    allSelectableSelected
                      ? "bg-[#EEF2FF] dark:bg-[#4F46E5]/20 text-[#4F46E5] dark:text-[#818CF8]"
                      : "text-[#4F46E5] dark:text-[#818CF8] hover:bg-[#EEF2FF] dark:hover:bg-white/[0.06]"
                  }`}
                >
                  Chọn tất cả
                </button>
              ) : null}
              {selectedCandidates.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set())}
                  className="rounded-full px-2.5 py-1 text-[11px] font-medium text-[#5E5C6E] hover:text-[#0B1C30] dark:hover:text-white transition-[color,transform] duration-150 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] tabular-nums cursor-pointer"
                >
                  Bỏ chọn
                </button>
              ) : null}
            </div>
          </div>

          <div className="max-h-[320px] divide-y divide-black/[0.06] dark:divide-white/[0.06] overflow-y-auto rounded-2xl border border-black/[0.07] dark:border-white/[0.09] bg-white dark:bg-[#161922] overscroll-contain">
            {candidates.map((c) => {
              const isAlreadySaved =
                c.alreadyInConversation || savedUrlMap.has(c.canonicalUrl);
              const isSelected = effectiveSelectedIds.has(c.id);
              const isAcademic = isAcademicCandidate(c);
              const isPdf = c.contentFormat === "pdf";

              return (
                <div
                  key={c.id}
                  className={`cv-auto group flex items-start gap-2 px-3.5 py-3 transition-colors duration-150 motion-reduce:transition-none focus-within:bg-[#EEF2FF]/40 ${
                    isAlreadySaved
                      ? "bg-neutral-50/70 dark:bg-white/[0.02] opacity-70"
                      : isSelected
                        ? "bg-[#EEF2FF]/60 dark:bg-[#4F46E5]/15"
                        : "hover:bg-neutral-50/80 dark:hover:bg-white/[0.03]"
                  }`}
                >
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={isAlreadySaved ? true : isSelected}
                    disabled={isAlreadySaved}
                    aria-label={
                      isAlreadySaved
                        ? `${c.title} (đã có trong phiên học)`
                        : `Chọn nguồn ${c.title}`
                    }
                    onClick={() => {
                      if (!isAlreadySaved) toggleCandidate(c.id);
                    }}
                    className={`flex min-w-0 flex-1 items-start gap-3 text-left focus-visible:outline-none ${
                      isAlreadySaved ? "cursor-default" : "cursor-pointer"
                    }`}
                  >
                    <span className="pt-0.5 shrink-0">
                      {isAlreadySaved ? (
                        <CheckCircle2
                          aria-hidden="true"
                          className="h-4 w-4 text-emerald-600 dark:text-emerald-400"
                        />
                      ) : (
                        <span
                          aria-hidden="true"
                          className={`flex h-4 w-4 items-center justify-center rounded border transition-[background-color,border-color,color] duration-150 ${
                            isSelected
                              ? "border-[#4F46E5] bg-[#4F46E5] text-white"
                              : "border-neutral-300 dark:border-neutral-600 bg-white dark:bg-transparent"
                          }`}
                        >
                          {isSelected ? <Check className="h-3 w-3 stroke-[3]" /> : null}
                        </span>
                      )}
                    </span>

                    <span className="min-w-0 flex-1 space-y-1 block">
                      <span className="block text-[13px] font-semibold leading-snug text-[#0B1C30] dark:text-[#EFF0F6] line-clamp-2">
                        {c.title}
                      </span>

                      <span className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#5E5C6E] dark:text-[#9DA3AF]">
                        <span className="inline-flex items-center gap-1.5 font-medium">
                          <CandidateFavicon favicon={c.favicon} domain={c.domain} />
                          <span className="truncate max-w-[200px]">{c.domain}</span>
                        </span>

                        {isAcademic && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-indigo-500/10 px-2 py-0.5 text-[10px] font-semibold text-indigo-700 dark:text-indigo-300">
                            <GraduationCap aria-hidden="true" className="h-2.5 w-2.5" />
                            <span>Học thuật</span>
                          </span>
                        )}

                        {isPdf && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/10 px-2 py-0.5 text-[10px] font-semibold text-rose-700 dark:text-rose-300">
                            <FileText aria-hidden="true" className="h-2.5 w-2.5" />
                            <span>PDF</span>
                          </span>
                        )}

                        {isAlreadySaved ? (
                          <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                            Đã có
                          </span>
                        ) : null}
                      </span>

                      {c.previewSnippet ? (
                        <span className="block line-clamp-2 text-[11.5px] leading-relaxed text-[#5E5C6E] dark:text-[#9DA3AF]">
                          {c.previewSnippet}
                        </span>
                      ) : null}
                    </span>
                  </button>

                  <a
                    href={c.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="Mở trang gốc"
                    aria-label={`Mở trang gốc ${c.title}`}
                    className="shrink-0 rounded-full p-1 text-[#777587] opacity-60 group-hover:opacity-100 hover:bg-black/[0.05] dark:hover:bg-white/[0.08] hover:text-[#4F46E5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] transition-[opacity,color,background-color] duration-150"
                  >
                    <ArrowUpRight aria-hidden="true" className="h-3.5 w-3.5" />
                  </a>
                </div>
              );
            })}
          </div>

          <div className="flex items-center justify-between gap-2 pt-0.5">
            <span className="text-xs text-[#5E5C6E] dark:text-[#9DA3AF] tabular-nums">
              {selectedCandidates.length > 0
                ? `Đã chọn ${selectedCandidates.length} nguồn`
                : "Chọn các nguồn muốn thêm"}
            </span>
            <button
              type="button"
              disabled={selectedCandidates.length === 0 || isSubmittingIngest}
              onClick={() => void handleIngest()}
              className="inline-flex h-9 items-center gap-2 rounded-full bg-[#4F46E5] hover:bg-[#4338CA] disabled:opacity-45 disabled:pointer-events-none px-5 text-xs font-semibold text-white shadow-xs transition-[background-color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] focus-visible:ring-offset-2 tabular-nums cursor-pointer"
            >
              {isSubmittingIngest ? (
                <>
                  <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" />
                  <span>Đang thêm…</span>
                </>
              ) : (
                <span>
                  Thêm nguồn
                  {selectedCandidates.length > 0
                    ? ` (${selectedCandidates.length})`
                    : ""}
                </span>
              )}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
