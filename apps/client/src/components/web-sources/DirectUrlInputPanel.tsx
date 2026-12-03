"use client";

import React, { useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Globe,
  Link2,
  Loader2,
  Sparkles,
} from "lucide-react";
import { parseMultiUrlInput } from "@/lib/web-source-url.helper";
import type { IngestWebSourceItemInput } from "@/types/web-source";

interface DirectUrlInputPanelProps {
  savedUrlMap: Map<string, { documentId: string; fileName: string }>;
  currentWebCount: number;
  maxBatchUrls?: number;
  maxPerConversation?: number;
  isSubmitting: boolean;
  onSubmit: (items: IngestWebSourceItemInput[]) => Promise<void>;
  onSwitchToDiscover: () => void;
}

export function DirectUrlInputPanel({
  savedUrlMap,
  currentWebCount,
  maxBatchUrls = 20,
  maxPerConversation = 30,
  isSubmitting,
  onSubmit,
  onSwitchToDiscover,
}: DirectUrlInputPanelProps) {
  const [rawInput, setRawInput] = useState("");

  const parsed = useMemo(() => parseMultiUrlInput(rawInput), [rawInput]);

  const classified = useMemo(() => {
    const newUrls = parsed.valid.filter((e) => !savedUrlMap.has(e.canonicalUrl));
    const alreadySaved = parsed.valid.filter((e) =>
      savedUrlMap.has(e.canonicalUrl),
    );
    const remainingQuota = Math.max(0, maxPerConversation - currentWebCount);
    return {
      newUrls,
      alreadySaved,
      remainingQuota,
      overBatchLimit: newUrls.length > maxBatchUrls,
      overConversationLimit: newUrls.length > remainingQuota,
    };
  }, [currentWebCount, maxBatchUrls, maxPerConversation, parsed.valid, savedUrlMap]);

  const canSubmit =
    !isSubmitting &&
    classified.newUrls.length > 0 &&
    !classified.overBatchLimit &&
    !classified.overConversationLimit;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    await onSubmit(
      classified.newUrls.map((entry) => ({
        url: entry.url,
        sourceProvider: "direct",
      })),
    );
    setRawInput("");
  };

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-3.5">
      <div>
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <label
            htmlFor="web-source-direct-urls"
            className="text-xs font-semibold text-[#0B1C30] dark:text-[#EFF0F6]"
          >
            Dán danh sách đường dẫn (URL)
          </label>
          <span
            className={`text-[11px] font-semibold tabular-nums ${
              classified.overBatchLimit
                ? "text-rose-600 dark:text-rose-400"
                : "text-[#5E5C6E] dark:text-[#9DA3AF]"
            }`}
          >
            {classified.newUrls.length} / {maxBatchUrls} link mới
          </span>
        </div>

        <textarea
          id="web-source-direct-urls"
          name="webUrls"
          rows={5}
          value={rawInput}
          onChange={(e) => setRawInput(e.target.value)}
          disabled={isSubmitting}
          spellCheck={false}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="none"
          placeholder={
            "https://arxiv.org/pdf/1706.03762.pdf\nhttps://react.dev/learn, https://vi.wikipedia.org/wiki/…"
          }
          className="w-full rounded-2xl border border-black/[0.08] dark:border-white/[0.12] bg-[#F8FAFF] dark:bg-white/[0.04] px-3.5 py-2.5 text-xs leading-relaxed text-[#0B1C30] dark:text-[#EFF0F6] placeholder:text-[#777587] dark:placeholder:text-neutral-500 focus:border-[#4F46E5] focus:bg-white dark:focus:bg-[#161922] focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/20 transition-colors"
        />

        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#5E5C6E] dark:text-[#9DA3AF]">
          <span>
            Ngăn cách nhiều đường dẫn bằng <strong>xuống dòng</strong> hoặc{" "}
            <strong>dấu phẩy (,)</strong>.
          </span>
          <span className="tabular-nums">
            Kho phiên học: {currentWebCount}/{maxPerConversation} nguồn Web
          </span>
        </div>
      </div>

      {rawInput.trim().length > 0 ? (
        <div
          aria-live="polite"
          className="space-y-2 rounded-2xl border border-black/[0.06] dark:border-white/[0.08] bg-neutral-50/70 dark:bg-white/[0.02] p-3 text-xs"
        >
          {classified.overBatchLimit ? (
            <div className="flex items-center gap-1.5 text-rose-600 dark:text-rose-400 font-medium">
              <AlertCircle aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
              <span>
                Vượt giới hạn tối đa {maxBatchUrls} link mới mỗi lượt nạp. Hãy tách bớt liên kết.
              </span>
            </div>
          ) : null}

          {!classified.overBatchLimit && classified.overConversationLimit ? (
            <div className="flex items-center gap-1.5 text-amber-700 dark:text-amber-300 font-medium">
              <AlertCircle aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
              <span>
                Phiên học chỉ còn thêm được tối đa {classified.remainingQuota} nguồn Web (giới hạn{" "}
                {maxPerConversation}).
              </span>
            </div>
          ) : null}

          {classified.newUrls.length > 0 ? (
            <div className="space-y-1">
              <div className="flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                <span className="tabular-nums">Sẵn sàng nạp ({classified.newUrls.length})</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {classified.newUrls.map((entry) => (
                  <span
                    key={entry.canonicalUrl}
                    title={entry.url}
                    className="inline-flex max-w-full items-center gap-1 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-800 dark:text-emerald-300"
                  >
                    <Globe aria-hidden="true" className="h-3 w-3 shrink-0" />
                    <span className="truncate max-w-[220px]">{entry.domain}</span>
                  </span>
                ))}
              </div>
            </div>
          ) : null}

          {classified.alreadySaved.length > 0 ? (
            <div className="flex items-start gap-1.5 text-[11px] text-amber-700 dark:text-amber-300">
              <AlertCircle aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                {classified.alreadySaved.length} link đã tồn tại trong phiên học và sẽ được tự động bỏ qua (
                {classified.alreadySaved.map((d) => d.domain).join(", ")}).
              </span>
            </div>
          ) : null}

          {parsed.duplicatesInInput.length > 0 ? (
            <div className="text-[11px] text-[#5E5C6E] dark:text-[#9DA3AF]">
              • Đã gộp {parsed.duplicatesInInput.length} link trùng nhau trong nội dung vừa dán.
            </div>
          ) : null}

          {parsed.invalid.length > 0 ? (
            <div className="flex items-start gap-1.5 text-[11px] text-rose-600 dark:text-rose-400">
              <AlertCircle aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span className="[overflow-wrap:anywhere]">
                {parsed.invalid.length} mục không đúng định dạng URL:{" "}
                {parsed.invalid.slice(0, 3).join(", ")}
                {parsed.invalid.length > 3 ? "…" : ""}
              </span>
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <button
          type="button"
          onClick={onSwitchToDiscover}
          className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold text-[#4F46E5] dark:text-[#818CF8] hover:bg-[#EEF2FF] dark:hover:bg-white/[0.06] transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer"
        >
          <Sparkles aria-hidden="true" className="h-3.5 w-3.5" />
          <span>Không có sẵn link? Nhờ AI tìm giúp</span>
        </button>

        <button
          type="submit"
          disabled={!canSubmit}
          className="inline-flex h-9 items-center gap-2 rounded-full bg-[#4F46E5] hover:bg-[#4338CA] disabled:opacity-45 disabled:pointer-events-none px-4 text-xs font-semibold text-white shadow-xs transition-[background-color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] focus-visible:ring-offset-2 cursor-pointer"
        >
          {isSubmitting ? (
            <>
              <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" />
              <span>Đang khởi tạo…</span>
            </>
          ) : (
            <>
              <Link2 aria-hidden="true" className="h-3.5 w-3.5" />
              <span className="tabular-nums">
                Trích xuất &amp; Thêm{" "}
                {classified.newUrls.length > 0
                  ? `(${classified.newUrls.length})`
                  : ""}
              </span>
            </>
          )}
        </button>
      </div>
    </form>
  );
}
