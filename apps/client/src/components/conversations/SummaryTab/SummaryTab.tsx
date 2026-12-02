"use client";

import React, { useState, useEffect, useRef } from "react";
import dynamic from "next/dynamic";
import {
  NotebookPen,
  Plus,
  FileUp,
  AlertCircle,
  Loader2,
  X,
} from "lucide-react";
import { StudyMateAiIcon } from "@/components/ui/StudyMateAiIcon";
import type { DocumentItem, CreateSummaryRequest } from "@/types";
import { useSummaries } from "@/hooks/useSummaries";
import { useBeforeUnloadWarning } from "@/hooks/useBeforeUnloadWarning";
import { useFocusMode } from "@/components/layout";
import {
  DirectionalViewTransition,
  navigateWithViewTransition,
} from "@/components/ui/NavTransition";
import { useWorkspaceContextStore } from "@/contexts/WorkspaceContextProvider";
import SummaryConfigModal from "./SummaryConfigModal";
import { RefineSummaryModal } from "./RefineSummaryModal";
import SummarySkeleton from "./SummarySkeleton";
import SummaryToolbar from "./SummaryToolbar";
import SummaryListView from "./SummaryListView";
import SummaryTtsPlayer from "./SummaryTtsPlayer";
import { getNoteDisplayTitle } from "./noteHelpers";

// Import SummaryEditor dynamic với SSR = false để tương thích an toàn với Next.js
const SummaryEditor = dynamic(() => import("./SummaryEditor"), {
  ssr: false,
  loading: () => <SummarySkeleton variant="loading" />,
});

export interface SummaryTabProps {
  conversationId?: string;
  documents?: DocumentItem[];
  /** ID của ghi chú / bản tóm tắt cần mở trực tiếp (ví dụ khi nhấn Badge trong khung chat AI) */
  initialSummaryId?: string;
  /** Callback báo cáo ID ghi chú đang mở chi tiết (hoặc null khi ở danh sách) */
  onActiveSummaryChange?: (summaryId: string | null) => void;
  /** Callback khi bấm nút "Tải lên tài liệu" */
  onUploadDocument?: () => void;
  /** Callback thông báo toast dùng chung từ trang Conversation */
  onNotify?: (variant: "success" | "error", message: string) => void;
  /** Class tùy chọn cho container ngoài cùng */
  className?: string;
}

const ZOOM_STEPS = [75, 90, 100, 115, 130, 150, 175];

