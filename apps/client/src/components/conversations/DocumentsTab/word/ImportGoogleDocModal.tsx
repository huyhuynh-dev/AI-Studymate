"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { Globe, Loader2, AlertCircle, Link2, CheckCircle2 } from "lucide-react";
import { ModalFooter, ModalHeader, ModalShell } from "@/components/ui";
import { useIsFinePointer } from "@/hooks/useIsFinePointer";
import { extractDocumentApiError } from "@/services/documents.api";
import { validateGoogleDocsUrlClient } from "./word-document.helpers";
import type { DocumentItem } from "@/types";

export interface ImportGoogleDocModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImport: (url: string, fileName?: string) => Promise<DocumentItem>;
  onImported?: (doc: DocumentItem) => void;
}

export default function ImportGoogleDocModal({
  isOpen,
  onClose,
  onImport,
  onImported,
}: ImportGoogleDocModalProps) {
  const titleId = useId();
  const urlInputId = useId();
  const nameInputId = useId();
  const [url, setUrl] = useState("");
  const [fileName, setFileName] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const isFinePointer = useIsFinePointer();

  useEffect(() => {
    if (!isOpen) return;
    setErrorMessage(null);
    if (!isFinePointer) return;
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 40);
    return () => window.clearTimeout(timer);
  }, [isOpen, isFinePointer]);

  const trimmedUrl = url.trim();
  const clientValidation = trimmedUrl
    ? validateGoogleDocsUrlClient(trimmedUrl)
    : null;
  const isUrlReady = Boolean(trimmedUrl && clientValidation?.valid);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    const check = validateGoogleDocsUrlClient(url);
    if (!check.valid) {
      setErrorMessage(check.reason ?? "Liên kết Google Docs không hợp lệ.");
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);
    try {
      const created = await onImport(trimmedUrl, fileName.trim() || undefined);
      setUrl("");
      setFileName("");
      onClose();
      onImported?.(created);
    } catch (err: unknown) {
      const { message } = extractDocumentApiError(
        err,
        "Không thể nhập tài liệu Google Docs. Vui lòng kiểm tra liên kết và quyền chia sẻ công khai.",
      );
      setErrorMessage(message);
    } finally {
      setIsSubmitting(false);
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
      initialFocusRef={isFinePointer ? inputRef : undefined}
    >
      <ModalHeader
        titleId={titleId}
        icon={<Globe aria-hidden="true" className="h-5 w-5" />}
        iconClassName="border border-blue-500/20 bg-blue-500/10 text-blue-600 dark:text-blue-400"
        title="Nhập từ Google Docs"
        subtitle="Xuất bản sao OOXML (.docx) chuẩn để chỉnh sửa & học cùng AI"
        onClose={onClose}
        closeDisabled={isSubmitting}
        className="px-5 pt-5"
      />

      <form onSubmit={handleSubmit}>
        <div className="space-y-4 px-5 py-4">
          <div>
            <label
              htmlFor={urlInputId}
              className="mb-1.5 block text-xs font-semibold text-text-secondary"
            >
              Liên kết Google Docs công khai <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <Link2
                aria-hidden="true"
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted"
              />
              <input
                ref={inputRef}
                id={urlInputId}
                type="url"
                value={url}
                onChange={(e) => {
                  setUrl(e.target.value);
                  if (errorMessage) setErrorMessage(null);
                }}
                disabled={isSubmitting}
                placeholder="https://docs.google.com/document/d/.../edit"
                className="h-11 w-full rounded-xl border border-border-default bg-bg-subtle/60 pl-10 pr-9 text-sm text-text-primary placeholder:text-text-muted transition-colors focus:border-blue-500 focus:bg-surface-card focus:outline-none focus:ring-2 focus:ring-blue-500/20 disabled:opacity-60"
              />
              {isUrlReady && (
                <CheckCircle2
                  aria-hidden="true"
                  className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-emerald-500"
                />
              )}
            </div>

            {trimmedUrl && clientValidation && !clientValidation.valid && (
              <p className="mt-1.5 text-xs text-amber-600 dark:text-amber-400">
                {clientValidation.reason}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor={nameInputId}
              className="mb-1.5 block text-xs font-semibold text-text-secondary"
            >
              Tên tệp tùy chọn{" "}
              <span className="font-normal text-text-muted">(để trống sẽ lấy tên gốc)</span>
            </label>
            <input
              id={nameInputId}
              type="text"
              maxLength={180}
              value={fileName}
              onChange={(e) => setFileName(e.target.value)}
              disabled={isSubmitting}
              placeholder="Ví dụ: Đề cương ôn tập cuối kỳ.docx"
              className="h-10 w-full rounded-xl border border-border-default bg-bg-subtle/60 px-3.5 text-sm text-text-primary placeholder:text-text-muted transition-colors focus:border-blue-500 focus:bg-surface-card focus:outline-none focus:ring-2 focus:ring-blue-500/20 disabled:opacity-60"
            />
          </div>

          <div className="rounded-xl border border-blue-500/20 bg-blue-500/[0.06] px-3.5 py-2.5 text-xs leading-relaxed text-blue-800 dark:text-blue-200">
            <span className="font-semibold">Điều kiện:</span> Trên Google Docs, chọn{" "}
            <span className="font-semibold">
              Chia sẻ → Quyền truy cập chung → Bất kỳ ai có đường liên kết (Người xem)
            </span>
            .
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-rose-500/25 bg-rose-500/[0.08] px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300"
            >
              <AlertCircle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
              <span>{errorMessage}</span>
            </div>
          )}
        </div>

        <ModalFooter className="mt-0 px-5 pb-5">
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            className="inline-flex h-9 items-center justify-center rounded-full border border-border-default px-4 text-xs font-semibold text-text-secondary transition-colors hover:bg-bg-subtle hover:text-text-primary disabled:opacity-50 cursor-pointer"
          >
            Hủy
          </button>
          <button
            type="submit"
            disabled={isSubmitting || !trimmedUrl}
            className="inline-flex h-9 items-center gap-2 rounded-full bg-blue-600 px-5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-blue-700 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" />
                <span>Đang tải về…</span>
              </>
            ) : (
              <>
                <Globe aria-hidden="true" className="h-3.5 w-3.5" />
                <span>Nhập tài liệu</span>
              </>
            )}
          </button>
        </ModalFooter>
      </form>
    </ModalShell>
  );
}
