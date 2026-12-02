"use client";

import React, { useRef, useState, useMemo, useEffect, DragEvent, ChangeEvent } from "react";
import dynamic from "next/dynamic";
import {
  Plus,
  FileText,
  Image as ImageIcon,
  Download,
  Trash2,
  Loader2,
  CheckCircle2,
  AlertCircle,
  X,
  UploadCloud,
  Eye,
  Layers,
  Globe,
} from "lucide-react";
import { DocumentItem, UploadProgressItem } from "@/types";
import ConversationTabHeader from "@/components/conversations/ConversationTabHeader";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useFocusMode } from "@/components/layout";
import { useCitationNavigation } from "@/contexts/CitationNavigationContext";
import { useWorkspaceContextStore } from "@/contexts/WorkspaceContextProvider";
import type { DocumentViewerKind } from "@/contexts/workspace-context.types";
import DocumentImageViewer from "./DocumentImageViewer";
import DocumentPdfViewer from "./DocumentPdfViewer";
import DocumentTextEditor from "./editor/DocumentTextEditor";
import ImportGoogleDocModal from "./word/ImportGoogleDocModal";
import {
  isDocxDocument,
  isGoogleDocsImported,
  isLegacyWordOrOdtDocument,
} from "./word/word-document.helpers";
import type { EditorCitationTarget } from "./editor/text-anchor-resolver";
import {
  EDITABLE_TEXT_EXTENSIONS_ACCEPT,
  isEditableTextDocument,
  resolveDocumentEditorProfile,
} from "./editor/document-format-profiles";

const DocumentWordEditor = dynamic(() => import("./word/DocumentWordEditor"), {
  ssr: false,
  loading: () => (
    <div className="flex h-[560px] w-full flex-col items-center justify-center gap-3 rounded-[24px] border border-black/[0.06] dark:border-white/[0.08] bg-white dark:bg-[#141720] text-neutral-500 dark:text-neutral-400">
      <Loader2 className="h-7 w-7 animate-spin text-blue-600 dark:text-blue-400" />
      <p className="text-xs font-medium">Đang nạp trình soạn thảo Word SuperDoc…</p>
    </div>
  ),
});

const DocumentLegacyDocPreview = dynamic(
  () => import("./word/DocumentLegacyDocPreview"),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-[520px] w-full flex-col items-center justify-center gap-3 rounded-[24px] border border-black/[0.06] dark:border-white/[0.08] bg-white dark:bg-[#141720] text-neutral-500 dark:text-neutral-400">
        <Loader2 className="h-7 w-7 animate-spin text-blue-600 dark:text-blue-400" />
        <p className="text-xs font-medium">Đang tải bản xem trước tài liệu…</p>
      </div>
    ),
  },
);

export interface DocumentsTabProps {
  documents?: DocumentItem[];
  isLoading?: boolean;
  isUploading?: boolean;
  uploadQueue?: UploadProgressItem[];
  errorMessage?: string | null;
  onClearError?: () => void;
  onUpload?: (files: File[]) => void;
  onImportGoogleDoc?: (url: string, fileName?: string) => Promise<DocumentItem>;
  onDelete?: (documentId: string) => void;
  onDownload?: (documentId: string, fileName: string) => void;
  onDocumentUpdated?: (doc: DocumentItem) => void;
  onCreateTargetedQuiz?: (opts: {
    chunkIds: string[];
    sectionTitle: string;
  }) => void;
  restoreDocument?: { docId: string; page?: number } | null;
  onRestoreDocumentConsumed?: () => void;
  onActiveDocumentChange?: (doc: { docId: string; page?: number } | null) => void;
  className?: string;
  maxSizeMB?: number;
}

const ACCEPTED_FILE_EXTENSIONS =
  `.pdf,.doc,.docx,.odt,.xls,.xlsx,.ppt,.pptx,.png,.jpg,.jpeg,.webp,${EDITABLE_TEXT_EXTENSIONS_ACCEPT}`;

function getDocumentFormatBadge(doc: DocumentItem): string {
  const mime = doc.mime_type.toLowerCase();
  if (mime === "application/pdf") return "PDF";
  if (isDocxDocument(doc)) return "DOCX";
  if (mime === "application/vnd.oasis.opendocument.text" || doc.file_name.toLowerCase().endsWith(".odt")) return "ODT";
  if (mime.includes("word") || doc.file_name.toLowerCase().endsWith(".doc")) return "DOC";
  if (mime.includes("spreadsheet") || mime.includes("excel") || doc.file_name.toLowerCase().endsWith(".xlsx")) return "XLSX";
  if (doc.file_name.toLowerCase().endsWith(".xls")) return "XLS";
  if (mime.includes("presentation") || mime.includes("powerpoint") || doc.file_name.toLowerCase().endsWith(".pptx")) return "PPTX";
  if (doc.file_name.toLowerCase().endsWith(".ppt")) return "PPT";

  const textProfile = resolveDocumentEditorProfile(doc);
  if (textProfile.mode !== "unsupported") {
    return textProfile.shortBadge;
  }

  const ext = doc.file_name.split(".").pop()?.toUpperCase();
  return ext && ext.length <= 5 ? ext : "DOC";
}

