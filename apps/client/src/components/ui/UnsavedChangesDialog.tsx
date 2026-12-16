"use client";

import React, { useId, useRef } from "react";
import { AlertTriangle, Loader2, Save } from "lucide-react";
import { ModalHeader, ModalShell } from "./ModalShell";

export interface UnsavedChangesDialogProps {
  isOpen: boolean;
  title?: string;
  subtitle?: string;
  description: React.ReactNode;
  saveLabel?: string;
  savingLabel?: string;
  discardLabel?: string;
  continueLabel?: string;
  isSaving?: boolean;
  errorMessage?: string | null;
  onSaveAndClose: () => Promise<void> | void;
  onDiscardAndClose: () => void;
  onClose: () => void;
}

/**
 * Hộp thoại xác nhận 3 hành động chuẩn Apple (Lưu & Đóng / Bỏ thay đổi / Tiếp tục)
 * dùng chung cho các trình xem & soạn thảo (PDF, Word, Text, Notes) khi rời đi lúc còn dữ liệu chưa lưu.
 */
export function UnsavedChangesDialog({
  isOpen,
  title = "Bạn có thay đổi chưa lưu",
  subtitle = "Chọn cách xử lý trước khi rời khỏi tài liệu",
  description,
  saveLabel = "Lưu & Đóng",
  savingLabel = "Đang lưu…",
  discardLabel = "Bỏ thay đổi",
  continueLabel = "Tiếp tục soạn",
  isSaving = false,
  errorMessage = null,
  onSaveAndClose,
  onDiscardAndClose,
  onClose,
}: UnsavedChangesDialogProps) {
  const continueRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const descId = useId();

  const handleClose = () => {
    if (isSaving) return;
    onClose();
  };

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={handleClose}
      role="alertdialog"
      size="sm"
      disableDismiss={isSaving}
      initialFocusRef={continueRef}
      labelledBy={titleId}
      describedBy={descId}
    >
      <ModalHeader
        titleId={titleId}
        title={title}
        subtitle={subtitle}
        icon={<AlertTriangle className="h-5 w-5" />}
        iconClassName="bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 shadow-2xs"
        onClose={handleClose}
        closeDisabled={isSaving}
      />

      <div className="mt-4 space-y-3">
        <p
          id={descId}
          className="text-sm leading-relaxed text-[#464555] dark:text-neutral-300"
        >
          {description}
        </p>

        {errorMessage ? (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 p-3 text-xs text-[#BA1A1A] dark:text-[#F87171]"
          >
            {errorMessage}
          </div>
        ) : null}
      </div>

      <div className="mt-5 flex flex-col gap-2 select-none">
        <button
          type="button"
          disabled={isSaving}
          onClick={() => void onSaveAndClose()}
          className="inline-flex h-11 sm:h-10 items-center justify-center gap-2 rounded-full bg-[#4F46E5] hover:bg-[#3525CD] text-xs font-semibold text-white shadow-xs active:scale-[0.97] transition-[background-color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4F46E5] cursor-pointer disabled:opacity-60 disabled:pointer-events-none"
        >
          {isSaving ? (
            <>
              <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" />
              <span>{savingLabel}</span>
            </>
          ) : (
            <>
              <Save aria-hidden="true" className="h-3.5 w-3.5" />
              <span>{saveLabel}</span>
            </>
          )}
        </button>

        <button
          type="button"
          disabled={isSaving}
          onClick={onDiscardAndClose}
          className="inline-flex h-11 sm:h-10 items-center justify-center rounded-full border border-rose-500/25 bg-rose-500/[0.06] hover:bg-rose-500/[0.12] text-xs font-semibold text-[#BA1A1A] dark:text-[#F87171] active:scale-[0.97] transition-[background-color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#BA1A1A] cursor-pointer disabled:opacity-50 disabled:pointer-events-none"
        >
          {discardLabel}
        </button>

        <button
          ref={continueRef}
          type="button"
          disabled={isSaving}
          onClick={handleClose}
          className="inline-flex h-10 sm:h-9 items-center justify-center rounded-full text-xs font-semibold text-[#464555] dark:text-neutral-300 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] active:scale-[0.97] transition-[background-color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4F46E5] cursor-pointer disabled:opacity-50"
        >
          {continueLabel}
        </button>
      </div>
    </ModalShell>
  );
}
