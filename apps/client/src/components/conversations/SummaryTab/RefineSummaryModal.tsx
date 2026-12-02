"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { Loader2, Sparkles } from "lucide-react";
import { ModalFooter, ModalHeader, ModalShell } from "@/components/ui";
import { StudyMateAiIcon } from "@/components/ui/StudyMateAiIcon";
import { useIsFinePointer } from "@/hooks/useIsFinePointer";

export interface RefineSummaryModalProps {
  isOpen: boolean;
  summaryTitle?: string;
  isSubmitting?: boolean;
  onClose: () => void;
  onSubmit: (instruction: string) => Promise<void>;
}

const PRESET_INSTRUCTIONS = [
  "Ngắn gọn và súc tích hơn, giữ lại ý cốt lõi",
  "Bổ sung ví dụ minh họa dễ hiểu cho từng mục",
  "Sắp xếp lại thành dàn ý phân cấp và bảng so sánh",
  "Chuyển thành câu hỏi & đáp ngắn gọn để ôn thi",
];

export function RefineSummaryModal({
  isOpen,
  summaryTitle,
  isSubmitting = false,
  onClose,
  onSubmit,
}: RefineSummaryModalProps) {
  const titleId = useId();
  const textareaId = useId();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const isFinePointer = useIsFinePointer();

  const [instruction, setInstruction] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    if (!isFinePointer) return;
    const rafId = requestAnimationFrame(() => {
      textareaRef.current?.focus();
    });
    return () => cancelAnimationFrame(rafId);
  }, [isOpen, isFinePointer]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    const trimmed = instruction.trim();
    if (trimmed.length < 3) {
      setError("Vui lòng nhập yêu cầu tinh chỉnh chi tiết hơn (tối thiểu 3 ký tự).");
      return;
    }

    setError(null);
    try {
      await onSubmit(trimmed);
      setInstruction("");
    } catch (err) {
      setError(
        err instanceof Error && err.message.trim()
          ? err.message
          : "Không thể tinh chỉnh nội dung lúc này. Vui lòng thử lại.",
      );
    }
  };

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={() => {
        if (!isSubmitting) onClose();
      }}
      labelledBy={titleId}
      size="md"
      noPadding
      disableDismiss={isSubmitting}
      initialFocusRef={isFinePointer ? textareaRef : undefined}
    >
      <ModalHeader
        titleId={titleId}
        icon={<StudyMateAiIcon variant="simple" className="h-5 w-5" />}
        title="Tinh chỉnh ghi chú với AI"
        subtitle={
          summaryTitle
            ? `Cập nhật và biên tập lại nội dung cho “${summaryTitle}”`
            : "Yêu cầu StudyMate AI viết lại, mở rộng hoặc định dạng lại trang ghi chú"
        }
        onClose={onClose}
        closeDisabled={isSubmitting}
        className="px-5 pt-5"
      />

      <form onSubmit={(e) => void handleSubmit(e)}>
        <div className="space-y-4 px-5 py-4">
          <div className="space-y-2">
            <span className="block text-[11px] font-semibold font-heading uppercase tracking-wider text-text-muted">
              Gợi ý nhanh
            </span>
            <div className="flex flex-wrap gap-1.5">
              {PRESET_INSTRUCTIONS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => {
                    setInstruction(preset);
                    if (error) setError(null);
                  }}
                  className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors motion-reduce:transition-none cursor-pointer disabled:opacity-50 ${
                    instruction.trim() === preset
                      ? "border-indigo-500/40 bg-indigo-500/12 text-indigo-700 dark:text-indigo-300"
                      : "border-border-default bg-bg-subtle/60 text-text-secondary hover:border-indigo-400/50 hover:text-text-primary"
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label
              htmlFor={textareaId}
              className="mb-1.5 block text-xs font-semibold text-text-secondary"
            >
              Chỉ dẫn tinh chỉnh cho AI
            </label>
            <textarea
              ref={textareaRef}
              id={textareaId}
              rows={3}
              disabled={isSubmitting}
              value={instruction}
              onChange={(e) => {
                setInstruction(e.target.value);
                if (error) setError(null);
              }}
              placeholder="Ví dụ: Rút gọn phần mở đầu, thêm công thức trọng tâm và làm nổi bật các định nghĩa…"
              className="w-full resize-none rounded-xl border border-border-default bg-surface-card p-3.5 text-sm text-text-primary placeholder:text-text-muted transition-colors focus:border-[#4F46E5] focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/20 disabled:opacity-60"
            />
          </div>

          {error && (
            <p
              role="alert"
              className="text-xs font-medium text-rose-600 dark:text-rose-400"
            >
              {error}
            </p>
          )}
        </div>

        <ModalFooter className="mt-0 px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="h-10 sm:h-9 rounded-full border border-border-default px-4 text-xs font-semibold text-text-secondary hover:bg-bg-subtle hover:text-text-primary active:scale-[0.97] transition-[background-color,transform] duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer disabled:opacity-50"
          >
            Hủy
          </button>
          <button
            type="submit"
            disabled={isSubmitting || instruction.trim().length < 3}
            className="inline-flex h-10 sm:h-9 items-center gap-1.5 rounded-full bg-[#4F46E5] hover:bg-[#4338CA] px-5 text-xs font-semibold text-white shadow-xs active:scale-[0.97] transition-[background-color,transform] duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] focus-visible:ring-offset-2 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isSubmitting ? (
              <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" />
            ) : (
              <Sparkles aria-hidden="true" className="h-3.5 w-3.5" />
            )}
            <span>{isSubmitting ? "AI đang tinh chỉnh…" : "Áp dụng tinh chỉnh"}</span>
          </button>
        </ModalFooter>
      </form>
    </ModalShell>
  );
}
