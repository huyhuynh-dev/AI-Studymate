"use client";

import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { createPluginRegistration } from "@embedpdf/core";
import { EmbedPDF, useDocumentState } from "@embedpdf/core/react";
import { usePdfiumEngine } from "@embedpdf/engines/react";
import {
  DocumentContent,
  DocumentManagerPluginPackage,
} from "@embedpdf/plugin-document-manager/react";
import {
  Viewport,
  ViewportPluginPackage,
  useViewportCapability,
  useViewportElement,
} from "@embedpdf/plugin-viewport/react";
import {
  Scroller,
  ScrollPluginPackage,
  useScroll,
  useScrollCapability,
} from "@embedpdf/plugin-scroll/react";
import {
  RenderLayer,
  RenderPluginPackage,
} from "@embedpdf/plugin-render/react";
import {
  InteractionManagerPluginPackage,
  PagePointerProvider,
} from "@embedpdf/plugin-interaction-manager/react";
import {
  SelectionPluginPackage,
  SelectionLayer,
  useSelectionCapability,
} from "@embedpdf/plugin-selection/react";
import {
  HistoryPluginPackage,
  useHistoryCapability,
} from "@embedpdf/plugin-history/react";
import {
  AnnotationPluginPackage,
  AnnotationLayer,
  useAnnotation,
  AnnotationSelectionMenuProps,
} from "@embedpdf/plugin-annotation/react";
import {
  ZoomPluginPackage,
  ZoomMode,
  useZoom,
  ZoomGestureWrapper,
} from "@embedpdf/plugin-zoom/react";
import {
  ExportPluginPackage,
  useExport,
} from "@embedpdf/plugin-export/react";

import {
  ChevronLeft,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Minimize2,
  MoveHorizontal,
  FileText,
  Highlighter,
  Underline,
  Strikethrough,
  StickyNote,
  PenTool,
  MousePointer,
  Copy,
  Check,
  Trash2,
  Undo2,
  Redo2,
  Save,
  Loader2,
  AlertCircle,
  ListTree,
} from "lucide-react";

import type { DocumentItem, DocumentStatus } from "@/types";
import { documentsApi } from "@/services/documents.api";
import { useFocusMode } from "@/components/layout";
import { useCitationNavigation } from "@/contexts/CitationNavigationContext";
import { useWorkspaceContextStore } from "@/contexts/WorkspaceContextProvider";
import { useDocumentMastery } from "@/hooks/useLearningAnalytics";
import { calcBoxPixels } from "@/lib/pdf-coordinates";
import {
  resolveVisiblePageFromOffsets,
  resolveVisiblePageFromRects,
} from "./shared/page-viewport-tracker.helper";
import TocMasterySidebar from "./TocMasterySidebar";
import { PdfSelectionMenu } from "./pdf/PdfSelectionMenu";

export interface DocumentPdfViewerProps {
  document: DocumentItem;
  onClose: () => void;
  onDocumentUpdated?: (doc: DocumentItem) => void;
  onCreateTargetedQuiz?: (opts: {
    chunkIds: string[];
    sectionTitle: string;
  }) => void;
  /** Trang ban đầu cần cuộn tới khi khôi phục trạng thái (1-based) */
  initialPage?: number;
  /** Callback báo cáo trang hiện tại (1-based) khi người dùng cuộn/lật trang */
  onPageChange?: (page: number) => void;
  /** Chế độ đọc gọn nhẹ khi mượn chỗ RightSidebar để đối chiếu nguồn nhanh */
  compactReaderMode?: boolean;
  isExternalFullscreen?: boolean;
  onToggleExternalFullscreen?: () => void;
  className?: string;
}

interface PdfToolbarProps {
  documentId: string;
  backendDocumentId: string;
  fileName: string;
  initialContentVersion: number;
  initialIndexedVersion: number;
  initialEmbedStatus: DocumentStatus;
  initialSyncError?: string | null;
  onDocumentUpdated?: (doc: DocumentItem) => void;
  onClose: () => void;
  isTocOpen: boolean;
  onToggleToc: () => void;
  compactReaderMode?: boolean;
  isExternalFullscreen?: boolean;
  onToggleExternalFullscreen?: () => void;
}

/**
 * Thanh công cụ hợp nhất (Unified Apple Header & Toolbar):
 * Chuẩn Apple HIG: Thẻ Pill mờ kính (Backdrop Blur), nút bo tròn Squircle,
 * các công cụ Highlight/Ghi chú với màu sắc sematic tinh tế, nút lưu R2 và điều khiển Focus Mode.
 */
