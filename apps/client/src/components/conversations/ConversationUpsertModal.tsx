"use client";

import React, { useRef, useState } from "react";
import { BookOpen, Loader2, Sparkles } from "lucide-react";
import { ModalFooter, ModalHeader, ModalShell } from "@/components/ui/ModalShell";

export interface ConversationUpsertModalProps {
  isOpen: boolean;
  mode: "create" | "edit";
  initialTitle?: string;
  onClose: () => void;
  onSubmit?: (title: string) => Promise<void> | void;
}

interface ConversationDialogProps {
  mode: "create" | "edit";
  initialTitle: string;
  onClose: () => void;
  onSubmit?: (title: string) => Promise<void> | void;
}

function ConversationDialog({
  mode,
  initialTitle,
  onClose,
  onSubmit,
}: ConversationDialogProps) {
  const [title, setTitle] = useState(initialTitle);
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const isCreate = mode === "create";
  const isFinePointer =
    typeof window !== "undefined" &&
    window.matchMedia("(pointer: fine)").matches;

  const handleClose = () => {
    if (isSubmitting) return;
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = (inputRef.current?.value ?? "").trim();
    if (!trimmed) {
      setError("Vui lòng nhập tên phiên học");
      inputRef.current?.focus();
      return;
    }

    if (trimmed.length > 255) {
      setError("Tên phiên học không được vượt quá 255 ký tự");
      inputRef.current?.focus();
      return;
    }

    try {
      setIsSubmitting(true);
      setError("");
      await onSubmit?.(trimmed);
      onClose();
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : "Không thể lưu phiên học. Vui lòng thử lại."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <ModalShell
      isOpen
      onClose={handleClose}
      role="dialog"
      size="md"
      disableDismiss={isSubmitting}
      initialFocusRef={isFinePointer ? inputRef : undefined}
      labelledBy="conversation-dialog-title"
    >
      <ModalHeader
        titleId="conversation-dialog-title"
        title={isCreate ? "Tạo phiên học mới" : "Chỉnh sửa phiên học"}
        subtitle={
          isCreate
            ? "Nhập chủ đề hoặc nội dung bạn muốn học cùng AI"
            : "Cập nhật tiêu đề phiên học của bạn"
        }
        icon={
          isCreate ? (
            <Sparkles className="w-5 h-5 stroke-[1.8]" />
          ) : (
            <BookOpen className="w-5 h-5 stroke-[1.8]" />
          )
        }
        onClose={handleClose}
        closeDisabled={isSubmitting}
      />

      <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-4">
        <div className="space-y-1.5">
          <label
            htmlFor="session-title"
            className="block text-[11px] font-semibold font-heading text-[#5E5C6E] dark:text-[#9DA3AF] uppercase tracking-wider"
          >
            Tên phiên học <span className="text-[#BA1A1A] dark:text-[#F87171]">*</span>
          </label>
          <input
            ref={inputRef}
            id="session-title"
            name="sessionTitle"
            type="text"
            maxLength={255}
            autoComplete="off"
            disabled={isSubmitting}
            defaultValue={initialTitle}
            onChange={(e) => {
              setTitle(e.target.value);
              if (error) setError("");
            }}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? "session-title-error" : undefined}
            placeholder="Ví dụ: Ôn tập Cấu trúc Dữ liệu, Luyện thi IELTS…"
            className={`w-full rounded-xl border px-3.5 py-2.5 text-sm text-[#0B1C30] dark:text-white placeholder-[#5E5C6E] dark:placeholder-[#9DA3AF] outline-none transition-[border-color,background-color,box-shadow] duration-150 motion-reduce:transition-none disabled:opacity-60 ${
              error
                ? "border-[#BA1A1A] bg-rose-50/20 focus:border-[#BA1A1A] focus:ring-3 focus:ring-[#BA1A1A]/15"
                : "border-[#C7C4D8] dark:border-white/[0.12] bg-[#F8F9FF] dark:bg-white/[0.03] hover:bg-white dark:hover:bg-white/[0.06] focus:bg-white dark:focus:bg-[#090B10] focus:border-[#4F46E5] focus:ring-3 focus:ring-[#4F46E5]/15"
            }`}
          />
          {error ? (
            <p
              id="session-title-error"
              role="alert"
              className="text-xs text-[#BA1A1A] dark:text-[#F87171]"
            >
              {error}
            </p>
          ) : null}
        </div>

        <ModalFooter>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={handleClose}
            className="min-h-11 sm:min-h-9 rounded-xl px-4 py-2 text-xs font-semibold text-[#464555] dark:text-neutral-300 bg-[#F8F9FF] dark:bg-white/[0.06] hover:bg-[#E5EEFF] dark:hover:bg-white/[0.1] active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4F46E5] transition-[background-color,transform] duration-150 motion-reduce:transition-none cursor-pointer disabled:opacity-50"
          >
            Hủy
          </button>
          <button
            type="submit"
            disabled={!title.trim() || isSubmitting}
            className="inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 rounded-xl bg-[#4F46E5] hover:bg-[#3525CD] px-4 py-2 text-xs font-semibold text-white shadow-md shadow-[#4F46E5]/20 disabled:opacity-40 disabled:cursor-not-allowed active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4F46E5] transition-[background-color,transform] duration-150 motion-reduce:transition-none cursor-pointer"
          >
            {isSubmitting ? (
              <>
                <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" />
                <span>{isCreate ? "Đang tạo…" : "Đang lưu…"}</span>
              </>
            ) : (
              <span>{isCreate ? "Tạo phiên học" : "Lưu thay đổi"}</span>
            )}
          </button>
        </ModalFooter>
      </form>
    </ModalShell>
  );
}

export default function ConversationUpsertModal({
  isOpen,
  mode,
  initialTitle = "",
  onClose,
  onSubmit,
}: ConversationUpsertModalProps) {
  if (!isOpen) return null;

  return (
    <ConversationDialog
      key={`${mode}-${initialTitle}`}
      mode={mode}
      initialTitle={initialTitle}
      onClose={onClose}
      onSubmit={onSubmit}
    />
  );
}
