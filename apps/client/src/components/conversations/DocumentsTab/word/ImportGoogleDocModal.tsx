"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, Globe, Link2, Loader2 } from "lucide-react";
import { ModalFooter, ModalHeader, ModalShell } from "@/components/ui";
import { useIsFinePointer } from "@/hooks/useIsFinePointer";
import { extractDocumentApiError } from "@/services/documents.api";
import type { DocumentItem } from "@/types";
import { validateGoogleDocsUrlClient } from "./word-document.helpers";

export interface ImportGoogleDocModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImport: (url: string, fileName?: string) => Promise<DocumentItem>;
  onImported?: (doc: DocumentItem) => void;
}

function formatGoogleDocErrorMessage(rawMessage: string): string {
  const lower = rawMessage.toLowerCase();
  if (
    lower.includes("403") ||
    lower.includes("401") ||
    lower.includes("quyền") ||
    lower.includes("private") ||
    lower.includes("permission") ||
    lower.includes("access") ||
    lower.includes("không thể tải")
  ) {
    return "Không thể truy cập tài liệu. Vui lòng mở quyền 'Bất kỳ ai có đường liên kết' trên Google Docs rồi thử lại.";
  }
  return rawMessage;
}

export default function ImportGoogleDocModal({
  isOpen,
  onClose,
  onImport,
  onImported,
}: ImportGoogleDocModalProps) {
  const titleId = useId();
  const urlInputId = useId();
  const [url, setUrl] = useState("");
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
      const created = await onImport(trimmedUrl);
      setUrl("");
      onClose();
      onImported?.(created);
    } catch (err: unknown) {
      const { message } = extractDocumentApiError(
        err,
        "Không thể truy cập tài liệu. Vui lòng mở quyền 'Bất kỳ ai có đường liên kết' trên Google Docs rồi thử lại.",
      );
      setErrorMessage(formatGoogleDocErrorMessage(message));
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
        title="Thêm từ Google Docs"
        onClose={onClose}
        closeDisabled={isSubmitting}
        className="px-5 pt-5"
      />

      <form onSubmit={handleSubmit}>
        <div className="space-y-3 px-5 py-4">
          <div>
            <label
              htmlFor={urlInputId}
              className="mb-1.5 block text-xs font-semibold text-text-secondary"
            >
              Liên kết Google Docs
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
                autoComplete="off"
                placeholder="https://docs.google.com/document/d/…"
                className="h-11 w-full rounded-xl border border-border-default bg-bg-subtle/60 pl-10 pr-9 text-sm text-text-primary placeholder:text-text-muted transition-colors focus:border-blue-500 focus:bg-surface-card focus:outline-none focus:ring-2 focus:ring-blue-500/20 disabled:opacity-60"
              />
              {isUrlReady && (
                <CheckCircle2
                  aria-hidden="true"
                  className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-emerald-500"
                />
              )}
            </div>

            {isUrlReady && !errorMessage && (
              <p className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                <span>Liên kết hợp lệ — sẵn sàng thêm vào nguồn tri thức</span>
              </p>
            )}

            {trimmedUrl && clientValidation && !clientValidation.valid && (
              <p className="mt-1.5 text-xs text-amber-600 dark:text-amber-400">
                {clientValidation.reason}
              </p>
            )}
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-rose-500/25 bg-rose-500/[0.08] px-3.5 py-2.5 text-xs leading-relaxed text-rose-700 dark:text-rose-300"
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
            disabled={isSubmitting || !isUrlReady}
            className="inline-flex h-9 items-center gap-2 rounded-full bg-blue-600 px-5 text-xs font-semibold text-white shadow-xs transition-[background-color,transform] duration-150 hover:bg-blue-700 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
          >
            {isSubmitting ? (
              <>
                <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" />
                <span>Đang thêm…</span>
              </>
            ) : (
              <span>Thêm nguồn</span>
            )}
          </button>
        </ModalFooter>
      </form>
    </ModalShell>
  );
}