function formatBytes(bytes: number, decimals = 1): string {
  if (!+bytes) return "0 B";
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(dm))} ${sizes[i]}`;
}

function formatDate(dateString: string): string {
  try {
    const d = new Date(dateString);
    return d.toLocaleString("vi-VN", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return dateString;
  }
}

export default function DocumentsTab({
  documents = [],
  isLoading = false,
  uploadQueue = [],
  errorMessage = null,
  onClearError,
  onUpload,
  onImportGoogleDoc,
  onDelete,
  onDownload,
  onDocumentUpdated,
  onCreateTargetedQuiz,
  restoreDocument = null,
  onRestoreDocumentConsumed,
  onActiveDocumentChange,
  className = "",
  maxSizeMB = 50,
}: DocumentsTabProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [showImportGoogleModal, setShowImportGoogleModal] = useState(false);
  const [viewingDocId, setViewingDocId] = useState<string | null>(null);
  const [restoredPdfPage, setRestoredPdfPage] = useState<{
    docId: string;
    page: number;
  } | null>(null);
  const [pendingCitationTarget, setPendingCitationTarget] =
    useState<EditorCitationTarget | null>(null);
  const [filterType, setFilterType] = useState<"all" | "pdf" | "image">("all");
  const [searchQuery, setSearchQuery] = useState("");
  const { setIsViewingDocument, setFocusMode } = useFocusMode();
  const { activeTarget, consumeActiveTarget } = useCitationNavigation();
  const workspaceStore = useWorkspaceContextStore();

  // Tự động mở tài liệu tương ứng khi người dùng click vào trích dẫn từ Chatbox (bỏ qua nếu mở ở cột phải)
  useEffect(() => {
    const targetDocId = activeTarget?.documentId;
    if (!targetDocId || activeTarget?.mode === "side-panel") return;

    let cancelled = false;
    void Promise.resolve().then(() => {
      if (cancelled) return;
      setViewingDocId(targetDocId);

      const matchedDoc = documents.find((d) => d.id === targetDocId);
      onActiveDocumentChange?.(
        matchedDoc?.mime_type === "application/pdf"
          ? { docId: targetDocId, page: activeTarget.pageNo || 1 }
          : { docId: targetDocId },
      );
      if (
        matchedDoc &&
        (isEditableTextDocument(matchedDoc) || isDocxDocument(matchedDoc))
      ) {
        setPendingCitationTarget({
          documentId: activeTarget.documentId,
          fileName: activeTarget.fileName ?? matchedDoc.file_name,
          citationId: activeTarget.citationId,
          chunkId: activeTarget.chunkId,
          chunkIndex: activeTarget.chunkIndex,
          pageNo: activeTarget.pageNo,
          rawContent: activeTarget.rawContent,
          headings: activeTarget.headings,
          textAnchor: activeTarget.textAnchor,
          nonce: activeTarget.nonce,
        });
        consumeActiveTarget();
      } else if (matchedDoc && matchedDoc.mime_type !== "application/pdf") {
        setPendingCitationTarget(null);
        consumeActiveTarget();
      }
    });

    return () => {
      cancelled = true;
    };
  }, [activeTarget, documents, consumeActiveTarget, onActiveDocumentChange]);

  // Khôi phục tài liệu & trang đã lưu sau khi danh sách tài liệu tải xong (không kích hoạt banner trích dẫn)
  useEffect(() => {
    if (!restoreDocument || isLoading) return;

    if (activeTarget?.documentId && activeTarget.mode !== "side-panel") {
      onRestoreDocumentConsumed?.();
      return;
    }

    const matchedDoc = documents.find((d) => d.id === restoreDocument.docId);
    const canViewInline = Boolean(
      matchedDoc &&
        (matchedDoc.mime_type === "application/pdf" ||
          matchedDoc.mime_type.startsWith("image/") ||
          isEditableTextDocument(matchedDoc) ||
          isDocxDocument(matchedDoc) ||
          isLegacyWordOrOdtDocument(matchedDoc)),
    );

    if (matchedDoc && canViewInline) {
      setPendingCitationTarget(null);
      setViewingDocId(matchedDoc.id);
      if (
        matchedDoc.mime_type === "application/pdf" &&
        typeof restoreDocument.page === "number" &&
        restoreDocument.page > 1
      ) {
        setRestoredPdfPage({
          docId: matchedDoc.id,
          page: restoreDocument.page,
        });
      } else {
        setRestoredPdfPage(null);
      }
    } else {
      // Tài liệu đã bị xóa -> bỏ qua im lặng và xóa khỏi state đã lưu
      onActiveDocumentChange?.(null);
    }

    onRestoreDocumentConsumed?.();
  }, [
    restoreDocument,
    isLoading,
    documents,
    activeTarget,
    onRestoreDocumentConsumed,
    onActiveDocumentChange,
  ]);

  const viewingDoc = useMemo(
    () => documents.find((d) => d.id === viewingDocId),
    [documents, viewingDocId]
  );

  // Đồng bộ trạng thái xem tài liệu với FocusModeContext để loại bỏ padding thừa (Box-in-box)
  useEffect(() => {
    const canViewInline = Boolean(
      viewingDocId &&
        viewingDoc &&
        (viewingDoc.mime_type === "application/pdf" ||
          viewingDoc.mime_type.startsWith("image/") ||
          isEditableTextDocument(viewingDoc) ||
          isDocxDocument(viewingDoc) ||
          isLegacyWordOrOdtDocument(viewingDoc))
    );
    setIsViewingDocument(canViewInline);
    return () => {
      setIsViewingDocument(false);
    };
  }, [viewingDocId, viewingDoc, setIsViewingDocument]);

  const pdfCount = useMemo(
    () => documents.filter((doc) => !doc.mime_type.startsWith("image/")).length,
    [documents]
  );

  const imageCount = useMemo(
    () => documents.filter((doc) => doc.mime_type.startsWith("image/")).length,
    [documents]
  );

  const filteredDocuments = useMemo(() => {
    let result = documents;
    if (filterType === "pdf") {
      result = result.filter((doc) => !doc.mime_type.startsWith("image/"));
    }
    if (filterType === "image") {
      result = result.filter((doc) => doc.mime_type.startsWith("image/"));
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      result = result.filter((doc) => doc.file_name.toLowerCase().includes(q));
    }
    return result;
  }, [documents, filterType, searchQuery]);

  // Đồng bộ trạng thái Tab Tài liệu vào Context Engine Store
  useEffect(() => {
    if (!workspaceStore) return;

    let viewingDocument: {
      documentId: string;
      fileName: string;
      viewerKind: DocumentViewerKind;
      totalPages?: number;
    } | null = null;

    if (viewingDocId && viewingDoc) {
      let viewerKind: DocumentViewerKind = "pdf";
      if (viewingDoc.mime_type.startsWith("image/")) {
        viewerKind = "image";
      } else if (isDocxDocument(viewingDoc)) {
        viewerKind = "word";
      } else if (isLegacyWordOrOdtDocument(viewingDoc)) {
        viewerKind = "legacy_doc";
      } else if (isEditableTextDocument(viewingDoc)) {
        viewerKind = "text";
      }

      viewingDocument = {
        documentId: viewingDoc.id,
        fileName: viewingDoc.file_name,
        viewerKind,
        totalPages:
          typeof viewingDoc.page_count === "number" && viewingDoc.page_count > 0
            ? viewingDoc.page_count
            : undefined,
      };
    }

    workspaceStore.setTabSlice("documents", {
      viewMode: viewingDocument ? "viewer" : "list",
      filterType,
      totalCount: documents.length,
      visibleCount: filteredDocuments.length,
      viewingDocument,
    });
  }, [
    workspaceStore,
    viewingDocId,
    viewingDoc,
    filterType,
    documents.length,
    filteredDocuments.length,
  ]);

  useEffect(() => {
    return () => {
      workspaceStore?.clearTabSlice("documents");
    };
  }, [workspaceStore]);

  const handleCardClick = (doc: DocumentItem) => {
    if (
      doc.mime_type === "application/pdf" ||
      doc.mime_type.startsWith("image/") ||
      isEditableTextDocument(doc) ||
      isDocxDocument(doc) ||
      isLegacyWordOrOdtDocument(doc)
    ) {
      setPendingCitationTarget(null);
      setRestoredPdfPage(null);
      setViewingDocId(doc.id);
      onActiveDocumentChange?.(
        doc.mime_type === "application/pdf"
          ? { docId: doc.id, page: 1 }
          : { docId: doc.id },
      );
    } else {
      onDownload?.(doc.id, doc.file_name);
    }
  };

  const handleCloseViewer = () => {
    setFocusMode(false);
    setPendingCitationTarget(null);
    setRestoredPdfPage(null);
    setViewingDocId(null);
    onActiveDocumentChange?.(null);
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const filesArray = Array.from(e.target.files);
      onUpload?.(filesArray);
      e.target.value = "";
    }
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isDragging) setIsDragging(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const filesArray = Array.from(e.dataTransfer.files);
      onUpload?.(filesArray);
    }
  };

  const handleTriggerUpload = () => {
    fileInputRef.current?.click();
  };

  const confirmDelete = (documentId: string) => {
    setDeletingId(documentId);
  };

  const executeDelete = () => {
    if (deletingId) {
      onDelete?.(deletingId);
      setDeletingId(null);
    }
  };

  const renderStatusBadge = (doc: DocumentItem) => {
    if (doc.ocr_status === "failed") {
      return (
        <span
          title={doc.processing_error || "Lỗi trong quá trình trích xuất văn bản"}
          className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/10 px-2.5 py-1 text-xs font-semibold text-rose-700 dark:text-rose-400 ring-1 ring-rose-500/20 ring-inset cursor-help"
        >
          <AlertCircle className="h-3.5 w-3.5 text-rose-600 dark:text-rose-400" />
          Lỗi trích xuất
        </span>
      );
    }

    if (doc.ocr_status === "done" && doc.embed_status === "failed") {
      return (
        <span
          title={doc.processing_error || "Lỗi trong quá trình tạo chỉ mục ngữ nghĩa (Embedding)"}
          className="inline-flex items-center gap-1.5 rounded-full bg-orange-500/10 px-2.5 py-1 text-xs font-semibold text-orange-700 dark:text-orange-400 ring-1 ring-orange-500/20 ring-inset cursor-help"
        >
          <AlertCircle className="h-3.5 w-3.5 text-orange-600 dark:text-orange-400" />
          Lỗi chỉ mục
        </span>
      );
    }

    if (doc.ocr_status === "processing") {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-500/10 px-2.5 py-1 text-xs font-semibold text-indigo-700 dark:text-indigo-400 ring-1 ring-indigo-500/20 ring-inset">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-600 dark:text-indigo-400" />
          Đang trích xuất...
        </span>
      );
    }

    if (
      doc.ocr_status === "done" &&
      (doc.embed_status === "pending" || doc.embed_status === "processing")
    ) {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-purple-500/10 px-2.5 py-1 text-xs font-semibold text-purple-700 dark:text-purple-400 ring-1 ring-purple-500/20 ring-inset">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-purple-600 dark:text-purple-400" />
          Đang lập chỉ mục...
        </span>
      );
    }

    if (doc.ocr_status === "done" && doc.embed_status === "done") {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400 ring-1 ring-emerald-500/20 ring-inset">
          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
          Sẵn sàng
        </span>
      );
    }

    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/10 px-2.5 py-1 text-xs font-semibold text-amber-700 dark:text-amber-400 ring-1 ring-amber-500/20 ring-inset">
        <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-600 dark:text-amber-400" />
        Đang chờ
      </span>
    );
  };

  // 0. Trường hợp người dùng đang xem / chỉnh sửa chi tiết tài liệu (Ảnh, PDF, Markdown / Text / Markup)
  if (viewingDocId && viewingDoc) {
    if (viewingDoc.mime_type.startsWith("image/")) {
      return (
        <DocumentImageViewer
          documents={documents}
          initialDocumentId={viewingDocId}
          onClose={handleCloseViewer}
          onDownload={onDownload}
          onActiveImageChange={(docId) => onActiveDocumentChange?.({ docId })}
          className={className}
        />
      );
    }

    if (viewingDoc.mime_type === "application/pdf") {
      return (
        <DocumentPdfViewer
          document={viewingDoc}
          initialPage={
            restoredPdfPage?.docId === viewingDoc.id
              ? restoredPdfPage.page
              : undefined
          }
          onPageChange={(page) =>
            onActiveDocumentChange?.({ docId: viewingDoc.id, page })
          }
          onClose={handleCloseViewer}
          onDocumentUpdated={onDocumentUpdated}
          onCreateTargetedQuiz={onCreateTargetedQuiz}
          className="w-full"
        />
      );
    }

    if (isDocxDocument(viewingDoc)) {
      return (
        <DocumentWordEditor
          key={viewingDoc.id}
          document={viewingDoc}
          onClose={() => {
            setPendingCitationTarget(null);
            handleCloseViewer();
          }}
          onDownload={onDownload}
          onDocumentUpdated={onDocumentUpdated}
          onCreateTargetedQuiz={onCreateTargetedQuiz}
          citationTarget={pendingCitationTarget}
          onCitationDismiss={() => setPendingCitationTarget(null)}
          className="w-full"
        />
      );
    }

    if (isLegacyWordOrOdtDocument(viewingDoc)) {
      return (
        <DocumentLegacyDocPreview
          key={viewingDoc.id}
          document={viewingDoc}
          onClose={() => {
            setPendingCitationTarget(null);
            handleCloseViewer();
          }}
          onDownload={onDownload}
          className={className}
        />
      );
    }

    if (isEditableTextDocument(viewingDoc)) {
      return (
        <DocumentTextEditor
          key={viewingDoc.id}
          document={viewingDoc}
          onClose={() => {
            setPendingCitationTarget(null);
            handleCloseViewer();
          }}
          onDownload={onDownload}
          onDocumentUpdated={onDocumentUpdated}
          citationTarget={pendingCitationTarget}
          onCitationDismiss={() => setPendingCitationTarget(null)}
          className={className}
        />
      );
    }
  }

  // 1. Trường hợp chưa có tài liệu nào và không có file đang upload: Empty State tối giản chuẩn Apple HIG
  const hasContent = documents.length > 0 || uploadQueue.length > 0;

  if (!hasContent && !isLoading) {
    return (
      <div
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`relative flex w-full flex-1 flex-col items-center justify-center rounded-3xl transition-all duration-200 select-none ${
          isDragging
            ? "border-2 border-dashed border-indigo-500/60 bg-indigo-500/[0.04] dark:bg-indigo-500/[0.08]"
            : "border border-transparent"
        } px-6 py-16 text-center ${className}`}
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept={ACCEPTED_FILE_EXTENSIONS}
          className="hidden"
          onChange={handleFileChange}
        />

        {errorMessage && (
          <div className="mb-6 flex w-full max-w-md items-center justify-between rounded-2xl border border-rose-500/20 bg-rose-500/[0.08] px-4 py-3 text-xs text-rose-700 dark:text-rose-400">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
              <span>{errorMessage}</span>
            </div>
            <button
              onClick={onClearError}
              type="button"
              className="text-rose-500 hover:text-rose-700 dark:hover:text-rose-300 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Biểu tượng Apple Tonal Squircle */}
        <div className="flex h-16 w-16 items-center justify-center rounded-[20px] border border-black/[0.06] dark:border-white/[0.08] bg-neutral-100/70 dark:bg-white/[0.04] text-neutral-700 dark:text-neutral-200 shadow-[0_2px_10px_-2px_rgba(0,0,0,0.04)]">
          <FileText className="h-7 w-7 stroke-[1.75]" />
        </div>

        <h2 className="mt-5 text-[19px] sm:text-[21px] font-semibold tracking-[-0.02em] text-neutral-900 dark:text-neutral-100">
          Chưa có tài liệu
        </h2>

        <p className="mt-2 max-w-[400px] text-center text-[14px] leading-relaxed text-neutral-500 dark:text-neutral-400">
          Tải lên tài liệu (PDF, Word, ODT, Excel, PowerPoint, Markdown, HTML, TXT, LOG, JSON, XML, YAML, CSV, TOML), nhập Google Docs hoặc hình ảnh bài giảng để bắt đầu học tập cùng AI.
        </p>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={handleTriggerUpload}
            className="inline-flex h-10 items-center gap-2 rounded-full bg-[#4F46E5] hover:bg-[#4338CA] px-5 text-[13px] font-semibold text-white shadow-xs shadow-indigo-500/20 transition-[background-color,transform] duration-150 motion-reduce:transition-none active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] focus-visible:ring-offset-2 cursor-pointer"
          >
            <Plus aria-hidden="true" className="h-4 w-4 stroke-[2.25]" />
            <span>Tải lên tài liệu</span>
          </button>

          {onImportGoogleDoc && (
            <button
              type="button"
              onClick={() => setShowImportGoogleModal(true)}
              className="inline-flex h-10 items-center gap-2 rounded-full border border-blue-500/25 bg-blue-500/10 hover:bg-blue-500/15 px-4 text-[13px] font-semibold text-blue-700 dark:text-blue-300 transition-[background-color,transform] duration-150 motion-reduce:transition-none active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 cursor-pointer"
            >
              <Globe aria-hidden="true" className="h-4 w-4" />
              <span>Google Docs</span>
            </button>
          )}
        </div>

        <p className="mt-3.5 text-[12px] text-neutral-400 dark:text-neutral-500">
          Kéo thả tệp vào đây · PDF, DOCX, DOC, ODT, XLSX, PPTX, CSV, MD, TXT, PNG, JPG (tối đa {maxSizeMB}MB)
        </p>

        {onImportGoogleDoc && (
          <ImportGoogleDocModal
            isOpen={showImportGoogleModal}
            onClose={() => setShowImportGoogleModal(false)}
            onImport={onImportGoogleDoc}
          />
        )}
      </div>
    );
  }

  // 2. Trường hợp đã có tài liệu hoặc đang tải lên: Danh sách tài liệu chuẩn Apple HIG
  return (
    <div
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`flex w-full flex-col gap-6 ${className}`}
    >
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept={ACCEPTED_FILE_EXTENSIONS}
        className="hidden"
        onChange={handleFileChange}
      />

      {/* Thông báo lỗi nếu có */}
      {errorMessage && (
        <div className="flex items-center justify-between rounded-[18px] border border-rose-500/20 bg-rose-500/[0.08] p-4 text-sm text-rose-700 dark:text-rose-400 shadow-2xs">
          <div className="flex items-center gap-3">
            <AlertCircle className="h-5 w-5 shrink-0 text-rose-600 dark:text-rose-400" />
            <span className="font-medium">{errorMessage}</span>
          </div>
          <button
            onClick={onClearError}
            type="button"
            className="rounded-full p-1 text-rose-500 hover:bg-rose-500/10 hover:text-rose-700 dark:hover:text-rose-300 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Thanh Header của Tab — ConversationTabHeader dùng chung */}
      <ConversationTabHeader
        title="Tài liệu đã tải lên"
        count={filteredDocuments.length}
        description={
          filterType !== "all"
            ? `Hiển thị ${filteredDocuments.length} của ${documents.length} tài liệu`
            : undefined
        }
        search={{
          value: searchQuery,
          onChange: setSearchQuery,
          placeholder: "Tìm theo tên tài liệu…",
        }}

        filterSlot={
          <div className="flex items-center rounded-full border border-black/[0.06] dark:border-white/[0.08] bg-neutral-100/80 dark:bg-white/[0.05] p-1 shadow-2xs">
            {/* Nút: Tất cả tài liệu */}
            <button
              type="button"
              onClick={() => setFilterType("all")}
              aria-pressed={filterType === "all"}
              title={`Tất cả tài liệu (${documents.length})`}
              className={`flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-[background-color,color,box-shadow] duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer ${
                filterType === "all"
                  ? "bg-white dark:bg-neutral-800 text-indigo-600 dark:text-indigo-400 shadow-2xs"
                  : "text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white"
              }`}
            >
              <Layers aria-hidden="true" className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Tất cả</span>
            </button>

            {/* Nút: Chỉ Tài liệu văn bản */}
            <button
              type="button"
              onClick={() => setFilterType("pdf")}
              aria-pressed={filterType === "pdf"}
              title={`Tài liệu văn bản (${pdfCount})`}
              className={`flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-[background-color,color,box-shadow] duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer ${
                filterType === "pdf"
                  ? "bg-white dark:bg-neutral-800 text-rose-600 dark:text-rose-400 shadow-2xs"
                  : "text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white"
              }`}
            >
              <FileText aria-hidden="true" className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Văn bản (<span className="tabular-nums">{pdfCount}</span>)</span>
            </button>

            {/* Nút: Chỉ Hình ảnh */}
            <button
              type="button"
              onClick={() => setFilterType("image")}
              aria-pressed={filterType === "image"}
              title={`Hình ảnh (${imageCount})`}
              className={`flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-[background-color,color,box-shadow] duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer ${
                filterType === "image"
                  ? "bg-white dark:bg-neutral-800 text-emerald-600 dark:text-emerald-400 shadow-2xs"
                  : "text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white"
              }`}
            >
              <ImageIcon aria-hidden="true" className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Ảnh (<span className="tabular-nums">{imageCount}</span>)</span>
            </button>
          </div>
        }
        actions={
          <div className="flex items-center gap-2">
            {onImportGoogleDoc && (
              <button
                type="button"
                onClick={() => setShowImportGoogleModal(true)}
                className="inline-flex h-10 sm:h-9 items-center gap-1.5 rounded-full border border-blue-500/25 bg-blue-500/10 hover:bg-blue-500/15 px-3.5 text-xs sm:text-sm font-semibold text-blue-700 dark:text-blue-300 transition-[background-color,transform] duration-150 motion-reduce:transition-none active:scale-[0.98] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
              >
                <Globe aria-hidden="true" className="h-4 w-4" />
                <span className="hidden sm:inline">Google Docs</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleTriggerUpload}
              className="inline-flex h-10 sm:h-9 items-center gap-2 rounded-full bg-[#4F46E5] hover:bg-[#4338CA] px-4 text-xs sm:text-sm font-semibold text-white shadow-xs shadow-indigo-500/20 transition-[background-color,transform] duration-150 motion-reduce:transition-none active:scale-[0.98] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] focus-visible:ring-offset-2"
            >
              <Plus aria-hidden="true" className="h-4 w-4 stroke-[2.5]" />
              <span className="hidden sm:inline">Tải thêm tài liệu</span>
              <span className="sm:hidden">Tải thêm</span>
            </button>
          </div>
        }
      />

      {/* Vùng kéo thả phụ trợ nếu đang drag */}
      {isDragging && (
        <div className="flex items-center justify-center rounded-[20px] border-2 border-dashed border-indigo-500 bg-indigo-500/10 dark:bg-indigo-500/20 p-8 text-center text-sm font-semibold text-indigo-700 dark:text-indigo-300">
          <UploadCloud aria-hidden="true" className="mr-2 h-6 w-6 animate-bounce motion-reduce:animate-none" />
          Thả tệp vào đây để tải lên ngay
        </div>
      )}

      {/* Danh sách tệp đang tải lên (Upload Queue) */}
      {uploadQueue.length > 0 && (
        <div className="flex flex-col gap-3 rounded-[20px] border border-indigo-500/20 bg-indigo-500/[0.03] dark:bg-indigo-500/[0.06] p-4">
          <h3 className="text-xs font-bold uppercase tracking-wider text-indigo-900 dark:text-indigo-300">
            Tiến trình tải lên ({uploadQueue.length})
          </h3>
          <div className="flex flex-col gap-2.5">
            {uploadQueue.map((item) => (
              <div
                key={item.id}
                className="flex flex-col gap-2 rounded-[14px] border border-black/[0.06] dark:border-white/[0.08] bg-white dark:bg-[#161922] p-3.5 shadow-2xs"
              >
                <div className="flex items-center justify-between gap-2 text-xs sm:text-sm">
                  <div className="flex min-w-0 flex-1 items-center gap-2 font-medium text-neutral-800 dark:text-neutral-200">
                    <FileText aria-hidden="true" className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
                    <span className="truncate" title={item.fileName}>{item.fileName}</span>
                    <span className="shrink-0 tabular-nums text-xs text-neutral-400 dark:text-neutral-500">
                      ({formatBytes(item.fileSize)})
                    </span>
                  </div>

                  <div className="shrink-0 text-xs font-semibold tabular-nums">
                    {item.status === "uploading" && (
                      <span className="text-indigo-600 dark:text-indigo-400">{item.progress}%</span>
                    )}
                    {item.status === "verifying" && (
                      <span className="text-blue-600 dark:text-blue-400">Đang xác thực…</span>
                    )}
                    {item.status === "completed" && (
                      <span className="text-emerald-600 dark:text-emerald-400">Hoàn tất!</span>
                    )}
                    {item.status === "error" && (
                      <span className="text-rose-600 dark:text-rose-400">Thất bại</span>
                    )}
                  </div>
                </div>

                {/* Progress bar */}
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-neutral-100 dark:bg-white/[0.06]">
                  <div
                    className={`h-full transition-[width,background-color] duration-300 motion-reduce:transition-none ${
                      item.status === "error"
                        ? "bg-rose-500"
                        : item.status === "completed"
                          ? "bg-emerald-500"
                          : "bg-indigo-600 dark:bg-indigo-500"
                    }`}
                    style={{ width: `${item.progress}%` }}
                  />
                </div>

                {item.errorMessage && (
                  <p className="text-xs text-rose-600 dark:text-rose-400">{item.errorMessage}</p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Danh sách các tài liệu đã tải lên */}
      <div className="flex flex-col gap-3">
        {filteredDocuments.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-[22px] border border-dashed border-black/[0.08] dark:border-white/[0.1] bg-neutral-50/50 dark:bg-white/[0.02] p-8 text-center animate-in fade-in duration-150">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white dark:bg-neutral-800 shadow-2xs border border-black/[0.06] dark:border-white/[0.08] text-neutral-400 mb-3">
              {filterType === "pdf" ? (
                <FileText className="h-6 w-6 text-rose-500" />
              ) : (
                <ImageIcon className="h-6 w-6 text-emerald-500" />
              )}
            </div>
            <p className="text-sm font-semibold font-heading text-neutral-900 dark:text-white">
              Không có tài liệu {filterType === "pdf" ? "văn bản" : "hình ảnh"} nào
            </p>
            <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
              Chưa có tài liệu định dạng này trong danh sách tải lên của phiên học.
            </p>
            <button
              type="button"
              onClick={() => setFilterType("all")}
              className="mt-3.5 inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-300 cursor-pointer"
            >
              <Layers className="h-3.5 w-3.5" />
              <span>Xem tất cả tài liệu ({documents.length})</span>
            </button>
          </div>
        ) : (
          filteredDocuments.map((doc) => {
            const isImage = doc.mime_type.startsWith("image/");
            const isDocx = isDocxDocument(doc);
            const isLegacyWord = isLegacyWordOrOdtDocument(doc);
            const isGoogleDoc = isGoogleDocsImported(doc);
            const textProfile = resolveDocumentEditorProfile(doc);
            const isEditableText = textProfile.mode !== "unsupported";
            const canPreviewInline =
              isImage ||
              doc.mime_type === "application/pdf" ||
              isEditableText ||
              isDocx ||
              isLegacyWord;
            const formatBadge = getDocumentFormatBadge(doc);
            const cardBadgeClass = isImage
              ? "border-emerald-500/20 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 group-hover:bg-emerald-500/15"
              : isDocx || isLegacyWord
                ? "border-blue-500/20 bg-blue-500/10 text-blue-600 dark:text-blue-400 group-hover:bg-blue-500/15"
                : isEditableText
                  ? textProfile.badgeToneClass
                  : "border-rose-500/20 bg-rose-500/10 text-rose-600 dark:text-rose-400 group-hover:bg-rose-500/15";
            return (
              <div
                key={doc.id}
                className="cv-auto group flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-[20px] border border-black/[0.06] dark:border-white/[0.08] bg-white dark:bg-[#161922] p-4 shadow-2xs hover:shadow-md hover:border-indigo-500/30 dark:hover:border-indigo-500/40 hover:bg-neutral-50/50 dark:hover:bg-[#1B1F2A] transition-[background-color,border-color,box-shadow] duration-150 motion-reduce:transition-none"
              >
                {/* Thông tin tệp — nút mở tài liệu tách biệt khỏi nhóm hành động */}
                <button
                  type="button"
                  onClick={() => handleCardClick(doc)}
                  aria-label={`Mở tài liệu ${doc.file_name}`}
                  className="flex items-center gap-3.5 min-w-0 w-full flex-1 text-left focus-visible:ring-2 focus-visible:ring-indigo-500/30 focus-visible:outline-none active:scale-[0.99] transition-transform duration-150 motion-reduce:transition-none cursor-pointer"
                >
                  <div
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] border transition-colors ${cardBadgeClass}`}
                  >
                    {!isImage ? (
                      <span className="text-[11px] font-black">{formatBadge}</span>
                    ) : (
                      <ImageIcon aria-hidden="true" className="h-5 w-5" />
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 min-w-0">
                      <h4
                        title={doc.file_name}
                        className="truncate text-sm sm:text-base font-semibold leading-snug text-neutral-900 dark:text-white group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors"
                      >
                        {doc.file_name}
                      </h4>
                      {isGoogleDoc && (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-blue-500/20 bg-blue-500/10 px-2 py-0.5 text-[10px] font-semibold text-blue-600 dark:text-blue-400">
                          <Globe aria-hidden="true" className="h-2.5 w-2.5" />
                          Google Docs
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 tabular-nums text-xs text-neutral-500 dark:text-neutral-400">
                      <span>{formatBytes(doc.file_size)}</span>
                      <span aria-hidden="true">•</span>
                      <span>{formatDate(doc.uploaded_at || doc.created_at)}</span>
                      {typeof doc.page_count === "number" && doc.page_count > 1 ? (
                        <>
                          <span aria-hidden="true">•</span>
                          <span>{doc.page_count} trang</span>
                        </>
                      ) : null}
                      {doc.raw_text ? (
                        <>
                          <span aria-hidden="true">•</span>
                          <span className="text-indigo-600 dark:text-indigo-400">
                            {doc.raw_text.length.toLocaleString("vi-VN")} ký tự
                          </span>
                        </>
                      ) : null}
                    </div>
                  </div>
                </button>

                {/* Trạng thái & Nút thao tác */}
                <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-black/[0.04] dark:border-white/[0.06]">
                  {renderStatusBadge(doc)}

                  <div className="flex items-center gap-1.5">
                    {/* Nút Xem chi tiết (Eye Icon) */}
                    {canPreviewInline && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleCardClick(doc);
                        }}
                        aria-label={
                          doc.mime_type === "application/pdf"
                            ? "Xem tài liệu PDF"
                            : isDocx
                              ? "Mở & chỉnh sửa tài liệu Word (SuperDoc)"
                              : isLegacyWord
                                ? "Xem trước nội dung tài liệu"
                                : isEditableText
                                  ? "Mở trình đọc & soạn thảo trực tiếp"
                                  : "Xem hình ảnh"
                        }
                        className="flex h-9 w-9 items-center justify-center rounded-full border border-black/[0.06] dark:border-white/[0.08] bg-neutral-100/80 dark:bg-white/[0.06] text-neutral-600 dark:text-neutral-300 shadow-2xs transition-[background-color,transform,color] duration-150 motion-reduce:transition-none hover:border-indigo-500/30 hover:bg-indigo-500/10 hover:text-indigo-600 dark:hover:text-indigo-400 active:scale-95 cursor-pointer focus-visible:ring-2 focus-visible:ring-indigo-500/30 focus-visible:outline-none"
                      >
                        <Eye className="h-4 w-4" />
                      </button>
                    )}

                    {/* Nút Tải về */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDownload?.(doc.id, doc.file_name);
                      }}
                      aria-label="Tải về tệp gốc"
                      className="flex h-9 w-9 items-center justify-center rounded-full border border-black/[0.06] dark:border-white/[0.08] bg-neutral-100/80 dark:bg-white/[0.06] text-neutral-600 dark:text-neutral-300 shadow-2xs transition-[background-color,transform,color] duration-150 motion-reduce:transition-none hover:bg-neutral-200/80 dark:hover:bg-white/[0.12] hover:text-neutral-900 dark:hover:text-white active:scale-95 cursor-pointer focus-visible:ring-2 focus-visible:ring-neutral-500/30 focus-visible:outline-none"
                    >
                      <Download className="h-4 w-4" />
                    </button>

                    {/* Nút Xóa */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        confirmDelete(doc.id);
                      }}
                      aria-label="Xóa tài liệu"
                      className="flex h-9 w-9 items-center justify-center rounded-full border border-black/[0.06] dark:border-white/[0.08] bg-neutral-100/80 dark:bg-white/[0.06] text-neutral-400 shadow-2xs transition-[background-color,transform,color] duration-150 motion-reduce:transition-none hover:border-rose-500/30 hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400 active:scale-95 cursor-pointer focus-visible:ring-2 focus-visible:ring-rose-500/30 focus-visible:outline-none"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Modal nhập nhanh từ Google Docs */}
      {onImportGoogleDoc && (
        <ImportGoogleDocModal
          isOpen={showImportGoogleModal}
          onClose={() => setShowImportGoogleModal(false)}
          onImport={onImportGoogleDoc}
        />
      )}

      {/* Modal xác nhận xóa chuẩn Apple Destructive Alert (ConfirmDialog dùng chung) */}
      <ConfirmDialog
        isOpen={!!deletingId}
        title="Xác nhận xóa tài liệu"
        description="Bạn có chắc chắn muốn xóa tài liệu này không? File gốc trên Cloudflare R2 và toàn bộ dữ liệu văn bản đã trích xuất sẽ bị xóa vĩnh viễn."
        confirmLabel="Xác nhận xóa"
        cancelLabel="Hủy bỏ"
        tone="danger"
        onClose={() => setDeletingId(null)}
        onConfirm={() => {
          if (deletingId) {
            onDelete?.(deletingId);
            setDeletingId(null);
          }
        }}
      />
    </div>
  );
}