function PdfToolbar({
  documentId,
  backendDocumentId,
  fileName,
  initialContentVersion,
  initialIndexedVersion,
  initialEmbedStatus,
  initialSyncError = null,
  onDocumentUpdated,
  onClose,
  isTocOpen,
  onToggleToc,
  compactReaderMode = false,
  isExternalFullscreen = false,
  onToggleExternalFullscreen,
}: PdfToolbarProps) {
  const { mastery } = useDocumentMastery(backendDocumentId, true);
  const { provides: zoom, state: zoomState } = useZoom(documentId);
  const { provides: viewport } = useViewportCapability();
  const { provides: annotationApi, state: annotationState } = useAnnotation(documentId);
  const { provides: exportApi } = useExport(documentId);
  const { provides: selectionCapability } = useSelectionCapability();
  const { provides: historyCapability } = useHistoryCapability();
  const { isFocusMode, toggleFocusMode, setFocusMode } = useFocusMode();
  const effectiveFullscreen = compactReaderMode ? isExternalFullscreen : isFocusMode;
  const handleToggleFullscreen = compactReaderMode
    ? onToggleExternalFullscreen
    : toggleFocusMode;

  const [hasSelection, setHasSelection] = useState(false);
  const [copied, setCopied] = useState(false);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);

  const [hasUnsavedHistoryChanges, setHasUnsavedHistoryChanges] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [docContentVersion, setDocContentVersion] = useState(initialContentVersion);
  const [docIndexedVersion, setDocIndexedVersion] = useState(initialIndexedVersion);
  const [docEmbedStatus, setDocEmbedStatus] = useState<DocumentStatus>(initialEmbedStatus);
  const [docSyncError, setDocSyncError] = useState<string | null>(initialSyncError);

  // Suy luận trạng thái thay đổi chưa lưu từ lịch sử hoặc pending changes của Annotation
  const hasUnsavedChanges = hasUnsavedHistoryChanges || Boolean(annotationState?.hasPendingChanges);

  const activeToolId = annotationState?.activeToolId ?? null;
  const hasSelectedAnnotation = (annotationState?.selectedUids?.length ?? 0) > 0;

  // Theo dõi trạng thái bôi đen văn bản của tài liệu hiện tại
  useEffect(() => {
    if (!selectionCapability) return;
    const scope = selectionCapability.forDocument(documentId);
    return scope.onSelectionChange((selection) => {
      setHasSelection(!!selection);
    });
  }, [selectionCapability, documentId]);

  // Theo dõi trạng thái Undo / Redo và phát hiện thay đổi chưa lưu của lịch sử Annotation
  useEffect(() => {
    if (!historyCapability) return;
    const scope = historyCapability.forDocument(documentId);
    return scope.onHistoryChange(() => {
      setCanUndo(scope.canUndo());
      setCanRedo(scope.canRedo());
      setHasUnsavedHistoryChanges(true);
      setSaveSuccess(false);
    });
  }, [historyCapability, documentId]);

  const initialZoomAppliedRef = useRef(false);

  // Chỉ khởi tạo zoom sau khi viewport EmbedPDF đã mount và có metrics hợp lệ.
  useEffect(() => {
    if (!zoom || !viewport || initialZoomAppliedRef.current) return;

    const viewportScope = viewport.forDocument(documentId);
    const initializeZoom = () => {
      if (initialZoomAppliedRef.current) return;

      const metrics = viewportScope.getMetrics();
      if (
        viewport.isViewportMounted(documentId) &&
        metrics.clientWidth > 0 &&
        metrics.clientHeight > 0
      ) {
        zoom.requestZoom(compactReaderMode ? ZoomMode.FitWidth : 1);
        initialZoomAppliedRef.current = true;
      }
    };

    initializeZoom();
    return viewport.onViewportResize((event) => {
      if (event.documentId === documentId) {
        initializeZoom();
      }
    });
  }, [documentId, viewport, zoom, compactReaderMode]);

  const handleCopySelection = useCallback(() => {
    if (!selectionCapability || !hasSelection) return;
    selectionCapability.forDocument(documentId).copyToClipboard();
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }, [selectionCapability, documentId, hasSelection]);

  const handleDeleteSelectedAnnotation = useCallback(() => {
    if (!annotationApi) return;
    const selected = annotationApi.getSelectedAnnotation();
    if (selected) {
      annotationApi.deleteAnnotation(selected.object.pageIndex, selected.object.id);
    }
  }, [annotationApi]);

  const handleSaveToR2 = useCallback(async () => {
    if (!exportApi || isSaving) return;
    setIsSaving(true);
    setSaveError(null);
    setSaveSuccess(false);

    try {
      // Đảm bảo mọi thay đổi annotation đang chọn/gõ đều được commit vào PDFium trước khi xuất file
      if (annotationApi) {
        annotationApi.deselectAnnotation();
        await annotationApi.commit().toPromise();
      }

      // 1. Xuất dữ liệu PDF nhị phân (đã nhúng toàn bộ Highlight & Ghi chú) dưới dạng ArrayBuffer
      const arrayBuffer = await exportApi.saveAsCopy().toPromise();

      // 2. Chuyển đổi ArrayBuffer sang đối tượng File chuẩn PDF
      const blob = new Blob([arrayBuffer], { type: "application/pdf" });
      const updatedFile = new File([blob], fileName, {
        type: "application/pdf",
      });

      // 3. Lấy Presigned PUT URL để ghi đè lên đúng storage_key hiện tại trên Cloudflare R2
      const { uploadUrl } = await documentsApi.getOverwriteUrl(backendDocumentId);

      // 4. Ghi đè tệp PDF trực tiếp lên Cloudflare R2
      await documentsApi.uploadToR2(uploadUrl, updatedFile);

      // 5. Đồng bộ lại dung lượng tệp mới trong cơ sở dữ liệu (kích hoạt re-index tăng dần Phương án 2)
      const updatedDoc = await documentsApi.completeOverwrite(backendDocumentId);
      setDocContentVersion(updatedDoc.content_version ?? docContentVersion + 1);
      setDocIndexedVersion(updatedDoc.indexed_version ?? docIndexedVersion);
      setDocEmbedStatus(updatedDoc.embed_status);
      setDocSyncError(updatedDoc.sync_error ?? null);
      onDocumentUpdated?.(updatedDoc);

      setHasUnsavedHistoryChanges(false);
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 2500);
    } catch (err: unknown) {
      console.error("Lỗi khi lưu tài liệu PDF lên R2:", err);
      const errorObj = err as { response?: { data?: { message?: string } }; message?: string };
      setSaveError(
        errorObj?.response?.data?.message || errorObj?.message || "Không thể lưu thay đổi"
      );
      setTimeout(() => setSaveError(null), 4000);
    } finally {
      setIsSaving(false);
    }
  }, [
    exportApi,
    isSaving,
    annotationApi,
    fileName,
    backendDocumentId,
    docContentVersion,
    docIndexedVersion,
    onDocumentUpdated,
  ]);

  const isPdfAiSyncing =
    docEmbedStatus === "pending" ||
    docEmbedStatus === "processing" ||
    (docEmbedStatus !== "failed" && docContentVersion > docIndexedVersion);

  useEffect(() => {
    if (!isPdfAiSyncing) return;
    let cancelled = false;

    const timer = setInterval(() => {
      void documentsApi
        .getById(backendDocumentId)
        .then((latest) => {
          if (cancelled) return;
          setDocContentVersion(latest.content_version ?? 1);
          setDocIndexedVersion(latest.indexed_version ?? 0);
          setDocEmbedStatus(latest.embed_status);
          setDocSyncError(latest.sync_error ?? null);
          onDocumentUpdated?.(latest);
        })
        .catch(() => {});
    }, 3000);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [backendDocumentId, isPdfAiSyncing, onDocumentUpdated]);

  const handleToggleTool = (toolId: string | null) => {
    if (!annotationApi) return;
    if (toolId === null) {
      annotationApi.setActiveTool(null);
      return;
    }
    annotationApi.setActiveTool(activeToolId === toolId ? null : toolId);
  };

  // Phím tắt:
  // - Ctrl+S / Cmd+S: Lưu các chỉnh sửa PDF đè lên Cloudflare R2
  // - Ctrl+C / Cmd+C: Sao chép văn bản đang bôi đen
  // - Delete / Backspace: Xoá Highlight/Ghi chú đang chọn
  // - Escape: Tắt công cụ vẽ hiện tại -> Nếu không bật công cụ vẽ và đang ở Focus Mode thì thoát Focus Mode
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditingInput =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable);

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        handleSaveToR2();
      } else if (
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === "c" &&
        hasSelection &&
        !isEditingInput
      ) {
        e.preventDefault();
        handleCopySelection();
      } else if (
        (e.key === "Delete" || e.key === "Backspace") &&
        hasSelectedAnnotation &&
        !isEditingInput
      ) {
        e.preventDefault();
        handleDeleteSelectedAnnotation();
      } else if (e.key === "Escape" && !isEditingInput) {
        if (activeToolId !== null) {
          e.stopPropagation();
          annotationApi?.setActiveTool(null);
        } else if (!compactReaderMode && isFocusMode) {
          e.stopPropagation();
          setFocusMode(false);
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    hasSelection,
    hasSelectedAnnotation,
    activeToolId,
    isFocusMode,
    compactReaderMode,
    handleSaveToR2,
    handleCopySelection,
    handleDeleteSelectedAnnotation,
    annotationApi,
    setFocusMode,
  ]);

  const annotationTools = [
    {
      id: "highlight",
      label: "Highlight văn bản",
      icon: Highlighter,
      activeColor: "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30",
    },
    {
      id: "underline",
      label: "Gạch chân văn bản",
      icon: Underline,
      activeColor: "bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border-indigo-500/30",
    },
    {
      id: "strikeout",
      label: "Gạch ngang văn bản",
      icon: Strikethrough,
      activeColor: "bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30",
    },
    {
      id: "freeText",
      label: "Thêm hộp ghi chú chữ (Nhấp vào trang để viết)",
      icon: StickyNote,
      activeColor: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30",
    },
    {
      id: "ink",
      label: "Bút vẽ ghi chú tự do",
      icon: PenTool,
      activeColor: "bg-purple-500/15 text-purple-600 dark:text-purple-400 border-purple-500/30",
    },
  ];

  const zoomPercentage = zoomState?.currentZoomLevel
    ? Math.round(zoomState.currentZoomLevel * 100)
    : 100;

  return (
    <div className="flex min-h-13 flex-wrap items-center justify-between gap-2 border-b border-black/[0.06] dark:border-white/[0.08] bg-white/90 dark:bg-[#12151C]/90 backdrop-blur-md px-3 py-2 sm:px-4 sm:py-2.5 shadow-2xs shrink-0 z-10 transition-colors">
      {/* Cụm Trái: Nút Đóng nguồn / Quay lại Apple Pill + Tên tài liệu */}
      <div className="flex items-center gap-2 min-w-0 flex-1">
        <button
          type="button"
          onClick={onClose}
          aria-label={compactReaderMode ? "Đóng trình xem nguồn" : "Quay lại danh sách tài liệu"}
          title={compactReaderMode ? "Đóng trình xem nguồn và quay lại Trợ lý AI" : "Quay lại danh sách tài liệu"}
          className="inline-flex h-9 sm:h-8 items-center gap-1.5 rounded-full border border-black/[0.08] dark:border-white/[0.1] bg-white/80 dark:bg-white/[0.06] px-3 text-xs font-semibold text-neutral-700 dark:text-neutral-200 shadow-2xs transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none hover:bg-neutral-50 dark:hover:bg-white/[0.1] hover:text-indigo-600 dark:hover:text-indigo-400 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer whitespace-nowrap shrink-0"
        >
          <ChevronLeft aria-hidden="true" className="h-4 w-4" />
          <span>{compactReaderMode ? "Đóng nguồn" : "Quay lại"}</span>
        </button>

        <div
          className={`${
            compactReaderMode ? "flex max-w-[180px]" : "hidden xl:flex max-w-[200px]"
          } items-center gap-1.5 min-w-0 rounded-full bg-neutral-100/80 dark:bg-white/[0.06] px-2.5 py-1 border border-black/[0.04] dark:border-white/[0.06]`}
        >
          <span className="rounded-[4px] bg-rose-500/10 border border-rose-500/20 px-1 py-0.2 text-[9px] font-black text-rose-600 dark:text-rose-400 shrink-0">
            PDF
          </span>
          <span
            title={fileName}
            className="truncate text-xs font-medium text-neutral-700 dark:text-neutral-300"
          >
            {fileName}
          </span>
        </div>
      </div>

      {/* Cụm Giữa: Chế độ Con trỏ, Sao chép & Công cụ Highlight / Ghi chú (ẩn trong compactReaderMode) */}
      {!compactReaderMode && (
      <div className="flex items-center gap-1">
        {/* Nút Con trỏ */}
        <button
          type="button"
          onClick={() => handleToggleTool(null)}
          aria-label="Chế độ Con trỏ và Bôi đen văn bản"
          aria-pressed={activeToolId === null}
          title="Chế độ Con trỏ & Bôi đen văn bản"
          className={`flex h-9 w-9 sm:h-8 sm:w-8 items-center justify-center rounded-full border text-xs font-medium transition-[background-color,border-color,color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer ${
            activeToolId === null
              ? "border-indigo-500/30 bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 shadow-2xs"
              : "border-transparent text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-white/[0.08] hover:text-neutral-900 dark:hover:text-white"
          }`}
        >
          <MousePointer aria-hidden="true" className="h-4 w-4" />
        </button>

        {/* Nút Sao chép */}
        <button
          type="button"
          onClick={handleCopySelection}
          disabled={!hasSelection && !copied}
          aria-label={copied ? "Đã sao chép văn bản" : "Sao chép văn bản đang bôi đen"}
          title={
            hasSelection
              ? "Sao chép văn bản đang bôi đen (Ctrl+C)"
              : "Bôi đen văn bản trên PDF để sao chép"
          }
          className={`inline-flex h-9 sm:h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-[background-color,border-color,color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] ${
            copied
              ? "border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 cursor-default"
              : hasSelection
                ? "border-indigo-600 bg-[#4F46E5] text-white shadow-2xs hover:bg-[#4338CA] cursor-pointer"
                : "border-black/[0.04] dark:border-white/[0.06] bg-neutral-100/50 dark:bg-white/[0.03] text-neutral-400 dark:text-neutral-600 cursor-not-allowed"
          }`}
        >
          {copied ? (
            <>
              <Check aria-hidden="true" className="h-3.5 w-3.5" />
              <span>Đã chép</span>
            </>
          ) : (
            <>
              <Copy aria-hidden="true" className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Sao chép</span>
            </>
          )}
        </button>

        <div className="mx-1 h-5 w-px bg-black/[0.08] dark:bg-white/[0.1]" aria-hidden="true" />

        {/* Công cụ Highlight & Ghi chú */}
        <div className="flex items-center gap-0.5">
          {annotationTools.map((tool) => {
            const Icon = tool.icon;
            const isActive = activeToolId === tool.id;
            return (
              <button
                key={tool.id}
                type="button"
                onClick={() => handleToggleTool(tool.id)}
                aria-label={tool.label}
                aria-pressed={isActive}
                title={tool.label}
                className={`flex h-9 w-9 sm:h-8 sm:w-8 items-center justify-center rounded-full border transition-[background-color,border-color,color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer ${
                  isActive
                    ? `${tool.activeColor} shadow-2xs`
                    : "border-transparent text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-white/[0.08] hover:text-neutral-900 dark:hover:text-white"
                }`}
              >
                <Icon aria-hidden="true" className="h-4 w-4" />
              </button>
            );
          })}
        </div>

        <div className="mx-1 h-5 w-px bg-black/[0.08] dark:bg-white/[0.1]" aria-hidden="true" />

        {/* Hoàn tác / Làm lại & Xoá Annotation */}
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => historyCapability?.forDocument(documentId).undo()}
            disabled={!canUndo}
            aria-label="Hoàn tác (Undo)"
            title="Hoàn tác (Undo)"
            className="flex h-9 w-9 sm:h-8 sm:w-8 items-center justify-center rounded-full text-neutral-600 dark:text-neutral-400 transition-colors hover:bg-neutral-100 dark:hover:bg-white/[0.08] hover:text-neutral-900 dark:hover:text-white disabled:opacity-30 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer"
          >
            <Undo2 aria-hidden="true" className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => historyCapability?.forDocument(documentId).redo()}
            disabled={!canRedo}
            aria-label="Làm lại (Redo)"
            title="Làm lại (Redo)"
            className="flex h-9 w-9 sm:h-8 sm:w-8 items-center justify-center rounded-full text-neutral-600 dark:text-neutral-400 transition-colors hover:bg-neutral-100 dark:hover:bg-white/[0.08] hover:text-neutral-900 dark:hover:text-white disabled:opacity-30 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer"
          >
            <Redo2 aria-hidden="true" className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={handleDeleteSelectedAnnotation}
            disabled={!hasSelectedAnnotation}
            aria-label="Xoá Highlight hoặc Ghi chú đang chọn"
            title={
              hasSelectedAnnotation
                ? "Xoá Highlight / Ghi chú đang chọn (Delete)"
                : "Chọn một Highlight hoặc Ghi chú để xoá"
            }
            className={`flex h-9 w-9 sm:h-8 sm:w-8 items-center justify-center rounded-full border transition-[background-color,border-color,color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] ${
              hasSelectedAnnotation
                ? "border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 cursor-pointer"
                : "border-transparent text-neutral-300 dark:text-neutral-700 cursor-not-allowed"
            }`}
          >
            <Trash2 aria-hidden="true" className="h-4 w-4" />
          </button>
        </div>

        <div className="mx-1 h-5 w-px bg-black/[0.08] dark:bg-white/[0.1]" aria-hidden="true" />

        {/* Nút Lưu chỉnh sửa đè lên Cloudflare R2 */}
        <button
          type="button"
          onClick={handleSaveToR2}
          disabled={!exportApi || isSaving}
          aria-label="Lưu thay đổi PDF lên đám mây"
          title={
            saveError
              ? `Lỗi lưu: ${saveError} (Nhấn để thử lại)`
              : hasUnsavedChanges
                ? "Lưu các Highlight & Ghi chú lên đám mây (Ctrl+S)"
                : "Lưu tài liệu PDF lên đám mây (Ctrl+S)"
          }
          className={`relative inline-flex h-9 sm:h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-[background-color,border-color,color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] ${
            isSaving
              ? "border-indigo-500/30 bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 cursor-wait"
              : saveError
                ? "border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 cursor-pointer"
                : saveSuccess
                  ? "border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 cursor-default"
                  : hasUnsavedChanges
                    ? "border-indigo-600 bg-[#4F46E5] text-white shadow-2xs hover:bg-[#4338CA] cursor-pointer"
                    : "border-black/[0.08] dark:border-white/[0.1] bg-white dark:bg-white/[0.06] text-neutral-700 dark:text-neutral-200 hover:border-indigo-500/30 hover:bg-indigo-500/10 hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer disabled:opacity-40 disabled:pointer-events-none"
          }`}
        >
          {isSaving ? (
            <>
              <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" />
              <span className="hidden sm:inline">Đang lưu…</span>
            </>
          ) : saveError ? (
            <>
              <AlertCircle aria-hidden="true" className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Lỗi lưu</span>
            </>
          ) : saveSuccess ? (
            <>
              <Check aria-hidden="true" className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Đã lưu</span>
            </>
          ) : (
            <>
              <Save aria-hidden="true" className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Lưu</span>
              {hasUnsavedChanges && (
                <span
                  aria-label="Có thay đổi chưa lưu"
                  className="h-1.5 w-1.5 rounded-full bg-amber-400 ring-2 ring-white/50"
                />
              )}
            </>
          )}
        </button>

        {/* Tầng 2: Chỉ báo đồng bộ AI tăng dần (Phương án 2) cho PDF Overwrite */}
        {docEmbedStatus === "failed" ? (
          <span
            title={docSyncError || "Lỗi đồng bộ chỉ mục AI"}
            className="hidden md:inline-flex h-7 items-center gap-1 rounded-full border border-orange-500/30 bg-orange-500/10 px-2 text-[11px] font-semibold text-orange-700 dark:text-orange-400 cursor-help"
          >
            <AlertCircle aria-hidden="true" className="h-3 w-3" />
            <span>Lỗi Sync AI</span>
          </span>
        ) : isPdfAiSyncing ? (
          <span
            title="Đang cập nhật chỉ mục Vector AI theo bản PDF mới nhất"
            className="hidden md:inline-flex h-7 items-center gap-1 rounded-full border border-purple-500/25 bg-purple-500/10 px-2 text-[11px] font-semibold text-purple-700 dark:text-purple-300"
          >
            <Loader2 aria-hidden="true" className="h-3 w-3 animate-spin motion-reduce:animate-none" />
            <span>Đang đồng bộ AI…</span>
          </span>
        ) : null}
      </div>
      )}

      {/* Cụm Phải: Segmented Zoom Pill & Nút Focus Mode */}
      <div className="flex items-center gap-1.5">
        {zoom && (
          <div className="flex items-center gap-0.5 rounded-full border border-black/[0.08] dark:border-white/[0.1] bg-neutral-100/80 dark:bg-white/[0.05] p-0.5">
            <button
              type="button"
              onClick={() => zoom.zoomOut()}
              aria-label="Thu nhỏ PDF"
              title="Thu nhỏ"
              className="flex h-7 w-7 items-center justify-center rounded-full text-neutral-600 dark:text-neutral-400 transition-colors hover:bg-white dark:hover:bg-white/[0.1] hover:text-neutral-900 dark:hover:text-white hover:shadow-2xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer"
            >
              <ZoomOut aria-hidden="true" className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={() => zoom.requestZoom(1)}
              aria-label={`Tỉ lệ phóng ${zoomPercentage}%, nhấn để đặt lại 100%`}
              title="Đặt lại 100%"
              className="min-w-[44px] rounded-full px-1.5 py-1 text-center font-mono tabular-nums text-xs font-semibold text-neutral-700 dark:text-neutral-300 transition-colors hover:bg-white dark:hover:bg-white/[0.1] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer"
            >
              {zoomPercentage}%
            </button>

            <button
              type="button"
              onClick={() => zoom.zoomIn()}
              aria-label="Phóng to PDF"
              title="Phóng to"
              className="flex h-7 w-7 items-center justify-center rounded-full text-neutral-600 dark:text-neutral-400 transition-colors hover:bg-white dark:hover:bg-white/[0.1] hover:text-neutral-900 dark:hover:text-white hover:shadow-2xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer"
            >
              <ZoomIn aria-hidden="true" className="h-3.5 w-3.5" />
            </button>

            <div className="mx-0.5 h-4 w-px bg-black/[0.08] dark:bg-white/[0.1]" aria-hidden="true" />

            <button
              type="button"
              onClick={() => zoom.requestZoom(ZoomMode.FitWidth)}
              aria-label="Vừa chiều ngang khung hình"
              title="Vừa chiều ngang khung hình"
              className="flex h-7 w-7 items-center justify-center rounded-full text-neutral-600 dark:text-neutral-400 transition-colors hover:bg-white dark:hover:bg-white/[0.1] hover:text-indigo-600 dark:hover:text-indigo-400 hover:shadow-2xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer"
            >
              <MoveHorizontal aria-hidden="true" className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Nút bật/tắt Mục lục & Bản đồ nhiệt độ thuộc */}
        <button
          type="button"
          onClick={onToggleToc}
          aria-pressed={isTocOpen}
          aria-label="Mục lục và Bản đồ nhiệt độ thuộc bài"
          title="Mục lục & Bản đồ nhiệt độ thuộc bài"
          className={`relative inline-flex h-9 sm:h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-[background-color,border-color,color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer shrink-0 ${
            isTocOpen
              ? "border-indigo-600 bg-[#4F46E5] text-white shadow-2xs hover:bg-[#4338CA]"
              : "border-black/[0.08] dark:border-white/[0.1] bg-white/80 dark:bg-white/[0.06] text-neutral-700 dark:text-neutral-200 shadow-2xs hover:border-indigo-500/30 hover:bg-indigo-500/10 hover:text-indigo-600 dark:hover:text-indigo-400"
          }`}
        >
          <ListTree aria-hidden="true" className="h-3.5 w-3.5" />
          <span className="hidden lg:inline">Mục lục</span>
          {(mastery?.weakSectionsCount ?? 0) > 0 && (
            <span
              aria-label={`${mastery?.weakSectionsCount} mục yếu`}
              className="h-2 w-2 rounded-full bg-[#FF453A] ring-2 ring-white dark:ring-[#12151C]"
            />
          )}
        </button>

        {/* Nút Chế độ tập trung / Toàn màn hình */}
        {handleToggleFullscreen && (
          <button
            type="button"
            onClick={handleToggleFullscreen}
            aria-pressed={effectiveFullscreen}
            aria-label={effectiveFullscreen ? "Thu nhỏ về mặc định" : "Phóng to toàn màn hình"}
            title={
              effectiveFullscreen
                ? "Thu nhỏ về mặc định (Esc)"
                : "Phóng to toàn màn hình"
            }
            className={`flex h-9 w-9 sm:h-8 sm:w-8 items-center justify-center rounded-full border transition-[background-color,border-color,color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer ${
              effectiveFullscreen
                ? "border-indigo-600 bg-[#4F46E5] text-white shadow-xs hover:bg-[#4338CA]"
                : "border-black/[0.08] dark:border-white/[0.1] bg-white dark:bg-white/[0.06] text-neutral-700 dark:text-neutral-200 shadow-2xs hover:border-indigo-500/30 hover:bg-indigo-500/10 hover:text-indigo-600 dark:hover:text-indigo-400"
            }`}
          >
            {effectiveFullscreen ? (
              <Minimize2 aria-hidden="true" className="h-4 w-4" />
            ) : (
              <Maximize2 aria-hidden="true" className="h-4 w-4" />
            )}
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * Menu ngữ cảnh nhỏ xuất hiện ngay trên Highlight / Ghi chú khi người dùng click chọn annotation
 * Thiết kế chuẩn Apple Floating Pill
 */
function AnnotationQuickMenu({
  selected,
  context,
  menuWrapperProps,
  rect,
  documentId,
}: AnnotationSelectionMenuProps & { documentId: string }) {
  const { provides: annotationApi } = useAnnotation(documentId);

  if (!selected || context.structurallyLocked) return null;

  const handleDelete = (e: React.MouseEvent) => {
    e.stopPropagation();
    annotationApi?.deleteAnnotation(context.pageIndex, context.annotation.object.id);
  };

  return (
    <div {...menuWrapperProps}>
      <div
        style={{
          position: "absolute",
          top: rect.size.height + 6,
          left: Math.max(0, rect.size.width / 2 - 36),
          pointerEvents: "auto",
          cursor: "default",
          zIndex: 50,
        }}
      >
        <button
          type="button"
          onClick={handleDelete}
          aria-label="Xoá ghi chú"
          className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/20 bg-white/95 dark:bg-[#1E2330]/95 backdrop-blur-md px-3 py-1 text-xs font-semibold text-rose-600 dark:text-rose-400 shadow-lg hover:bg-rose-50 dark:hover:bg-rose-500/10 active:scale-[0.97] transition-[background-color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 cursor-pointer whitespace-nowrap"
        >
          <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
          <span>Xoá</span>
        </button>
      </div>
    </div>
  );
}

/**
 * Quản lý sự kiện Nhảy trang (Jump-to-Page) và Lắng nghe Click-outside để tắt Highlight
 * của hệ thống RAG Phase 2.
 */
function PdfCitationManager({
  documentId,
  backendDocumentId,
}: {
  documentId: string;
  backendDocumentId: string;
}) {
  const { provides: scroll } = useScroll(documentId);
  const {
    activeTarget,
    activeHighlight,
    consumeActiveTarget,
    setHighlight,
    clearHighlight,
  } = useCitationNavigation();

  // 1. Nhảy trang và thiết lập vùng tô sáng (Highlight Overlay) khi có activeTarget
  useEffect(() => {
    if (!activeTarget || !scroll) return;

    // Bỏ qua nếu lệnh trỏ tới tài liệu khác
    if (activeTarget.documentId && activeTarget.documentId !== backendDocumentId) {
      return;
    }

    const pageNo = activeTarget.pageNo || 1;
    const pageIndex = Math.max(0, pageNo - 1);
    const bboxes = Array.isArray(activeTarget.bboxes) ? activeTarget.bboxes : [];

    // Bước 1 (Đưa trang vào Viewport):
    // Gọi scrollToPage chuẩn của @embedpdf/plugin-scroll (không truyền pageCoordinates phức tạp)
    const triggerScroll = () => {
      try {
        scroll.scrollToPage({
          pageNumber: pageNo,
          behavior: "smooth",
        });
      } catch (err) {
        console.warn("[PdfCitationManager] scrollToPage warning:", err);
      }
    };

    triggerScroll();
    // Dự phòng khi scroller vừa mount chưa kịp tính layout hoặc virtualItems
    const retryTimer = setTimeout(triggerScroll, 80);

    // Thiết lập vùng tô sáng để CitationHighlightLayer hiển thị và thực hiện Bước 2
    if (bboxes.length > 0) {
      setHighlight({
        documentId: backendDocumentId,
        pageIndex,
        bboxes,
        createdAt: Date.now(),
      });
    } else {
      clearHighlight();
    }

    // Consume activeTarget sau khi đã xử lý để tránh lặp lại khi chuyển Tab
    consumeActiveTarget();

    return () => {
      clearTimeout(retryTimer);
    };
  }, [
    activeTarget,
    backendDocumentId,
    scroll,
    setHighlight,
    clearHighlight,
    consumeActiveTarget,
  ]);

  // 2. Lắng nghe sự kiện click ra ngoài để ẩn khung highlight
  useEffect(() => {
    if (!activeHighlight) return;

    const handlePointerDown = () => {
      // Bảo vệ: Bỏ qua nếu cú click xảy ra trong vòng 250ms đầu tiên (tránh bắt nhầm cú click mở trích dẫn)
      const elapsed = Date.now() - activeHighlight.createdAt;
      if (elapsed < 250) {
        return;
      }
      clearHighlight();
    };

    window.addEventListener("pointerdown", handlePointerDown, { capture: true });
    return () => {
      window.removeEventListener("pointerdown", handlePointerDown, { capture: true });
    };
  }, [activeHighlight, clearHighlight]);

  return null;
}

/**
 * Lớp phủ tô sáng (Highlight Overlay) đè lên trang PDF đang hiển thị trích dẫn RAG
 * Tự động cuộn thẳng tới DOM của khung Highlight đầu tiên bằng scrollIntoView (Bước 2)
 */
function CitationHighlightLayer({
  documentId,
  backendDocumentId,
  pageIndex,
  renderedWidth,
  renderedHeight,
}: {
  documentId: string;
  backendDocumentId: string;
  pageIndex: number;
  renderedWidth: number;
  renderedHeight: number;
}) {
  const { activeHighlight } = useCitationNavigation();
  const docState = useDocumentState(documentId);
  const firstBoxRef = useRef<HTMLDivElement | null>(null);

  const isCurrentPage = Boolean(
    activeHighlight &&
      activeHighlight.documentId === backendDocumentId &&
      activeHighlight.pageIndex === pageIndex &&
      Array.isArray(activeHighlight.bboxes) &&
      activeHighlight.bboxes.length > 0
  );

  // Bước 2: Cuộn thẳng tới DOM của Khung Highlight đầu tiên bằng scrollIntoView
  useEffect(() => {
    if (!isCurrentPage) return;

    const scrollToHighlight = () => {
      const el =
        firstBoxRef.current ||
        document.querySelector<HTMLElement>('[data-active-citation-highlight="true"]');
      if (el) {
        el.scrollIntoView({
          behavior: "smooth",
          block: "center",
          inline: "nearest",
        });
      }
    };

    // Chờ trang hoàn tất paint/layout và sau retryTimer (80ms) của Bước 1 để không bị ghi đè cuộn
    const timer = setTimeout(scrollToHighlight, 160);

    return () => clearTimeout(timer);
  }, [isCurrentPage, activeHighlight]);

  if (!isCurrentPage || !activeHighlight) {
    return null;
  }

  const pageSize = docState?.document?.pages[pageIndex]?.size;
  const pagePointWidth = pageSize?.width || 612;
  const pagePointHeight = pageSize?.height || 792;

  return (
    <div className="pointer-events-none absolute inset-0 z-30 overflow-hidden">
      {activeHighlight.bboxes.map((rawBox, idx) => {
        const box = calcBoxPixels(
          rawBox,
          pagePointWidth,
          pagePointHeight,
          renderedWidth,
          renderedHeight
        );
        if (!box) return null;

        const isFirst = idx === 0;

        return (
          <div
            key={idx}
            ref={isFirst ? firstBoxRef : undefined}
            data-active-citation-highlight={isFirst ? "true" : undefined}
            className="absolute rounded-md bg-amber-400/25 dark:bg-amber-400/30 ring-2 ring-amber-500/80 dark:ring-amber-400 shadow-[0_0_15px_rgba(245,158,11,0.25)] transition-all duration-300 animate-in fade-in zoom-in-95"
            style={{
              left: `${box.left}px`,
              top: `${box.top}px`,
              width: `${box.width}px`,
              height: `${box.height}px`,
            }}
          />
        );
      })}
    </div>
  );
}

function PdfWorkspaceContextBridge({
  documentId,
  backendDocumentId,
  fileName,
  initialPageCount,
  initialPage,
  onPageChange,
  compactReaderMode,
}: {
  documentId: string;
  backendDocumentId: string;
  fileName: string;
  initialPageCount?: number | null;
  initialPage?: number;
  onPageChange?: (page: number) => void;
  compactReaderMode?: boolean;
}) {
  const viewportElementRef = useViewportElement();
  const { state: scrollState, provides: scrollScope } = useScroll(documentId);
  const { provides: scrollProvides } = useScrollCapability();
  const { activeTarget } = useCitationNavigation();
  const docState = useDocumentState(documentId);
  const workspaceStore = useWorkspaceContextStore();

  const initialPageAppliedRef = useRef(false);
  const lastReportedRef = useRef<{
    docId: string;
    page: number;
    total?: number;
  } | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const latestDepsRef = useRef({
    scrollState,
    scrollScope,
    docState,
    workspaceStore,
    backendDocumentId,
    fileName,
    initialPageCount,
    initialPage,
    onPageChange,
    compactReaderMode,
  });

  useEffect(() => {
    latestDepsRef.current = {
      scrollState,
      scrollScope,
      docState,
      workspaceStore,
      backendDocumentId,
      fileName,
      initialPageCount,
      initialPage,
      onPageChange,
      compactReaderMode,
    };
  });

  useEffect(() => {
    lastReportedRef.current = null;
    initialPageAppliedRef.current = false;
  }, [backendDocumentId, documentId]);

  // Cuộn một lần tới trang đã lưu (chỉ khi không có lệnh nhảy trích dẫn tường minh)
  useEffect(() => {
    if (
      compactReaderMode ||
      !initialPage ||
      initialPage <= 1 ||
      initialPageAppliedRef.current ||
      activeTarget ||
      !scrollScope
    ) {
      return;
    }

    const jumpOnce = (allowMarkWithoutLayout = false) => {
      if (initialPageAppliedRef.current) return;
      try {
        const layout = scrollScope.getLayout();
        const hasLayout = Boolean(layout?.virtualItems && layout.virtualItems.length > 0);
        if (!hasLayout && !allowMarkWithoutLayout) {
          return;
        }
        scrollScope.scrollToPage({
          pageNumber: initialPage,
          behavior: "auto",
        });
        initialPageAppliedRef.current = true;
      } catch {
        if (allowMarkWithoutLayout) {
          initialPageAppliedRef.current = true;
        }
      }
    };

    jumpOnce(false);
    const unsubLayout = scrollProvides?.onLayoutReady?.((event) => {
      if (event.documentId === documentId) {
        jumpOnce(true);
      }
    });
    const t1 = window.setTimeout(() => jumpOnce(false), 100);
    const t2 = window.setTimeout(() => jumpOnce(false), 280);
    const t3 = window.setTimeout(() => jumpOnce(true), 600);

    return () => {
      unsubLayout?.();
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
    };
  }, [
    compactReaderMode,
    initialPage,
    activeTarget,
    scrollScope,
    scrollProvides,
    documentId,
  ]);

  const syncPageNow = useCallback(() => {
    const {
      scrollState: curScrollState,
      scrollScope: curScrollScope,
      docState: curDocState,
      workspaceStore: curStore,
      backendDocumentId: curBackendDocId,
      fileName: curFileName,
      initialPageCount: curInitialPageCount,
      initialPage: curInitialPage,
      onPageChange: curOnPageChange,
      compactReaderMode: isCompact,
    } = latestDepsRef.current;

    if (!curStore) return;

    const toPositiveInt = (val: unknown): number | undefined => {
      if (typeof val !== "number" || !Number.isFinite(val) || val < 1) {
        return undefined;
      }
      return Math.trunc(val);
    };

    let scopeTotalPages: number | undefined;
    let scopeCurrentPage: number | undefined;
    if (curScrollScope) {
      try {
        scopeTotalPages = toPositiveInt(curScrollScope.getTotalPages());
      } catch {
        // Bỏ qua nếu plugin state chưa khởi tạo xong
      }
      try {
        scopeCurrentPage = toPositiveInt(curScrollScope.getCurrentPage());
      } catch {
        // Bỏ qua nếu plugin state chưa khởi tạo xong
      }
    }

    const resolvedTotalPages =
      toPositiveInt(curDocState?.document?.pageCount) ??
      scopeTotalPages ??
      toPositiveInt(curScrollState?.totalPages) ??
      toPositiveInt(curInitialPageCount);

    const viewportEl = viewportElementRef?.current ?? null;
    let resolvedCurrentPage: number | null = null;

    // 1. Ưu tiên đo vị trí thực tế của các trang PDF đang render trong Viewport
    if (viewportEl) {
      const pageNodes = viewportEl.querySelectorAll<HTMLElement>(
        "[data-pdf-page-index]",
      );
      if (pageNodes.length > 0) {
        const pageRects: Array<{
          pageNumber: number;
          top: number;
          bottom: number;
        }> = [];
        pageNodes.forEach((node) => {
          const rawIdx = node.dataset.pdfPageIndex;
          const idx = rawIdx !== undefined ? Number.parseInt(rawIdx, 10) : Number.NaN;
          if (!Number.isFinite(idx) || idx < 0) return;
          const rect = node.getBoundingClientRect();
          if (rect.height <= 0) return;
          pageRects.push({
            pageNumber: idx + 1,
            top: rect.top,
            bottom: rect.bottom,
          });
        });

        const vpRect = viewportEl.getBoundingClientRect();
        resolvedCurrentPage = resolveVisiblePageFromRects(
          { top: vpRect.top, bottom: vpRect.bottom },
          pageRects,
          typeof window !== "undefined" ? window.innerHeight : undefined,
        );
      }

      // 2. Fallback qua virtualItems của ScrollPlugin khi DOM page chưa kịp gắn
      if (resolvedCurrentPage === null && curScrollScope) {
        try {
          const layout = curScrollScope.getLayout();
          const scale =
            typeof curDocState?.scale === "number" && curDocState.scale > 0
              ? curDocState.scale
              : 1;
          const offsetPages = (layout?.virtualItems ?? [])
            .map((item) => ({
              pageNumber: item.pageNumbers?.[0] ?? 0,
              top: item.y * scale,
              height: item.height * scale,
            }))
            .filter((p) => p.pageNumber >= 1 && p.height > 0);
          resolvedCurrentPage = resolveVisiblePageFromOffsets(
            viewportEl.scrollTop,
            viewportEl.clientHeight,
            offsetPages,
          );
        } catch {
          // Tiếp tục fallback cuối bên dưới
        }
      }
    }

    // 3. Fallback cuối qua trạng thái ScrollPlugin
    if (resolvedCurrentPage === null) {
      resolvedCurrentPage =
        scopeCurrentPage ?? toPositiveInt(curScrollState?.currentPage) ?? null;
    }

    if (resolvedCurrentPage === null || resolvedCurrentPage < 1) {
      return;
    }

    const clampedPage = resolvedTotalPages
      ? Math.min(Math.max(1, Math.trunc(resolvedCurrentPage)), resolvedTotalPages)
      : Math.trunc(resolvedCurrentPage);

    const prev = lastReportedRef.current;
    if (
      prev &&
      prev.docId === curBackendDocId &&
      prev.page === clampedPage &&
      prev.total === resolvedTotalPages
    ) {
      return;
    }

    lastReportedRef.current = {
      docId: curBackendDocId,
      page: clampedPage,
      total: resolvedTotalPages,
    };

    if (isCompact) {
      curStore.patchSidePanelPage(curBackendDocId, clampedPage);
    } else {
      curStore.patchDocumentsViewingDoc({
        documentId: curBackendDocId,
        fileName: curFileName,
        viewerKind: "pdf",
        currentPage: clampedPage,
        totalPages: resolvedTotalPages,
      });
      const awaitingInitialJump = Boolean(
        curInitialPage && curInitialPage > 1 && !initialPageAppliedRef.current,
      );
      if (!awaitingInitialJump) {
        curOnPageChange?.(clampedPage);
      }
    }
  }, [viewportElementRef]);

  const scheduleSync = useCallback(() => {
    if (typeof window === "undefined") return;
    if (rafIdRef.current !== null) return;
    rafIdRef.current = window.requestAnimationFrame(() => {
      rafIdRef.current = null;
      syncPageNow();
    });
  }, [syncPageNow]);

  useEffect(() => {
    scheduleSync();
  }, [
    scheduleSync,
    scrollState?.currentPage,
    scrollState?.totalPages,
    docState?.scale,
    docState?.document?.pageCount,
  ]);

  useEffect(() => {
    const viewportEl = viewportElementRef?.current ?? null;
    const unsubs: Array<() => void> = [];

    const handleDomEvent = () => scheduleSync();

    if (viewportEl) {
      viewportEl.addEventListener("scroll", handleDomEvent, { passive: true });
      viewportEl.addEventListener("scrollend", handleDomEvent, {
        passive: true,
      });
      unsubs.push(() => {
        viewportEl.removeEventListener("scroll", handleDomEvent);
        viewportEl.removeEventListener("scrollend", handleDomEvent);
      });

      if (typeof ResizeObserver !== "undefined") {
        const ro = new ResizeObserver(handleDomEvent);
        ro.observe(viewportEl);
        unsubs.push(() => ro.disconnect());
      }
    }

    if (typeof window !== "undefined") {
      window.addEventListener("scroll", handleDomEvent, {
        passive: true,
        capture: true,
      });
      window.addEventListener("resize", handleDomEvent, { passive: true });
      unsubs.push(() => {
        window.removeEventListener("scroll", handleDomEvent, { capture: true });
        window.removeEventListener("resize", handleDomEvent);
      });
    }

    if (scrollScope) {
      unsubs.push(scrollScope.onPageChange(handleDomEvent));
      unsubs.push(scrollScope.onScroll(handleDomEvent));
    }

    if (scrollProvides?.onLayoutReady) {
      unsubs.push(
        scrollProvides.onLayoutReady((event) => {
          if (event.documentId === documentId) {
            scheduleSync();
          }
        }),
      );
    }

    const immediateTimer = window.setTimeout(syncPageNow, 0);
    const settleTimer1 = window.setTimeout(syncPageNow, 150);
    const settleTimer2 = window.setTimeout(syncPageNow, 450);

    return () => {
      window.clearTimeout(immediateTimer);
      window.clearTimeout(settleTimer1);
      window.clearTimeout(settleTimer2);
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      for (const unsub of unsubs) {
        unsub();
      }
    };
  }, [
    documentId,
    viewportElementRef,
    scrollScope,
    scrollProvides,
    scheduleSync,
    syncPageNow,
  ]);

  return null;
}

function PdfTocSidebarBridge({
  documentId,
  backendDocumentId,
  onCreateTargetedQuiz,
  onClose,
}: {
  documentId: string;
  backendDocumentId: string;
  onCreateTargetedQuiz?: (opts: {
    chunkIds: string[];
    sectionTitle: string;
  }) => void;
  onClose: () => void;
}) {
  const { provides: scroll } = useScroll(documentId);
  const { navigateToDocumentCitation } = useCitationNavigation();

  const handleJumpToPage = useCallback(
    (pageNumber: number, bboxes?: unknown[]) => {
      const validBboxes =
        Array.isArray(bboxes) && bboxes.length > 0 ? bboxes : undefined;
      navigateToDocumentCitation({
        documentId: backendDocumentId,
        pageNo: pageNumber,
        bboxes: validBboxes,
      });

      if (!validBboxes) {
        try {
          scroll?.scrollToPage({ pageNumber, behavior: "smooth" });
        } catch (err) {
          console.warn("[PdfTocSidebarBridge] scrollToPage warning:", err);
        }
      }
    },
    [backendDocumentId, navigateToDocumentCitation, scroll]
  );

  return (
    <div className="absolute inset-y-0 left-0 z-30 flex sm:static sm:z-auto h-full max-w-[85vw]">
      <TocMasterySidebar
        documentId={backendDocumentId}
        onJumpToPage={handleJumpToPage}
        onCreateTargetedQuiz={onCreateTargetedQuiz}
        onClose={onClose}
      />
    </div>
  );
}

export default function DocumentPdfViewer({
  document,
  onClose,
  onDocumentUpdated,
  onCreateTargetedQuiz,
  initialPage,
  onPageChange,
  compactReaderMode = false,
  isExternalFullscreen = false,
  onToggleExternalFullscreen,
  className = "",
}: DocumentPdfViewerProps) {
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [isLoadingUrl, setIsLoadingUrl] = useState<boolean>(true);
  const [urlError, setUrlError] = useState<string | null>(null);
  const [isTocOpen, setIsTocOpen] = useState<boolean>(false);

  const { isFocusMode, toggleFocusMode } = useFocusMode();
  const effectiveFullscreen = compactReaderMode ? isExternalFullscreen : isFocusMode;
  const handleToggleFullscreen = compactReaderMode
    ? onToggleExternalFullscreen
    : toggleFocusMode;
  const { engine, isLoading: isEngineLoading, error: engineError } = usePdfiumEngine();

  const fetchPdfViewUrl = useCallback(async () => {
    setIsLoadingUrl(true);
    setUrlError(null);
    try {
      const res = await documentsApi.getViewUrl(document.id);
      setPdfUrl(res.downloadUrl);
    } catch (err: unknown) {
      console.error(`Không thể lấy URL PDF cho document ${document.id}:`, err);
      const errorObj = err as { response?: { data?: { message?: string } }; message?: string };
      setUrlError(
        errorObj?.response?.data?.message || errorObj?.message || "Không thể tải đường dẫn tài liệu PDF"
      );
    } finally {
      setIsLoadingUrl(false);
    }
  }, [document.id]);

  useEffect(() => {
    let ignore = false;
    documentsApi
      .getViewUrl(document.id)
      .then((res) => {
        if (!ignore) {
          setPdfUrl(res.downloadUrl);
          setIsLoadingUrl(false);
        }
      })
      .catch((err: unknown) => {
        if (!ignore) {
          console.error(`Không thể lấy URL PDF cho document ${document.id}:`, err);
          const errorObj = err as { response?: { data?: { message?: string } }; message?: string };
          setUrlError(
            errorObj?.response?.data?.message || errorObj?.message || "Không thể tải đường dẫn tài liệu PDF"
          );
          setIsLoadingUrl(false);
        }
      });
    return () => {
      ignore = true;
    };
  }, [document.id]);

  // Đăng ký các plugins của EmbedPDF Headless khi đã có URL tài liệu
  const plugins = useMemo(() => {
    if (!pdfUrl) return [];
    return [
      createPluginRegistration(DocumentManagerPluginPackage, {
        initialDocuments: [
          {
            url: pdfUrl,
            name: document.file_name,
          },
        ],
      }),
      createPluginRegistration(ViewportPluginPackage, {
        viewportGap: 16,
      }),
      createPluginRegistration(ScrollPluginPackage),
      createPluginRegistration(RenderPluginPackage),
      createPluginRegistration(InteractionManagerPluginPackage),
      createPluginRegistration(SelectionPluginPackage, {
        menuHeight: 44,
      }),
      createPluginRegistration(HistoryPluginPackage),
      createPluginRegistration(AnnotationPluginPackage, {
        annotationAuthor: "StudyMate User",
        autoCommit: true,
        deactivateToolAfterCreate: false,
        selectAfterCreate: true,
      }),
      createPluginRegistration(ZoomPluginPackage, {
        defaultZoomLevel: 1,
      }),
      createPluginRegistration(ExportPluginPackage, {
        defaultFileName: document.file_name,
      }),
    ];
  }, [pdfUrl, document.file_name]);

  const isPreparing = isLoadingUrl || isEngineLoading;
  const fatalError = urlError || (engineError ? engineError.message : null);

  return (
    <div
      className={`flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden bg-neutral-100 dark:bg-[#0B0D12] ${className}`}
    >
      {/* Thanh Header phụ trợ khi đang tải hoặc gặp lỗi (trước khi PdfToolbar được mount) */}
      {(isPreparing || fatalError) && (
        <div className="flex min-h-13 items-center justify-between border-b border-black/[0.06] dark:border-white/[0.08] bg-white/90 dark:bg-[#12151C]/90 backdrop-blur-md px-3 py-2 sm:px-4 sm:py-2.5 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={onClose}
              aria-label={compactReaderMode ? "Đóng trình xem nguồn" : "Quay lại danh sách tài liệu"}
              className="inline-flex h-9 sm:h-8 items-center gap-1.5 rounded-full border border-black/[0.08] dark:border-white/[0.1] bg-white/80 dark:bg-white/[0.06] px-3 text-xs font-semibold text-neutral-700 dark:text-neutral-200 shadow-2xs transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none hover:bg-neutral-50 dark:hover:bg-white/[0.1] hover:text-indigo-600 dark:hover:text-indigo-400 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer shrink-0"
            >
              <ChevronLeft aria-hidden="true" className="h-4 w-4" />
              <span>{compactReaderMode ? "Đóng nguồn" : "Quay lại"}</span>
            </button>
            <span className="truncate text-xs font-semibold text-neutral-800 dark:text-neutral-200">
              {document.file_name}
            </span>
          </div>

          {handleToggleFullscreen && (
            <button
              type="button"
              onClick={handleToggleFullscreen}
              aria-pressed={effectiveFullscreen}
              aria-label={effectiveFullscreen ? "Thu nhỏ về mặc định" : "Chế độ tập trung"}
              title={effectiveFullscreen ? "Thu nhỏ về mặc định (Esc)" : "Chế độ tập trung"}
              className="flex h-9 w-9 sm:h-8 sm:w-8 items-center justify-center rounded-full border border-black/[0.08] dark:border-white/[0.1] bg-white dark:bg-white/[0.06] text-neutral-700 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-white/[0.1] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer"
            >
              {effectiveFullscreen ? (
                <Minimize2 aria-hidden="true" className="h-4 w-4" />
              ) : (
                <Maximize2 aria-hidden="true" className="h-4 w-4" />
              )}
            </button>
          )}
        </div>
      )}

      {/* Trạng thái đang khởi tạo WebAssembly Engine hoặc đang lấy Presigned URL */}
      {isPreparing && !fatalError && (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 bg-neutral-50/80 dark:bg-[#0F1218] text-neutral-600 dark:text-neutral-400">
          <Loader2 aria-hidden="true" className="h-8 w-8 animate-spin motion-reduce:animate-none text-indigo-600 dark:text-indigo-400" />
          <p className="text-sm font-medium">
            {isEngineLoading
              ? "Đang khởi tạo bộ xử lý PDF…"
              : "Đang tải tài liệu PDF từ đám mây…"}
          </p>
        </div>
      )}

      {/* Trạng thái lỗi */}
      {fatalError && (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 bg-neutral-50/80 dark:bg-[#0F1218] p-6 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-500/10 text-rose-500 border border-rose-500/20">
            <AlertCircle aria-hidden="true" className="h-6 w-6" />
          </div>
          <p className="text-sm font-semibold text-neutral-900 dark:text-white">Không thể mở tài liệu PDF</p>
          <p className="max-w-md text-xs text-neutral-500 dark:text-neutral-400">{fatalError}</p>
          <button
            type="button"
            onClick={fetchPdfViewUrl}
            className="mt-1 rounded-full bg-[#4F46E5] px-5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-[#4338CA] active:scale-[0.97] transition-[background-color,transform] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer"
          >
            Thử lại
          </button>
        </div>
      )}

      {/* Trình xem EmbedPDF Headless (Không bọc viền lồng nhau - Tràn sát khung container) */}
      {!isPreparing && !fatalError && engine && pdfUrl && plugins.length > 0 && (
        <EmbedPDF engine={engine} plugins={plugins}>
          {({ activeDocumentId }) =>
            activeDocumentId && (
              <DocumentContent documentId={activeDocumentId}>
                {({ isLoading, isError, isLoaded }) => (
                  <div className="flex h-full w-full flex-col overflow-hidden">
                    {isLoading && (
                      <div className="flex flex-1 flex-col items-center justify-center gap-3 bg-neutral-50/80 dark:bg-[#0F1218] text-neutral-600 dark:text-neutral-400">
                        <Loader2 aria-hidden="true" className="h-8 w-8 animate-spin motion-reduce:animate-none text-indigo-600 dark:text-indigo-400" />
                        <p className="text-sm font-medium">Đang kết xuất các trang PDF…</p>
                      </div>
                    )}

                    {isError && (
                      <div className="flex flex-1 flex-col items-center justify-center gap-3 bg-neutral-50/80 dark:bg-[#0F1218] p-6 text-center">
                        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-500/10 text-rose-500 border border-rose-500/20">
                          <FileText className="h-6 w-6" />
                        </div>
                        <p className="text-sm font-semibold text-neutral-900 dark:text-white">
                          Lỗi đọc dữ liệu tệp PDF
                        </p>
                        <p className="max-w-md text-xs text-neutral-500 dark:text-neutral-400">
                          Tệp PDF có thể bị hỏng hoặc phiên truy cập đã hết hạn.
                        </p>
                        <div className="mt-1 flex items-center gap-2">
                          <button
                            type="button"
                            onClick={onClose}
                            className="rounded-full border border-black/[0.08] dark:border-white/[0.1] bg-white dark:bg-white/[0.06] px-4 py-2 text-xs font-semibold text-neutral-700 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-white/[0.1] transition-colors cursor-pointer"
                          >
                            Quay lại
                          </button>
                          <button
                            type="button"
                            onClick={fetchPdfViewUrl}
                            className="rounded-full bg-[#4F46E5] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4338CA] transition-colors cursor-pointer"
                          >
                            Tải lại tài liệu
                          </button>
                        </div>
                      </div>
                    )}

                    {isLoaded && (
                      <>
                        {/* Quản lý sự kiện Nhảy trang RAG & Highlight */}
                        <PdfCitationManager
                          documentId={activeDocumentId}
                          backendDocumentId={document.id}
                        />

                        {/* Thanh công cụ hợp nhất duy nhất ở trên cùng */}
                        <PdfToolbar
                          documentId={activeDocumentId}
                          backendDocumentId={document.id}
                          fileName={document.file_name}
                          initialContentVersion={document.content_version ?? 1}
                          initialIndexedVersion={document.indexed_version ?? 0}
                          initialEmbedStatus={document.embed_status}
                          initialSyncError={document.sync_error ?? null}
                          onDocumentUpdated={onDocumentUpdated}
                          onClose={onClose}
                          isTocOpen={isTocOpen}
                          onToggleToc={() => setIsTocOpen((prev) => !prev)}
                          compactReaderMode={compactReaderMode}
                          isExternalFullscreen={isExternalFullscreen}
                          onToggleExternalFullscreen={onToggleExternalFullscreen}
                        />

                        {/* Không gian đọc PDF kèm Ngăn Mục lục Heatmap có thể thu gọn */}
                        <div className="relative flex flex-1 min-h-0 overflow-hidden bg-neutral-200/60 dark:bg-[#0E1117]">
                          {isTocOpen && (
                            <PdfTocSidebarBridge
                              documentId={activeDocumentId}
                              backendDocumentId={document.id}
                              onCreateTargetedQuiz={onCreateTargetedQuiz}
                              onClose={() => setIsTocOpen(false)}
                            />
                          )}
                          <div className="relative h-full flex-1 min-w-0 min-h-0 overflow-hidden">
                          <Viewport
                            documentId={activeDocumentId}
                            style={{
                              width: "100%",
                              height: "100%",
                              backgroundColor: "transparent",
                            }}
                          >
                            <PdfWorkspaceContextBridge
                              documentId={activeDocumentId}
                              backendDocumentId={document.id}
                              fileName={document.file_name}
                              initialPageCount={document.page_count}
                              initialPage={initialPage}
                              onPageChange={onPageChange}
                              compactReaderMode={compactReaderMode}
                            />
                            <ZoomGestureWrapper documentId={activeDocumentId}>
                              <Scroller
                                documentId={activeDocumentId}
                                renderPage={({ width, height, pageIndex }) => (
                                  <PagePointerProvider
                                    documentId={activeDocumentId}
                                    pageIndex={pageIndex}
                                  >
                                    <div
                                      data-pdf-page-index={pageIndex}
                                      style={{
                                        width,
                                        height,
                                        position: "relative",
                                        userSelect: "none",
                                        WebkitUserSelect: "none",
                                        backgroundColor: "#ffffff",
                                        borderRadius: "8px",
                                        overflow: "visible",
                                        boxShadow:
                                          "0 10px 30px -5px rgba(0, 0, 0, 0.15), 0 4px 6px -2px rgba(0, 0, 0, 0.05)",
                                      }}
                                    >
                                      {/* Lớp 1: Hiển thị đồ hoạ trang PDF (bo góc riêng để không cắt SelectionMenu) */}
                                      <div
                                        style={{
                                          position: "absolute",
                                          inset: 0,
                                          borderRadius: "8px",
                                          overflow: "hidden",
                                          pointerEvents: "none",
                                        }}
                                      >
                                        <RenderLayer
                                          documentId={activeDocumentId}
                                          pageIndex={pageIndex}
                                          style={{ pointerEvents: "none" }}
                                        />
                                      </div>

                                      {/* Lớp 2: Bôi đen, Hỏi Studymate & Sao chép văn bản */}
                                      <SelectionLayer
                                        documentId={activeDocumentId}
                                        pageIndex={pageIndex}
                                        selectionMenu={(menuProps) => (
                                          <PdfSelectionMenu
                                            {...menuProps}
                                            documentId={activeDocumentId}
                                            backendDocumentId={document.id}
                                            fileName={document.file_name}
                                            pageWidth={width}
                                            compactReaderMode={compactReaderMode}
                                          />
                                        )}
                                      />

                                      {/* Lớp 3: Highlight & Ghi chú */}
                                      <AnnotationLayer
                                        documentId={activeDocumentId}
                                        pageIndex={pageIndex}
                                        selectionMenu={(menuProps) => (
                                          <AnnotationQuickMenu
                                            {...menuProps}
                                            documentId={activeDocumentId}
                                          />
                                        )}
                                      />

                                      {/* Lớp 4: Lớp phủ Highlight trích dẫn RAG Phase 2 */}
                                      <CitationHighlightLayer
                                        documentId={activeDocumentId}
                                        backendDocumentId={document.id}
                                        pageIndex={pageIndex}
                                        renderedWidth={width}
                                        renderedHeight={height}
                                      />
                                    </div>
                                  </PagePointerProvider>
                                )}
                              />
                            </ZoomGestureWrapper>
                          </Viewport>
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                )}
              </DocumentContent>
            )
          }
        </EmbedPDF>
      )}
    </div>
  );
}
