"use client";

import React from "react";
import {
  AlertCircle,
  ChevronRight,
  ExternalLink,
  Globe,
  Loader2,
  MoreVertical,
  RotateCcw,
} from "lucide-react";
import type { DocumentItem } from "@/types";
import {
  getWebSourceDomain,
  getWebSourceUrl,
  isWebHtmlPageDocument,
  isWebSourceDocument,
} from "@/lib/web-source-url.helper";
import { resolveDocumentEditorProfile } from "./editor/document-format-profiles";
import { getDisplayDocumentTitle } from "./shared/document-filename.helper";
import { getFileIconByFileName } from "./shared/DocumentFileIcon";
import { WebSourceFavicon } from "./shared/WebSourceFavicon";
import {
  isDocxDocument,
  isGoogleDocsImported,
} from "./word/word-document.helpers";

export interface KnowledgeSourceRowProps {
  doc: DocumentItem;
  isMenuOpen: boolean;
  isRetrying?: boolean;
  onOpenDocument: (doc: DocumentItem) => void;
  onRetryDocument?: (doc: DocumentItem) => void;
  onOpenMenu: (docId: string, triggerElement: HTMLButtonElement) => void;
}

function formatBytes(bytes: number, decimals = 1): string {
  if (!+bytes) return "0 B";
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(dm))} ${sizes[i]}`;
}

function formatCompactDate(dateString: string): string {
  try {
    const d = new Date(dateString);
    if (Number.isNaN(d.getTime())) return "Vừa thêm";
    return d.toLocaleDateString("vi-VN", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });
  } catch {
    return "Vừa thêm";
  }
}

function getFormatLabel(doc: DocumentItem): string {
  const mime = doc.mime_type.toLowerCase();
  const lowerName = doc.file_name.toLowerCase();
  if (mime === "application/pdf" || lowerName.endsWith(".pdf")) return "PDF";
  if (isDocxDocument(doc)) return "DOCX";
  if (mime === "application/vnd.oasis.opendocument.text" || lowerName.endsWith(".odt")) {
    return "ODT";
  }
  if (mime.includes("word") || lowerName.endsWith(".doc")) return "DOC";
  if (
    mime.includes("spreadsheet") ||
    mime.includes("excel") ||
    lowerName.endsWith(".xlsx")
  ) {
    return "XLSX";
  }
  if (lowerName.endsWith(".xls")) return "XLS";
  if (
    mime.includes("presentation") ||
    mime.includes("powerpoint") ||
    lowerName.endsWith(".pptx")
  ) {
    return "PPTX";
  }
  if (lowerName.endsWith(".ppt")) return "PPT";
  if (mime.startsWith("image/")) {
    const sub = mime.split("/")[1]?.toUpperCase();
    return sub === "JPEG" ? "JPG" : sub || "Ảnh";
  }

  const textProfile = resolveDocumentEditorProfile(doc);
  if (textProfile.mode !== "unsupported") {
    return textProfile.shortBadge;
  }

  const ext = doc.file_name.split(".").pop()?.toUpperCase();
  return ext && ext.length <= 5 ? ext : "Tệp";
}

function renderNonReadyStatusBadge(doc: DocumentItem) {
  const errorDetail = doc.processing_error || doc.sync_error;
  if (doc.ocr_status === "failed") {
    return (
      <span
        title={errorDetail || "Lỗi trong quá trình trích xuất văn bản"}
        className="inline-flex items-center gap-1 rounded-full bg-rose-500/10 px-2 py-0.5 text-[11px] font-semibold text-rose-700 dark:text-rose-400 cursor-help"
      >
        <AlertCircle aria-hidden="true" className="h-3 w-3" />
        <span>Lỗi trích xuất</span>
      </span>
    );
  }

  if (doc.ocr_status === "done" && doc.embed_status === "failed") {
    return (
      <span
        title={errorDetail || "Lỗi trong quá trình lập chỉ mục"}
        className="inline-flex items-center gap-1 rounded-full bg-orange-500/10 px-2 py-0.5 text-[11px] font-semibold text-orange-700 dark:text-orange-400 cursor-help"
      >
        <AlertCircle aria-hidden="true" className="h-3 w-3" />
        <span>Lỗi chỉ mục</span>
      </span>
    );
  }

  if (doc.ocr_status === "processing") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-indigo-500/10 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300">
        <Loader2 aria-hidden="true" className="h-3 w-3 animate-spin motion-reduce:animate-none" />
        <span>Đang đọc…</span>
      </span>
    );
  }

  if (
    doc.ocr_status === "done" &&
    (doc.embed_status === "pending" || doc.embed_status === "processing")
  ) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-purple-500/10 px-2 py-0.5 text-[11px] font-semibold text-purple-700 dark:text-purple-300">
        <Loader2 aria-hidden="true" className="h-3 w-3 animate-spin motion-reduce:animate-none" />
        <span>Lập chỉ mục…</span>
      </span>
    );
  }

  if (doc.ocr_status === "done" && doc.embed_status === "done") {
    return null;
  }

  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
      <Loader2 aria-hidden="true" className="h-3 w-3 animate-spin motion-reduce:animate-none" />
      <span>Đang chờ…</span>
    </span>
  );
}

export default function KnowledgeSourceRow({
  doc,
  isMenuOpen,
  isRetrying = false,
  onOpenDocument,
  onRetryDocument,
  onOpenMenu,
}: KnowledgeSourceRowProps) {
  const isWebLink = isWebHtmlPageDocument(doc);
  const isRealWebFile = !isWebLink && isWebSourceDocument(doc);
  const isGoogleDoc = isGoogleDocsImported(doc);
  const webUrl = getWebSourceUrl(doc);
  const webDomain = getWebSourceDomain(doc);

  const displayTitle = getDisplayDocumentTitle(doc.file_name);
  const formatLabel = getFormatLabel(doc);
  const formattedDate = formatCompactDate(doc.uploaded_at || doc.created_at);
  const statusBadge = renderNonReadyStatusBadge(doc);
  const canRetry =
    Boolean(onRetryDocument) &&
    (doc.ocr_status === "failed" || doc.embed_status === "failed");

  const rowBody = (
    <>
      {isWebLink ? (
        <WebSourceFavicon
          doc={doc}
          className="transition-transform duration-200 ease-[var(--ease-apple)] group-hover:scale-[1.06] motion-reduce:transition-none"
        />
      ) : (
        <div className="flex h-9 w-9 shrink-0 items-center justify-center transition-transform duration-200 ease-[var(--ease-apple)] group-hover:scale-[1.06] motion-reduce:transition-none">
          {getFileIconByFileName(doc.file_name, "w-7.5")}
        </div>
      )}

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5 min-w-0">
          <span
            title={doc.file_name}
            className="truncate text-[14px] font-medium tracking-[-0.01em] leading-snug text-[#0B1C30] dark:text-[#EFF0F6] group-hover:text-[#4F46E5] dark:group-hover:text-[#A5B4FC] transition-colors duration-150"
          >
            {displayTitle}
          </span>

          {isGoogleDoc && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-blue-500/10 px-2 py-0.5 text-[10px] font-semibold text-blue-600 dark:text-blue-400">
              <Globe aria-hidden="true" className="h-2.5 w-2.5" />
              <span>Google Docs</span>
            </span>
          )}

          {isRealWebFile && webDomain && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
              <Globe aria-hidden="true" className="h-2.5 w-2.5" />
              <span>{webDomain}</span>
            </span>
          )}
        </div>

        {/* Metadata đơn giản, thích ứng theo tính chất nguồn */}
        <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 tabular-nums text-xs text-[#5E5C6E] dark:text-[#9DA3AF]">
          {isWebLink ? (
            <>
              <span className="truncate max-w-[240px]">
                {webDomain || "Liên kết web"}
              </span>
              <span aria-hidden="true" className="text-neutral-300 dark:text-neutral-600">
                ·
              </span>
              <span>{formattedDate}</span>
            </>
          ) : (
            <>
              <span className="font-medium text-neutral-600 dark:text-neutral-300">
                {formatLabel}
              </span>
              <span aria-hidden="true" className="text-neutral-300 dark:text-neutral-600">
                ·
              </span>
              <span>{formatBytes(doc.file_size)}</span>
              {typeof doc.page_count === "number" && doc.page_count > 1 && (
                <>
                  <span aria-hidden="true" className="text-neutral-300 dark:text-neutral-600">
                    ·
                  </span>
                  <span>{doc.page_count} trang</span>
                </>
              )}
              <span aria-hidden="true" className="text-neutral-300 dark:text-neutral-600">
                ·
              </span>
              <span>{formattedDate}</span>
            </>
          )}
        </div>
      </div>

      {/* Apple spatial affordance khi hover / focus */}
      <span
        aria-hidden="true"
        className="hidden sm:inline-flex shrink-0 items-center text-neutral-300 dark:text-neutral-600 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-[opacity,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none"
      >
        {isWebLink && webUrl ? (
          <ExternalLink className="h-3.5 w-3.5 text-sky-500/80 dark:text-sky-400/80" />
        ) : (
          <ChevronRight className="h-4 w-4 group-hover:translate-x-0.5 transition-transform duration-150" />
        )}
      </span>
    </>
  );

  return (
    <div className="cv-auto group flex items-center justify-between gap-2.5 px-4 py-3 sm:px-4.5 hover:bg-neutral-50/90 dark:hover:bg-white/[0.035] transition-colors duration-150 motion-reduce:transition-none">
      {isWebLink && webUrl ? (
        <a
          href={webUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Mở liên kết ${displayTitle} trên trình duyệt`}
          className="flex min-w-0 flex-1 items-center gap-3.5 text-left rounded-xl py-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5]/40 active:scale-[0.992] transition-transform duration-150 ease-[var(--ease-out)] motion-reduce:transition-none"
        >
          {rowBody}
        </a>
      ) : (
        <button
          type="button"
          onClick={() => onOpenDocument(doc)}
          aria-label={`Mở tài liệu ${displayTitle}`}
          className="flex min-w-0 flex-1 items-center gap-3.5 text-left rounded-xl py-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5]/40 active:scale-[0.992] transition-transform duration-150 ease-[var(--ease-out)] motion-reduce:transition-none cursor-pointer"
        >
          {rowBody}
        </button>
      )}

      <div className="flex shrink-0 items-center gap-2">
        {statusBadge}

        {canRetry && onRetryDocument && (
          <button
            type="button"
            disabled={isRetrying}
            title={
              doc.processing_error ||
              doc.sync_error ||
              "Thử lại quá trình trích xuất và lập chỉ mục"
            }
            onClick={(e) => {
              e.stopPropagation();
              onRetryDocument(doc);
            }}
            aria-label={`Thử lại xử lý ${displayTitle}`}
            className="inline-flex h-7 items-center gap-1 rounded-full border border-rose-500/25 bg-rose-500/[0.06] px-2.5 text-[11px] font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-500/12 disabled:opacity-50 active:scale-[0.97] transition-[background-color,transform] duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 cursor-pointer"
          >
            {isRetrying ? (
              <Loader2 aria-hidden="true" className="h-3 w-3 animate-spin motion-reduce:animate-none" />
            ) : (
              <RotateCcw aria-hidden="true" className="h-3 w-3" />
            )}
            <span>Thử lại</span>
          </button>
        )}

        <button
          type="button"
          data-menu-trigger="true"
          aria-haspopup="menu"
          aria-expanded={isMenuOpen}
          aria-label={`Tùy chọn cho ${displayTitle}`}
          onClick={(e) => {
            e.stopPropagation();
            onOpenMenu(doc.id, e.currentTarget);
          }}
          className={`flex h-8 w-8 items-center justify-center rounded-full transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none active:scale-90 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5]/40 ${
            isMenuOpen
              ? "bg-[#4F46E5]/10 text-[#4F46E5] dark:bg-indigo-500/20 dark:text-indigo-300"
              : "text-neutral-400 hover:bg-black/[0.05] dark:hover:bg-white/[0.08] hover:text-[#0B1C30] dark:hover:text-white"
          }`}
        >
          <MoreVertical aria-hidden="true" className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
