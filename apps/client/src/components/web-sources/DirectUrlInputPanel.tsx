"use client";

import React, { useMemo, useState } from "react";
import { AlertCircle, Link2, Loader2 } from "lucide-react";
import { parseMultiUrlInput } from "@/lib/web-source-url.helper";
import type { IngestWebSourceItemInput } from "@/types/web-source";

interface DirectUrlInputPanelProps {
  savedUrlMap: Map<string, { documentId: string; fileName: string }>;
  currentWebCount: number;
  maxBatchUrls?: number;
  maxPerConversation?: number;
  isSubmitting: boolean;
  onSubmit: (items: IngestWebSourceItemInput[]) => Promise<void>;
}

export function DirectUrlInputPanel({
  savedUrlMap,
  currentWebCount,
  maxBatchUrls = 20,
  maxPerConversation = 30,
  isSubmitting,
  onSubmit,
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

  const hasFeedbackIssue =
    classified.overBatchLimit ||
    classified.overConversationLimit ||
    classified.alreadySaved.length > 0 ||
    parsed.invalid.length > 0;

  const canSubmit =
    !isSubmitting &&
    classified.newUrls.length > 0 &&
    !classified.overBatchLimit &&
    !classified.overConversationLimit;

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const pasted = e.clipboardData.getData("text");
    if (!pasted) return;

    const multi = parseMultiUrlInput(pasted);
    if (multi.valid.length <= 1) return;

    e.preventDefault();
    const formatted = multi.valid.map((item) => item.url).join("\n");
    const target = e.currentTarget;
    const start = target.selectionStart ?? rawInput.length;
    const end = target.selectionEnd ?? rawInput.length;
    const nextValue =
      rawInput.slice(0, start) +
      (start > 0 && rawInput[start - 1] !== "\n" ? "\n" : "") +
      formatted +
      rawInput.slice(end);
    setRawInput(nextValue);
  };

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
        <label htmlFor="web-source-direct-urls" className="sr-only">
          Dán một hoặc nhiều đường dẫn
        </label>
        <textarea
          id="web-source-direct-urls"
          name="webUrls"
          rows={5}
          value={rawInput}
          onChange={(e) => setRawInput(e.target.value)}
          onPaste={handlePaste}
          disabled={isSubmitting}
          spellCheck={false}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="none"
          placeholder="Dán một hoặc nhiều đường dẫn (Website, PDF, Google Docs)…"
          className="w-full rounded-2xl border border-black/[0.08] dark:border-white/[0.12] bg-[#F8FAFF] dark:bg-white/[0.04] px-3.5 py-3 text-[13px] leading-relaxed text-[#0B1C30] dark:text-[#EFF0F6] placeholder:text-[#777587] dark:placeholder:text-neutral-500 focus:border-[#4F46E5] focus:bg-white dark:focus:bg-[#161922] focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/20 transition-colors"
        />
      </div>

      {rawInput.trim().length > 0 && hasFeedbackIssue ? (
        <div
          aria-live="polite"
          className="space-y-1.5 rounded-xl border border-black/[0.06] dark:border-white/[0.08] bg-neutral-50/70 dark:bg-white/[0.02] px-3 py-2.5 text-xs"
        >
          {classified.overBatchLimit ? (
            <div className="flex items-center gap-1.5 text-rose-600 dark:text-rose-400 font-medium">
              <AlertCircle aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
              <span>
                Tối đa {maxBatchUrls} đường dẫn mỗi lượt. Hãy tách bớt liên kết.
              </span>
            </div>
          ) : null}

          {!classified.overBatchLimit && classified.overConversationLimit ? (
            <div className="flex items-center gap-1.5 text-amber-700 dark:text-amber-300 font-medium">
              <AlertCircle aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
              <span>
                Chỉ có thể thêm tối đa {classified.remainingQuota} nguồn Web nữa trong phiên học này.
              </span>
            </div>
          ) : null}

          {classified.alreadySaved.length > 0 ? (
            <div className="flex items-start gap-1.5 text-[11px] text-amber-700 dark:text-amber-300">
              <AlertCircle aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                {classified.alreadySaved.length} đường dẫn đã có trong phiên học và sẽ được tự động bỏ qua.
              </span>
            </div>
          ) : null}

          {parsed.invalid.length > 0 ? (
            <div className="flex items-start gap-1.5 text-[11px] text-rose-600 dark:text-rose-400">
              <AlertCircle aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span className="[overflow-wrap:anywhere]">
                {parsed.invalid.length} đường dẫn chưa đúng định dạng URL:{" "}
                {parsed.invalid.slice(0, 2).join(", ")}
                {parsed.invalid.length > 2 ? "…" : ""}
              </span>
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="flex justify-end pt-0.5">
        <button
          type="submit"
          disabled={!canSubmit}
          className="inline-flex h-9 items-center gap-2 rounded-full bg-[#4F46E5] hover:bg-[#4338CA] disabled:opacity-45 disabled:pointer-events-none px-5 text-xs font-semibold text-white shadow-xs transition-[background-color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] focus-visible:ring-offset-2 cursor-pointer"
        >
          {isSubmitting ? (
            <>
              <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" />
              <span>Đang thêm…</span>
            </>
          ) : (
            <>
              <Link2 aria-hidden="true" className="h-3.5 w-3.5" />
              <span className="tabular-nums">
                Thêm nguồn
                {classified.newUrls.length > 0
                  ? ` (${classified.newUrls.length})`
                  : ""}
              </span>
            </>
          )}
        </button>
      </div>
    </form>
  );
}
