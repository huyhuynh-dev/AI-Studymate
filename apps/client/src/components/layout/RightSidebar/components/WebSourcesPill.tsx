"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ExternalLink,
  Globe,
  Loader2,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useCitationNavigation } from "@/contexts/CitationNavigationContext";
import { useOptionalWebSourcesContext } from "@/contexts/WebSourcesContext";
import {
  getWebSourceDomain,
  getWebSourceUrl,
} from "@/lib/web-source-url.helper";
import type { DocumentItem } from "@/types/document";
import { useClickOutside } from "../hooks/useClickOutside";

export function WebSourcesPill() {
  const webSources = useOptionalWebSourcesContext();
  const { navigateToCitation } = useCitationNavigation();
  const [isOpen, setIsOpen] = useState(false);
  const [deletingDoc, setDeletingDoc] = useState<DocumentItem | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const close = useCallback(() => setIsOpen(false), []);
  useClickOutside(containerRef, close, isOpen);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen]);

  if (!webSources || !webSources.conversationId) {
    return null;
  }

  const {
    webSourceDocuments,
    activeBatch,
    backgroundProgressSummary,
    openAddWebSourceModal,
    openBatchProgressView,
    dismissFinishedBatch,
    deleteDocument,
    toast,
  } = webSources;

  const hasAny = webSourceDocuments.length > 0 || Boolean(activeBatch);
  if (!hasAny) {
    return null;
  }

  const isWorkingBatch = backgroundProgressSummary.active > 0;

  return (
    <div ref={containerRef} className="relative mx-4 mb-1.5 flex items-center justify-between gap-2 select-none">
      <div className="flex min-w-0 items-center gap-1.5">
        <button
          type="button"
          onClick={() => setIsOpen((v) => !v)}
          aria-expanded={isOpen}
          aria-haspopup="dialog"
          className="inline-flex h-7 items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-50/80 dark:bg-emerald-500/10 hover:bg-emerald-100/80 dark:hover:bg-emerald-500/20 px-2.5 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300 transition-[background-color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 cursor-pointer"
        >
          {isWorkingBatch ? (
            <Loader2
              aria-hidden="true"
              className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none"
            />
          ) : (
            <Globe aria-hidden="true" className="h-3.5 w-3.5" />
          )}
          <span className="tabular-nums">
            Nguồn Web ({webSourceDocuments.length})
          </span>
          {isWorkingBatch ? (
            <span className="rounded-full bg-emerald-500/15 px-1.5 py-0.2 text-[10px] tabular-nums">
              Đang nạp {backgroundProgressSummary.done}/{backgroundProgressSummary.total}
            </span>
          ) : null}
          <ChevronDown
            aria-hidden="true"
            className={`h-3 w-3 transition-transform duration-150 motion-reduce:transition-none ${
              isOpen ? "rotate-180" : ""
            }`}
          />
        </button>

        <button
          type="button"
          onClick={() => openAddWebSourceModal("discover")}
          title="Thêm hoặc nhờ AI tìm thêm nguồn Web"
          aria-label="Thêm nguồn Web mới"
          className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-black/[0.08] dark:border-white/[0.1] bg-white/80 dark:bg-white/[0.05] text-[#5E5C6E] dark:text-[#9DA3AF] hover:border-indigo-400/50 hover:text-[#4F46E5] dark:hover:text-[#818CF8] transition-[background-color,border-color,color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer"
        >
          <Plus aria-hidden="true" className="h-3.5 w-3.5" />
        </button>
      </div>

      {isOpen ? (
        <div
          role="dialog"
          aria-label="Danh sách nguồn Web đã thêm"
          className="origin-bottom-left absolute bottom-full left-0 z-50 mb-2 w-80 max-w-[calc(100vw-32px)] rounded-[20px] border border-[#E5EEFF] dark:border-white/[0.12] bg-white/95 dark:bg-[#161922]/95 backdrop-blur-xl p-2 shadow-2xl animate-in fade-in-50 zoom-in-95 duration-150 motion-reduce:animate-none"
        >
          <div className="flex items-center justify-between gap-2 px-2 py-1.5 border-b border-[#E5EEFF] dark:border-white/[0.08]">
            <span className="text-xs font-bold text-[#0B1C30] dark:text-[#EFF0F6] tabular-nums">
              Nguồn Web trong phiên ({webSourceDocuments.length})
            </span>
            <button
              type="button"
              onClick={() => {
                setIsOpen(false);
                openAddWebSourceModal("direct");
              }}
              className="inline-flex items-center gap-1 rounded-full bg-[#EEF2FF] dark:bg-[#4F46E5]/20 px-2.5 py-0.5 text-[10.5px] font-semibold text-[#4F46E5] dark:text-[#818CF8] hover:bg-indigo-100 dark:hover:bg-[#4F46E5]/30 transition-[background-color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer"
            >
              <Plus aria-hidden="true" className="h-3 w-3" />
              <span>Thêm</span>
            </button>
          </div>

          {activeBatch ? (
            <div className="mt-1.5 flex items-center gap-1 rounded-xl border border-indigo-500/20 bg-indigo-500/[0.07] px-2.5 py-1.5 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300">
              <button
                type="button"
                onClick={() => {
                  setIsOpen(false);
                  openBatchProgressView();
                }}
                className="flex min-w-0 flex-1 items-center justify-between gap-2 text-left hover:text-indigo-900 dark:hover:text-indigo-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] rounded cursor-pointer"
              >
                <span className="flex items-center gap-1.5 tabular-nums">
                  {isWorkingBatch ? (
                    <Loader2 aria-hidden="true" className="h-3 w-3 animate-spin motion-reduce:animate-none" />
                  ) : null}
                  Tiến trình nạp ({backgroundProgressSummary.done}/
                  {backgroundProgressSummary.total}
                  {backgroundProgressSummary.failed > 0
                    ? ` · ${backgroundProgressSummary.failed} lỗi`
                    : ""}
                  )
                </span>
                <span className="underline underline-offset-2 shrink-0">Chi tiết</span>
              </button>

              {!isWorkingBatch ? (
                <button
                  type="button"
                  onClick={dismissFinishedBatch}
                  title="Ẩn thông báo tiến trình"
                  aria-label="Ẩn thông báo tiến trình nạp"
                  className="shrink-0 rounded-full p-0.5 text-indigo-600/80 hover:bg-indigo-500/15 hover:text-indigo-900 dark:text-indigo-300 dark:hover:text-white active:scale-[0.95] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer"
                >
                  <X aria-hidden="true" className="h-3 w-3" />
                </button>
              ) : null}
            </div>
          ) : null}

          {webSourceDocuments.length === 0 ? (
            <div className="px-2.5 py-4 text-center text-[11px] text-[#777587] dark:text-neutral-400">
              Chưa có nguồn Web nào được lưu hoàn tất.
            </div>
          ) : (
            <ul className="mt-1.5 max-h-56 space-y-1 overflow-y-auto pr-0.5 overscroll-contain">
              {webSourceDocuments.map((doc) => {
                const domain = getWebSourceDomain(doc);
                const rawUrl = getWebSourceUrl(doc);
                const isReady =
                  doc.ocr_status === "done" && doc.embed_status === "done";
                const isFailed =
                  doc.ocr_status === "failed" || doc.embed_status === "failed";

                return (
                  <li
                    key={doc.id}
                    className="group flex items-center gap-2 rounded-xl px-2 py-1.5 hover:bg-[#F8F9FF] dark:hover:bg-white/[0.05] transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setIsOpen(false);
                        navigateToCitation({
                          documentId: doc.id,
                          fileName: doc.file_name,
                          pageNo: 1,
                        });
                      }}
                      className="flex min-w-0 flex-1 items-center gap-2 text-left rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer"
                    >
                      <span className="shrink-0">
                        {isReady ? (
                          <CheckCircle2 aria-hidden="true" className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                        ) : isFailed ? (
                          <AlertCircle aria-hidden="true" className="h-3.5 w-3.5 text-rose-500" />
                        ) : (
                          <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none text-indigo-500" />
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span
                          title={doc.file_name}
                          className="block truncate text-xs font-medium text-[#0B1C30] dark:text-[#EFF0F6] group-hover:text-[#4F46E5] dark:group-hover:text-[#818CF8]"
                        >
                          {doc.file_name}
                        </span>
                        {domain ? (
                          <span className="block truncate text-[10px] text-[#777587] dark:text-neutral-400">
                            {domain}
                          </span>
                        ) : null}
                      </span>
                    </button>

                    <div className="flex shrink-0 items-center gap-0.5">
                      {rawUrl ? (
                        <a
                          href={rawUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Mở trang gốc"
                          aria-label={`Mở trang gốc ${doc.file_name}`}
                          className="rounded-lg p-1 text-[#777587] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] hover:text-[#4F46E5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] transition-colors"
                        >
                          <ExternalLink aria-hidden="true" className="h-3 w-3" />
                        </a>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => setDeletingDoc(doc)}
                        title="Xóa nguồn Web"
                        aria-label={`Xóa nguồn ${doc.file_name}`}
                        className="rounded-lg p-1 text-[#777587] hover:bg-rose-500/10 hover:text-rose-600 active:scale-[0.95] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 transition-[background-color,color,transform] duration-150 cursor-pointer"
                      >
                        <Trash2 aria-hidden="true" className="h-3 w-3" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : null}

      <ConfirmDialog
        isOpen={Boolean(deletingDoc)}
        title="Xóa nguồn Web"
        description={
          deletingDoc
            ? `Bạn có chắc muốn xóa "${deletingDoc.file_name}" khỏi phiên học này không?`
            : ""
        }
        confirmLabel="Xóa nguồn"
        cancelLabel="Hủy"
        tone="danger"
        onClose={() => setDeletingDoc(null)}
        onConfirm={() => {
          if (!deletingDoc) return;
          const target = deletingDoc;
          setDeletingDoc(null);
          void deleteDocument(target.id)
            .then(() => {
              toast.show("success", `Đã xóa "${target.file_name}".`);
            })
            .catch(() => {
              toast.show("error", `Không thể xóa "${target.file_name}".`);
            });
        }}
      />
    </div>
  );
}
