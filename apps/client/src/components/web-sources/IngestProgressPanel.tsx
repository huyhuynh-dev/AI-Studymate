"use client";

import React, { useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Globe,
  Loader2,
  Minimize2,
  RotateCcw,
  Trash2,
} from "lucide-react";
import type { WebIngestBatchSnapshot, WebIngestItemStatus } from "@/types/web-source";

interface IngestProgressPanelProps {
  batch: WebIngestBatchSnapshot;
  ingestError: string | null;
  onRetryItem: (itemId: string) => Promise<void>;
  onRemoveItem: (itemId: string) => Promise<void>;
  onMinimizeBackground: () => void;
  onAddMore: () => void;
  onDone: () => void;
}

const STATUS_LABEL_MAP: Record<WebIngestItemStatus, string> = {
  queued: "Đang chờ xử lý…",
  fetching: "Đang tải trang…",
  extracting: "Đang bóc tách nội dung…",
  embedding: "Đang tạo chỉ mục RAG…",
  ready: "Đã sẵn sàng tra cứu",
  duplicate: "Đã có trong phiên học",
  failed: "Trích xuất thất bại",
};

export function IngestProgressPanel({
  batch,
  ingestError,
  onRetryItem,
  onRemoveItem,
  onMinimizeBackground,
  onAddMore,
  onDone,
}: IngestProgressPanelProps) {
  const [busyActions, setBusyActions] = useState<
    Record<string, "retry" | "remove">
  >({});

  const activeCount = batch.items.filter((i) =>
    ["queued", "fetching", "extracting", "embedding"].includes(i.status),
  ).length;
  const readyCount = batch.items.filter((i) => i.status === "ready").length;
  const failedCount = batch.items.filter((i) => i.status === "failed").length;

  const handleItemAction = async (
    itemId: string,
    action: "retry" | "remove",
  ) => {
    if (busyActions[itemId]) return;
    setBusyActions((prev) => ({ ...prev, [itemId]: action }));
    try {
      if (action === "retry") {
        await onRetryItem(itemId);
      } else {
        await onRemoveItem(itemId);
      }
    } finally {
      setBusyActions((prev) => {
        const next = { ...prev };
        delete next[itemId];
        return next;
      });
    }
  };

  return (
    <div className="flex flex-col gap-3.5">
      <div
        aria-live="polite"
        className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-black/[0.06] dark:border-white/[0.08] bg-neutral-50/80 dark:bg-white/[0.03] px-3.5 py-2.5 text-xs"
      >
        <div className="flex items-center gap-2 font-semibold text-[#0B1C30] dark:text-[#EFF0F6]">
          {activeCount > 0 ? (
            <>
              <Loader2
                aria-hidden="true"
                className="h-4 w-4 animate-spin motion-reduce:animate-none text-[#4F46E5] dark:text-[#818CF8]"
              />
              <span className="tabular-nums">
                Đang nạp {batch.items.length - activeCount}/{batch.items.length} nguồn…
              </span>
            </>
          ) : (
            <>
              <CheckCircle2
                aria-hidden="true"
                className="h-4 w-4 text-emerald-600 dark:text-emerald-400"
              />
              <span className="tabular-nums">
                Hoàn tất phiên nạp ({readyCount} thành công
                {failedCount > 0 ? `, ${failedCount} lỗi` : ""})
              </span>
            </>
          )}
        </div>

        {activeCount > 0 ? (
          <button
            type="button"
            onClick={onMinimizeBackground}
            className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.08] dark:border-white/[0.12] bg-white dark:bg-[#1E222D] px-3 py-1 text-[11px] font-semibold text-[#0B1C30] dark:text-[#EFF0F6] hover:text-[#4F46E5] transition-[color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer"
          >
            <Minimize2 aria-hidden="true" className="h-3 w-3" />
            <span>Thu nhỏ chạy nền</span>
          </button>
        ) : null}
      </div>

      {ingestError ? (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/25 bg-rose-500/[0.08] px-3 py-2 text-xs text-rose-700 dark:text-rose-300"
        >
          {ingestError}
        </div>
      ) : null}

      <div className="max-h-[320px] space-y-2 overflow-y-auto pr-1 overscroll-contain">
        {batch.items.map((item) => {
          const isWorking = ["queued", "fetching", "extracting", "embedding"].includes(
            item.status,
          );
          const isDone = item.status === "ready";
          const isDup = item.status === "duplicate";
          const isFailed = item.status === "failed";
          const busyAction = busyActions[item.itemId];

          return (
            <div
              key={item.itemId}
              className={`cv-auto rounded-2xl border p-3 transition-colors duration-150 motion-reduce:transition-none ${
                isFailed
                  ? "border-rose-500/25 bg-rose-500/[0.04]"
                  : isDone
                    ? "border-emerald-500/25 bg-emerald-500/[0.04]"
                    : isDup
                      ? "border-amber-500/25 bg-amber-500/[0.04]"
                      : "border-black/[0.07] dark:border-white/[0.09] bg-white dark:bg-[#161922]"
              }`}
            >
              <div className="flex items-start justify-between gap-2.5">
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex items-center gap-1.5">
                    <Globe aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-[#4F46E5] dark:text-[#818CF8]" />
                    <span
                      title={item.title}
                      className="truncate text-xs font-bold text-[#0B1C30] dark:text-[#EFF0F6]"
                    >
                      {item.fileName || item.title}
                    </span>
                    <a
                      href={item.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={item.sourceUrl}
                      aria-label={`Mở ${item.domain}`}
                      className="shrink-0 rounded p-0.5 text-[#777587] hover:text-[#4F46E5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] transition-colors"
                    >
                      <ExternalLink aria-hidden="true" className="h-3 w-3" />
                    </a>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#5E5C6E] dark:text-[#9DA3AF]">
                    <span>{item.domain}</span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={`font-semibold ${
                        isDone
                          ? "text-emerald-700 dark:text-emerald-300"
                          : isFailed
                            ? "text-rose-600 dark:text-rose-400"
                            : isDup
                              ? "text-amber-700 dark:text-amber-300"
                              : "text-[#4F46E5] dark:text-[#818CF8]"
                      }`}
                    >
                      {STATUS_LABEL_MAP[item.status]}
                    </span>
                    {item.cachedFromGlobal && isDone ? (
                      <span className="rounded-full bg-indigo-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700 dark:text-indigo-300">
                        Global Cache
                      </span>
                    ) : null}
                  </div>

                  {item.errorMessage ? (
                    <p className="mt-1 text-[11px] text-rose-600 dark:text-rose-400 [overflow-wrap:anywhere]">
                      {item.errorMessage}
                    </p>
                  ) : null}
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  {isWorking ? (
                    <Loader2
                      aria-hidden="true"
                      className="h-4 w-4 animate-spin motion-reduce:animate-none text-[#4F46E5] dark:text-[#818CF8]"
                    />
                  ) : null}
                  {isDone ? (
                    <CheckCircle2 aria-hidden="true" className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  ) : null}
                  {isDup ? (
                    <AlertCircle aria-hidden="true" className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                  ) : null}
                  {isFailed ? (
                    <>
                      <button
                        type="button"
                        disabled={Boolean(busyAction)}
                        onClick={() => void handleItemAction(item.itemId, "retry")}
                        title="Thử trích xuất lại"
                        className="inline-flex h-7 items-center gap-1 rounded-full border border-black/[0.08] dark:border-white/[0.12] bg-white dark:bg-[#1E222D] px-2.5 text-[11px] font-semibold text-[#0B1C30] dark:text-[#EFF0F6] hover:text-[#4F46E5] disabled:opacity-50 disabled:pointer-events-none transition-[color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer"
                      >
                        {busyAction === "retry" ? (
                          <Loader2 aria-hidden="true" className="h-3 w-3 animate-spin motion-reduce:animate-none" />
                        ) : (
                          <RotateCcw aria-hidden="true" className="h-3 w-3" />
                        )}
                        <span>Thử lại</span>
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(busyAction)}
                        onClick={() => void handleItemAction(item.itemId, "remove")}
                        title="Gỡ bỏ khỏi danh sách"
                        aria-label={`Gỡ liên kết lỗi ${item.domain}`}
                        className="flex h-7 w-7 items-center justify-center rounded-full text-[#777587] hover:bg-rose-500/10 hover:text-rose-600 disabled:opacity-50 disabled:pointer-events-none transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 cursor-pointer"
                      >
                        {busyAction === "remove" ? (
                          <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" />
                        ) : (
                          <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </>
                  ) : null}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex items-center justify-between gap-2 pt-1">
        <button
          type="button"
          onClick={onAddMore}
          className="inline-flex h-9 items-center gap-1.5 rounded-full border border-black/[0.08] dark:border-white/[0.12] px-3.5 text-xs font-semibold text-[#0B1C30] dark:text-[#EFF0F6] hover:bg-neutral-100 dark:hover:bg-white/[0.06] transition-[background-color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer"
        >
          <span>+ Thêm nguồn khác</span>
        </button>

        <button
          type="button"
          onClick={onDone}
          className="inline-flex h-9 items-center rounded-full bg-[#4F46E5] hover:bg-[#4338CA] px-5 text-xs font-semibold text-white shadow-xs transition-[background-color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] focus-visible:ring-offset-2 cursor-pointer"
        >
          <span>{activeCount > 0 ? "Ẩn & chạy nền" : "Hoàn tất"}</span>
        </button>
      </div>
    </div>
  );
}
