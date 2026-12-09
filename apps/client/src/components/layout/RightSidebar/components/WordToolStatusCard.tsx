"use client";

import React from "react";
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  FileEdit,
  FileSearch,
  GitPullRequest,
  Loader2,
  Search,
  Sparkles,
} from "lucide-react";

const WORD_ACTION_LABELS: Record<string, string> = {
  insert_paragraph: "Thêm đoạn văn bản mới",
  append_paragraph: "Bổ sung đoạn văn bản",
  replace_paragraph: "Cập nhật đoạn văn bản",
  delete_paragraph: "Xóa đoạn văn bản",
  replace_text: "Thay thế nội dung văn bản",
  insert_text: "Chèn nội dung vào tài liệu",
  delete_text: "Xóa đoạn văn bản",
  set_heading: "Thiết lập tiêu đề mục",
  insert_table: "Chèn bảng biểu mới",
  insert_list: "Tạo danh sách",
  apply_formatting: "Định dạng văn bản",
  add_comment: "Thêm nhận xét trên tài liệu",
};

const STREAM_MODE_LABELS: Record<string, string> = {
  replace: "Thay thế đoạn văn bản",
  before: "Chèn nội dung phía trước",
  after: "Chèn nội dung phía sau",
  append: "Viết thêm đoạn mới ở cuối tài liệu",
  paragraphBefore: "Thêm đoạn văn mới phía trên",
  paragraphAfter: "Thêm đoạn văn mới phía dưới",
};

interface WordToolStatusCardProps {
  toolName: string;
  part: any;
  onFocusDocumentReview: (docId: string) => void;
}

