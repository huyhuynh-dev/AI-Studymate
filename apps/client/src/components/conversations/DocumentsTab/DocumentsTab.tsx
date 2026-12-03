"use client";

import React, {
  ChangeEvent,
  DragEvent,
  startTransition,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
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
  ExternalLink,
  Link2,
  MoreVertical,
  Pencil,
} from "lucide-react";
import { DocumentItem, UploadProgressItem } from "@/types";
import ConversationTabHeader from "@/components/conversations/ConversationTabHeader";
import {
  DirectionalViewTransition,
  navigateWithViewTransition,
} from "@/components/ui/NavTransition";
import { ConfirmDialog, FloatingActionMenu, FloatingActionMenuItem, computeFloatingMenuPosition, type FloatingMenuPosition } from "@/components/ui";
import { useFocusMode } from "@/components/layout";
import { useCitationNavigation } from "@/contexts/CitationNavigationContext";
import { useOptionalWebSourcesContext } from "@/contexts/WebSourcesContext";
import { useWorkspaceContextStore } from "@/contexts/WorkspaceContextProvider";
import type { DocumentViewerKind } from "@/contexts/workspace-context.types";
import {
  computeDocumentFilterCounts,
  type DocumentTabFilterType,
  filterWorkspaceDocuments,
  getWebSourceDomain,
  getWebSourceUrl,
  isWebSourceDocument,
} from "@/lib/web-source-url.helper";
import { DocumentsSkeleton } from "./DocumentsSkeleton";
import { RenameDocumentModal } from "./RenameDocumentModal";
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

function ViewerLoadingFallback({ label }: { label: string }) {
  return (
    <div
      aria-busy="true"
      aria-label={label}
      className="flex h-full min-h-[480px] w-full flex-col items-center justify-center gap-3 rounded-[24px] border border-black/[0.06] dark:border-white/[0.08] bg-white dark:bg-[#12151C] text-[#5E5C6E] dark:text-[#9DA3AF]"
    >
      <Loader2
        aria-hidden="true"
        className="h-7 w-7 animate-spin motion-reduce:animate-none text-indigo-600 dark:text-indigo-400"
      />
      <p className="text-xs font-medium">{label}</p>
    </div>
  );
}

const DocumentImageViewer = dynamic(() => import("./DocumentImageViewer"), {
  ssr: false,
  loading: () => <ViewerLoadingFallback label="Đang tải trình xem hình ảnh…" />,
});

const DocumentPdfViewer = dynamic(() => import("./DocumentPdfViewer"), {
  ssr: false,
  loading: () => <ViewerLoadingFallback label="Đang nạp trình đọc PDF…" />,
});

const DocumentTextEditor = dynamic(() => import("./editor/DocumentTextEditor"), {
  ssr: false,
  loading: () => <ViewerLoadingFallback label="Đang nạp trình soạn thảo văn bản…" />,
});

const DocumentWordEditor = dynamic(() => import("./word/DocumentWordEditor"), {
  ssr: false,
  loading: () => <ViewerLoadingFallback label="Đang nạp trình soạn thảo Word SuperDoc…" />,
});

