"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import {
  NotebookPen,
  Plus,
  FileUp,
  AlertCircle,
  Loader2,
  RefreshCw,
  X,
} from "lucide-react";
import { subscribeWorkspaceSync } from "@/lib/workspace-sync";
import { UnsavedChangesDialog } from "@/components/ui";
import { StudyMateAiIcon } from "@/components/ui/StudyMateAiIcon";
import type { DocumentItem, CreateSummaryRequest, SummaryItem } from "@/types";
import { useSummaries, type AutoSaveStatus } from "@/hooks/useSummaries";
import { useBeforeUnloadWarning } from "@/hooks/useBeforeUnloadWarning";
import { useFocusMode } from "@/components/layout";
import { useCitationNavigation } from "@/contexts/CitationNavigationContext";
import {
  DirectionalViewTransition,
  navigateWithViewTransition,
} from "@/components/ui/NavTransition";
import { useWorkspaceContextStore } from "@/contexts/WorkspaceContextProvider";
import {
  getWebSourceUrl,
  isWebHtmlPageDocument,
} from "@/lib/web-source-url.helper";
import SummaryConfigModal from "./SummaryConfigModal";
import { RefineSummaryModal } from "./RefineSummaryModal";
import SummarySkeleton from "./SummarySkeleton";
import SummaryToolbar from "./SummaryToolbar";
import SummaryListView from "./SummaryListView";
import SummaryTtsPlayer from "./SummaryTtsPlayer";
import {
  getNoteDisplayTitle,
  hasMeaningfulNoteContent,
  isAiSummaryItem,
  resolveSummarySourceDocuments,
  type SummaryResolvedSource,
} from "./noteHelpers";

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
const DRAFT_SUMMARY_ID = "__draft__";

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
  const [externalNoteUpdate, setExternalNoteUpdate] = useState<{
    title?: string;
    deleted?: boolean;
  } | null>(null);

  // Lazy Draft state: chỉ tạo bản ghi trong DB khi người dùng nhập ít nhất 1 ký tự hoặc thêm media
  const [isDraftMode, setIsDraftMode] = useState(false);
  const [draftSessionKey, setDraftSessionKey] = useState<string | null>(null);
  const [draftHasDirtyContent, setDraftHasDirtyContent] = useState(false);
  const [draftSaveError, setDraftSaveError] = useState<string | null>(null);
  const draftTitleRef = useRef("");
  const draftBlocksRef = useRef<unknown[]>([]);
  const draftResolvedIdRef = useRef<string | null>(null);
  const draftCreatePromiseRef = useRef<Promise<SummaryItem | undefined> | null>(null);

  // Cảnh báo khi có thay đổi chưa lưu do lỗi mạng / offline (chuẩn [D-08])
  const [isUnsavedDialogOpen, setIsUnsavedDialogOpen] = useState(false);
  const [isSavingBeforeLeave, setIsSavingBeforeLeave] = useState(false);
  const [unsavedDialogError, setUnsavedDialogError] = useState<string | null>(null);
  const pendingLeaveActionRef = useRef<(() => void) | null>(null);

  // Zoom state
  const [zoomPercent, setZoomPercent] = useState<number>(100);

  // Focus Mode (Chế độ tập trung / Mở rộng không gian hiển thị)
  const {
    isFocusMode,
    toggleFocusMode,
    setFocusMode,
    setIsViewingDocument,
    setIsRightSidebarCollapsed,
  } = useFocusMode();
  const { openSidePanelCitation } = useCitationNavigation();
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
    autoSaveError,
    errorMessage,
    clearError,
    createManualNote,
    createSummary,
    refineSummary,
    autoSaveNote,
    flushPendingSave,
    hasPendingSave,
    discardPendingChanges,
    exportPdf,
    renameSummary,
    deleteSummary,
    refreshSummaries,
  } = useSummaries(conversationId);

  // Lọc bỏ các ghi chú thủ công hoàn toàn trống rỗng đã lỡ lưu trước đây
  const visibleSummaries = useMemo(
    () =>
      summaries.filter(
        (item) =>
          isAiSummaryItem(item) ||
          hasMeaningfulNoteContent(item.title, item.contentJson),
      ),
    [summaries],
  );

  const draftSummaryPlaceholder = useMemo<SummaryItem>(
    () => ({
      id: DRAFT_SUMMARY_ID,
      conversationId: conversationId ?? "",
      documentId: null,
      source: "manual",
      sourceMeta: null,
      title: "",
      contentJson: [],
      pdfStorageKey: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      document: null,
    }),
    [conversationId],
  );

  const effectiveSummary = useMemo(() => {
    if (isDraftMode && !draftResolvedIdRef.current) {
      return draftSummaryPlaceholder;
    }
    return activeSummary;
  }, [activeSummary, draftSummaryPlaceholder, isDraftMode]);

  const activeSourceDocuments = useMemo(
    () => resolveSummarySourceDocuments(effectiveSummary, documents),
    [effectiveSummary, documents],
  );

  const isDraftPendingView = Boolean(
    viewMode === "detail" && effectiveSummary && effectiveSummary.id === DRAFT_SUMMARY_ID,
  );
  const effectiveAutoSaveStatus: AutoSaveStatus = isDraftPendingView
    ? draftSaveError
      ? "error"
      : draftHasDirtyContent
        ? "unsaved"
        : autoSaveStatus
    : autoSaveStatus;

  useBeforeUnloadWarning(
    effectiveAutoSaveStatus === "unsaved" ||
      effectiveAutoSaveStatus === "saving" ||
      effectiveAutoSaveStatus === "error",
  );

  // Đồng bộ trực tiếp ghi chú đang mở khi AI hoặc Undo vừa cập nhật note trên server
  const isNoteLocallyDirty =
    viewMode === "detail" &&
    (effectiveAutoSaveStatus === "unsaved" ||
      effectiveAutoSaveStatus === "saving" ||
      effectiveAutoSaveStatus === "error" ||
      hasPendingSave());

  const effectiveSummaryRef = useRef(effectiveSummary);
  effectiveSummaryRef.current = effectiveSummary;
  const viewModeRef = useRef(viewMode);
  viewModeRef.current = viewMode;
  const isNoteLocallyDirtyRef = useRef(isNoteLocallyDirty);
  isNoteLocallyDirtyRef.current = isNoteLocallyDirty;
  const refreshSummariesRef = useRef(refreshSummaries);
  refreshSummariesRef.current = refreshSummaries;
  const onNotifyRef = useRef(onNotify);
  onNotifyRef.current = onNotify;

  useEffect(() => {
    setExternalNoteUpdate(null);
  }, [effectiveSummary?.id]);

  useEffect(() => {
    if (!conversationId) return;
    let cancelled = false;

    const unsubscribe = subscribeWorkspaceSync(
      conversationId,
      ["summary"],
      (event) => {
        if (viewModeRef.current !== "detail") return;
        const current = effectiveSummaryRef.current;
        if (!current || current.id === DRAFT_SUMMARY_ID) return;
        if (event.entityId !== current.id) return;

        const eventTitle =
          "title" in event && typeof event.title === "string"
            ? event.title
            : current.title;

        if (event.action === "deleted") {
          setExternalNoteUpdate({
            title: eventTitle,
            deleted: true,
          });
          return;
        }

        if (isNoteLocallyDirtyRef.current) {
          setExternalNoteUpdate({
            title: eventTitle,
            deleted: false,
          });
          return;
        }

        void refreshSummariesRef.current().then(() => {
          if (cancelled) return;
          setRefineRevision((prev) => prev + 1);
          setTitleSyncKey((prev) => prev + 1);
          setExternalNoteUpdate(null);
          onNotifyRef.current?.(
            "success",
            "Ghi chú vừa được cập nhật theo thay đổi mới từ AI.",
          );
        });
      },
    );

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [conversationId]);

  const handleReloadExternalNoteUpdate = useCallback(async () => {
    const activeId = effectiveSummary?.id;
    if (activeId && activeId !== DRAFT_SUMMARY_ID) {
      discardPendingChanges(activeId);
    }
    await refreshSummaries();
    setRefineRevision((prev) => prev + 1);
    setTitleSyncKey((prev) => prev + 1);
    setExternalNoteUpdate(null);
  }, [discardPendingChanges, effectiveSummary?.id, refreshSummaries]);

  // Tự động mở chi tiết bản tóm tắt khi được điều hướng từ Badge trong AI Chat hoặc khôi phục trạng thái
  useEffect(() => {
    if (isSummariesLoading) return;

    const storedId =
      typeof window !== "undefined"
        ? window.sessionStorage.getItem("studymate:open-summary-id")
        : null;
    const targetId = initialSummaryId || storedId;

    if (targetId && summaries.some((s) => s.id === targetId)) {
      setIsDraftMode(false);
      setDraftSessionKey(null);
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

    if (viewMode === "detail" && effectiveSummary && effectiveSummary.id !== DRAFT_SUMMARY_ID) {
      onActiveSummaryChange?.(effectiveSummary.id);
    } else if (viewMode === "list") {
      onActiveSummaryChange?.(null);
    }
  }, [
    viewMode,
    effectiveSummary,
    isSummariesLoading,
    initialSummaryId,
    onActiveSummaryChange,
  ]);

  // Đồng bộ trạng thái xem chi tiết ghi chú với FocusModeContext để tối ưu layout Box-in-box
  useEffect(() => {
    const isViewing = viewMode === "detail" && Boolean(effectiveSummary);
    setIsViewingDocument(isViewing);
    return () => {
      setIsViewingDocument(false);
    };
  }, [viewMode, effectiveSummary, setIsViewingDocument]);

  // Đồng bộ trạng thái Tab Ghi chú vào Context Engine Store
  useEffect(() => {
    if (!workspaceStore) return;
    const isDetail = viewMode === "detail" && Boolean(effectiveSummary);
    workspaceStore.setTabSlice("summary", {
      viewMode: isDetail ? "detail" : "list",
      totalCount: visibleSummaries.length,
      activeSummary:
        isDetail && effectiveSummary && effectiveSummary.id !== DRAFT_SUMMARY_ID
          ? {
              summaryId: effectiveSummary.id,
              title: getNoteDisplayTitle(effectiveSummary.title),
            }
          : null,
    });
  }, [workspaceStore, viewMode, effectiveSummary, visibleSummaries.length]);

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

  const ensureDraftPersisted = useCallback(async (): Promise<string | undefined> => {
    if (draftResolvedIdRef.current) return draftResolvedIdRef.current;
    if (draftCreatePromiseRef.current) {
      const created = await draftCreatePromiseRef.current;
      return created?.id;
    }

    const initialTitle = draftTitleRef.current.trim();
    const initialBlocks = draftBlocksRef.current;
    const promise = createManualNote(
      {
        ...(initialTitle ? { title: initialTitle } : {}),
        ...(initialBlocks.length > 0 ? { contentJson: initialBlocks } : {}),
      },
      { silentError: true },
    );
    draftCreatePromiseRef.current = promise;

    try {
      const created = await promise;
      if (created) {
        draftResolvedIdRef.current = created.id;
        setDraftHasDirtyContent(false);
        setDraftSaveError(null);
        setIsDraftMode(false);
        setSelectedSummaryId(created.id);

        if (
          draftTitleRef.current.trim() !== initialTitle ||
          draftBlocksRef.current !== initialBlocks
        ) {
          autoSaveNote(created.id, {
            title: draftTitleRef.current,
            contentJson: draftBlocksRef.current,
          });
        }
        return created.id;
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : "Không thể tạo ghi chú khi đang ngoại tuyến.";
      setDraftSaveError(msg);
      return undefined;
    } finally {
      draftCreatePromiseRef.current = null;
    }
    return undefined;
  }, [autoSaveNote, createManualNote, setSelectedSummaryId]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const handleOnline = () => {
      if (
        isDraftMode &&
        !draftResolvedIdRef.current &&
        hasMeaningfulNoteContent(draftTitleRef.current, draftBlocksRef.current)
      ) {
        void ensureDraftPersisted();
      }
    };
    window.addEventListener("online", handleOnline);
    return () => window.removeEventListener("online", handleOnline);
  }, [ensureDraftPersisted, isDraftMode]);

  const handleEditorAutoSave = useCallback(
    (summaryId: string, patch: { title?: string; contentJson?: unknown[] }) => {
      if (summaryId !== DRAFT_SUMMARY_ID) {
        autoSaveNote(summaryId, patch);
        return;
      }

      if (draftResolvedIdRef.current) {
        autoSaveNote(draftResolvedIdRef.current, patch);
        return;
      }

      if (patch.title !== undefined) {
        draftTitleRef.current = patch.title;
      }
      if (patch.contentJson !== undefined) {
        draftBlocksRef.current = patch.contentJson;
      }

      const hasMeaningful = hasMeaningfulNoteContent(
        draftTitleRef.current,
        draftBlocksRef.current,
      );
      setDraftHasDirtyContent(hasMeaningful);
      setDraftSaveError(null);

      if (hasMeaningful) {
        void ensureDraftPersisted();
      }
    },
    [autoSaveNote, ensureDraftPersisted],
  );

  const attemptSaveCurrentNote = useCallback(async (): Promise<{
    ok: boolean;
    error: string | null;
  }> => {
    if (isDraftPendingView && !draftResolvedIdRef.current) {
      if (!hasMeaningfulNoteContent(draftTitleRef.current, draftBlocksRef.current)) {
        return { ok: true, error: null };
      }
      const createdId = await ensureDraftPersisted();
      if (!createdId) {
        return {
          ok: false,
          error:
            draftSaveError ||
            "Không thể lưu ghi chú mới vì mất kết nối mạng. Vui lòng kiểm tra mạng trước khi rời đi.",
        };
      }
    }

    const flushed = await flushPendingSave();
    if (!flushed) {
      return {
        ok: false,
        error:
          autoSaveError ||
          "Không thể lưu thay đổi lên máy chủ do mất kết nối mạng.",
      };
    }

    return { ok: true, error: null };
  }, [
    autoSaveError,
    draftSaveError,
    ensureDraftPersisted,
    flushPendingSave,
    isDraftPendingView,
  ]);

  const runWithUnsavedGuard = useCallback(
    async (action: () => void) => {
      const hasUnsaved =
        viewMode === "detail" &&
        (hasPendingSave() ||
          (isDraftPendingView &&
            hasMeaningfulNoteContent(draftTitleRef.current, draftBlocksRef.current)));

      if (!hasUnsaved) {
        action();
        return;
      }

      const { ok, error } = await attemptSaveCurrentNote();
      if (ok) {
        action();
        return;
      }

      pendingLeaveActionRef.current = action;
      setUnsavedDialogError(error);
      setIsUnsavedDialogOpen(true);
    },
    [attemptSaveCurrentNote, hasPendingSave, isDraftPendingView, viewMode],
  );

  const handleConfirmSaveAndLeave = useCallback(async () => {
    setIsSavingBeforeLeave(true);
    setUnsavedDialogError(null);
    try {
      const { ok, error } = await attemptSaveCurrentNote();
      if (!ok) {
        setUnsavedDialogError(
          error || "Vẫn chưa thể lưu thay đổi. Vui lòng kiểm tra kết nối mạng.",
        );
        return;
      }
      setIsUnsavedDialogOpen(false);
      const nextAction = pendingLeaveActionRef.current;
      pendingLeaveActionRef.current = null;
      nextAction?.();
    } finally {
      setIsSavingBeforeLeave(false);
    }
  }, [attemptSaveCurrentNote]);

  const handleConfirmDiscardAndLeave = useCallback(() => {
    draftTitleRef.current = "";
    draftBlocksRef.current = [];
    draftResolvedIdRef.current = null;
    draftCreatePromiseRef.current = null;
    setDraftHasDirtyContent(false);
    setDraftSaveError(null);
    discardPendingChanges(
      effectiveSummary && effectiveSummary.id !== DRAFT_SUMMARY_ID
        ? effectiveSummary.id
        : undefined,
    );
    setRefineRevision((prev) => prev + 1);
    setTitleSyncKey((prev) => prev + 1);
    setIsUnsavedDialogOpen(false);
    setUnsavedDialogError(null);
    const nextAction = pendingLeaveActionRef.current;
    pendingLeaveActionRef.current = null;
    nextAction?.();
  }, [discardPendingChanges, effectiveSummary]);

  const handleCancelUnsavedDialog = useCallback(() => {
    if (isSavingBeforeLeave) return;
    setIsUnsavedDialogOpen(false);
    setUnsavedDialogError(null);
    pendingLeaveActionRef.current = null;
  }, [isSavingBeforeLeave]);

  // Mở trang ghi chú mới ở chế độ Lazy Draft (không tạo thẻ trống vào DB cho tới khi có ít nhất 1 ký tự)
  const handleCreateManualNote = () => {
    void runWithUnsavedGuard(() => {
      draftTitleRef.current = "";
      draftBlocksRef.current = [];
      draftResolvedIdRef.current = null;
      draftCreatePromiseRef.current = null;
      setDraftHasDirtyContent(false);
      setDraftSaveError(null);
      const nextKey = `draft-${Date.now()}`;
      navigateWithViewTransition("forward", () => {
        setDraftSessionKey(nextKey);
        setIsDraftMode(true);
        setAutoFocusNoteId(DRAFT_SUMMARY_ID);
        setSelectedSummaryId(null);
        setIsTtsOpen(false);
        setViewMode("detail");
      });
    });
  };

  // Xử lý tạo bản tóm tắt AI từ modal cấu hình
  const handleStartSummarize = async (request: CreateSummaryRequest) => {
    setIsConfigModalOpen(false);
    try {
      const created = await createSummary(request);
      if (created) {
        onNotify?.("success", "AI đã hoàn thành bản tóm tắt.");
        navigateWithViewTransition("forward", () => {
          setIsDraftMode(false);
          setDraftSessionKey(null);
          draftResolvedIdRef.current = null;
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
    void runWithUnsavedGuard(() => {
      draftTitleRef.current = "";
      draftBlocksRef.current = [];
      draftResolvedIdRef.current = null;
      draftCreatePromiseRef.current = null;
      setDraftHasDirtyContent(false);
      setDraftSaveError(null);
      navigateWithViewTransition("forward", () => {
        setIsDraftMode(false);
        setDraftSessionKey(null);
        setAutoFocusNoteId(null);
        setIsTtsOpen(false);
        setSelectedSummaryId(summaryId);
        setViewMode("detail");
      });
    });
  };

  // Quay lại danh sách tổng quan
  const handleBackToList = () => {
    void runWithUnsavedGuard(() => {
      draftTitleRef.current = "";
      draftBlocksRef.current = [];
      draftResolvedIdRef.current = null;
      draftCreatePromiseRef.current = null;
      setDraftHasDirtyContent(false);
      setDraftSaveError(null);
      navigateWithViewTransition("back", () => {
        setIsDraftMode(false);
        setDraftSessionKey(null);
        setAutoFocusNoteId(null);
        setIsTtsOpen(false);
        setFocusMode(false);
        setViewMode("list");
      });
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
    if (visibleSummaries.length <= 1) {
      setIsDraftMode(false);
      setDraftSessionKey(null);
      setAutoFocusNoteId(null);
      setFocusMode(false);
      setViewMode("list");
    }
  };

  // Mở tài liệu nguồn đối chiếu song song ở RightSidebar (hoặc mở tab trình duyệt nếu là Web HTML)
  const handleOpenSourceDocument = useCallback(
    (source: SummaryResolvedSource) => {
      const doc = source.document;
      if (!doc) {
        onNotify?.(
          "error",
          `Tài liệu "${source.fileName}" không còn trong phiên học hiện tại.`,
        );
        return;
      }

      if (isWebHtmlPageDocument(doc)) {
        const sourceUrl = getWebSourceUrl(doc);
        if (sourceUrl && typeof window !== "undefined") {
          window.open(sourceUrl, "_blank", "noopener,noreferrer");
        }
        return;
      }

      setIsRightSidebarCollapsed(false);
      openSidePanelCitation({
        documentId: doc.id,
        fileName: doc.file_name,
        pageNo: 1,
      });
    },
    [onNotify, openSidePanelCitation, setIsRightSidebarCollapsed],
  );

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

  // 3. Trạng thái ĐÃ CÓ ghi chú hoặc đang viết nháp mới
  if (visibleSummaries.length > 0 || isDraftMode) {
    // 3A. Chế độ xem Chi tiết (Detail / Notion Editor View)
    if (viewMode === "detail" && effectiveSummary) {
      const editorInstanceKey = draftSessionKey ?? effectiveSummary.id;
      const isDraftPending = effectiveSummary.id === DRAFT_SUMMARY_ID;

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
              summaries={visibleSummaries}
              activeSummary={effectiveSummary}
              isDraft={isDraftPending}
              onSelectSummary={handleSelectSummary}
              onBackToList={handleBackToList}
              onCreateManual={handleCreateManualNote}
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
              autoSaveStatus={effectiveAutoSaveStatus}
              onRetrySave={() => void attemptSaveCurrentNote()}
              zoomPercent={zoomPercent}
              onZoomIn={handleZoomIn}
              onZoomOut={handleZoomOut}
              onZoomReset={handleZoomReset}
              isFocusMode={isFocusMode}
              onToggleFocusMode={toggleFocusMode}
            />

            {/* Vùng soạn thảo Ghi chú BlockNote + TTS neo bên trong để không che RightSidebar */}
            <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
              {externalNoteUpdate && (
                <div
                  role="status"
                  className={`flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2 text-xs ${
                    externalNoteUpdate.deleted
                      ? "border-rose-200 dark:border-rose-900/50 bg-rose-50/90 dark:bg-rose-950/35 text-rose-700 dark:text-rose-300"
                      : "border-indigo-200 dark:border-indigo-900/50 bg-indigo-50/90 dark:bg-indigo-950/35 text-indigo-800 dark:text-indigo-200"
                  }`}
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    <AlertCircle aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                    <span className="[overflow-wrap:anywhere]">
                      {externalNoteUpdate.deleted
                        ? "Ghi chú này vừa bị xóa bởi AI hoặc thao tác hoàn tác."
                        : "Có bản cập nhật mới từ AI cho ghi chú này — nội dung bạn đang gõ vẫn được giữ nguyên."}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {externalNoteUpdate.deleted ? (
                      <button
                        type="button"
                        onClick={handleConfirmDiscardAndLeave}
                        className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg bg-rose-600 px-2.5 text-xs font-semibold text-white hover:bg-rose-700 focus-visible:outline-2 focus-visible:outline-[#4F46E5]"
                      >
                        Quay lại danh sách
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void handleReloadExternalNoteUpdate()}
                        className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg bg-[#4F46E5] px-2.5 text-xs font-semibold text-white hover:bg-[#4338CA] focus-visible:outline-2 focus-visible:outline-[#4F46E5]"
                      >
                        <RefreshCw aria-hidden="true" className="h-3 w-3" />
                        <span>Tải lại bản mới</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setExternalNoteUpdate(null)}
                      className="inline-flex h-7 cursor-pointer items-center rounded-lg px-2 text-xs font-medium hover:bg-black/5 dark:hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-[#4F46E5]"
                    >
                      Đóng
                    </button>
                  </div>
                </div>
              )}

              <SummaryEditor
                summaryId={effectiveSummary.id}
                editorInstanceKey={editorInstanceKey}
                contentRevision={refineRevision}
                title={effectiveSummary.title}
                titleSyncKey={titleSyncKey}
                autoFocusTitle={autoFocusNoteId === effectiveSummary.id}
                initialContent={effectiveSummary.contentJson}
                noteMeta={{
                  isAi: isAiSummaryItem(effectiveSummary),
                  mode: effectiveSummary.sourceMeta?.mode,
                  createdAt: effectiveSummary.createdAt,
                  updatedAt: effectiveSummary.updatedAt,
                  isDraft: isDraftPending,
                }}
                sourceDocuments={activeSourceDocuments}
                onOpenSourceDocument={handleOpenSourceDocument}
                ensureSummaryId={ensureDraftPersisted}
                onChange={(blocks) =>
                  handleEditorAutoSave(effectiveSummary.id, { contentJson: blocks })
                }
                onTitleChange={(nextTitle) =>
                  handleEditorAutoSave(effectiveSummary.id, { title: nextTitle })
                }
                onTitleBlur={() => void flushPendingSave()}
                onMediaCommitted={() => void flushPendingSave()}
                zoomPercent={zoomPercent}
              />

              {/* Web Speech API TTS Floating Mini-Player Pill (anchored inside pane) */}
              <SummaryTtsPlayer
                blocks={effectiveSummary.contentJson}
                title={getNoteDisplayTitle(effectiveSummary.title)}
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
              summaryTitle={getNoteDisplayTitle(effectiveSummary.title)}
              isSubmitting={isRefining}
              onClose={() => setIsRefineModalOpen(false)}
              onSubmit={handleRefineSummary}
            />

            {/* Cảnh báo thay đổi chưa lưu khi rời ghi chú trong trạng thái ngoại tuyến / lỗi lưu */}
            <UnsavedChangesDialog
              isOpen={isUnsavedDialogOpen}
              title="Ghi chú có thay đổi chưa lưu"
              subtitle="Không thể đồng bộ lên máy chủ lúc này"
              description={
                <>
                  Nội dung bạn vừa chỉnh sửa trên{" "}
                  <strong className="font-semibold text-[#11192E] dark:text-white">
                    {getNoteDisplayTitle(effectiveSummary.title)}
                  </strong>{" "}
                  chưa được lưu lên đám mây. Nếu rời khỏi đây bây giờ, các chỉnh sửa chưa đồng bộ sẽ bị mất.
                </>
              }
              saveLabel="Lưu lại"
              discardLabel="Bỏ thay đổi"
              continueLabel="Tiếp tục soạn"
              isSaving={isSavingBeforeLeave}
              errorMessage={unsavedDialogError}
              onSaveAndClose={handleConfirmSaveAndLeave}
              onDiscardAndClose={handleConfirmDiscardAndLeave}
              onClose={handleCancelUnsavedDialog}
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
            summaries={visibleSummaries}
            documents={documents}
            onSelectSummary={handleSelectSummary}
            onCreateManual={handleCreateManualNote}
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