export function WordToolStatusCard({
  toolName,
  part,
  onFocusDocumentReview,
}: WordToolStatusCardProps) {
  const state: string = part.state || "input-available";
  const isRunning = state === "input-streaming" || state === "input-available";
  const isDone = state === "output-available";

  if (toolName === "superdoc_inspect") {
    const isError = state === "output-error" || Boolean(part.output?.error);
    const fileName: string = part.output?.fileName || "tài liệu Word đang mở";
    const paragraphCount: number = part.output?.paragraphCount ?? 0;
    const headingCount: number = part.output?.headingCount ?? 0;
    const trackedChangeCount: number = part.output?.trackedChangeCount ?? 0;

    if (isRunning) {
      return (
        <div className="my-2 flex items-center gap-2 rounded-xl border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50/70 dark:bg-indigo-500/10 p-2.5 text-xs text-indigo-700 dark:text-indigo-200">
          <Loader2
            aria-hidden="true"
            className="h-3.5 w-3.5 shrink-0 animate-spin motion-reduce:animate-none"
          />
          <span>Đang đọc cấu trúc và nội dung tài liệu Word…</span>
        </div>
      );
    }
    if (isError) {
      return (
        <div className="my-2 flex items-center gap-2 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50/60 dark:bg-rose-950/20 p-2.5 text-xs text-[#BA1A1A] dark:text-rose-400">
          <AlertCircle aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
          <span>Không thể kiểm tra cấu trúc tài liệu Word.</span>
        </div>
      );
    }
    if (isDone) {
      return (
        <div className="my-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E5EEFF] dark:border-white/[0.08] bg-[#F8FAFF] dark:bg-white/[0.03] px-3 py-2 text-[11.5px] text-[#464555] dark:text-neutral-300">
          <div className="flex min-w-0 items-center gap-2">
            <FileSearch
              aria-hidden="true"
              className="h-3.5 w-3.5 shrink-0 text-[#4F46E5] dark:text-[#818CF8]"
            />
            <span className="truncate font-semibold text-[#0B1C30] dark:text-white">
              Đã đọc cấu trúc {fileName}
            </span>
          </div>
          <span className="tabular-nums text-[11px] text-[#777587] dark:text-[#9DA3AF]">
            {paragraphCount} đoạn • {headingCount} tiêu đề
            {trackedChangeCount > 0
              ? ` • ${trackedChangeCount} đề xuất đang mở`
              : ""}
          </span>
        </div>
      );
    }
    return null;
  }

  if (toolName === "superdoc_api_search") {
    if (isRunning) {
      return (
        <div className="my-2 flex items-center gap-2 rounded-xl border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50/70 dark:bg-indigo-500/10 p-2.5 text-xs text-indigo-700 dark:text-indigo-200">
          <Loader2
            aria-hidden="true"
            className="h-3.5 w-3.5 shrink-0 animate-spin motion-reduce:animate-none"
          />
          <span>Đang tra cứu API cấu trúc tài liệu Word…</span>
        </div>
      );
    }
    if (isDone) {
      return (
        <div className="my-2 flex items-center gap-2 rounded-xl border border-[#E5EEFF] dark:border-white/[0.08] bg-[#F8FAFF] dark:bg-white/[0.03] px-3 py-2 text-[11.5px] text-[#464555] dark:text-neutral-300">
          <Search
            aria-hidden="true"
            className="h-3.5 w-3.5 shrink-0 text-[#4F46E5] dark:text-[#818CF8]"
          />
          <span className="font-semibold text-[#0B1C30] dark:text-white">
            Đã tra cứu schema thao tác nâng cao trên tài liệu Word
          </span>
        </div>
      );
    }
    return null;
  }

  if (toolName === "superdoc_api_call") {
    const errorMessage: string | undefined = part.output?.errorMessage;
    const isError =
      state === "output-error" ||
      Boolean(errorMessage) ||
      (isDone && part.output?.status === "failed");
    const operationId: string =
      part.output?.operationId || part.input?.operationId || "doc.api";
    const docId: string | undefined = part.output?.documentId;

    if (isRunning) {
      return (
        <div className="my-2 flex items-center gap-2.5 rounded-2xl border border-[#C7D2FE] dark:border-[#4F46E5]/30 bg-[#EEF2FF] dark:bg-[#4F46E5]/10 p-3 text-xs text-[#4F46E5] dark:text-[#818CF8]">
          <Loader2
            aria-hidden="true"
            className="h-4 w-4 shrink-0 animate-spin motion-reduce:animate-none"
          />
          <span>Đang thực thi thao tác nâng cao ({operationId})…</span>
        </div>
      );
    }
    if (isError) {
      return (
        <div className="my-2 flex items-center gap-2 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50/60 dark:bg-rose-950/20 p-3 text-xs text-[#BA1A1A] dark:text-rose-400">
          <AlertCircle aria-hidden="true" className="h-4 w-4 shrink-0" />
          <span>
            {errorMessage || `Không thể thực thi thao tác (${operationId}).`}
          </span>
        </div>
      );
    }
    if (isDone) {
      return (
        <div className="my-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#C7D2FE] dark:border-[#4F46E5]/35 bg-[#F8FAFF] dark:bg-white/[0.03] px-3 py-2 text-[11.5px]">
          <div className="flex items-center gap-2">
            <CheckCircle2
              aria-hidden="true"
              className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
            />
            <span className="font-semibold text-[#0B1C30] dark:text-white">
              Đã cập nhật cấu trúc Word ({operationId})
            </span>
          </div>
          {docId && (
            <button
              type="button"
              onClick={() => onFocusDocumentReview(docId)}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#E5EEFF] dark:border-white/[0.1] px-2 py-1 text-[11px] font-semibold text-[#4F46E5] dark:text-[#818CF8] hover:bg-[#4F46E5] hover:text-white active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-[#4F46E5] transition-[color,background-color,transform] duration-150 motion-reduce:transition-none"
            >
              <Eye aria-hidden="true" className="h-3 w-3" />
              <span>Xem trên tài liệu</span>
            </button>
          )}
        </div>
      );
    }
    return null;
  }

  // `superdoc_perform_action` hoặc `superdoc_stream_text`
  const isStreamText = toolName === "superdoc_stream_text";
  const outputStatus: string | undefined = part.output?.status;
  const errorMessage: string | undefined = part.output?.errorMessage;
  const isError =
    state === "output-error" ||
    Boolean(errorMessage) ||
    (isDone &&
      (isStreamText
        ? outputStatus === "failed"
        : typeof outputStatus === "string" && outputStatus !== "ok"));

  const changeMode: string =
    part.output?.changeMode || part.input?.changeMode || "tracked";
  const isTracked = changeMode === "tracked";
  const docId: string | undefined = part.output?.documentId;
  const docFileName: string = part.output?.fileName || "tài liệu Word";

  const actionLabel = isStreamText
    ? STREAM_MODE_LABELS[part.output?.mode || part.input?.mode || "replace"] ||
      "Viết nội dung mới"
    : WORD_ACTION_LABELS[part.output?.action || part.input?.action || "chỉnh sửa"] ||
      String(part.output?.action || part.input?.action || "chỉnh sửa").replace(
        /_/g,
        " ",
      );

  if (isRunning) {
    const streamedCharCount =
      isStreamText && typeof part.input?.text === "string"
        ? part.input.text.length
        : 0;
    const rawAnchor =
      isStreamText && typeof part.input?.anchor?.text === "string"
        ? part.input.anchor.text.trim()
        : "";
    const anchorPreview =
      rawAnchor.length > 48 ? `${rawAnchor.slice(0, 48)}…` : rawAnchor;

    return (
      <div className="my-2 flex items-center gap-2.5 rounded-2xl border border-[#C7D2FE] dark:border-[#4F46E5]/30 bg-[#EEF2FF] dark:bg-[#4F46E5]/10 p-3 text-xs text-[#4F46E5] dark:text-[#818CF8]">
        <Loader2
          aria-hidden="true"
          className="h-4 w-4 shrink-0 animate-spin motion-reduce:animate-none"
        />
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-[#3525CD] dark:text-white">
              {isStreamText
                ? "AI đang viết trực tiếp lên tài liệu Word…"
                : "Đang thực hiện chỉnh sửa trên tài liệu Word…"}
            </span>
            {streamedCharCount > 0 && (
              <span className="shrink-0 tabular-nums rounded-full bg-white/80 dark:bg-neutral-900/60 px-2 py-0.5 text-[10px] font-semibold text-[#4F46E5] dark:text-[#A5B4FC]">
                {streamedCharCount} ký tự
              </span>
            )}
          </div>
          <div className="truncate text-[11px] text-[#5E5C6E] dark:text-[#9DA3AF]">
            {isStreamText ? actionLabel : `Hành động: ${actionLabel}`}
            {anchorPreview ? ` · “${anchorPreview}”` : ""}
          </div>
        </div>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="my-2 flex items-center gap-2 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50/60 dark:bg-rose-950/20 p-3 text-xs text-[#BA1A1A] dark:text-rose-400">
        <AlertCircle aria-hidden="true" className="h-4 w-4 shrink-0" />
        <span>
          {errorMessage ||
            `Không thể hoàn tất "${actionLabel}" trên tài liệu Word.`}
        </span>
      </div>
    );
  }

  if (isDone) {
    return (
      <div className="my-2 flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-[#C7D2FE] dark:border-[#4F46E5]/35 bg-gradient-to-r from-[#EEF2FF]/80 via-white to-[#ECFDF5]/60 dark:from-[#4F46E5]/15 dark:via-[#161922] dark:to-emerald-500/10 p-3 text-xs shadow-2xs">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-2xs">
            {isTracked ? (
              <GitPullRequest aria-hidden="true" className="h-4 w-4" />
            ) : (
              <FileEdit aria-hidden="true" className="h-4 w-4" />
            )}
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 rounded-md border border-indigo-500/20 bg-white dark:bg-white/10 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700 dark:text-indigo-200">
                <Sparkles aria-hidden="true" className="h-2.5 w-2.5" />
                {isTracked ? "Đề xuất (Tracked Changes)" : "Sửa trực tiếp"}
              </span>
              <span className="truncate text-[11px] font-medium text-[#777587] dark:text-[#9DA3AF]">
                {docFileName}
              </span>
            </div>
            <div className="mt-0.5 truncate font-semibold text-[#0B1C30] dark:text-white">
              {actionLabel}
            </div>
          </div>
        </div>

        {docId && (
          <button
            type="button"
            onClick={() => onFocusDocumentReview(docId)}
            className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-xl border border-[#E5EEFF] dark:border-white/[0.1] bg-white dark:bg-[#12151C] px-2.5 py-1.5 text-[11.5px] font-semibold text-[#4F46E5] dark:text-[#818CF8] hover:bg-[#4F46E5] hover:text-white active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-[#4F46E5] transition-[color,background-color,transform] duration-150 motion-reduce:transition-none shadow-2xs"
          >
            <Eye aria-hidden="true" className="h-3.5 w-3.5" />
            <span>Xem & Duyệt trên tài liệu</span>
          </button>
        )}
      </div>
    );
  }

  return null;
}
