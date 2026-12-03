"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { Loader2, Pencil } from "lucide-react";
import { ModalFooter, ModalHeader, ModalShell } from "@/components/ui";
import { useIsFinePointer } from "@/hooks/useIsFinePointer";
import {
  buildRenamedFileName,
  splitFileNameParts,
} from "./shared/document-filename.helper";

export interface RenameDocumentModalProps {
  isOpen: boolean;
  currentFileName: string;
  hideExtensionBadge?: boolean;
  onClose: () => void;
  onSubmit: (nextFileName: string) => Promise<void>;
}

export function RenameDocumentModal({
  isOpen,
  currentFileName,
  hideExtensionBadge = false,
  onClose,
  onSubmit,
}: RenameDocumentModalProps) {
  const titleId = useId();
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const isFinePointer = useIsFinePointer();

  const { baseName: initialBaseName, extension } =
    splitFileNameParts(currentFileName);

  const [baseName, setBaseName] = useState(initialBaseName);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const parts = splitFileNameParts(currentFileName);
    setBaseName(parts.baseName);
    setError(null);
    setIsSaving(false);

    if (!isFinePointer) return;
    const rafId = requestAnimationFrame(() => {
      const input = inputRef.current;
      if (input) {
        input.focus();
        input.select();
      }
    });
    return () => cancelAnimationFrame(rafId);
  }, [isOpen, currentFileName, isFinePointer]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;

    const { fileName, error: validationError } = buildRenamedFileName(
      baseName,
      extension
    );
    if (validationError) {
      setError(validationError);
      return;
    }

    if (fileName === currentFileName.trim()) {
      onClose();
      return;
    }

    setIsSaving(true);
    setError(null);
    try {
      await onSubmit(fileName);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error && err.message.trim()
          ? err.message
          : "Không thể đổi tên tài liệu. Vui lòng thử lại."
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={() => {
        if (!isSaving) onClose();
      }}
      labelledBy={titleId}
      size="sm"
      noPadding
      disableDismiss={isSaving}
      initialFocusRef={isFinePointer ? inputRef : undefined}
    >
      <ModalHeader
        titleId={titleId}
        title={hideExtensionBadge ? "Đổi tên nguồn" : "Đổi tên tài liệu"}
        subtitle={
          !hideExtensionBadge && extension
            ? `Giữ nguyên định dạng tệp ${extension} để bảo toàn liên kết RAG và trình xem.`
            : "Cập nhật tên hiển thị của nguồn tri thức trong hội thoại."
        }
        onClose={onClose}
        closeDisabled={isSaving}
        icon={<Pencil className="h-4.5 w-4.5" />}
        className="px-5 pt-5"
      />

      <form onSubmit={handleSubmit}>
        <div className="space-y-3 px-5 py-4">
          <div>
            <label
              htmlFor={inputId}
              className="mb-1.5 block text-xs font-medium text-text-secondary"
            >
              Tên tài liệu mới
            </label>
            <div
              className={`flex items-center overflow-hidden rounded-xl border bg-surface-card transition-[border-color,box-shadow] duration-150 ${
                error
                  ? "border-rose-400 focus-within:border-rose-500 focus-within:ring-2 focus-within:ring-rose-500/20"
                  : "border-black/[0.08] dark:border-white/[0.1] focus-within:border-[#4F46E5] focus-within:ring-2 focus-within:ring-[#4F46E5]/20"
              }`}
            >
              <input
                ref={inputRef}
                id={inputId}
                type="text"
                value={baseName}
                disabled={isSaving}
                onChange={(e) => {
                  setBaseName(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="Nhập tên tài liệu…"
                autoComplete="off"
                className="min-w-0 flex-1 bg-transparent px-3.5 py-2.5 text-sm text-text-primary placeholder:text-text-muted focus:outline-none disabled:opacity-60"
              />
              {extension && !hideExtensionBadge && (
                <span
                  aria-label={`Phần mở rộng cố định ${extension}`}
                  className="shrink-0 select-none border-l border-black/[0.06] dark:border-white/[0.08] bg-black/[0.03] dark:bg-white/[0.05] px-3 py-2.5 font-mono text-xs font-semibold text-text-secondary"
                >
                  {extension}
                </span>
              )}
            </div>
          </div>

          {error && (
            <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
              {error}
            </p>
          )}
        </div>

        <ModalFooter className="mt-0 px-5 pb-5">
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="inline-flex h-10 sm:h-9 items-center justify-center rounded-full border border-black/[0.08] dark:border-white/[0.1] px-4 text-xs font-semibold text-text-secondary hover:bg-bg-subtle hover:text-text-primary active:scale-[0.97] transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer disabled:opacity-50"
          >
            Hủy
          </button>
          <button
            type="submit"
            disabled={isSaving || !baseName.trim()}
            className="inline-flex h-10 sm:h-9 items-center gap-1.5 rounded-full bg-[#4F46E5] hover:bg-[#4338CA] px-5 text-xs font-semibold text-white shadow-xs active:scale-[0.97] transition-[background-color,transform,opacity] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-55 cursor-pointer"
          >
            {isSaving && (
              <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" />
            )}
            <span>{isSaving ? "Đang lưu…" : "Lưu tên mới"}</span>
          </button>
        </ModalFooter>
      </form>
    </ModalShell>
  );
}