const DocumentLegacyDocPreview = dynamic(
  () => import("./word/DocumentLegacyDocPreview"),
  {
    ssr: false,
    loading: () => <ViewerLoadingFallback label="Đang tải bản xem trước tài liệu…" />,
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
  onRename?: (documentId: string, fileName: string) => Promise<DocumentItem>;
  onDelete?: (documentId: string) => void;
  onDownload?: (documentId: string, fileName: string) => void;
  onDocumentUpdated?: (doc: DocumentItem) => void;
  onNotify?: (variant: "success" | "error", message: string) => void;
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
    if (Number.isNaN(d.getTime())) return "Vừa tải lên";
    return d.toLocaleString("vi-VN", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "Vừa tải lên";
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
  onRename,
  onDelete,
  onDownload,
  onDocumentUpdated,
  onNotify,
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
  const [renamingDoc, setRenamingDoc] = useState<DocumentItem | null>(null);
  const [menuState, setMenuState] = useState<{
    docId: string;
    position: FloatingMenuPosition;
  } | null>(null);
  const [showImportGoogleModal, setShowImportGoogleModal] = useState(false);
  const [viewingDocId, setViewingDocId] = useState<string | null>(null);
  const [restoredPdfPage, setRestoredPdfPage] = useState<{
    docId: string;
    page: number;
  } | null>(null);
  const [pendingCitationTarget, setPendingCitationTarget] =
    useState<EditorCitationTarget | null>(null);
  const [filterType, setFilterType] = useState<DocumentTabFilterType>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const { setIsViewingDocument, setFocusMode } = useFocusMode();
  const { activeTarget, consumeActiveTarget } = useCitationNavigation();
  const workspaceStore = useWorkspaceContextStore();
  const webSources = useOptionalWebSourcesContext();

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

  const { pdfCount, imageCount, webCount } = useMemo(
    () => computeDocumentFilterCounts(documents),
    [documents],
  );

  const filteredDocuments = useMemo(
    () => filterWorkspaceDocuments(documents, filterType, deferredSearchQuery),
    [documents, filterType, deferredSearchQuery],
  );

  const handleFilterTypeChange = useCallback((nextFilter: DocumentTabFilterType) => {
    startTransition(() => {
      setFilterType(nextFilter);
    });
  }, []);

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
      setMenuState(null);
      navigateWithViewTransition("forward", () => {
        setPendingCitationTarget(null);
        setRestoredPdfPage(null);
        setViewingDocId(doc.id);
      });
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
    navigateWithViewTransition("back", () => {
      setPendingCitationTarget(null);
      setRestoredPdfPage(null);
      setViewingDocId(null);
    });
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
          <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none text-indigo-600 dark:text-indigo-400" />
          Đang trích xuất…
        </span>
      );
    }

    if (
      doc.ocr_status === "done" &&
      (doc.embed_status === "pending" || doc.embed_status === "processing")
    ) {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-purple-500/10 px-2.5 py-1 text-xs font-semibold text-purple-700 dark:text-purple-400 ring-1 ring-purple-500/20 ring-inset">
          <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none text-purple-600 dark:text-purple-400" />
          Đang lập chỉ mục…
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
        <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none text-amber-600 dark:text-amber-400" />
        Đang chờ
      </span>
    );
  };

  const activeMenuDoc = menuState
    ? documents.find((d) => d.id === menuState.docId) ?? null
    : null;

  const activeMenuDocCanPreview = activeMenuDoc
    ? activeMenuDoc.mime_type.startsWith("image/") ||
      activeMenuDoc.mime_type === "application/pdf" ||
      resolveDocumentEditorProfile(activeMenuDoc).mode !== "unsupported" ||
      isDocxDocument(activeMenuDoc) ||
      isLegacyWordOrOdtDocument(activeMenuDoc)
    : false;

  const handleActiveImageChange = useCallback(
    (docId: string) => {
      onActiveDocumentChange?.({ docId });
    },
    [onActiveDocumentChange],
  );

  const renderViewerContent = () => {
    if (!viewingDocId || !viewingDoc) return null;

    if (viewingDoc.mime_type.startsWith("image/")) {
      return (
        <DocumentImageViewer
          key={viewingDoc.id}
          documents={documents}
          initialDocumentId={viewingDocId}
          onClose={handleCloseViewer}
          onDownload={onDownload}
          onRename={onRename}
          onNotify={onNotify}
          onActiveImageChange={handleActiveImageChange}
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
          onDownload={onDownload}
          onRename={onRename}
          onNotify={onNotify}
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
          onRename={onRename}
          onNotify={onNotify}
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
          onRename={onRename}
          onNotify={onNotify}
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
          onRename={onRename}
          onNotify={onNotify}
          onDocumentUpdated={onDocumentUpdated}
          citationTarget={pendingCitationTarget}
          onCitationDismiss={() => setPendingCitationTarget(null)}
          className={className}
        />
      );
    }

    return null;
  };

  // 0. Trường hợp người dùng đang xem / chỉnh sửa chi tiết tài liệu
  const viewerNode = renderViewerContent();
  if (viewerNode) {
    return (
      <DirectionalViewTransition key={`doc-viewer-${viewingDocId}`}>
        <div className="flex min-h-0 w-full flex-1 flex-col overflow-hidden">
          {viewerNode}
        </div>
      </DirectionalViewTransition>
    );
  }

  // 1. Skeleton khi đang tải danh sách ban đầu
  const hasContent = documents.length > 0 || uploadQueue.length > 0;

  if (isLoading && !hasContent) {
    return <DocumentsSkeleton />;
  }

  // 2. Trường hợp chưa có tài liệu nào và không có file đang upload: Empty State tối giản chuẩn Apple HIG
  if (!hasContent && !isLoading) {
    return (
      <DirectionalViewTransition key="doc-empty">
        <div
          className={`flex min-h-0 w-full flex-1 flex-col overflow-y-auto overscroll-y-contain p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-6 ${className}`}
        >
          <div
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className={`relative flex w-full flex-1 flex-col items-center justify-center rounded-3xl transition-colors duration-200 motion-reduce:transition-none select-none ${
              isDragging
                ? "border-2 border-dashed border-indigo-500/60 bg-indigo-500/[0.04] dark:bg-indigo-500/[0.08]"
                : "border border-transparent"
            } px-6 py-12 text-center`}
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
          <div role="alert" className="mb-6 flex w-full max-w-md items-center justify-between gap-2 rounded-2xl border border-rose-500/20 bg-rose-500/[0.08] px-4 py-3 text-xs text-rose-700 dark:text-rose-400">
            <div className="flex min-w-0 flex-1 items-center gap-2 text-left">
              <AlertCircle aria-hidden="true" className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{errorMessage}</span>
            </div>
            <button
              onClick={onClearError}
              type="button"
              aria-label="Đóng thông báo lỗi"
              className="shrink-0 rounded-full p-1 text-rose-500 hover:bg-rose-500/10 hover:text-rose-700 dark:hover:text-rose-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 cursor-pointer"
            >
              <X aria-hidden="true" className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Biểu tượng Apple Tonal Squircle */}
        <div className="flex h-16 w-16 items-center justify-center rounded-[20px] border border-black/[0.06] dark:border-white/[0.08] bg-neutral-100/70 dark:bg-white/[0.04] text-neutral-700 dark:text-neutral-200 shadow-[0_2px_10px_-2px_rgba(0,0,0,0.04)]">
          <FileText aria-hidden="true" className="h-7 w-7 stroke-[1.75]" />
        </div>

        <h2 className="mt-5 text-[19px] sm:text-[21px] font-semibold tracking-[-0.02em] text-neutral-900 dark:text-neutral-100 text-balance">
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

          {webSources?.conversationId && (
            <button
              type="button"
              onClick={() => webSources.openAddWebSourceModal("discover")}
              aria-label="Thêm nguồn tri thức từ Internet"
              title="Dán link hoặc nhờ AI tìm nguồn Web"
              className="inline-flex h-10 items-center gap-2 rounded-full border border-emerald-500/25 bg-emerald-500/10 hover:bg-emerald-500/15 px-4 text-[13px] font-semibold text-emerald-700 dark:text-emerald-300 transition-[background-color,transform] duration-150 motion-reduce:transition-none active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 cursor-pointer"
            >
              <Link2 aria-hidden="true" className="h-4 w-4" />
              <span>Nguồn Web</span>
            </button>
          )}

          {onImportGoogleDoc && (
            <button
              type="button"
              onClick={() => setShowImportGoogleModal(true)}
              aria-label="Nhập tài liệu từ Google Docs"
              title="Nhập từ Google Docs"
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
            onImported={(created) =>
              onNotify?.("success", `Đã nhập "${created.file_name}" từ Google Docs.`)
            }
          />
        )}
          </div>
        </div>
      </DirectionalViewTransition>
    );
  }

  // 3. Trường hợp đã có tài liệu hoặc đang tải lên: Danh sách tài liệu chuẩn Apple HIG (cuộn tự nhiên cùng header)
  return (
    <DirectionalViewTransition key="doc-list">
      <div
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onScroll={() => {
          if (menuState) setMenuState(null);
        }}
        className={`flex min-h-0 w-full flex-1 flex-col overflow-y-auto overscroll-y-contain p-4 pb-[max(5.5rem,calc(env(safe-area-inset-bottom)+4.5rem))] sm:p-6 sm:pb-24 ${className}`}
      >
        <div className="flex flex-col gap-6">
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
            <div role="alert" className="flex items-center justify-between gap-2 rounded-[18px] border border-rose-500/20 bg-rose-500/[0.08] p-4 text-sm text-rose-700 dark:text-rose-400 shadow-2xs">
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <AlertCircle aria-hidden="true" className="h-5 w-5 shrink-0 text-rose-600 dark:text-rose-400" />
                <span className="min-w-0 flex-1 font-medium [overflow-wrap:anywhere]">{errorMessage}</span>
              </div>
              <button
                onClick={onClearError}
                type="button"
                aria-label="Đóng thông báo lỗi"
                className="shrink-0 rounded-full p-1.5 text-rose-500 hover:bg-rose-500/10 hover:text-rose-700 dark:hover:text-rose-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 cursor-pointer"
              >
                <X aria-hidden="true" className="h-4 w-4" />
              </button>
            </div>
          )}

          {/* Thanh Header của Tab — cuộn tự nhiên cùng nội dung, không ghim / không blur */}
          <ConversationTabHeader
            title="Tài liệu đã tải lên"
            count={filteredDocuments.length}
            description={
              filterType !== "all" || deferredSearchQuery.trim().length > 0
                ? `Hiển thị ${filteredDocuments.length} của ${documents.length} tài liệu`
                : undefined
            }
            search={{
              value: searchQuery,
              onChange: setSearchQuery,
              placeholder: "Tìm theo tên tài liệu hoặc tên miền…",
            }}
            filterSlot={
              <div className="inline-flex max-w-full flex-wrap items-center gap-0.5 rounded-full border border-black/[0.06] dark:border-white/[0.08] bg-black/[0.035] dark:bg-white/[0.05] p-1">
                {/* Nút: Tất cả tài liệu */}
                <button
                  type="button"
                  onClick={() => handleFilterTypeChange("all")}
                  aria-pressed={filterType === "all"}
                  title={`Tất cả tài liệu (${documents.length})`}
                  className={`flex h-8 items-center gap-1.5 rounded-full px-2.5 sm:px-3 text-[11px] sm:text-xs font-semibold transition-[background-color,color,box-shadow,transform] duration-150 motion-reduce:transition-none active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer ${
                    filterType === "all"
                      ? "bg-white dark:bg-[#232838] text-indigo-600 dark:text-indigo-400 shadow-[0_1px_3px_rgba(15,23,42,0.08)]"
                      : "text-text-muted hover:text-text-primary"
                  }`}
                >
                  <Layers aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                  <span>Tất cả</span>
                </button>

                {/* Nút: Chỉ Tài liệu */}
                <button
                  type="button"
                  onClick={() => handleFilterTypeChange("pdf")}
                  aria-pressed={filterType === "pdf"}
                  title={`Tài liệu văn bản (${pdfCount})`}
                  className={`flex h-8 items-center gap-1.5 rounded-full px-2.5 sm:px-3 text-[11px] sm:text-xs font-semibold transition-[background-color,color,box-shadow,transform] duration-150 motion-reduce:transition-none active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer ${
                    filterType === "pdf"
                      ? "bg-white dark:bg-[#232838] text-rose-600 dark:text-rose-400 shadow-[0_1px_3px_rgba(15,23,42,0.08)]"
                      : "text-text-muted hover:text-text-primary"
                  }`}
                >
                  <FileText aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    Tài liệu (<span className="tabular-nums">{pdfCount}</span>)
                  </span>
                </button>

                {/* Nút: Chỉ Hình ảnh */}
                <button
                  type="button"
                  onClick={() => handleFilterTypeChange("image")}
                  aria-pressed={filterType === "image"}
                  title={`Hình ảnh (${imageCount})`}
                  className={`flex h-8 items-center gap-1.5 rounded-full px-2.5 sm:px-3 text-[11px] sm:text-xs font-semibold transition-[background-color,color,box-shadow,transform] duration-150 motion-reduce:transition-none active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer ${
                    filterType === "image"
                      ? "bg-white dark:bg-[#232838] text-emerald-600 dark:text-emerald-400 shadow-[0_1px_3px_rgba(15,23,42,0.08)]"
                      : "text-text-muted hover:text-text-primary"
                  }`}
                >
                  <ImageIcon aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    Ảnh (<span className="tabular-nums">{imageCount}</span>)
                  </span>
                </button>

                {/* Nút: Nguồn Web */}
                <button
                  type="button"
                  onClick={() => handleFilterTypeChange("web")}
                  aria-pressed={filterType === "web"}
                  title={`Nguồn từ Internet (${webCount})`}
                  className={`flex h-8 items-center gap-1.5 rounded-full px-2.5 sm:px-3 text-[11px] sm:text-xs font-semibold transition-[background-color,color,box-shadow,transform] duration-150 motion-reduce:transition-none active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer ${
                    filterType === "web"
                      ? "bg-white dark:bg-[#232838] text-sky-600 dark:text-sky-400 shadow-[0_1px_3px_rgba(15,23,42,0.08)]"
                      : "text-text-muted hover:text-text-primary"
                  }`}
                >
                  <Link2 aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    Nguồn Web (<span className="tabular-nums">{webCount}</span>)
                  </span>
                </button>
              </div>
            }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {webSources?.conversationId && (
              <button
                type="button"
                onClick={() => webSources.openAddWebSourceModal("discover")}
                aria-label="Thêm nguồn tri thức từ Internet"
                title="Dán link hoặc nhờ AI tìm nguồn Web"
                className="inline-flex h-10 sm:h-9 items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 hover:bg-emerald-500/15 px-3.5 text-xs sm:text-sm font-semibold text-emerald-700 dark:text-emerald-300 transition-[background-color,transform] duration-150 motion-reduce:transition-none active:scale-[0.98] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40"
              >
                <Link2 aria-hidden="true" className="h-4 w-4" />
                <span className="hidden sm:inline">Nguồn Web</span>
              </button>
            )}

            {onImportGoogleDoc && (
              <button
                type="button"
                onClick={() => setShowImportGoogleModal(true)}
                aria-label="Nhập tài liệu từ Google Docs"
                title="Nhập từ Google Docs"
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
                  <p className="text-xs text-rose-600 dark:text-rose-400 [overflow-wrap:anywhere]">{item.errorMessage}</p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Danh sách các tài liệu đã tải lên */}
      <div className="flex flex-col gap-3">
        {filteredDocuments.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-[22px] border border-dashed border-black/[0.08] dark:border-white/[0.1] bg-neutral-50/50 dark:bg-white/[0.02] p-8 text-center animate-in fade-in duration-150 motion-reduce:animate-none">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white dark:bg-neutral-800 shadow-2xs border border-black/[0.06] dark:border-white/[0.08] text-neutral-400 mb-3">
              {deferredSearchQuery.trim().length > 0 ? (
                <Layers aria-hidden="true" className="h-6 w-6 text-indigo-500" />
              ) : filterType === "pdf" ? (
                <FileText aria-hidden="true" className="h-6 w-6 text-rose-500" />
              ) : filterType === "web" ? (
                <Link2 aria-hidden="true" className="h-6 w-6 text-sky-500" />
              ) : (
                <ImageIcon aria-hidden="true" className="h-6 w-6 text-emerald-500" />
              )}
            </div>
            <p className="text-sm font-semibold font-heading text-neutral-900 dark:text-white">
              {deferredSearchQuery.trim().length > 0
                ? "Không tìm thấy tài liệu phù hợp"
                : `Không có ${
                    filterType === "pdf"
                      ? "tài liệu văn bản"
                      : filterType === "web"
                        ? "nguồn Web"
                        : "hình ảnh"
                  } nào`}
            </p>
            <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
              {deferredSearchQuery.trim().length > 0
                ? `Không có tài liệu nào khớp với "${deferredSearchQuery.trim()}"${filterType !== "all" ? " trong bộ lọc hiện tại" : ""}.`
                : filterType === "web"
                  ? "Chưa có nguồn Web nào được thêm vào phiên học này."
                  : "Chưa có tài liệu định dạng này trong danh sách tải lên của phiên học."}
            </p>
            <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2">
              {filterType === "web" && !deferredSearchQuery.trim() && webSources?.conversationId ? (
                <button
                  type="button"
                  onClick={() => webSources.openAddWebSourceModal("discover")}
                  className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 hover:bg-emerald-500/15 px-3.5 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 transition-[background-color,transform] duration-150 motion-reduce:transition-none active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 cursor-pointer"
                >
                  <Link2 aria-hidden="true" className="h-3.5 w-3.5" />
                  <span>Thêm nguồn Web</span>
                </button>
              ) : null}

              {deferredSearchQuery.trim().length > 0 ? (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-500/10 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer"
                >
                  <X aria-hidden="true" className="h-3.5 w-3.5" />
                  <span>Xóa tìm kiếm</span>
                </button>
              ) : null}

              {filterType !== "all" ? (
                <button
                  type="button"
                  onClick={() => handleFilterTypeChange("all")}
                  className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-300 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer"
                >
                  <Layers aria-hidden="true" className="h-3.5 w-3.5" />
                  <span>Xem tất cả tài liệu ({documents.length})</span>
                </button>
              ) : null}
            </div>
          </div>
        ) : (
          filteredDocuments.map((doc) => {
            const isImage = doc.mime_type.startsWith("image/");
            const isDocx = isDocxDocument(doc);
            const isLegacyWord = isLegacyWordOrOdtDocument(doc);
            const isGoogleDoc = isGoogleDocsImported(doc);
            const isWebDoc = isWebSourceDocument(doc);
            const webDomain = isWebDoc ? getWebSourceDomain(doc) : null;
            const textProfile = resolveDocumentEditorProfile(doc);
            const isEditableText = textProfile.mode !== "unsupported";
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
                      {isWebDoc && (
                        <span
                          title={getWebSourceUrl(doc) ?? webDomain ?? "Nguồn Web"}
                          className="inline-flex shrink-0 items-center gap-1 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300"
                        >
                          <Globe aria-hidden="true" className="h-2.5 w-2.5" />
                          <span>Web{webDomain ? ` · ${webDomain}` : ""}</span>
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

                  {/* Trạng thái & Nút tùy chọn (FloatingActionMenu) */}
                  <div className="flex items-center justify-between sm:justify-end gap-2.5 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-border-subtle">
                    {renderStatusBadge(doc)}

                    <button
                      type="button"
                      data-menu-trigger="true"
                      aria-haspopup="menu"
                      aria-expanded={menuState?.docId === doc.id}
                      aria-label={`Tùy chọn cho ${doc.file_name}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (menuState?.docId === doc.id) {
                          setMenuState(null);
                          return;
                        }
                        const rect = e.currentTarget.getBoundingClientRect();
                        setMenuState({
                          docId: doc.id,
                          position: computeFloatingMenuPosition(rect, {
                            menuWidth: 208,
                            menuHeight: 196,
                          }),
                        });
                      }}
                      className={`flex h-10 w-10 sm:h-9 sm:w-9 items-center justify-center rounded-full border transition-[background-color,transform,color] duration-150 motion-reduce:transition-none active:scale-95 cursor-pointer focus-visible:ring-2 focus-visible:ring-indigo-500/30 focus-visible:outline-none ${
                        menuState?.docId === doc.id
                          ? "border-indigo-500/30 bg-indigo-500/10 text-indigo-600 dark:text-indigo-400"
                          : "border-black/[0.06] dark:border-white/[0.08] bg-black/[0.03] dark:bg-white/[0.05] text-text-secondary hover:bg-black/[0.06] dark:hover:bg-white/[0.09] hover:text-text-primary"
                      }`}
                    >
                      <MoreVertical aria-hidden="true" className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
        </div>

        {/* Menu thao tác cho thẻ tài liệu */}
        <FloatingActionMenu
          isOpen={!!activeMenuDoc && !!menuState}
          position={menuState?.position ?? null}
          onClose={() => setMenuState(null)}
          widthClass="w-52"
          ariaLabel={
            activeMenuDoc
              ? `Hành động cho ${activeMenuDoc.file_name}`
              : "Hành động tài liệu"
          }
        >
          {activeMenuDoc && (
            <>
              {activeMenuDocCanPreview && (
                <FloatingActionMenuItem
                  icon={<Eye className="h-4 w-4" />}
                  onClick={() => {
                    const doc = activeMenuDoc;
                    setMenuState(null);
                    handleCardClick(doc);
                  }}
                >
                  Mở xem / sửa
                </FloatingActionMenuItem>
              )}

              {getWebSourceUrl(activeMenuDoc) && (
                <FloatingActionMenuItem
                  icon={<ExternalLink className="h-4 w-4" />}
                  onClick={() => {
                    const sourceUrl = getWebSourceUrl(activeMenuDoc);
                    setMenuState(null);
                    if (sourceUrl) {
                      window.open(sourceUrl, "_blank", "noopener,noreferrer");
                    }
                  }}
                >
                  Mở trang gốc
                </FloatingActionMenuItem>
              )}

              {onRename && (
                <FloatingActionMenuItem
                  icon={<Pencil className="h-4 w-4" />}
                  onClick={() => {
                    const doc = activeMenuDoc;
                    setMenuState(null);
                    setRenamingDoc(doc);
                  }}
                >
                  Đổi tên tài liệu
                </FloatingActionMenuItem>
              )}

              {onDownload && (
                <FloatingActionMenuItem
                  icon={<Download className="h-4 w-4" />}
                  onClick={() => {
                    const doc = activeMenuDoc;
                    setMenuState(null);
                    onDownload(doc.id, doc.file_name);
                  }}
                >
                  Tải tệp gốc
                </FloatingActionMenuItem>
              )}

              <div
                className="my-1 border-t border-border-subtle"
                role="separator"
              />

              <FloatingActionMenuItem
                icon={<Trash2 className="h-4 w-4" />}
                tone="danger"
                onClick={() => {
                  const doc = activeMenuDoc;
                  setMenuState(null);
                  confirmDelete(doc.id);
                }}
              >
                Xóa tài liệu
              </FloatingActionMenuItem>
            </>
          )}
        </FloatingActionMenu>

        {/* Modal nhập nhanh từ Google Docs */}
        {onImportGoogleDoc && (
          <ImportGoogleDocModal
            isOpen={showImportGoogleModal}
            onClose={() => setShowImportGoogleModal(false)}
            onImport={onImportGoogleDoc}
            onImported={(created) =>
              onNotify?.("success", `Đã nhập "${created.file_name}" từ Google Docs.`)
            }
          />
        )}

        {/* Modal đổi tên tài liệu */}
        {onRename && renamingDoc && (
          <RenameDocumentModal
            isOpen={!!renamingDoc}
            currentFileName={renamingDoc.file_name}
            onClose={() => setRenamingDoc(null)}
            onSubmit={async (nextFileName) => {
              await onRename(renamingDoc.id, nextFileName);
              onNotify?.("success", `Đã đổi tên thành "${nextFileName}".`);
            }}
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
    </DirectionalViewTransition>
  );
}
