"use client";

import React, { useEffect, useId, useMemo, useState } from "react";
import {
  Files,
  FileText,
  Scissors,
  CheckCircle2,
  BookOpen,
  HelpCircle,
  ListOrdered,
  ChevronDown,
  Loader2,
} from "lucide-react";
import { ModalFooter, ModalHeader, ModalShell } from "@/components/ui";
import { StudyMateAiIcon } from "@/components/ui/StudyMateAiIcon";
import {
  DocumentItem,
  SummaryScope,
  SummaryMode,
  SummaryLength,
  CreateSummaryRequest,
} from "@/types";

interface SummaryConfigModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (request: CreateSummaryRequest) => void;
  documents: DocumentItem[];
  isSubmitting?: boolean;
}

function getDocumentFormatHint(doc: DocumentItem): string {
  const mime = doc.mime_type.toLowerCase();
  if (mime === "application/pdf") return "PDF";
  if (mime.startsWith("image/")) return "Hình ảnh";
  const ext = doc.file_name.split(".").pop()?.toUpperCase();
  return ext && ext.length <= 5 ? ext : "Tài liệu";
}

export default function SummaryConfigModal({
  isOpen,
  onClose,
  onSubmit,
  documents,
  isSubmitting = false,
}: SummaryConfigModalProps) {
  const titleId = useId();
  const docSelectId = useId();
  const fromPageId = useId();
  const toPageId = useId();
  const customTextId = useId();
  const instructionId = useId();

  // Lọc các tài liệu đã xử lý thành công (ocr_status === 'done')
  const readyDocs = useMemo(
    () => documents.filter((d) => d.ocr_status === "done"),
    [documents],
  );

  const [scope, setScope] = useState<SummaryScope>(
    readyDocs.length > 1 ? "conversation" : "document",
  );
  const [selectedDocId, setSelectedDocId] = useState<string>(
    readyDocs[0]?.id || "",
  );
  const [fromPage, setFromPage] = useState<string>("");
  const [toPage, setToPage] = useState<string>("");
  const [customText, setCustomText] = useState<string>("");
  const [mode, setMode] = useState<SummaryMode>("study_guide");
  const [length, setLength] = useState<SummaryLength>("standard");
  const [customInstruction, setCustomInstruction] = useState<string>("");
  const [validationError, setValidationError] = useState<string | null>(null);

  // Đồng bộ lựa chọn tài liệu & dọn lỗi cũ mỗi khi mở modal hoặc danh sách tài liệu sẵn sàng thay đổi
  useEffect(() => {
    if (!isOpen) return;
    setValidationError(null);
    if (readyDocs.length === 0) {
      setSelectedDocId("");
      return;
    }
    setSelectedDocId((prev) =>
      readyDocs.some((d) => d.id === prev) ? prev : readyDocs[0].id,
    );
  }, [isOpen, readyDocs]);

  const effectiveSelectedDocId = readyDocs.some((d) => d.id === selectedDocId)
    ? selectedDocId
    : readyDocs[0]?.id || "";

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting || readyDocs.length === 0) return;

    const parsedFrom = fromPage ? parseInt(fromPage, 10) : undefined;
    const parsedTo = toPage ? parseInt(toPage, 10) : undefined;
    if (
      scope === "section" &&
      parsedFrom !== undefined &&
      parsedTo !== undefined &&
      parsedFrom > parsedTo
    ) {
      setValidationError("Số trang bắt đầu không thể lớn hơn số trang kết thúc.");
      return;
    }

    setValidationError(null);
    const request: CreateSummaryRequest = {
      scope,
      mode,
      length,
      customInstruction: customInstruction.trim() || undefined,
    };

    if (scope === "document") {
      request.documentId = effectiveSelectedDocId;
    } else if (scope === "section") {
      request.documentId = effectiveSelectedDocId || undefined;
      request.sectionRange = {
        fromPage: parsedFrom,
        toPage: parsedTo,
        customText: customText.trim() || undefined,
      };
    }

    onSubmit(request);
  };

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={() => {
        if (!isSubmitting) onClose();
      }}
      labelledBy={titleId}
      size="lg"
      noPadding
      disableDismiss={isSubmitting}
      className="flex flex-col overflow-hidden"
    >
      <ModalHeader
        titleId={titleId}
        icon={<StudyMateAiIcon variant="simple" className="h-5 w-5" />}
        iconClassName="bg-gradient-to-br from-[#4F46E5] via-[#5B4CEB] to-[#7C3AED] text-white shadow-xs"
        title="Thiết lập Tóm tắt Tài liệu AI"
        subtitle="Tối ưu hóa nội dung theo mục tiêu và phong cách học tập của bạn"
        onClose={onClose}
        closeDisabled={isSubmitting}
        className="px-6 pt-5"
      />

      <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
        {/* Form Body (Scrollable) */}
        <div className="flex-1 overflow-y-auto overscroll-contain px-6 py-5 space-y-6">
          {/* 1. Chọn Nguồn tài liệu (Scope) */}
          <div className="space-y-2.5">
            <span className="block text-xs font-bold font-heading tracking-wider text-text-muted uppercase">
              1. Chọn nguồn tài liệu (Scope)
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {/* Option A: Toàn bộ */}
              <button
                type="button"
                aria-pressed={scope === "conversation"}
                onClick={() => setScope("conversation")}
                className={`relative flex flex-col items-start p-3.5 rounded-[16px] border text-left transition-[background-color,border-color,box-shadow] duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer ${
                  scope === "conversation"
                    ? "border-indigo-600 dark:border-indigo-500 bg-indigo-50/60 dark:bg-indigo-950/40 shadow-xs"
                    : "border-border-default hover:border-indigo-300/60 bg-bg-subtle/40"
                }`}
              >
                <div className="flex items-center justify-between w-full mb-2">
                  <div
                    className={`p-2 rounded-xl ${
                      scope === "conversation"
                        ? "bg-indigo-600 text-white"
                        : "bg-bg-subtle text-text-secondary"
                    }`}
                  >
                    <Files aria-hidden="true" className="h-4 w-4" />
                  </div>
                  {scope === "conversation" && (
                    <CheckCircle2 aria-hidden="true" className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                  )}
                </div>
                <span className="font-semibold text-xs sm:text-sm text-text-primary">
                  Toàn bộ tài liệu
                </span>
                <span className="text-[11px] text-text-muted mt-0.5 tabular-nums">
                  Tổng hợp {readyDocs.length} tệp đã xử lý
                </span>
              </button>

              {/* Option B: Một tài liệu cụ thể */}
              <button
                type="button"
                aria-pressed={scope === "document"}
                onClick={() => setScope("document")}
                className={`relative flex flex-col items-start p-3.5 rounded-[16px] border text-left transition-[background-color,border-color,box-shadow] duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer ${
                  scope === "document"
                    ? "border-indigo-600 dark:border-indigo-500 bg-indigo-50/60 dark:bg-indigo-950/40 shadow-xs"
                    : "border-border-default hover:border-indigo-300/60 bg-bg-subtle/40"
                }`}
              >
                <div className="flex items-center justify-between w-full mb-2">
                  <div
                    className={`p-2 rounded-xl ${
                      scope === "document"
                        ? "bg-indigo-600 text-white"
                        : "bg-bg-subtle text-text-secondary"
                    }`}
                  >
                    <FileText aria-hidden="true" className="h-4 w-4" />
                  </div>
                  {scope === "document" && (
                    <CheckCircle2 aria-hidden="true" className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                  )}
                </div>
                <span className="font-semibold text-xs sm:text-sm text-text-primary">
                  Một tài liệu
                </span>
                <span className="text-[11px] text-text-muted mt-0.5">
                  Tóm tắt riêng 1 file chỉ định
                </span>
              </button>

              {/* Option C: Vùng chọn cụ thể */}
              <button
                type="button"
                aria-pressed={scope === "section"}
                onClick={() => setScope("section")}
                className={`relative flex flex-col items-start p-3.5 rounded-[16px] border text-left transition-[background-color,border-color,box-shadow] duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer ${
                  scope === "section"
                    ? "border-indigo-600 dark:border-indigo-500 bg-indigo-50/60 dark:bg-indigo-950/40 shadow-xs"
                    : "border-border-default hover:border-indigo-300/60 bg-bg-subtle/40"
                }`}
              >
                <div className="flex items-center justify-between w-full mb-2">
                  <div
                    className={`p-2 rounded-xl ${
                      scope === "section"
                        ? "bg-indigo-600 text-white"
                        : "bg-bg-subtle text-text-secondary"
                    }`}
                  >
                    <Scissors aria-hidden="true" className="h-4 w-4" />
                  </div>
                  {scope === "section" && (
                    <CheckCircle2 aria-hidden="true" className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                  )}
                </div>
                <span className="font-semibold text-xs sm:text-sm text-text-primary">
                  Vùng chọn cụ thể
                </span>
                <span className="text-[11px] text-text-muted mt-0.5">
                  Khoảng trang hoặc đoạn văn bản
                </span>
              </button>
            </div>

            {/* Sub-inputs when Document or Section is selected */}
            {(scope === "document" || scope === "section") && (
              <div className="pt-2 animate-in fade-in duration-150 motion-reduce:animate-none">
                <label
                  htmlFor={docSelectId}
                  className="block text-xs font-medium text-text-secondary mb-1.5"
                >
                  Chọn tệp tài liệu:
                </label>
                <div className="relative">
                  <select
                    id={docSelectId}
                    value={effectiveSelectedDocId}
                    onChange={(e) => setSelectedDocId(e.target.value)}
                    disabled={readyDocs.length === 0}
                    className="w-full appearance-none rounded-xl border border-border-default bg-surface-card px-3.5 py-2.5 pr-10 text-xs sm:text-sm font-medium text-text-primary shadow-2xs transition-colors focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 outline-hidden disabled:opacity-50"
                  >
                    {readyDocs.map((doc) => (
                      <option
                        key={doc.id}
                        value={doc.id}
                        className="bg-surface-card text-text-primary"
                      >
                        {doc.file_name} ({getDocumentFormatHint(doc)})
                      </option>
                    ))}
                  </select>
                  <ChevronDown
                    aria-hidden="true"
                    className="absolute right-3.5 top-3 h-4 w-4 text-text-muted pointer-events-none"
                  />
                </div>
              </div>
            )}

            {/* Sub-inputs when Section is selected */}
            {scope === "section" && (
              <div className="rounded-2xl border border-indigo-200/50 dark:border-indigo-800/40 bg-indigo-50/30 dark:bg-indigo-950/20 p-4 space-y-3 animate-in fade-in duration-150 motion-reduce:animate-none">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor={fromPageId}
                      className="block text-xs font-medium text-text-secondary mb-1"
                    >
                      Từ trang số:
                    </label>
                    <input
                      id={fromPageId}
                      type="number"
                      min={1}
                      placeholder="Ví dụ: 10"
                      value={fromPage}
                      onChange={(e) => {
                        setFromPage(e.target.value);
                        if (validationError) setValidationError(null);
                      }}
                      className="w-full rounded-xl border border-border-default bg-surface-card px-3 py-2 text-xs sm:text-sm text-text-primary shadow-2xs transition-[border-color,box-shadow] duration-150 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 outline-hidden"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor={toPageId}
                      className="block text-xs font-medium text-text-secondary mb-1"
                    >
                      Đến trang số:
                    </label>
                    <input
                      id={toPageId}
                      type="number"
                      min={1}
                      placeholder="Ví dụ: 15"
                      value={toPage}
                      onChange={(e) => {
                        setToPage(e.target.value);
                        if (validationError) setValidationError(null);
                      }}
                      className="w-full rounded-xl border border-border-default bg-surface-card px-3 py-2 text-xs sm:text-sm text-text-primary shadow-2xs transition-[border-color,box-shadow] duration-150 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 outline-hidden"
                    />
                  </div>
                </div>
                {validationError && (
                  <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
                    {validationError}
                  </p>
                )}
                <div>
                  <label
                    htmlFor={customTextId}
                    className="block text-xs font-medium text-text-secondary mb-1"
                  >
                    Hoặc dán đoạn văn bản cần tóm tắt riêng:
                  </label>
                  <textarea
                    id={customTextId}
                    rows={2}
                    placeholder="Dán đoạn văn bản hoặc nội dung bạn vừa bôi đen vào đây…"
                    value={customText}
                    onChange={(e) => setCustomText(e.target.value)}
                    className="w-full rounded-xl border border-border-default bg-surface-card p-3 text-xs text-text-primary shadow-2xs transition-[border-color,box-shadow] duration-150 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 outline-hidden resize-none"
                  />
                </div>
              </div>
            )}
          </div>

          {/* 2. Kiểu tóm tắt (Summary Mode / Style) */}
          <div className="space-y-2.5">
            <span className="block text-xs font-bold font-heading tracking-wider text-text-muted uppercase">
              2. Kiểu tóm tắt (Style)
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {/* Mode A: Key Takeaways */}
              <button
                type="button"
                aria-pressed={mode === "key_takeaways"}
                onClick={() => setMode("key_takeaways")}
                className={`relative flex flex-col items-start p-3.5 rounded-[16px] border text-left transition-[background-color,border-color,box-shadow] duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer ${
                  mode === "key_takeaways"
                    ? "border-indigo-600 dark:border-indigo-500 bg-indigo-50/60 dark:bg-indigo-950/40 shadow-xs"
                    : "border-border-default hover:border-indigo-300/60 bg-bg-subtle/40"
                }`}
              >
                <div className="flex items-center justify-between w-full mb-2">
                  <div
                    className={`p-2 rounded-xl ${
                      mode === "key_takeaways"
                        ? "bg-indigo-600 text-white"
                        : "bg-bg-subtle text-text-secondary"
                    }`}
                  >
                    <ListOrdered aria-hidden="true" className="h-4 w-4" />
                  </div>
                  {mode === "key_takeaways" && (
                    <CheckCircle2 aria-hidden="true" className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                  )}
                </div>
                <span className="font-semibold text-xs sm:text-sm text-text-primary">
                  Dàn ý cốt lõi
                </span>
                <span className="text-[11px] text-text-muted mt-0.5">
                  Gạch đầu dòng ý chính & định nghĩa quan trọng
                </span>
              </button>

              {/* Mode B: Study Guide */}
              <button
                type="button"
                aria-pressed={mode === "study_guide"}
                onClick={() => setMode("study_guide")}
                className={`relative flex flex-col items-start p-3.5 rounded-[16px] border text-left transition-[background-color,border-color,box-shadow] duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer ${
                  mode === "study_guide"
                    ? "border-indigo-600 dark:border-indigo-500 bg-indigo-50/60 dark:bg-indigo-950/40 shadow-xs"
                    : "border-border-default hover:border-indigo-300/60 bg-bg-subtle/40"
                }`}
              >
                <div className="flex items-center justify-between w-full mb-2">
                  <div
                    className={`p-2 rounded-xl ${
                      mode === "study_guide"
                        ? "bg-indigo-600 text-white"
                        : "bg-bg-subtle text-text-secondary"
                    }`}
                  >
                    <BookOpen aria-hidden="true" className="h-4 w-4" />
                  </div>
                  {mode === "study_guide" && (
                    <CheckCircle2 aria-hidden="true" className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                  )}
                </div>
                <span className="font-semibold text-xs sm:text-sm text-text-primary">
                  Hồ sơ ôn thi
                </span>
                <span className="text-[11px] text-text-muted mt-0.5">
                  Phân tích sâu, công thức & đối chiếu khái niệm
                </span>
              </button>

              {/* Mode C: Q&A */}
              <button
                type="button"
                aria-pressed={mode === "qa_style"}
                onClick={() => setMode("qa_style")}
                className={`relative flex flex-col items-start p-3.5 rounded-[16px] border text-left transition-[background-color,border-color,box-shadow] duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer ${
                  mode === "qa_style"
                    ? "border-indigo-600 dark:border-indigo-500 bg-indigo-50/60 dark:bg-indigo-950/40 shadow-xs"
                    : "border-border-default hover:border-indigo-300/60 bg-bg-subtle/40"
                }`}
              >
                <div className="flex items-center justify-between w-full mb-2">
                  <div
                    className={`p-2 rounded-xl ${
                      mode === "qa_style"
                        ? "bg-indigo-600 text-white"
                        : "bg-bg-subtle text-text-secondary"
                    }`}
                  >
                    <HelpCircle aria-hidden="true" className="h-4 w-4" />
                  </div>
                  {mode === "qa_style" && (
                    <CheckCircle2 aria-hidden="true" className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                  )}
                </div>
                <span className="font-semibold text-xs sm:text-sm text-text-primary">
                  Hỏi & Đáp
                </span>
                <span className="text-[11px] text-text-muted mt-0.5">
                  Trích xuất câu hỏi mấu chốt & câu trả lời
                </span>
              </button>
            </div>
          </div>

          {/* 3. Độ dài mong muốn (Length) - Apple Segmented Control */}
          <div className="space-y-2.5">
            <span className="block text-xs font-bold font-heading tracking-wider text-text-muted uppercase">
              3. Độ dài mong muốn (Length)
            </span>
            <div className="grid grid-cols-1 min-[440px]:grid-cols-3 gap-1 rounded-2xl bg-bg-subtle/80 p-1 border border-border-default">
              <button
                type="button"
                aria-pressed={length === "short"}
                onClick={() => setLength("short")}
                className={`flex flex-col items-center justify-center py-2 px-3 rounded-xl text-xs sm:text-sm font-semibold leading-tight transition-[background-color,color,box-shadow] duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer ${
                  length === "short"
                    ? "bg-surface-card text-[#4F46E5] dark:text-[#818CF8] shadow-xs"
                    : "text-text-secondary hover:text-text-primary"
                }`}
              >
                <span>Ngắn gọn</span>
                <span className="mt-0.5 text-[10.5px] font-medium opacity-75">1 trang</span>
              </button>
              <button
                type="button"
                aria-pressed={length === "standard"}
                onClick={() => setLength("standard")}
                className={`flex flex-col items-center justify-center py-2 px-3 rounded-xl text-xs sm:text-sm font-semibold leading-tight transition-[background-color,color,box-shadow] duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer ${
                  length === "standard"
                    ? "bg-surface-card text-[#4F46E5] dark:text-[#818CF8] shadow-xs"
                    : "text-text-secondary hover:text-text-primary"
                }`}
              >
                <span>Tiêu chuẩn</span>
                <span className="mt-0.5 text-[10.5px] font-medium opacity-75">2–3 trang</span>
              </button>
              <button
                type="button"
                aria-pressed={length === "detailed"}
                onClick={() => setLength("detailed")}
                className={`flex flex-col items-center justify-center py-2 px-3 rounded-xl text-xs sm:text-sm font-semibold leading-tight transition-[background-color,color,box-shadow] duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer ${
                  length === "detailed"
                    ? "bg-surface-card text-[#4F46E5] dark:text-[#818CF8] shadow-xs"
                    : "text-text-secondary hover:text-text-primary"
                }`}
              >
                <span>Chi tiết</span>
                <span className="mt-0.5 text-[10.5px] font-medium opacity-75">Đầy đủ ý</span>
              </button>
            </div>
          </div>

          {/* 4. Ghi chú thêm cho AI (Optional) */}
          <div>
            <label
              htmlFor={instructionId}
              className="block text-xs font-medium text-text-secondary mb-1.5"
            >
              Ghi chú thêm cho AI (Tùy chọn):
            </label>
            <input
              id={instructionId}
              type="text"
              placeholder="Ví dụ: Tập trung vào giải thuật đệ quy, bỏ qua phần giới thiệu lịch sử…"
              value={customInstruction}
              onChange={(e) => setCustomInstruction(e.target.value)}
              className="w-full rounded-xl border border-border-default bg-surface-card px-3.5 py-2.5 text-xs sm:text-sm text-text-primary shadow-2xs transition-colors focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 outline-hidden"
            />
          </div>
        </div>

        <ModalFooter className="mt-0 px-6 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4 bg-bg-subtle/30">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="h-10 sm:h-9 rounded-full px-4 text-xs sm:text-sm font-semibold text-text-secondary hover:bg-bg-subtle hover:text-text-primary active:scale-95 transition-[background-color,transform] duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer disabled:opacity-50"
          >
            Hủy
          </button>
          <button
            type="submit"
            disabled={isSubmitting || readyDocs.length === 0}
            className="inline-flex h-10 sm:h-9 items-center gap-2 rounded-full bg-[#4F46E5] hover:bg-[#4338CA] px-5 text-xs sm:text-sm font-semibold text-white shadow-md shadow-indigo-500/25 active:scale-95 disabled:opacity-50 transition-[background-color,transform] duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] focus-visible:ring-offset-2 cursor-pointer"
          >
            {isSubmitting ? (
              <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin motion-reduce:animate-none" />
            ) : (
              <StudyMateAiIcon variant="simple" className="h-4 w-4" />
            )}
            <span>{isSubmitting ? "Đang chuẩn bị…" : "Bắt đầu tóm tắt"}</span>
          </button>
        </ModalFooter>
      </form>
    </ModalShell>
  );
}
