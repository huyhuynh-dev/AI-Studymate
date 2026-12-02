"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { Loader2, Pencil } from "lucide-react";
import { ModalFooter, ModalHeader, ModalShell } from "@/components/ui";
import {
  buildRenamedFileName,
  splitFileNameParts,
} from "./shared/document-filename.helper";

export interface RenameDocumentModalProps {
  isOpen: boolean;
  currentFileName: string;
  onClose: () => void;
  onSubmit: (nextFileName: string) => Promise<void>;
}

export function RenameDocumentModal({
  isOpen,
  currentFileName,
  onClose,
  onSubmit,
}: RenameDocumentModalProps) {
  const titleId = useId();
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);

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

    const rafId = requestAnimationFrame(() => {
      const input = inputRef.current;
      if (input) {
        input.focus();
        input.select();
      }
    });
    return () => cancelAnimationFrame(rafId);
  }, [isOpen, currentFileName]);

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
      initialFocusRef={inputRef}
    >
      <ModalHeader
        titleId={titleId}
        title="Đổi tên tài liệu"
        subtitle={
          extension
            ? `Giữ nguyên định dạng tệp ${extension} để bảo toàn liên kết RAG và trình xem.`
            : "Cập nhật tên hiển thị của tài liệu trong hội thoại."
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
              className={`flex items-center overflow-hidden rounded-xl border bg-surface-card transition-colors ${
                error
                  ? "border-red-400 focus-within:border-red-500 focus-within:ring-2 focus-within:ring-red-500/20"
                  : "border-border-default focus-within:border-primary-500 focus-within:ring-2 focus-within:ring-primary-500/20"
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
              {extension && (
                <span
                  aria-label={`Phần mở rộng cố định ${extension}`}
                  className="shrink-0 select-none border-l border-border-subtle bg-bg-subtle/75 px-3 py-2.5 font-mono text-xs font-semibold text-text-secondary"
                >
                  {extension}
                </span>
              )}
            </div>
          </div>

          {error && (
            <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
              {error}
            </p>
          )}
        </div>

        <ModalFooter className="mt-0 px-5 pb-5">
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="rounded-xl px-4 py-2 text-sm font-medium text-text-secondary transition-colors hover:bg-bg-subtle hover:text-text-primary disabled:opacity-50"
          >
            Hủy
          </button>
          <button
            type="submit"
            disabled={isSaving || !baseName.trim()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-primary-600 px-4 py-2 text-sm font-medium text-white shadow-sm transition-colors hover:bg-primary-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSaving && (
              <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" />
            )}
            {isSaving ? "Đang lưu…" : "Lưu tên mới"}
          </button>
        </ModalFooter>
      </form>
    </ModalShell>
  );
}
