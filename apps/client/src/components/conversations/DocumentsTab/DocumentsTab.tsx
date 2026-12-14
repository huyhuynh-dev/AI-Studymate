"use client";

import React, {
  ChangeEvent,
  DragEvent,
  startTransition,
  useCallback,
  useDeferredValue,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import dynamic from "next/dynamic";
import {
  Plus,
  FileText,
  Download,
  Trash2,
  Loader2,
  AlertCircle,
  X,
  UploadCloud,
  Eye,
  Layers,
  Globe,
  ExternalLink,
  Link2,
  Pencil,
  Copy,
  ChevronDown,
  RotateCcw,
} from "lucide-react";
import { DocumentItem, UploadProgressItem } from "@/types";
import {
  DirectionalViewTransition,
  navigateWithViewTransition,
} from "@/components/ui/NavTransition";
import {
  ConfirmDialog,
  FloatingActionMenu,
  FloatingActionMenuItem,
  computeFloatingMenuPosition,
  type FloatingMenuPosition,
} from "@/components/ui";
import { useFocusMode } from "@/components/layout";
import { useCitationNavigation } from "@/contexts/CitationNavigationContext";
import { useOptionalWebSourcesContext } from "@/contexts/WebSourcesContext";
import { useWorkspaceContextStore } from "@/contexts/WorkspaceContextProvider";
import type { DocumentViewerKind } from "@/contexts/workspace-context.types";
import {
  computeKnowledgeSourceCounts,
  type DocumentFormatFilter,
  type DocumentSortOption,
  filterAndSortWorkspaceDocuments,
  getWebSourceUrl,
  groupKnowledgeDocuments,
  isWebHtmlPageDocument,
  type KnowledgeSourceFilter,
} from "@/lib/web-source-url.helper";
import { DocumentsSkeleton } from "./DocumentsSkeleton";
import KnowledgeSourcesHeader from "./KnowledgeSourcesHeader";
import KnowledgeSourceRow from "./KnowledgeSourceRow";
import { RenameDocumentModal } from "./RenameDocumentModal";
import ImportGoogleDocModal from "./word/ImportGoogleDocModal";
import {
  isDocxDocument,
  isLegacyWordOrOdtDocument,
} from "./word/word-document.helpers";
import type { EditorCitationTarget } from "./editor/text-anchor-resolver";
import {
  EDITABLE_TEXT_EXTENSIONS_ACCEPT,
  isEditableTextDocument,
} from "./editor/document-format-profiles";
import { getDisplayDocumentTitle } from "./shared/document-filename.helper";
import { WebSourceFavicon } from "./shared/WebSourceFavicon";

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
  onRetryUploadItem?: (itemId: string) => void | Promise<void>;
  onDismissUploadItem?: (itemId: string) => void;
  onRetryDocument?: (documentId: string) => Promise<DocumentItem | void>;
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

function formatBytes(bytes: number, decimals = 1): string {
  if (!+bytes) return "0 B";
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(dm))} ${sizes[i]}`;
}

function canOpenDocumentInline(doc: DocumentItem | null | undefined): boolean {
  if (!doc) return false;
  if (isWebHtmlPageDocument(doc)) return false;
  return (
    doc.mime_type === "application/pdf" ||
    doc.mime_type.startsWith("image/") ||
    isEditableTextDocument(doc) ||
    isDocxDocument(doc) ||
    isLegacyWordOrOdtDocument(doc)
  );
}

export default function DocumentsTab({
  documents = [],
  isLoading = false,
  uploadQueue = [],
  errorMessage = null,
  onClearError,
  onUpload,
  onRetryUploadItem,
  onDismissUploadItem,
  onRetryDocument,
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
  const knowledgeSourceSectionId = useId();
  const [isDragging, setIsDragging] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [retryingDocIds, setRetryingDocIds] = useState<Set<string>>(() => new Set());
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
  const [sourceFilter, setSourceFilter] = useState<KnowledgeSourceFilter>("all");
  const [isDocumentsExpanded, setIsDocumentsExpanded] = useState(true);
  const [isWebLinksExpanded, setIsWebLinksExpanded] = useState(true);
  const [formatFilter, setFormatFilter] = useState<DocumentFormatFilter>("all");
  const [sortBy, setSortBy] = useState<DocumentSortOption>("newest");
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
      const matchedDoc = documents.find((d) => d.id === targetDocId);

      // Nguồn Web dạng trang HTML: mở trực tiếp liên kết trên trình duyệt, không mở Editor Markdown
      if (matchedDoc && isWebHtmlPageDocument(matchedDoc)) {
        const sourceUrl = getWebSourceUrl(matchedDoc);
        if (sourceUrl) {
          window.open(sourceUrl, "_blank", "noopener,noreferrer");
        }
        setPendingCitationTarget(null);
        consumeActiveTarget();
        return;
      }

      setViewingDocId(targetDocId);
      setRestoredPdfPage(null);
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
    const canViewInline = canOpenDocumentInline(matchedDoc);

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
      // Tài liệu đã bị xóa hoặc là liên kết web -> bỏ qua im lặng và xóa khỏi state đã lưu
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
    const canViewInline = Boolean(viewingDocId && canOpenDocumentInline(viewingDoc));
    setIsViewingDocument(canViewInline);
    return () => {
      setIsViewingDocument(false);
    };
  }, [viewingDocId, viewingDoc, setIsViewingDocument]);

  const sourceCounts = useMemo(
    () => computeKnowledgeSourceCounts(documents),
    [documents],
  );

  const filteredDocuments = useMemo(
    () =>
      filterAndSortWorkspaceDocuments(documents, {
        sourceFilter,
        formatFilter,
        searchQuery: deferredSearchQuery,
        sortBy,
      }),
    [documents, sourceFilter, formatFilter, deferredSearchQuery, sortBy],
  );

  const groupedDocuments = useMemo(
    () => groupKnowledgeDocuments(filteredDocuments),
    [filteredDocuments],
  );

  const pendingWebItems = useMemo(
    () =>
      (webSources?.activeBatch?.items ?? []).filter(
        (item) => item.status !== "ready" && item.status !== "duplicate",
      ),
    [webSources?.activeBatch?.items],
  );

  const handleSourceFilterChange = useCallback(
    (nextFilter: KnowledgeSourceFilter) => {
      startTransition(() => {
        setSourceFilter(nextFilter);
      });
    },
    [],
  );

  const handleFormatFilterChange = useCallback(
    (nextFormat: DocumentFormatFilter) => {
      startTransition(() => {
        setFormatFilter(nextFormat);
      });
    },
    [],
  );

  const handleSortByChange = useCallback((nextSort: DocumentSortOption) => {
    startTransition(() => {
      setSortBy(nextSort);
    });
  }, []);

  const handleResetAllFilters = useCallback(() => {
    startTransition(() => {
      setSourceFilter("all");
      setFormatFilter("all");
      setSortBy("newest");
      setSearchQuery("");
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

    if (viewingDocId && viewingDoc && canOpenDocumentInline(viewingDoc)) {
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

    const mappedFilterType: "all" | "documents" | "pdf" | "image" | "web" =
      sourceFilter === "web"
        ? "web"
        : formatFilter === "image"
          ? "image"
          : formatFilter !== "all"
            ? "pdf"
            : sourceFilter === "documents"
              ? "documents"
              : "all";

    workspaceStore.setTabSlice("documents", {
      viewMode: viewingDocument ? "viewer" : "list",
      filterType: mappedFilterType,
      totalCount: documents.length,
      visibleCount: filteredDocuments.length,
      viewingDocument,
    });
  }, [
    workspaceStore,
    viewingDocId,
    viewingDoc,
    sourceFilter,
    formatFilter,
    documents.length,
    filteredDocuments.length,
  ]);

  useEffect(() => {
    return () => {
      workspaceStore?.clearTabSlice("documents");
    };
  }, [workspaceStore]);

  const handleCardClick = useCallback(
    (doc: DocumentItem) => {
      if (isWebHtmlPageDocument(doc)) {
        const sourceUrl = getWebSourceUrl(doc);
        if (sourceUrl) {
          window.open(sourceUrl, "_blank", "noopener,noreferrer");
        }
        return;
      }

      if (canOpenDocumentInline(doc)) {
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
    },
    [onActiveDocumentChange, onDownload],
  );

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

  const activeMenuDoc = menuState
    ? documents.find((d) => d.id === menuState.docId) ?? null
    : null;

  const activeMenuIsWebHtml = activeMenuDoc
    ? isWebHtmlPageDocument(activeMenuDoc)
    : false;

  const activeMenuDocCanPreview = activeMenuDoc
    ? canOpenDocumentInline(activeMenuDoc)
    : false;

  const activeMenuWebUrl = activeMenuDoc ? getWebSourceUrl(activeMenuDoc) : null;

  const handleOpenRowMenu = useCallback(
    (docId: string, triggerElement: HTMLButtonElement) => {
      if (menuState?.docId === docId) {
        setMenuState(null);
        return;
      }
      const rect = triggerElement.getBoundingClientRect();
      setMenuState({
        docId,
        position: computeFloatingMenuPosition(rect, {
          menuWidth: 212,
          menuHeight: 196,
        }),
      });
    },
    [menuState?.docId],
  );

  const handleActiveImageChange = useCallback(
    (docId: string) => {
      onActiveDocumentChange?.({ docId });
    },
    [onActiveDocumentChange],
  );

  const handleRetryFailedDocument = useCallback(
    async (doc: DocumentItem) => {
      if (!onRetryDocument) return;
      setRetryingDocIds((prev) => {
        if (prev.has(doc.id)) return prev;
        const next = new Set(prev);
        next.add(doc.id);
        return next;
      });
      try {
        await onRetryDocument(doc.id);
        onNotify?.(
          "success",
          `Đã đưa "${getDisplayDocumentTitle(doc.file_name)}" vào hàng đợi xử lý lại.`,
        );
      } catch (err: unknown) {
        const message =
          err instanceof Error ? err.message : "Không thể thử lại xử lý tài liệu.";
        onNotify?.("error", message);
      } finally {
        setRetryingDocIds((prev) => {
          if (!prev.has(doc.id)) return prev;
          const next = new Set(prev);
          next.delete(doc.id);
          return next;
        });
      }
    },
    [onRetryDocument, onNotify],
  );

  const renderViewerContent = () => {
    if (!viewingDocId || !viewingDoc) return null;
    if (isWebHtmlPageDocument(viewingDoc)) return null;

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
          key={viewingDoc.id}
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
  const hasContent =
    documents.length > 0 || uploadQueue.length > 0 || pendingWebItems.length > 0;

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
          Chưa có nguồn tri thức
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

          {/* Thanh Header Nguồn tri thức (2 vế: trái tiêu đề + 3 pill, phải tìm kiếm + filter + thêm nguồn) */}
          <KnowledgeSourcesHeader
            sourceFilter={sourceFilter}
            onSourceFilterChange={handleSourceFilterChange}
            counts={sourceCounts}
            searchQuery={searchQuery}
            onSearchQueryChange={setSearchQuery}
            formatFilter={formatFilter}
            onFormatFilterChange={handleFormatFilterChange}
            sortBy={sortBy}
            onSortByChange={handleSortByChange}
            onResetAllFilters={handleResetAllFilters}
            onUploadLocal={handleTriggerUpload}
            onOpenAddWebSource={
              webSources?.conversationId
                ? () => webSources.openAddWebSourceModal("discover")
                : undefined
            }
            onOpenImportGoogleDoc={
              onImportGoogleDoc
                ? () => setShowImportGoogleModal(true)
                : undefined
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

                  <div className="flex shrink-0 items-center gap-2 text-xs font-semibold tabular-nums">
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
                      <>
                        <span className="text-rose-600 dark:text-rose-400">Thất bại</span>
                        {item.retryable && onRetryUploadItem && (
                          <button
                            type="button"
                            onClick={() => void onRetryUploadItem(item.id)}
                            className="inline-flex h-7 items-center gap-1 rounded-full border border-black/[0.08] dark:border-white/[0.12] px-2.5 text-[11px] font-semibold text-[#0B1C30] dark:text-[#EFF0F6] hover:text-[#4F46E5] transition-colors cursor-pointer"
                          >
                            <RotateCcw aria-hidden="true" className="h-3 w-3" />
                            <span>Thử lại</span>
                          </button>
                        )}
                        {onDismissUploadItem && (
                          <button
                            type="button"
                            onClick={() => onDismissUploadItem(item.id)}
                            aria-label={`Gỡ ${item.fileName}`}
                            className="flex h-7 w-7 items-center justify-center rounded-full text-neutral-400 hover:bg-rose-500/10 hover:text-rose-600 transition-colors cursor-pointer"
                          >
                            <X aria-hidden="true" className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </>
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

      {/* Tiến trình nạp nguồn Web trực tiếp trong danh sách (Non-blocking) */}
      {pendingWebItems.length > 0 && (
        <section aria-label="Nguồn Web đang thêm" className="flex flex-col gap-2">
          <div className="flex items-center justify-between px-1">
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.07em] text-neutral-400 dark:text-neutral-500">
              Đang thêm từ Web
            </h3>
            <span className="tabular-nums text-[11px] font-medium text-neutral-400 dark:text-neutral-500">
              {pendingWebItems.length}
            </span>
          </div>
          <div className="overflow-hidden rounded-2xl border border-black/[0.06] dark:border-white/[0.08] bg-white dark:bg-[#161922] divide-y divide-black/[0.06] dark:divide-white/[0.06] shadow-2xs">
            {pendingWebItems.map((item) => {
              const isFailed = item.status === "failed";
              return (
                <div
                  key={item.itemId}
                  className="flex items-center justify-between gap-3 px-4 py-3 sm:px-4.5"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3.5">
                    <WebSourceFavicon
                      doc={{
                        id: item.itemId,
                        source_url: item.sourceUrl,
                        canonical_url: item.canonicalUrl,
                        source_meta: { domain: item.domain },
                        doc_metadata: null,
                      }}
                    />
                    <div className="min-w-0 flex-1">
                      <p
                        title={item.title || item.domain}
                        className="truncate text-[14px] font-medium text-[#0B1C30] dark:text-[#EFF0F6]"
                      >
                        {item.title || item.domain}
                      </p>
                      <p
                        className={`mt-0.5 truncate text-xs ${
                          isFailed
                            ? "text-rose-600 dark:text-rose-400"
                            : "text-[#5E5C6E] dark:text-[#9DA3AF]"
                        }`}
                      >
                        {isFailed
                          ? item.errorMessage || "Không thể nạp nguồn này"
                          : `${item.domain} · Đang xử lý…`}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    {isFailed ? (
                      <>
                        {webSources?.retryBatchItem && (
                          <button
                            type="button"
                            onClick={() => void webSources.retryBatchItem(item.itemId)}
                            className="inline-flex h-7 items-center gap-1 rounded-full border border-black/[0.08] dark:border-white/[0.12] px-2.5 text-[11px] font-semibold text-[#0B1C30] dark:text-[#EFF0F6] hover:text-[#4F46E5] transition-colors cursor-pointer"
                          >
                            <RotateCcw aria-hidden="true" className="h-3 w-3" />
                            <span>Thử lại</span>
                          </button>
                        )}
                        {webSources?.removeBatchItem && (
                          <button
                            type="button"
                            onClick={() => void webSources.removeBatchItem(item.itemId)}
                            aria-label={`Gỡ ${item.domain}`}
                            className="flex h-7 w-7 items-center justify-center rounded-full text-neutral-400 hover:bg-rose-500/10 hover:text-rose-600 transition-colors cursor-pointer"
                          >
                            <X aria-hidden="true" className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </>
                    ) : (
                      <Loader2
                        aria-hidden="true"
                        className="h-4 w-4 animate-spin motion-reduce:animate-none text-[#4F46E5] dark:text-[#818CF8]"
                      />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Danh sách Nguồn tri thức dạng Surface trắng tối giản, phân nhóm dễ quét mắt */}
      <div className="flex flex-col gap-3">
        {filteredDocuments.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-black/[0.08] dark:border-white/[0.1] bg-white/70 dark:bg-white/[0.02] p-8 text-center animate-in fade-in duration-150 motion-reduce:animate-none">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-neutral-100 dark:bg-neutral-800 border border-black/[0.06] dark:border-white/[0.08] text-neutral-400 mb-3">
              {deferredSearchQuery.trim().length > 0 || formatFilter !== "all" ? (
                <Layers aria-hidden="true" className="h-6 w-6 text-indigo-500" />
              ) : sourceFilter === "web" ? (
                <Link2 aria-hidden="true" className="h-6 w-6 text-sky-500" />
              ) : (
                <FileText aria-hidden="true" className="h-6 w-6 text-rose-500" />
              )}
            </div>
            <p className="text-sm font-semibold font-heading text-neutral-900 dark:text-white">
              {deferredSearchQuery.trim().length > 0 || formatFilter !== "all"
                ? "Không tìm thấy nguồn tri thức phù hợp"
                : sourceFilter === "web"
                  ? "Chưa có liên kết web nào"
                  : "Chưa có tài liệu nào"}
            </p>
            <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
              {deferredSearchQuery.trim().length > 0
                ? `Không có nguồn nào khớp với “${deferredSearchQuery.trim()}”${sourceFilter !== "all" || formatFilter !== "all" ? " trong bộ lọc hiện tại" : ""}.`
                : formatFilter !== "all"
                  ? "Không có tài liệu nào thuộc định dạng đang chọn."
                  : sourceFilter === "web"
                    ? "Chưa có liên kết trang web nào được thêm vào phiên học này."
                    : "Chưa có tệp tài liệu nào trong phiên học này."}
            </p>
            <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2">
              {sourceFilter === "web" &&
                !deferredSearchQuery.trim() &&
                formatFilter === "all" &&
                webSources?.conversationId && (
                  <button
                    type="button"
                    onClick={() => webSources.openAddWebSourceModal("discover")}
                    className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 hover:bg-emerald-500/15 px-3.5 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 transition-[background-color,transform] duration-150 motion-reduce:transition-none active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 cursor-pointer"
                  >
                    <Link2 aria-hidden="true" className="h-3.5 w-3.5" />
                    <span>Thêm nguồn Web</span>
                  </button>
                )}

              {(deferredSearchQuery.trim().length > 0 ||
                sourceFilter !== "all" ||
                formatFilter !== "all" ||
                sortBy !== "newest") && (
                <button
                  type="button"
                  onClick={handleResetAllFilters}
                  className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-500/10 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer"
                >
                  <X aria-hidden="true" className="h-3.5 w-3.5" />
                  <span>Xóa bộ lọc ({documents.length})</span>
                </button>
              )}
            </div>
          </div>
        ) : (
          <>
            {groupedDocuments.documents.length > 0 && (
              <section aria-label="Nhóm Tài liệu" className="flex flex-col gap-2">
                <h3>
                  <button
                    type="button"
                    aria-expanded={isDocumentsExpanded}
                    aria-controls={`${knowledgeSourceSectionId}-documents`}
                    onClick={() => {
                      setMenuState(null);
                      setIsDocumentsExpanded((expanded) => !expanded);
                    }}
                    className="flex min-h-11 w-full items-center justify-between gap-3 rounded-xl border border-black/[0.06] bg-neutral-50/80 px-2.5 text-left shadow-2xs transition-colors duration-150 hover:bg-neutral-100 dark:border-white/[0.08] dark:bg-white/[0.03] dark:hover:bg-white/[0.06] motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 cursor-pointer"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-black/[0.05] bg-white text-neutral-600 dark:border-white/[0.08] dark:bg-white/[0.06] dark:text-neutral-300">
                        <ChevronDown
                          aria-hidden="true"
                          className={`h-3.5 w-3.5 transition-transform motion-reduce:transition-none ${
                            isDocumentsExpanded ? "" : "-rotate-90"
                          }`}
                        />
                      </span>
                      <FileText
                        aria-hidden="true"
                        className="h-4 w-4 shrink-0 text-neutral-500 dark:text-neutral-300"
                      />
                      <span className="text-[13px] leading-5 font-semibold tracking-[-0.01em] text-neutral-800 dark:text-neutral-100">
                        Tài liệu
                      </span>
                    </span>
                    <span className="inline-flex h-7 min-w-7 items-center justify-center rounded-full border border-black/[0.05] bg-white px-2 text-xs font-semibold tabular-nums text-neutral-600 dark:border-white/[0.08] dark:bg-white/[0.06] dark:text-neutral-300">
                      {groupedDocuments.documents.length}
                    </span>
                  </button>
                </h3>
                <div
                  id={`${knowledgeSourceSectionId}-documents`}
                  hidden={!isDocumentsExpanded}
                  className="overflow-hidden rounded-2xl border border-black/[0.06] dark:border-white/[0.08] bg-white dark:bg-[#161922] divide-y divide-black/[0.06] dark:divide-white/[0.06] shadow-2xs"
                >
                  {groupedDocuments.documents.map((doc) => (
                    <KnowledgeSourceRow
                      key={doc.id}
                      doc={doc}
                      isMenuOpen={menuState?.docId === doc.id}
                      isRetrying={retryingDocIds.has(doc.id)}
                      onOpenDocument={handleCardClick}
                      onRetryDocument={
                        onRetryDocument ? (d) => void handleRetryFailedDocument(d) : undefined
                      }
                      onOpenMenu={handleOpenRowMenu}
                    />
                  ))}
                </div>
              </section>
            )}

            {groupedDocuments.webLinks.length > 0 && (
              <section aria-label="Nhóm Nguồn Web" className="flex flex-col gap-2">
                <h3>
                  <button
                    type="button"
                    aria-expanded={isWebLinksExpanded}
                    aria-controls={`${knowledgeSourceSectionId}-web-links`}
                    onClick={() => {
                      setMenuState(null);
                      setIsWebLinksExpanded((expanded) => !expanded);
                    }}
                    className="flex min-h-11 w-full items-center justify-between gap-3 rounded-xl border border-black/[0.06] bg-neutral-50/80 px-2.5 text-left shadow-2xs transition-colors duration-150 hover:bg-neutral-100 dark:border-white/[0.08] dark:bg-white/[0.03] dark:hover:bg-white/[0.06] motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 cursor-pointer"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-black/[0.05] bg-white text-neutral-600 dark:border-white/[0.08] dark:bg-white/[0.06] dark:text-neutral-300">
                        <ChevronDown
                          aria-hidden="true"
                          className={`h-3.5 w-3.5 transition-transform motion-reduce:transition-none ${
                            isWebLinksExpanded ? "" : "-rotate-90"
                          }`}
                        />
                      </span>
                      <Globe
                        aria-hidden="true"
                        className="h-4 w-4 shrink-0 text-neutral-500 dark:text-neutral-300"
                      />
                      <span className="text-[13px] leading-5 font-semibold tracking-[-0.01em] text-neutral-800 dark:text-neutral-100">
                        Nguồn Web
                      </span>
                    </span>
                    <span className="inline-flex h-7 min-w-7 items-center justify-center rounded-full border border-black/[0.05] bg-white px-2 text-xs font-semibold tabular-nums text-neutral-600 dark:border-white/[0.08] dark:bg-white/[0.06] dark:text-neutral-300">
                      {groupedDocuments.webLinks.length}
                    </span>
                  </button>
                </h3>
                <div
                  id={`${knowledgeSourceSectionId}-web-links`}
                  hidden={!isWebLinksExpanded}
                  className="overflow-hidden rounded-2xl border border-black/[0.06] dark:border-white/[0.08] bg-white dark:bg-[#161922] divide-y divide-black/[0.06] dark:divide-white/[0.06] shadow-2xs"
                >
                  {groupedDocuments.webLinks.map((doc) => (
                    <KnowledgeSourceRow
                      key={doc.id}
                      doc={doc}
                      isMenuOpen={menuState?.docId === doc.id}
                      isRetrying={retryingDocIds.has(doc.id)}
                      onOpenDocument={handleCardClick}
                      onRetryDocument={
                        onRetryDocument ? (d) => void handleRetryFailedDocument(d) : undefined
                      }
                      onOpenMenu={handleOpenRowMenu}
                    />
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </div>
        </div>

        {/* Menu thao tác cho dòng nguồn tri thức */}
        <FloatingActionMenu
          isOpen={!!activeMenuDoc && !!menuState}
          position={menuState?.position ?? null}
          onClose={() => setMenuState(null)}
          widthClass="w-56"
          ariaLabel={
            activeMenuDoc
              ? `Hành động cho ${getDisplayDocumentTitle(activeMenuDoc.file_name)}`
              : "Hành động nguồn tri thức"
          }
        >
          {activeMenuDoc && (
            <>
              {!activeMenuIsWebHtml && activeMenuDocCanPreview && (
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

              {activeMenuWebUrl && (
                <FloatingActionMenuItem
                  icon={<ExternalLink className="h-4 w-4" />}
                  onClick={() => {
                    const sourceUrl = activeMenuWebUrl;
                    setMenuState(null);
                    window.open(sourceUrl, "_blank", "noopener,noreferrer");
                  }}
                >
                  {activeMenuIsWebHtml ? "Mở trên trình duyệt" : "Mở trang gốc"}
                </FloatingActionMenuItem>
              )}

              {activeMenuIsWebHtml && activeMenuWebUrl && (
                <FloatingActionMenuItem
                  icon={<Copy className="h-4 w-4" />}
                  onClick={() => {
                    const sourceUrl = activeMenuWebUrl;
                    setMenuState(null);
                    void navigator.clipboard
                      ?.writeText(sourceUrl)
                      .then(() => {
                        onNotify?.("success", "Đã sao chép liên kết web.");
                      })
                      .catch(() => {
                        onNotify?.("error", "Không thể sao chép liên kết.");
                      });
                  }}
                >
                  Sao chép liên kết
                </FloatingActionMenuItem>
              )}

              {onRetryDocument &&
                (activeMenuDoc.ocr_status === "failed" ||
                  activeMenuDoc.embed_status === "failed") && (
                  <FloatingActionMenuItem
                    icon={<RotateCcw className="h-4 w-4" />}
                    onClick={() => {
                      const doc = activeMenuDoc;
                      setMenuState(null);
                      void handleRetryFailedDocument(doc);
                    }}
                  >
                    Thử lại xử lý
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
                  {activeMenuIsWebHtml ? "Đổi tên liên kết" : "Đổi tên tài liệu"}
                </FloatingActionMenuItem>
              )}

              {!activeMenuIsWebHtml && onDownload && (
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
                {activeMenuIsWebHtml ? "Xóa liên kết" : "Xóa tài liệu"}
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

        {/* Modal đổi tên nguồn tri thức */}
        {onRename && renamingDoc && (
          <RenameDocumentModal
            isOpen={!!renamingDoc}
            currentFileName={renamingDoc.file_name}
            hideExtensionBadge={isWebHtmlPageDocument(renamingDoc)}
            onClose={() => setRenamingDoc(null)}
            onSubmit={async (nextFileName) => {
              await onRename(renamingDoc.id, nextFileName);
              const display = isWebHtmlPageDocument(renamingDoc)
                ? getDisplayDocumentTitle(nextFileName)
                : nextFileName;
              onNotify?.("success", `Đã đổi tên thành "${display}".`);
            }}
          />
        )}

        {/* Modal xác nhận xóa chuẩn Apple Destructive Alert (ConfirmDialog dùng chung) */}
        <ConfirmDialog
          isOpen={!!deletingId}
          title="Xác nhận xóa nguồn tri thức"
          description="Bạn có chắc chắn muốn xóa nguồn này không? Dữ liệu gốc và toàn bộ chỉ mục AI liên quan sẽ bị xóa vĩnh viễn."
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
