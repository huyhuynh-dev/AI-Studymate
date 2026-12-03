"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  BookOpen,
  Check,
  CheckCircle2,
  FileText,
  Globe,
  Loader2,
  Search,
  Sparkles,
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
  stage: "idle" | "planning" | "searching" | "ranking";
  stageMessage: string | null;
  planSummary: string | null;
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

const SCOPE_OPTIONS: Array<{ value: WebSearchScope; label: string }> = [
  { value: "auto", label: "Tự động" },
  { value: "academic", label: "Học thuật" },
  { value: "web", label: "Web tổng hợp" },
];

const LANGUAGE_OPTIONS: Array<{
  value: WebSearchLanguagePreference;
  label: string;
}> = [
  { value: "auto", label: "Mọi ngôn ngữ" },
  { value: "vi", label: "Tiếng Việt" },
  { value: "en", label: "Tiếng Anh" },
];

export function AiDiscoveryPanel({
  query,
  onQueryChange,
  scope,
  onScopeChange,
  language,
  onLanguageChange,
  isDiscovering,
  stage,
  stageMessage,
  planSummary,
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
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    setSelectedIds(new Set());
  }, [candidates]);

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
      <form onSubmit={(e) => void handleSearchSubmit(e)} className="space-y-2.5">
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#777587]"
            />
            <input
              type="text"
              name="discoveryQuery"
              aria-label="Mô tả tài liệu cần tìm"
              autoComplete="off"
              value={query}
              onChange={(e) => onQueryChange(e.target.value)}
              placeholder="Mô tả tài liệu bạn cần tìm (vd: Attention is all you need, định lý Bayes, React Server Components…)"
              className="h-10 w-full rounded-full border border-black/[0.08] dark:border-white/[0.12] bg-[#F8FAFF] dark:bg-white/[0.04] pl-9 pr-9 text-xs text-[#0B1C30] dark:text-[#EFF0F6] placeholder:text-[#777587] dark:placeholder:text-neutral-500 focus:border-[#4F46E5] focus:bg-white dark:focus:bg-[#161922] focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/20 transition-colors"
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

          {isDiscovering ? (
            <button
              type="button"
              onClick={onCancelSearch}
              className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-full border border-rose-500/25 bg-rose-500/10 px-4 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-500/15 transition-[background-color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 cursor-pointer"
            >
              <span>Dừng tìm</span>
            </button>
          ) : (
            <button
              type="submit"
              disabled={query.trim().length < 2}
              className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-full bg-[#4F46E5] hover:bg-[#4338CA] disabled:opacity-45 disabled:pointer-events-none px-4 text-xs font-semibold text-white shadow-xs transition-[background-color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] focus-visible:ring-offset-2 cursor-pointer"
            >
              <Sparkles aria-hidden="true" className="h-3.5 w-3.5" />
              <span>Tìm nguồn uy tín</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div
            role="group"
            aria-label="Phạm vi tìm kiếm nguồn"
            className="inline-flex items-center gap-0.5 rounded-full border border-black/[0.06] dark:border-white/[0.08] bg-black/[0.03] dark:bg-white/[0.05] p-0.5"
          >
            {SCOPE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => onScopeChange(opt.value)}
                aria-pressed={scope === opt.value}
                className={`h-7 rounded-full px-2.5 text-[11px] font-semibold transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer ${
                  scope === opt.value
                    ? "bg-white dark:bg-[#232838] text-[#4F46E5] dark:text-[#818CF8] shadow-2xs"
                    : "text-[#5E5C6E] dark:text-[#9DA3AF] hover:text-[#0B1C30] dark:hover:text-white"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div
            role="group"
            aria-label="Ngôn ngữ ưu tiên"
            className="inline-flex items-center gap-0.5 rounded-full border border-black/[0.06] dark:border-white/[0.08] bg-black/[0.03] dark:bg-white/[0.05] p-0.5"
          >
            {LANGUAGE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => onLanguageChange(opt.value)}
                aria-pressed={language === opt.value}
                className={`h-7 rounded-full px-2.5 text-[11px] font-semibold transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer ${
                  language === opt.value
                    ? "bg-white dark:bg-[#232838] text-[#4F46E5] dark:text-[#818CF8] shadow-2xs"
                    : "text-[#5E5C6E] dark:text-[#9DA3AF] hover:text-[#0B1C30] dark:hover:text-white"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </form>

      {isDiscovering ? (
        <div
          aria-live="polite"
          className="flex items-center gap-2.5 rounded-2xl border border-indigo-500/20 bg-indigo-500/[0.05] dark:bg-indigo-500/[0.09] px-3.5 py-2.5 text-xs text-indigo-800 dark:text-indigo-200"
        >
          <Loader2
            aria-hidden="true"
            className="h-4 w-4 shrink-0 animate-spin motion-reduce:animate-none"
          />
          <div className="min-w-0 flex-1">
            <p className="font-semibold">
              {stageMessage || "Đang tìm kiếm nguồn tri thức phù hợp…"}
            </p>
            <p className="mt-0.5 text-[11px] text-indigo-700/80 dark:text-indigo-300/80">
              Bước hiện tại:{" "}
              {stage === "planning"
                ? "1/3 Lập kế hoạch truy vấn"
                : stage === "searching"
                  ? "2/3 Tìm Tavily + arXiv + Học thuật"
                  : "3/3 Xếp hạng bge-reranker & độ uy tín"}
            </p>
          </div>
        </div>
      ) : null}

      {planSummary && !error ? (
        <div className="rounded-xl border border-black/[0.06] dark:border-white/[0.08] bg-neutral-50/70 dark:bg-white/[0.02] px-3 py-2 text-[11px] text-[#5E5C6E] dark:text-[#9DA3AF]">
          <span className="font-semibold text-[#0B1C30] dark:text-[#EFF0F6]">
            Chiến lược tìm kiếm:{" "}
          </span>
          {planSummary}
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
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-[#0B1C30] dark:text-[#EFF0F6] tabular-nums">
              Đề xuất {candidates.length} nguồn phù hợp nhất
            </span>
            <div className="flex items-center gap-2">
              {selectableCandidates.length > 0 ? (
                <button
                  type="button"
                  aria-pressed={allSelectableSelected}
                  onClick={handleToggleSelectAll}
                  title={
                    selectableCandidates.length > maxBatchUrls
                      ? `Chọn tối đa ${maxBatchUrls} nguồn mỗi lượt`
                      : "Chọn hoặc bỏ chọn tất cả nguồn hợp lệ"
                  }
                  className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer ${
                    allSelectableSelected
                      ? "bg-[#EEF2FF] dark:bg-[#4F46E5]/20 text-[#4F46E5] dark:text-[#818CF8]"
                      : "text-[#4F46E5] dark:text-[#818CF8] hover:bg-[#EEF2FF] dark:hover:bg-white/[0.06]"
                  }`}
                >
                  Tất cả
                </button>
              ) : null}
              {selectedCandidates.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set())}
                  className="rounded-full px-2.5 py-1 text-[11px] font-medium text-[#5E5C6E] hover:text-[#0B1C30] dark:hover:text-white transition-[color,transform] duration-150 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] tabular-nums cursor-pointer"
                >
                  Bỏ chọn ({selectedCandidates.length})
                </button>
              ) : null}
            </div>
          </div>

          <div className="max-h-[300px] space-y-2 overflow-y-auto pr-1 overscroll-contain">
            {candidates.map((c) => {
              const isAlreadySaved =
                c.alreadyInConversation || savedUrlMap.has(c.canonicalUrl);
              const isSelected = effectiveSelectedIds.has(c.id);
              const scorePct = Math.round(c.compositeScore * 100);

              return (
                <div
                  key={c.id}
                  className={`cv-auto group flex items-start gap-2 rounded-2xl border p-3 transition-[background-color,border-color] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none focus-within:ring-2 focus-within:ring-[#4F46E5]/40 ${
                    isAlreadySaved
                      ? "border-black/[0.05] dark:border-white/[0.06] bg-neutral-50/70 dark:bg-white/[0.02] opacity-75"
                      : isSelected
                        ? "border-[#4F46E5]/50 bg-[#EEF2FF]/60 dark:bg-[#4F46E5]/15"
                        : "border-black/[0.07] dark:border-white/[0.09] bg-white dark:bg-[#161922] hover:border-indigo-500/35"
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
                      <span className="block text-xs font-bold leading-snug text-[#0B1C30] dark:text-[#EFF0F6] line-clamp-2">
                        {c.title}
                      </span>

                      <span className="flex flex-wrap items-center gap-1.5 text-[10.5px]">
                        <span className="inline-flex items-center gap-1 font-semibold text-[#464555] dark:text-neutral-300">
                          <Globe aria-hidden="true" className="h-3 w-3 text-[#4F46E5] dark:text-[#818CF8]" />
                          {c.domain}
                        </span>

                        <span
                          className={`rounded-full px-1.5 py-0.5 font-semibold border ${
                            c.credibilityTier === 1
                              ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                              : c.credibilityTier === 2
                                ? "border-blue-500/25 bg-blue-500/10 text-blue-700 dark:text-blue-300"
                                : "border-neutral-300/60 dark:border-white/[0.1] bg-neutral-100 dark:bg-white/[0.05] text-[#5E5C6E] dark:text-[#9DA3AF]"
                          }`}
                        >
                          {c.credibilityLabel}
                        </span>

                        <span
                          className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 font-semibold ${
                            c.contentFormat === "pdf"
                              ? "bg-rose-500/10 text-rose-700 dark:text-rose-300"
                              : "bg-slate-500/10 text-slate-700 dark:text-slate-300"
                          }`}
                        >
                          {c.contentFormat === "pdf" ? (
                            <FileText aria-hidden="true" className="h-2.5 w-2.5" />
                          ) : (
                            <BookOpen aria-hidden="true" className="h-2.5 w-2.5" />
                          )}
                          {c.contentFormat.toUpperCase()}
                        </span>

                        {typeof c.citationCount === "number" && c.citationCount > 0 ? (
                          <span className="rounded-full bg-amber-500/10 px-1.5 py-0.5 font-medium text-amber-700 dark:text-amber-300 tabular-nums">
                            {c.citationCount.toLocaleString("vi-VN")} trích dẫn
                          </span>
                        ) : null}

                        <span className="ml-auto font-semibold tabular-nums text-[#4F46E5] dark:text-[#818CF8]">
                          {scorePct}% phù hợp
                        </span>

                        {isAlreadySaved ? (
                          <span className="rounded-full bg-emerald-500/15 px-1.5 py-0.5 font-semibold text-emerald-700 dark:text-emerald-300">
                            Đã có
                          </span>
                        ) : null}
                      </span>

                      {c.previewSnippet ? (
                        <span className="block line-clamp-2 text-[11px] leading-relaxed text-[#5E5C6E] dark:text-[#9DA3AF]">
                          {c.previewSnippet}
                        </span>
                      ) : null}
                    </span>
                  </button>

                  <a
                    href={c.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="Mở liên kết gốc trong tab mới"
                    aria-label={`Mở trang gốc ${c.title}`}
                    className="shrink-0 rounded-full p-1 text-[#777587] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] hover:text-[#4F46E5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] transition-colors"
                  >
                    <ArrowUpRight aria-hidden="true" className="h-3.5 w-3.5" />
                  </a>
                </div>
              );
            })}
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            <span className="text-[11px] text-[#5E5C6E] dark:text-[#9DA3AF] tabular-nums">
              Đã chọn {selectedCandidates.length} / {maxBatchUrls} nguồn tối đa
            </span>
            <button
              type="button"
              disabled={selectedCandidates.length === 0 || isSubmittingIngest}
              onClick={() => void handleIngest()}
              className="inline-flex h-9 items-center gap-2 rounded-full bg-[#4F46E5] hover:bg-[#4338CA] disabled:opacity-45 disabled:pointer-events-none px-4 text-xs font-semibold text-white shadow-xs transition-[background-color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] focus-visible:ring-offset-2 tabular-nums cursor-pointer"
            >
              {isSubmittingIngest ? (
                <>
                  <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" />
                  <span>Đang gửi yêu cầu…</span>
                </>
              ) : (
                <span>Thêm nguồn đã chọn ({selectedCandidates.length})</span>
              )}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