export default function SummaryTab({
  conversationId,
  documents = [],
  initialSummaryId,
  onActiveSummaryChange,
  onUploadDocument,
  onNotify,
  className = "",
}: SummaryTabProps) {
  // Chế độ xem: 'list' (tổng quan danh sách) hoặc 'detail' (trang soạn thảo Notion-style)
  const [viewMode, setViewMode] = useState<"list" | "detail">("list");
  const hasResolvedInitialSummaryRef = useRef(false);
  const [isConfigModalOpen, setIsConfigModalOpen] = useState(false);
  const [isRefineModalOpen, setIsRefineModalOpen] = useState(false);
  const [isTtsOpen, setIsTtsOpen] = useState(false);
  const [autoFocusNoteId, setAutoFocusNoteId] = useState<string | null>(null);
  const [titleSyncKey, setTitleSyncKey] = useState(0);
  const [refineRevision, setRefineRevision] = useState(0);

  // Zoom state
  const [zoomPercent, setZoomPercent] = useState<number>(100);

  // Focus Mode (Chế độ tập trung / Mở rộng không gian hiển thị)
  const { isFocusMode, toggleFocusMode, setFocusMode, setIsViewingDocument } =
    useFocusMode();
  const workspaceStore = useWorkspaceContextStore();

  const {
    summaries,
    activeSummary,
    setSelectedSummaryId,
    isLoading: isSummariesLoading,
    isGenerating,
    isRefining,
    isCreatingNote,
    isExportingPdf,
    autoSaveStatus,
    errorMessage,
    clearError,
    createManualNote,
    createSummary,
    refineSummary,
    autoSaveNote,
    flushPendingSave,
    exportPdf,
    renameSummary,
    deleteSummary,
  } = useSummaries(conversationId);

  useBeforeUnloadWarning(
    autoSaveStatus === "unsaved" || autoSaveStatus === "saving",
  );

  // Tự động mở chi tiết bản tóm tắt khi được điều hướng từ Badge trong AI Chat hoặc khôi phục trạng thái
  useEffect(() => {
    if (isSummariesLoading) return;

    const storedId =
      typeof window !== "undefined"
        ? window.sessionStorage.getItem("studymate:open-summary-id")
        : null;
    const targetId = initialSummaryId || storedId;

    if (targetId && summaries.some((s) => s.id === targetId)) {
      setSelectedSummaryId(targetId);
      setViewMode("detail");
      if (typeof window !== "undefined") {
        window.sessionStorage.removeItem("studymate:open-summary-id");
      }
    } else if (targetId && !summaries.some((s) => s.id === targetId)) {
      // Ghi chú đã bị xóa -> bỏ qua im lặng và cập nhật trạng thái
      onActiveSummaryChange?.(null);
    }
    hasResolvedInitialSummaryRef.current = true;
  }, [
    initialSummaryId,
    isSummariesLoading,
    summaries,
    setSelectedSummaryId,
    onActiveSummaryChange,
  ]);

  // Báo cáo thay đổi ghi chú đang xem chi tiết ra ngoài để đồng bộ trạng thái
  useEffect(() => {
    if (isSummariesLoading) return;
    if (initialSummaryId && !hasResolvedInitialSummaryRef.current) return;

    if (viewMode === "detail" && activeSummary) {
      onActiveSummaryChange?.(activeSummary.id);
    } else if (viewMode === "list") {
      onActiveSummaryChange?.(null);
    }
  }, [
    viewMode,
    activeSummary,
    isSummariesLoading,
    initialSummaryId,
    onActiveSummaryChange,
  ]);

  // Đồng bộ trạng thái xem chi tiết ghi chú với FocusModeContext để tối ưu layout Box-in-box
  useEffect(() => {
    const isViewing = viewMode === "detail" && Boolean(activeSummary);
    setIsViewingDocument(isViewing);
    return () => {
      setIsViewingDocument(false);
    };
  }, [viewMode, activeSummary, setIsViewingDocument]);

  // Đồng bộ trạng thái Tab Ghi chú vào Context Engine Store
  useEffect(() => {
    if (!workspaceStore) return;
    const isDetail = viewMode === "detail" && Boolean(activeSummary);
    workspaceStore.setTabSlice("summary", {
      viewMode: isDetail ? "detail" : "list",
      totalCount: summaries.length,
      activeSummary:
        isDetail && activeSummary
          ? {
              summaryId: activeSummary.id,
              title: getNoteDisplayTitle(activeSummary.title),
            }
          : null,
    });
  }, [workspaceStore, viewMode, activeSummary, summaries.length]);

  useEffect(() => {
    return () => {
      workspaceStore?.clearTabSlice("summary");
    };
  }, [workspaceStore]);

  // Nhấn phím Escape để thoát Chế độ tập trung (trừ khi modal đang mở)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isConfigModalOpen || isRefineModalOpen) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('[role="dialog"], [role="alertdialog"]')) return;
      if (e.key === "Escape" && isFocusMode) {
        setFocusMode(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isFocusMode, setFocusMode, isConfigModalOpen, isRefineModalOpen]);

  // Zoom handlers
  const handleZoomIn = () => {
    setZoomPercent((prev) => {
      const next = ZOOM_STEPS.find((step) => step > prev);
      return next ?? prev;
    });
  };

  const handleZoomOut = () => {
    setZoomPercent((prev) => {
      const reversed = [...ZOOM_STEPS].reverse();
      const prevStep = reversed.find((step) => step < prev);
      return prevStep ?? prev;
    });
  };

  const handleZoomReset = () => {
    setZoomPercent(100);
  };

  // Lọc tài liệu đã xử lý thành công
  const readyDocs = documents.filter((d) => d.ocr_status === "done");
  const hasDocuments = documents.length > 0;
  const hasReadyDocuments = readyDocs.length > 0;

  // Tạo nhanh trang ghi chú trống (Notion-style)
  const handleCreateManualNote = async () => {
    try {
      const created = await createManualNote();
      if (created) {
        onNotify?.("success", "Đã tạo trang ghi chú mới.");
        navigateWithViewTransition("forward", () => {
          setAutoFocusNoteId(created.id);
          setSelectedSummaryId(created.id);
          setViewMode("detail");
        });
      }
    } catch {
      // Error đã được lưu trong errorMessage của hook
    }
  };

  // Xử lý tạo bản tóm tắt AI từ modal cấu hình
  const handleStartSummarize = async (request: CreateSummaryRequest) => {
    setIsConfigModalOpen(false);
    try {
      const created = await createSummary(request);
      if (created) {
        onNotify?.("success", "AI đã hoàn thành bản tóm tắt.");
        navigateWithViewTransition("forward", () => {
          setAutoFocusNoteId(null);
          setSelectedSummaryId(created.id);
          setViewMode("detail");
        });
      }
    } catch {
      // Error đã được lưu trong errorMessage của hook
    }
  };

  // Tinh chỉnh ghi chú bằng AI
  const handleRefineSummary = async (instruction: string) => {
    await flushPendingSave();
    const updated = await refineSummary(instruction);
    if (updated) {
      setRefineRevision((prev) => prev + 1);
      setTitleSyncKey((prev) => prev + 1);
      setIsRefineModalOpen(false);
      onNotify?.("success", "AI đã tinh chỉnh nội dung ghi chú.");
    }
  };

  // Click vào 1 trang ghi chú từ danh sách hoặc dropdown switcher
  const handleSelectSummary = (summaryId: string) => {
    void flushPendingSave();
    navigateWithViewTransition("forward", () => {
      setAutoFocusNoteId(null);
      setIsTtsOpen(false);
      setSelectedSummaryId(summaryId);
      setViewMode("detail");
    });
  };

  // Quay lại danh sách tổng quan
  const handleBackToList = () => {
    void flushPendingSave();
    navigateWithViewTransition("back", () => {
      setAutoFocusNoteId(null);
      setIsTtsOpen(false);
      setFocusMode(false);
      setViewMode("list");
    });
  };

  // Đổi tên từ Toolbar modal và đồng bộ lại ô tiêu đề inline trong Editor
  const handleRenameFromToolbar = async (summaryId: string, newTitle: string) => {
    await renameSummary(summaryId, newTitle);
    setTitleSyncKey((prev) => prev + 1);
  };

  // Xóa ghi chú
  const handleDeleteSummary = async (summaryId: string) => {
    setIsTtsOpen(false);
    await deleteSummary(summaryId);
    if (summaries.length <= 1) {
      setAutoFocusNoteId(null);
      setFocusMode(false);
      setViewMode("list");
    }
  };

  // 1. Loading ban đầu
  if (isSummariesLoading && summaries.length === 0) {
    return (
      <div className={`flex min-h-0 w-full flex-1 items-center justify-center p-4 sm:p-6 ${className}`}>
        <SummarySkeleton variant="loading" />
      </div>
    );
  }

  // 2. Trạng thái AI đang đọc và tạo tóm tắt mới
  if (isGenerating) {
    return (
      <div className={`flex min-h-0 w-full flex-1 items-center justify-center p-4 sm:p-6 ${className}`}>
        <SummarySkeleton variant="generating" />
      </div>
    );
  }

  // 3. Trạng thái ĐÃ CÓ các trang ghi chú
  if (summaries.length > 0) {
    // 3A. Chế độ xem Chi tiết (Detail / Notion Editor View)
    if (viewMode === "detail" && activeSummary) {
      return (
        <DirectionalViewTransition key="summary-detail">
          <div
            className={`flex min-h-0 w-full flex-1 flex-col bg-white dark:bg-[#12151C] overflow-hidden transition-colors duration-200 motion-reduce:transition-none ${className}`}
          >
            {/* Error notification banner if any */}
            {errorMessage && (
              <div role="alert" className="flex items-center justify-between gap-2 bg-rose-50 dark:bg-rose-950/40 px-4 py-2 text-xs text-rose-700 dark:text-rose-300 border-b border-rose-200 dark:border-rose-900/50">
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  <AlertCircle aria-hidden="true" className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                  <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{errorMessage}</span>
                </div>
                <button
                  type="button"
                  aria-label="Đóng thông báo lỗi"
                  onClick={clearError}
                  className="shrink-0 rounded-full p-1 text-rose-500 hover:text-rose-800 dark:hover:text-rose-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 cursor-pointer"
                >
                  <X aria-hidden="true" className="h-4 w-4" />
                </button>
              </div>
            )}

            {/* Header Toolbar tinh gọn */}
            <SummaryToolbar
              summaries={summaries}
              activeSummary={activeSummary}
              onSelectSummary={handleSelectSummary}
              onBackToList={handleBackToList}
              onCreateManual={() => void handleCreateManualNote()}
              onOpenAiModal={() => setIsConfigModalOpen(true)}
              onOpenRefineModal={() => setIsRefineModalOpen(true)}
              isCreatingNote={isCreatingNote}
              isRefining={isRefining}
              hasDocuments={hasDocuments}
              hasReadyDocuments={hasReadyDocuments}
              onToggleTts={() => setIsTtsOpen(!isTtsOpen)}
              isTtsOpen={isTtsOpen}
              onExportPdf={async () => {
                const url = await exportPdf();
                if (url) onNotify?.("success", "Đang tải tệp PDF ghi chú…");
              }}
              isExportingPdf={isExportingPdf}
              onRenameSummary={handleRenameFromToolbar}
              onDeleteSummary={handleDeleteSummary}
              onNotify={onNotify}
              autoSaveStatus={autoSaveStatus}
              zoomPercent={zoomPercent}
              onZoomIn={handleZoomIn}
              onZoomOut={handleZoomOut}
              onZoomReset={handleZoomReset}
              isFocusMode={isFocusMode}
              onToggleFocusMode={toggleFocusMode}
            />

            {/* Vùng soạn thảo Ghi chú BlockNote + TTS neo bên trong để không che RightSidebar */}
            <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
              <SummaryEditor
                summaryId={activeSummary.id}
                contentRevision={refineRevision}
                title={activeSummary.title}
                titleSyncKey={titleSyncKey}
                autoFocusTitle={autoFocusNoteId === activeSummary.id}
                initialContent={activeSummary.contentJson}
                onChange={(blocks) =>
                  autoSaveNote(activeSummary.id, { contentJson: blocks })
                }
                onTitleChange={(nextTitle) =>
                  autoSaveNote(activeSummary.id, { title: nextTitle })
                }
                onTitleBlur={() => void flushPendingSave()}
                onMediaCommitted={() => void flushPendingSave()}
                zoomPercent={zoomPercent}
              />

              {/* Web Speech API TTS Floating Mini-Player Pill (anchored inside pane) */}
              <SummaryTtsPlayer
                blocks={activeSummary.contentJson}
                title={getNoteDisplayTitle(activeSummary.title)}
                isOpen={isTtsOpen}
                onClose={() => setIsTtsOpen(false)}
              />
            </div>

            {/* Modal cấu hình khi muốn tạo thêm bản tóm tắt AI */}
            <SummaryConfigModal
              isOpen={isConfigModalOpen}
              onClose={() => setIsConfigModalOpen(false)}
              onSubmit={handleStartSummarize}
              documents={documents}
              isSubmitting={isGenerating}
            />

            {/* Modal tinh chỉnh ghi chú với AI */}
            <RefineSummaryModal
              isOpen={isRefineModalOpen}
              summaryTitle={getNoteDisplayTitle(activeSummary.title)}
              isSubmitting={isRefining}
              onClose={() => setIsRefineModalOpen(false)}
              onSubmit={handleRefineSummary}
            />
          </div>
        </DirectionalViewTransition>
      );
    }

    // 3B. Chế độ xem Danh sách Tổng quan (List View)
    return (
      <DirectionalViewTransition key="summary-list">
        <div
          className={`flex min-h-0 w-full flex-1 flex-col bg-white dark:bg-[#12151C] overflow-hidden ${className}`}
        >
          {errorMessage && (
            <div role="alert" className="mx-4 mt-4 sm:mx-6 flex items-center justify-between gap-2 rounded-2xl bg-rose-50 dark:bg-rose-950/40 px-4 py-2.5 text-xs text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-900/50">
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <AlertCircle aria-hidden="true" className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{errorMessage}</span>
              </div>
              <button
                type="button"
                aria-label="Đóng thông báo lỗi"
                onClick={clearError}
                className="shrink-0 rounded-full p-1 text-rose-500 hover:text-rose-800 dark:hover:text-rose-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 cursor-pointer"
              >
                <X aria-hidden="true" className="h-4 w-4" />
              </button>
            </div>
          )}

          <SummaryListView
            summaries={summaries}
            documents={documents}
            onSelectSummary={handleSelectSummary}
            onCreateManual={() => void handleCreateManualNote()}
            onCreateAi={() => setIsConfigModalOpen(true)}
            onRenameSummary={renameSummary}
            onDeleteSummary={handleDeleteSummary}
            onExportPdf={async (id) => {
              const url = await exportPdf(id);
              if (url) onNotify?.("success", "Đang tải tệp PDF ghi chú…");
            }}
            onNotify={onNotify}
            isCreatingNote={isCreatingNote}
            isExportingPdf={isExportingPdf}
            hasDocuments={hasDocuments}
            hasReadyDocuments={hasReadyDocuments}
          />

          {/* Modal cấu hình khi muốn tạo thêm bản tóm tắt AI */}
          <SummaryConfigModal
            isOpen={isConfigModalOpen}
            onClose={() => setIsConfigModalOpen(false)}
            onSubmit={handleStartSummarize}
            documents={documents}
            isSubmitting={isGenerating}
          />
        </div>
      </DirectionalViewTransition>
    );
  }

  // 4. Trạng thái CHƯA CÓ GHI CHÚ NÀO (cho phép tạo ghi chú tự do ngay lập tức hoặc tóm tắt AI)
  return (
    <div
      className={`relative flex min-h-0 w-full flex-1 flex-col items-center justify-center overflow-y-auto overscroll-y-contain px-6 pt-12 pb-[max(2rem,env(safe-area-inset-bottom))] sm:py-16 text-center select-none ${className}`}
    >
      {/* Error banner */}
      {errorMessage && (
        <div role="alert" className="mb-6 flex w-full max-w-md items-center justify-between gap-2 rounded-2xl border border-rose-500/20 bg-rose-500/[0.08] px-4 py-3 text-xs text-rose-700 dark:text-rose-400">
          <div className="flex min-w-0 flex-1 items-center gap-2 text-left">
            <AlertCircle aria-hidden="true" className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
            <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{errorMessage}</span>
          </div>
          <button
            type="button"
            aria-label="Đóng thông báo lỗi"
            onClick={clearError}
            className="shrink-0 rounded-full p-1 text-rose-500 hover:text-rose-700 dark:hover:text-rose-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 cursor-pointer"
          >
            <X aria-hidden="true" className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Biểu tượng Apple Tonal Squircle */}
      <div className="flex h-16 w-16 items-center justify-center rounded-[20px] border border-black/[0.06] dark:border-white/[0.08] bg-neutral-100/70 dark:bg-white/[0.04] text-neutral-700 dark:text-neutral-200 shadow-[0_2px_10px_-2px_rgba(0,0,0,0.04)]">
        <NotebookPen aria-hidden="true" className="h-7 w-7 stroke-[1.75]" />
      </div>

      <h2 className="mt-5 text-[19px] sm:text-[21px] font-semibold tracking-[-0.02em] text-neutral-900 dark:text-neutral-100 text-balance">
        Chưa có ghi chú nào
      </h2>

      <p className="mt-2 max-w-[380px] text-center text-[14px] leading-relaxed text-neutral-500 dark:text-neutral-400">
        {hasDocuments ? (
          <>
            Đã nhận diện{" "}
            <span className="font-semibold text-neutral-800 dark:text-neutral-200 tabular-nums">
              {readyDocs.length} tài liệu
            </span>{" "}
            trong phiên học. Tạo trang ghi chú tự do như Notion hoặc để AI tóm tắt tài liệu.
          </>
        ) : (
          "Tạo trang ghi chú mới để tự do ghi chép kiến thức, công thức, sơ đồ — hoặc tải tài liệu lên để AI hỗ trợ tóm tắt."
        )}
      </p>

      <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
        <button
          type="button"
          onClick={() => void handleCreateManualNote()}
          disabled={isCreatingNote}
          className="inline-flex h-10 items-center gap-2 rounded-full bg-[#4F46E5] hover:bg-[#4338CA] px-5 text-[13px] font-semibold text-white shadow-xs shadow-indigo-500/20 transition-[background-color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] focus-visible:ring-offset-2 cursor-pointer disabled:pointer-events-none disabled:opacity-50"
        >
          {isCreatingNote ? (
            <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin motion-reduce:animate-none" />
          ) : (
            <Plus aria-hidden="true" className="h-4 w-4 stroke-[2.2]" />
          )}
          <span>Tạo ghi chú mới</span>
        </button>

        {hasDocuments ? (
          <button
            type="button"
            onClick={() => setIsConfigModalOpen(true)}
            disabled={!hasReadyDocuments}
            className="inline-flex h-10 items-center gap-2 rounded-full border border-black/[0.08] dark:border-white/[0.1] bg-white dark:bg-[#1A1E29] hover:bg-neutral-50 dark:hover:bg-white/[0.06] px-5 text-[13px] font-semibold text-neutral-700 dark:text-neutral-200 shadow-2xs transition-[background-color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer disabled:pointer-events-none disabled:opacity-40"
          >
            <StudyMateAiIcon
              variant="simple"
              className="h-4 w-4 text-[#4F46E5] dark:text-[#818CF8]"
            />
            <span>Tóm tắt bằng AI</span>
          </button>
        ) : (
          onUploadDocument && (
            <button
              type="button"
              onClick={onUploadDocument}
              className="inline-flex h-10 items-center gap-2 rounded-full border border-black/[0.08] dark:border-white/[0.1] bg-white dark:bg-[#1A1E29] hover:bg-neutral-50 dark:hover:bg-white/[0.06] px-5 text-[13px] font-semibold text-neutral-700 dark:text-neutral-200 shadow-2xs transition-[background-color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer"
            >
              <FileUp aria-hidden="true" className="h-4 w-4 stroke-[1.9]" />
              <span>Tải lên tài liệu</span>
            </button>
          )
        )}
      </div>

      {hasDocuments && !hasReadyDocuments && (
        <p className="mt-3.5 text-[12px] text-neutral-400 dark:text-neutral-500">
          Đang hoàn tất trích xuất văn bản cho tài liệu mới tải lên…
        </p>
      )}

      {/* Summary Config Modal */}
      {hasDocuments && (
        <SummaryConfigModal
          isOpen={isConfigModalOpen}
          onClose={() => setIsConfigModalOpen(false)}
          onSubmit={handleStartSummarize}
          documents={documents}
          isSubmitting={isGenerating}
        />
      )}
    </div>
  );
}
