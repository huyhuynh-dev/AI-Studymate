"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import dynamic from "next/dynamic";
import { useParams, useRouter } from "next/navigation";
import { useChat } from "@ai-sdk/react";
import {
  DefaultChatTransport,
  lastAssistantMessageIsCompleteWithApprovalResponses,
  lastAssistantMessageIsCompleteWithToolCalls,
} from "ai";
import { useCitationNavigation } from "@/contexts/CitationNavigationContext";
import { useAskAi } from "@/contexts/AskAiContext";
import { useThemePreference } from "@/contexts/ThemePreferenceProvider";
import { useWordAgent } from "@/contexts/WordAgentContext";
import { useWorkspaceContextStore } from "@/contexts/WorkspaceContextProvider";
import { useWorkspaceRestore } from "@/contexts/WorkspaceRestoreContext";
import { useFocusMode } from "@/components/layout/FocusModeContext";
import { isValidUuid } from "@/lib/workspace-state-rules";
import { workspaceStateCoordinator } from "@/lib/workspace-state.singleton";
import { useAgentJobs } from "@/hooks/useAgentJobs";
import { useChatSessions } from "@/hooks/useChatSessions";
import { useDocuments } from "@/hooks/useDocuments";
import type { AgentStatusEvent } from "./types";
import { formatSelectionAskPrompt } from "@/lib/ask-ai-prompt.helper";
import {
  handleChatStreamDataPart,
  parseWorkspaceActionDataPart,
  publishWorkspaceSync,
  type WorkspaceActionEvent,
} from "@/lib/workspace-sync";
import { chatSessionsApi } from "@/services/chatSessions.api";
import { canvasArtifactsApi } from "@/services/canvasArtifacts.api";
import { documentsApi } from "@/services/documents.api";

import { BackgroundJobsTray } from "./components/BackgroundJobsTray";
import { ChatComposer } from "./components/ChatComposer";
import { ChatHeader } from "./components/ChatHeader";
import { ComposerContextHeader } from "./components/ComposerContextHeader";
import { EmptyState } from "./components/EmptyState";
import { FullscreenHistoryRail } from "./components/FullscreenHistoryRail";
import { MessageList } from "./components/MessageList";
import { SidebarPopoverProvider } from "./hooks/useSidebarPopoverCoordinator";
import { usePendingAttachmentSender } from "./hooks/usePendingAttachmentSender";
import { useSidebarResize } from "./hooks/useSidebarResize";
import { useWordAgentStreamSync } from "./hooks/useWordAgentStreamSync";
import { ChevronLeft, ExternalLink, FileText, Globe, Loader2 } from "lucide-react";
import {
  getWebSourceDomain,
  getWebSourceUrl,
  isWebHtmlPageDocument,
} from "@/lib/web-source-url.helper";
import { getDisplayDocumentTitle } from "@/components/conversations/DocumentsTab/shared/document-filename.helper";
import {
  EDITABLE_TEXT_EXTENSIONS_ACCEPT,
  isEditableTextDocument,
} from "@/components/conversations/DocumentsTab/editor/document-format-profiles";
import type { EditorCitationTarget } from "@/components/conversations/DocumentsTab/editor/text-anchor-resolver";

const SidePanelPdfViewer = dynamic(
  () => import("@/components/conversations/DocumentsTab/DocumentPdfViewer"),
  {
    ssr: false,
    loading: () => (
      <div className="flex flex-1 flex-col items-center justify-center gap-2.5 bg-neutral-50/80 dark:bg-[#0F1218] text-neutral-500 dark:text-neutral-400">
        <Loader2 className="h-6 w-6 animate-spin text-[#4F46E5] dark:text-[#818CF8]" />
        <span className="text-xs font-medium">Đang mở trình xem PDF…</span>
      </div>
    ),
  }
);

const SidePanelImageViewer = dynamic(
  () => import("@/components/conversations/DocumentsTab/DocumentImageViewer"),
  {
    ssr: false,
    loading: () => (
      <div className="flex flex-1 flex-col items-center justify-center gap-2.5 bg-neutral-50/80 dark:bg-[#0F1218] text-neutral-500 dark:text-neutral-400">
        <Loader2 className="h-6 w-6 animate-spin text-[#4F46E5] dark:text-[#818CF8]" />
        <span className="text-xs font-medium">Đang tải hình ảnh nguồn…</span>
      </div>
    ),
  }
);

const SidePanelTextEditor = dynamic(
  () => import("@/components/conversations/DocumentsTab/editor/DocumentTextEditor"),
  {
    ssr: false,
    loading: () => (
      <div className="flex flex-1 flex-col items-center justify-center gap-2.5 bg-neutral-50/80 dark:bg-[#0F1218] text-neutral-500 dark:text-neutral-400">
        <Loader2 className="h-6 w-6 animate-spin text-[#4F46E5] dark:text-[#818CF8]" />
        <span className="text-xs font-medium">Đang mở trình đọc & soạn thảo…</span>
      </div>
    ),
  }
);

const SidePanelWordEditor = dynamic(
  () => import("@/components/conversations/DocumentsTab/word/DocumentWordEditor"),
  {
    ssr: false,
    loading: () => (
      <div className="flex flex-1 flex-col items-center justify-center gap-2.5 bg-neutral-50/80 dark:bg-[#0F1218] text-neutral-500 dark:text-neutral-400">
        <Loader2 className="h-6 w-6 animate-spin text-blue-600 dark:text-blue-400" />
        <span className="text-xs font-medium">Đang mở tài liệu Word…</span>
      </div>
    ),
  }
);

const SidePanelLegacyDocPreview = dynamic(
  () => import("@/components/conversations/DocumentsTab/word/DocumentLegacyDocPreview"),
  {
    ssr: false,
    loading: () => (
      <div className="flex flex-1 flex-col items-center justify-center gap-2.5 bg-neutral-50/80 dark:bg-[#0F1218] text-neutral-500 dark:text-neutral-400">
        <Loader2 className="h-6 w-6 animate-spin text-blue-600 dark:text-blue-400" />
        <span className="text-xs font-medium">Đang tải bản xem trước tài liệu…</span>
      </div>
    ),
  }
);

const CanvasWorkspaceShell = dynamic(
  () =>
    import("./components/canvas/CanvasWorkspaceShell").then((mod) => ({
      default: mod.CanvasWorkspaceShell,
    })),
  {
    ssr: false,
    loading: () => (
      <div className="flex flex-1 flex-col items-center justify-center gap-2.5 border-l border-[#E5EEFF] dark:border-white/[0.08] bg-white dark:bg-[#12151C] text-neutral-500 dark:text-neutral-400">
        <Loader2 className="h-6 w-6 animate-spin text-[#4F46E5] dark:text-[#818CF8]" />
        <span className="text-xs font-medium">Đang mở không gian Canvas…</span>
      </div>
    ),
  }
);

import {
  isDocxDocument,
  isLegacyWordOrOdtDocument,
} from "@/components/conversations/DocumentsTab/word/word-document.helpers";
import {
  ATTACHMENT_PROCESSING_TIMEOUT_MS,
  DEFAULT_EFFORT,
  DEFAULT_MODEL_ID,
} from "./constants";
import { useAttachments } from "./hooks/useAttachments";
import type {
  AttachedFile,
  ChatMessage,
  ChatSessionItem,
  ChatState,
  ModelConfig,
  SendMessageOptions,
} from "./types";
import { formatSessionTime } from "./utils";

// Giữ nguyên các export cũ để những file khác import từ RightSidebar vẫn chạy
export { EFFORT_LEVELS } from "./constants";
export type {
  AIModelItem,
  AttachedFile,
  ChatMessage,
  ChatSessionItem,
  ChatState,
  EffortLevel,
  SendMessageOptions,
} from "./types";

// ─────────────────────────────────────────────
// Props
// ─────────────────────────────────────────────

export interface RightSidebarProps {
  /**
   * Id của Conversation đang mở. Dùng để:
   *  - lấy / tạo các ChatSession (đoạn chat) thuộc Conversation này
   *  - lấy tài liệu (Document) cho mục "Không gian học tập"
   */
  conversationId?: string | null;
  /** @deprecated Không còn dùng – danh sách đoạn chat giờ lấy theo `conversationId`. */
  subjectId?: string | null;
  /** Tên context tài liệu hiện tại */
  contextTitle?: string;
  /** Whether the sidebar is collapsed */
  isCollapsed?: boolean;
  /** Callback to toggle collapse */
  onToggleCollapse?: () => void;
  /**
   * Callback khi gửi tin nhắn.
   * `options` (mới, tùy chọn) chứa mô hình, mức suy luận và tệp đính kèm đã chọn.
   */
  onSendMessage?: (
    message: string,
    chatSessionId?: string,
    options?: SendMessageOptions
  ) => void;
  /** Additional container classes */
  className?: string;
}

// ─────────────────────────────────────────────
// Main Component: RightSidebar
// ─────────────────────────────────────────────

export default function RightSidebar({
  conversationId: propConversationId,
  subjectId: propSubjectId,
  contextTitle,
  isCollapsed = false,
  onToggleCollapse,
  onSendMessage,
  className = "",
}: RightSidebarProps) {
  // Tự động trích xuất conversationId từ URL params (/home/[subjectId]/[conversationId]) nếu prop không truyền vào
  const params = useParams();
  const router = useRouter();
  const routeSubjectId =
    typeof params?.subjectId === "string"
      ? params.subjectId
      : Array.isArray(params?.subjectId)
        ? params.subjectId[0]
        : null;
  const routeConversationId =
    typeof params?.conversationId === "string"
      ? params.conversationId
      : Array.isArray(params?.conversationId)
        ? params.conversationId[0]
        : null;

  const conversationId = propConversationId || routeConversationId;
  const effectiveSubjectId = propSubjectId || routeSubjectId;
  const {
    status: restoreStatus,
    peekConversationIntent,
    clearChatSessionIntent,
  } = useWorkspaceRestore();
  const { setTheme } = useThemePreference();
  const {
    jobs,
    activeJobsCount,
    latestNotification,
    dismissNotification,
    refreshJobs,
    retryJob,
    cancelJob,
  } = useAgentJobs(conversationId);
  const refreshJobsRef = useRef(refreshJobs);
  refreshJobsRef.current = refreshJobs;
  const applyWorkspaceActionRef = useRef<
    ((action: WorkspaceActionEvent) => void) | null
  >(null);

  // ── Chat state (activeChatId = id của ChatSession đang mở) ──
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const activeChatIdRef = useRef<string | null>(null);
  activeChatIdRef.current = activeChatId;

  // Lưu danh sách documentIds được đính kèm cho lượt gửi tin nhắn hiện tại
  const pendingAttachedDocIdsRef = useRef<string[]>([]);
  // Lưu câu hỏi gần nhất của người dùng để làm ngữ cảnh phụ trợ khi sinh câu hỏi gợi ý
  const lastUserQuestionRef = useRef<string>("");

  const [inputValue, setInputValue] = useState("");
  const [isCreatingSession, setIsCreatingSession] = useState(false);
  const [, setIsLoadingMessages] = useState(false);
  const [dismissedErrorKey, setDismissedErrorKey] = useState<string | null>(null);
  const composerInputRef = useRef<HTMLTextAreaElement>(null);

  // ── Resizable, Fullscreen & Side-panel Source Reader states ──
  const { sidePanelTarget, closeSidePanelCitation } = useCitationNavigation();
  const { pendingAskRequest, consumeAskRequest, setIsAiResponding } = useAskAi();
  const {
    activeWordDocument,
    activeConversationId,
    selection: wordSelection,
    changeMode: wordChangeMode,
    setChangeMode: setWordChangeMode,
    clearSelection: clearWordSelection,
    pendingComposerPrompt,
    consumePendingComposerPrompt,
    exportActiveSnapshotForAgent,
    streamTextToActiveEditor,
    pushPerformActionToActiveEditor,
    syncAgentSnapshotFromServer,
  } = useWordAgent();
  const { setIsRightSidebarCollapsed } = useFocusMode();
  const workspaceStore = useWorkspaceContextStore();
  const workspaceStoreRef = useRef(workspaceStore);
  workspaceStoreRef.current = workspaceStore;

  const isWordContextForConversation = Boolean(
    activeWordDocument &&
      conversationId &&
      activeConversationId === conversationId
  );

  // Đồng bộ trạng thái Word Agent (changeMode & selectedText) vào WorkspaceContextStore
  useEffect(() => {
    if (!workspaceStore || !isWordContextForConversation || !activeWordDocument) {
      return;
    }
    workspaceStore.patchDocumentsViewingDoc({
      documentId: activeWordDocument.id,
      fileName: activeWordDocument.file_name,
      viewerKind: "word",
      wordChangeMode,
      selectedText: wordSelection?.text ?? "",
    });
  }, [
    workspaceStore,
    isWordContextForConversation,
    activeWordDocument,
    wordChangeMode,
    wordSelection?.text,
  ]);

  const activeWordContextRef = useRef<{
    documentId: string;
    changeMode: "tracked" | "direct";
    selectedText?: string;
  } | null>(null);
  activeWordContextRef.current =
    isWordContextForConversation && activeWordDocument
      ? {
          documentId: activeWordDocument.id,
          changeMode: wordChangeMode,
          ...(wordSelection?.text ? { selectedText: wordSelection.text } : {}),
        }
      : null;

  const exportWordSnapshotRef = useRef(exportActiveSnapshotForAgent);
  exportWordSnapshotRef.current = exportActiveSnapshotForAgent;
  const streamTextToActiveEditorRef = useRef(streamTextToActiveEditor);
  streamTextToActiveEditorRef.current = streamTextToActiveEditor;
  const pushPerformActionToActiveEditorRef = useRef(pushPerformActionToActiveEditor);
  pushPerformActionToActiveEditorRef.current = pushPerformActionToActiveEditor;
  const syncWordSnapshotRef = useRef(syncAgentSnapshotFromServer);
  syncWordSnapshotRef.current = syncAgentSnapshotFromServer;
  const sidebarContainerRef = useRef<HTMLElement | null>(null);
  const chatHeaderRef = useRef<HTMLElement | null>(null);
  const enqueueWordSyncPayloadRef = useRef<
    ((payload: {
      resource?: string;
      entityId?: string;
      changeMode?: "tracked" | "direct";
      count?: number;
      requiresSnapshotReload?: boolean;
    }) => void) | null
  >(null);

  const {
    sidebarWidth,
    minSidebarWidth,
    maxSidebarWidth,
    isDragging,
    isMobileViewport,
    handleSeparatorPointerDown,
    handleSeparatorKeyDown,
  } = useSidebarResize({ sidePanelTarget });

  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [isFullscreenHistoryOpen, setIsFullscreenHistoryOpen] =
    useState<boolean>(true);
  const [activeCanvasArtifactId, setActiveCanvasArtifactId] = useState<
    string | null
  >(null);
  const [canvasRefreshNonce, setCanvasRefreshNonce] = useState<number>(0);
  const [isCanvasMaximized, setIsCanvasMaximized] = useState<boolean>(false);
  const [isCanvasResizing, setIsCanvasResizing] = useState<boolean>(false);
  const [canvasWidthRatio, setCanvasWidthRatio] = useState<number>(() => {
    if (typeof window === "undefined") return 0.62;
    const saved = Number(window.localStorage.getItem("studymate:canvas-split-ratio"));
    if (Number.isFinite(saved) && saved >= 0.38 && saved <= 0.78) {
      return saved;
    }
    return 0.62;
  });
  const lastSeenCanvasUpdateKeyRef = useRef<string | null>(null);
  const canvasSplitStartXRef = useRef<number>(0);
  const canvasSplitStartRatioRef = useRef<number>(0.62);
  const [mounted, setMounted] = useState<boolean>(false);
  const [dismissedSidePanelCitationNonce, setDismissedSidePanelCitationNonce] =
    useState<number | null>(null);

  const isSidePanelOpen = Boolean(sidePanelTarget);

  const sidePanelCitationTarget = useMemo<EditorCitationTarget | null>(() => {
    if (!sidePanelTarget || sidePanelTarget.nonce === dismissedSidePanelCitationNonce) {
      return null;
    }
    return {
      documentId: sidePanelTarget.documentId,
      fileName: sidePanelTarget.fileName,
      citationId: sidePanelTarget.citationId,
      chunkId: sidePanelTarget.chunkId,
      chunkIndex: sidePanelTarget.chunkIndex,
      pageNo: sidePanelTarget.pageNo,
      rawContent: sidePanelTarget.rawContent,
      headings: sidePanelTarget.headings,
      textAnchor: sidePanelTarget.textAnchor,
      nonce: sidePanelTarget.nonce,
    };
  }, [sidePanelTarget, dismissedSidePanelCitationNonce]);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Hỗ trợ phím ESC để thoát nhanh phóng to Canvas, đóng Canvas, toàn màn hình hoặc trình xem nguồn
  useEffect(() => {
    if (!isFullscreen && !isSidePanelOpen && !activeCanvasArtifactId) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (activeCanvasArtifactId && isCanvasMaximized) {
        setIsCanvasMaximized(false);
        return;
      }
      if (activeCanvasArtifactId) {
        setActiveCanvasArtifactId(null);
        setIsCanvasMaximized(false);
        return;
      }
      if (isFullscreen) {
        setIsFullscreen(false);
        return;
      }
      if (isSidePanelOpen) {
        closeSidePanelCitation();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    isFullscreen,
    isSidePanelOpen,
    activeCanvasArtifactId,
    isCanvasMaximized,
    closeSidePanelCitation,
  ]);

  const handleCanvasSeparatorPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      canvasSplitStartXRef.current = e.clientX;
      canvasSplitStartRatioRef.current = canvasWidthRatio;
      setIsCanvasResizing(true);
      const containerWidth = Math.max(window.innerWidth, 1);

      const handlePointerMove = (moveEvent: PointerEvent) => {
        const deltaX = canvasSplitStartXRef.current - moveEvent.clientX;
        const rawRatio = canvasSplitStartRatioRef.current + deltaX / containerWidth;
        const clamped = Math.min(0.78, Math.max(0.38, rawRatio));
        setCanvasWidthRatio(clamped);
      };

      const handlePointerUp = () => {
        setIsCanvasResizing(false);
        setCanvasWidthRatio((latest) => {
          if (typeof window !== "undefined") {
            window.localStorage.setItem(
              "studymate:canvas-split-ratio",
              String(Math.round(latest * 1000) / 1000),
            );
          }
          return latest;
        });
        window.removeEventListener("pointermove", handlePointerMove);
        window.removeEventListener("pointerup", handlePointerUp);
      };

      window.addEventListener("pointermove", handlePointerMove);
      window.addEventListener("pointerup", handlePointerUp);
    },
    [canvasWidthRatio],
  );

  const handleCanvasSeparatorKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      e.preventDefault();
      const step = e.key === "ArrowLeft" ? 0.04 : -0.04;
      setCanvasWidthRatio((prev) => {
        const next = Math.min(0.78, Math.max(0.38, prev + step));
        if (typeof window !== "undefined") {
          window.localStorage.setItem(
            "studymate:canvas-split-ratio",
            String(Math.round(next * 1000) / 1000),
          );
        }
        return next;
      });
    },
    [],
  );

  // ── Follow-up Suggestions state ──
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [isLoadingSuggestions, setIsLoadingSuggestions] = useState(false);
  const [liveAgentStatus, setLiveAgentStatus] =
    useState<AgentStatusEvent | null>(null);

  // ── Model / reasoning ──
  const [modelConfig, setModelConfig] = useState<ModelConfig>({
    modelId: DEFAULT_MODEL_ID,
    effort: DEFAULT_EFFORT,
    thinking: false,
  });
  const modelConfigRef = useRef<ModelConfig>(modelConfig);
  modelConfigRef.current = modelConfig;

  const updateModelConfig = useCallback(
    (patch: Partial<ModelConfig>) => setModelConfig((prev) => ({ ...prev, ...patch })),
    []
  );

  // ── Data hooks ──
  const {
    chatSessions,
    isLoading,
    createSession,
    updateSession,
    deleteSession,
    refresh: refreshSessions,
  } = useChatSessions(conversationId);
  const { documents, uploadFile, downloadDocument, updateDocumentInCache } = useDocuments(conversationId);

  const sidePanelDocument = useMemo(() => {
    if (!sidePanelTarget?.documentId) return null;
    return documents.find((d) => d.id === sidePanelTarget.documentId) ?? null;
  }, [documents, sidePanelTarget?.documentId]);

  const retryAttachedDocument = useCallback(
    async (documentId: string) => {
      const updated = await documentsApi.retryProcessing(documentId);
      if (updated) {
        updateDocumentInCache(updated);
      }
      return updated;
    },
    [updateDocumentInCache]
  );

  // ── Attachments ──
  const {
    files: attachedFiles,
    inputRef: fileInputRef,
    openLocalPicker,
    handleLocalInputChange,
    uploadLocalFiles,
    addWorkspaceDoc,
    addWorkspaceDocs,
    removeFile,
    retryFile,
    clearFiles,
    restoreFiles,
  } = useAttachments({
    uploadFile,
    retryDocument: retryAttachedDocument,
    documents,
  });

  // ── Vercel AI SDK useChat ──
  const transport = useMemo(() => {
    return new DefaultChatTransport({
      prepareSendMessagesRequest: ({ messages }) => {
        const id = activeChatIdRef.current;
        const attachedDocumentIds = pendingAttachedDocIdsRef.current;
        pendingAttachedDocIdsRef.current = [];
        const currentConfig = modelConfigRef.current;
        const currentWordContext = activeWordContextRef.current;
        const uiContext = workspaceStoreRef.current?.getSnapshot() ?? null;
        const uiContextDisabled =
          workspaceStoreRef.current !== null &&
          workspaceStoreRef.current.isEnabled() === false;
        const targetApi = `/api/proxy/chat-agent/sessions/${id}/chat`;
        console.log(
          "[RightSidebar] prepareSendMessagesRequest -> Target API:",
          targetApi,
          "Messages:",
          messages,
          "AttachedDocumentIds:",
          attachedDocumentIds,
          "ModelConfig:",
          currentConfig,
          "WordContext:",
          currentWordContext,
          "UiContext:",
          uiContext,
          "UiContextDisabled:",
          uiContextDisabled,
        );
        return {
          api: targetApi,
          body: {
            messages,
            ...(attachedDocumentIds.length > 0 ? { attachedDocumentIds } : {}),
            ...(currentWordContext ? { activeWordContext: currentWordContext } : {}),
            ...(uiContext ? { uiContext } : {}),
            ...(uiContextDisabled ? { uiContextDisabled: true } : {}),
            modelId: currentConfig.modelId,
            effort: currentConfig.effort,
          },
        };
      },
    });
  }, []);

  const {
    messages,
    setMessages,
    sendMessage: aiSendMessage,
    stop,
    regenerate,
    addToolOutput,
    addToolApprovalResponse,
    status,
    error: chatError,
  } = useChat({
    transport,
    sendAutomaticallyWhen: ({ messages: currentMessages }) =>
      lastAssistantMessageIsCompleteWithToolCalls({ messages: currentMessages }) ||
      lastAssistantMessageIsCompleteWithApprovalResponses({
        messages: currentMessages,
      }),
    onData: (dataPart) => {
      handleChatStreamDataPart(dataPart);
      const workspaceAction = parseWorkspaceActionDataPart(dataPart);
      if (workspaceAction) {
        applyWorkspaceActionRef.current?.(workspaceAction);
      }
      if (
        dataPart &&
        typeof dataPart === "object" &&
        "type" in dataPart &&
        dataPart.type === "data-agent-status" &&
        "data" in dataPart &&
        dataPart.data &&
        typeof dataPart.data === "object"
      ) {
        const statusPayload = dataPart.data as {
          phase?: unknown;
          label?: unknown;
          toolName?: unknown;
          stepIndex?: unknown;
        };
        if (
          (statusPayload.phase === "compacted" ||
            statusPayload.phase === "tool_running" ||
            statusPayload.phase === "synthesizing") &&
          typeof statusPayload.label === "string" &&
          statusPayload.label.trim()
        ) {
          setLiveAgentStatus({
            phase: statusPayload.phase,
            label: statusPayload.label,
            ...(typeof statusPayload.toolName === "string"
              ? { toolName: statusPayload.toolName }
              : {}),
            ...(typeof statusPayload.stepIndex === "number"
              ? { stepIndex: statusPayload.stepIndex }
              : {}),
          });
        }
      }
      if (
        dataPart &&
        typeof dataPart === "object" &&
        "type" in dataPart &&
        dataPart.type === "data-workspace-sync" &&
        "data" in dataPart &&
        dataPart.data &&
        typeof dataPart.data === "object"
      ) {
        const payload = dataPart.data as {
          resource?: string;
          entityId?: string;
          changeMode?: "tracked" | "direct";
          count?: number;
          requiresSnapshotReload?: boolean;
        };
        if (
          payload.resource === "word-document" &&
          typeof payload.entityId === "string"
        ) {
          enqueueWordSyncPayloadRef.current?.(payload);
        }
      }
    },
    onError: (err) => {
      const msg = err?.message || "";
      const isExpectedNetworkInterrupt =
        err?.name === "AbortError" ||
        /failed to fetch|network\s*error|load failed|aborted/i.test(msg);
      if (isExpectedNetworkInterrupt) {
        console.warn("[RightSidebar] useChat network interrupted:", msg);
      } else {
        console.error("[RightSidebar] useChat onError:", err);
      }
      setIsLoadingSuggestions(false);
      setLiveAgentStatus(null);
    },
    onFinish: async ({ message }) => {
      console.log("[RightSidebar] useChat onFinish -> Tin nhắn AI nhận về thành công:", message);
      setLiveAgentStatus(null);
      setDismissedErrorKey(null);
      refreshSessions();

      // Tự động sinh 2-3 câu hỏi gợi ý tiếp nối sau khi AI trả lời xong
      const currentSessionId = activeChatIdRef.current;
      if (message.role === "assistant" && currentSessionId) {
        const assistantText = Array.isArray(message.parts)
          ? message.parts
              .filter((p: any) => p.type === "text" && typeof p.text === "string")
              .map((p: any) => p.text)
              .join("\n\n")
              .trim()
          : "";

        if (assistantText) {
          setIsLoadingSuggestions(true);
          try {
            const generated = await chatSessionsApi.generateSuggestions(
              currentSessionId,
              {
                lastAssistantResponse: assistantText,
                lastUserQuestion: lastUserQuestionRef.current || undefined,
              }
            );
            // Đảm bảo người dùng vẫn đang mở đúng phiên chat này trước khi hiển thị gợi ý
            if (activeChatIdRef.current === currentSessionId) {
              setSuggestions(generated);
            }
          } catch (suggestionErr) {
            console.warn(
              "[RightSidebar] Lỗi khi tạo câu hỏi gợi ý:",
              suggestionErr
            );
          } finally {
            if (activeChatIdRef.current === currentSessionId) {
              setIsLoadingSuggestions(false);
            }
          }
        }
      }
    },
  });

  if (chatError) {
    console.warn("[RightSidebar] Trạng thái chatError:", chatError);
  }

  const {
    resetCompletedStreamTools,
    markHistoryStreamToolsCompleted,
    enqueueWordSyncPayload,
  } = useWordAgentStreamSync({
    messages,
    status,
    activeWordContextRef,
    streamTextToActiveEditorRef,
    pushPerformActionToActiveEditorRef,
    syncWordSnapshotRef,
  });
  enqueueWordSyncPayloadRef.current = enqueueWordSyncPayload;

  /** Gửi tin nhắn thực tế kèm danh sách documentId đã sẵn sàng */
  const executeDirectSend = useCallback(
    async (
      text: string,
      sessionId: string,
      filesToSend: AttachedFile[],
      isNewChat: boolean
    ) => {
      if (filesToSend.some((f) => f.status !== "ready")) {
        console.warn(
          "[RightSidebar] Chặn executeDirectSend vì còn tệp đính kèm chưa sẵn sàng:",
          filesToSend
        );
        return;
      }

      // Trích xuất danh sách documentId từ các tài liệu đã hoàn tất xử lý (ready)
      const readyDocIds = filesToSend
        .filter((f) => f.documentId && f.status === "ready")
        .map((f) => f.documentId as string);

      pendingAttachedDocIdsRef.current = readyDocIds;
      const attachedNames = filesToSend
        .filter((f) => f.status !== "error")
        .map((f) => f.name);

      setInputValue("");
      clearFiles();

      console.log("[RightSidebar] Chuẩn bị gửi tin nhắn AI:", {
        text,
        sessionId,
        conversationId,
        readyDocIds,
      });

      onSendMessage?.(text, sessionId, {
        model: modelConfig.modelId,
        effort: modelConfig.effort,
        thinking: modelConfig.thinking,
        attachedFiles: filesToSend,
      });

      const wordContext = activeWordContextRef.current;
      if (wordContext?.documentId) {
        try {
          const dirtyBlob = await exportWordSnapshotRef.current(
            wordContext.documentId
          );
          if (dirtyBlob) {
            await documentsApi.stageAgentWorkingSnapshot(
              wordContext.documentId,
              dirtyBlob
            );
          }
        } catch (stageErr) {
          console.warn(
            "[RightSidebar] Không thể đồng bộ bản nháp Word trước khi gửi AI:",
            stageErr
          );
        }
      }

      console.log("[RightSidebar] Kích hoạt aiSendMessage({ text })...");
      const sendPromise = aiSendMessage({
        text,
        metadata: { attachedFiles: attachedNames },
      } as any);

      if (attachedNames.length > 0) {
        setMessages((prev) => {
          const lastUserIdx = prev.map((m) => m.role).lastIndexOf("user");
          if (lastUserIdx === -1) return prev;
          const updated = [...prev];
          updated[lastUserIdx] = {
            ...updated[lastUserIdx],
            attachedFiles: attachedNames,
            metadata: {
              ...(updated[lastUserIdx] as any)?.metadata,
              attachedFiles: attachedNames,
            },
          } as any;
          return updated;
        });
      }

      await sendPromise;
      console.log("[RightSidebar] aiSendMessage đã gọi xong.");

      // Nếu là phiên mới, sau 1.2s kích hoạt tải lại tiêu đề mới do Ollama cập nhật ngầm
      if (isNewChat) {
        setTimeout(() => {
          refreshSessions();
        }, 1200);
      }
    },
    [
      conversationId,
      clearFiles,
      onSendMessage,
      modelConfig,
      aiSendMessage,
      setMessages,
      refreshSessions,
    ]
  );

  const handleRestoreDraft = useCallback(
    (text: string, files: AttachedFile[]) => {
      setInputValue(text);
      restoreFiles(files);
    },
    [restoreFiles]
  );

  const {
    pendingSubmission,
    setPendingSubmission,
    handleCancelPendingSubmission,
  } = usePendingAttachmentSender({
    documents,
    onRestoreDraft: handleRestoreDraft,
    onExecuteDirectSend: executeDirectSend,
  });

  const isSending =
    status === "submitted" ||
    status === "streaming" ||
    isCreatingSession ||
    Boolean(pendingSubmission);

  useEffect(() => {
    if (!isSending) {
      setLiveAgentStatus(null);
    }
  }, [isSending]);

  const sessions: ChatSessionItem[] = useMemo(
    () =>
      chatSessions.map((s) => {
        const date = new Date(s.created_at);
        return {
          id: s.id,
          title: s.title,
          lastMessage: "Nhấn để tiếp tục cuộc trò chuyện",
          lastMessageRole: "ai" as const,
          timestamp: formatSessionTime(date),
          rawDate: date,
        };
      }),
    [chatSessions]
  );

  // ── Derived ──
  const chatState: ChatState = messages.length > 0 ? "active" : "empty";

  const headerTitle = useMemo(() => {
    if (chatState === "empty") return "Đoạn chat mới";
    const session = sessions.find((s) => s.id === activeChatId);
    if (session) return session.title;
    const firstUserMsg = messages.find((m) => m.role === "user");
    if (firstUserMsg) {
      if (firstUserMsg.parts && firstUserMsg.parts.length > 0) {
        const textPart = firstUserMsg.parts.find((p) => p.type === "text");
        if (textPart && "text" in textPart) {
          return (textPart as { text: string }).text.slice(0, 50);
        }
      }
      if ((firstUserMsg as unknown as { content?: string }).content) {
        return (firstUserMsg as unknown as { content: string }).content.slice(0, 50);
      }
    }
    return "Đoạn chat hiện tại";
  }, [chatState, sessions, activeChatId, messages]);

  const shortContext = contextTitle ? contextTitle.split(" – ")[0] : undefined;

  // ── Handlers ──
  const handleOpenSummary = useCallback(
    (summaryId: string) => {
      if (!summaryId) return;
      if (activeCanvasArtifactId) {
        setActiveCanvasArtifactId(null);
      }
      if (isFullscreen) {
        setIsFullscreen(false);
      }
      if (typeof window !== "undefined") {
        window.sessionStorage.setItem("studymate:open-summary-id", summaryId);
        window.dispatchEvent(
          new CustomEvent("studymate:open-summary", { detail: { summaryId } })
        );
      }
    },
    [activeCanvasArtifactId, isFullscreen]
  );

  const handleOpenCanvas = useCallback((artifactId: string) => {
    if (!artifactId) return;
    setActiveCanvasArtifactId(artifactId);
    setIsFullscreenHistoryOpen(false);
    setIsFullscreen(true);
  }, []);

  // Tự động đồng bộ Canvas đang mở khi AI gọi manageCanvas(action="update") lên phiên bản mới
  useEffect(() => {
    if (!activeCanvasArtifactId || !Array.isArray(messages) || messages.length === 0) {
      return;
    }
    for (let i = messages.length - 1; i >= 0; i--) {
      const msg = messages[i] as { role?: string; parts?: Array<Record<string, unknown>> };
      if (msg.role === "user") break;
      const parts = Array.isArray(msg.parts) ? msg.parts : [];
      for (const part of parts) {
        const partType = typeof part.type === "string" ? part.type : "";
        const isManageCanvas =
          partType === "tool-manageCanvas" || part.toolName === "manageCanvas";
        if (!isManageCanvas || part.state !== "output-available") continue;
        const out =
          part.output && typeof part.output === "object"
            ? (part.output as Record<string, unknown>)
            : null;
        if (
          out?.ok === true &&
          out.action === "update" &&
          out.artifactId === activeCanvasArtifactId &&
          typeof out.versionNumber === "number"
        ) {
          const updateKey = `${activeCanvasArtifactId}:v${out.versionNumber}`;
          if (lastSeenCanvasUpdateKeyRef.current !== updateKey) {
            lastSeenCanvasUpdateKeyRef.current = updateKey;
            setCanvasRefreshNonce((prev) => prev + 1);
          }
          return;
        }
      }
    }
  }, [activeCanvasArtifactId, messages]);

  const handlePromoteToCanvas = useCallback(
    async (payload: { messageId: string; title: string; content: string }) => {
      if (!conversationId || !payload.content.trim()) return;
      try {
        const created = await canvasArtifactsApi.create(conversationId, {
          title: payload.title,
          kind: "document",
          chatSessionId: activeChatId ?? undefined,
          sourceMessageId: payload.messageId,
          authorType: "ai",
          contentMarkdown: payload.content,
          changeSummary: "Mở từ nội dung trò chuyện",
        });
        setActiveCanvasArtifactId(created.id);
        setIsFullscreenHistoryOpen(false);
        setIsFullscreen(true);
      } catch (err) {
        console.error("[Canvas] Không thể tạo artifact từ tin nhắn:", err);
      }
    },
    [conversationId, activeChatId]
  );

  const handleOpenFlashcardDeck = useCallback(
    (deckId: string) => {
      if (!deckId) return;
      if (isFullscreen) {
        setIsFullscreen(false);
      }
      if (typeof window !== "undefined") {
        window.sessionStorage.setItem("studymate:open-deck-id", deckId);
        window.dispatchEvent(
          new CustomEvent("studymate:open-flashcard-deck", {
            detail: { deckId },
          })
        );
      }
    },
    [isFullscreen]
  );

  const handleOpenQuiz = useCallback(
    (quizId: string) => {
      if (!quizId) return;
      if (isFullscreen) {
        setIsFullscreen(false);
      }
      if (typeof window !== "undefined") {
        window.sessionStorage.setItem("studymate:open-quiz-id", quizId);
        window.dispatchEvent(
          new CustomEvent("studymate:open-quiz", {
            detail: { quizId },
          })
        );
      }
    },
    [isFullscreen]
  );

  const resetChatUiState = useCallback(() => {
    setActiveChatId(null);
    activeChatIdRef.current = null;
    pendingAttachedDocIdsRef.current = [];
    lastUserQuestionRef.current = "";
    setPendingSubmission(null);
    setSuggestions([]);
    setIsLoadingSuggestions(false);
    setLiveAgentStatus(null);
    resetCompletedStreamTools();
    setMessages([]);
    setInputValue("");
    clearFiles();
    if (typeof window !== "undefined" && conversationId) {
      window.sessionStorage.removeItem(
        `studymate:active-session:${conversationId}`
      );
    }
  }, [
    setPendingSubmission,
    resetCompletedStreamTools,
    setMessages,
    clearFiles,
    conversationId,
  ]);

  const handleNewChat = useCallback(() => {
    resetChatUiState();
    if (isValidUuid(effectiveSubjectId) && isValidUuid(conversationId)) {
      workspaceStateCoordinator.reportChatSession(
        effectiveSubjectId,
        conversationId,
        null
      );
    }
  }, [resetChatUiState, effectiveSubjectId, conversationId]);

  // Chuyển sang Conversation khác → chỉ reset UI cục bộ, không ghi đè chatSessionId thành null lên server
  const [trackedConversationId, setTrackedConversationId] = useState(conversationId);
  if (trackedConversationId !== conversationId) {
    setTrackedConversationId(conversationId);
    resetChatUiState();
  }

  const handleSelectChat = useCallback(
    async (id: string) => {
      setActiveChatId(id);
      activeChatIdRef.current = id;
      setPendingSubmission(null);
      if (typeof window !== "undefined" && conversationId) {
        window.sessionStorage.setItem(
          `studymate:active-session:${conversationId}`,
          id
        );
      }
      if (isValidUuid(effectiveSubjectId) && isValidUuid(conversationId)) {
        workspaceStateCoordinator.reportChatSession(
          effectiveSubjectId,
          conversationId,
          id
        );
      }
      setSuggestions([]);
      setIsLoadingSuggestions(false);
      setLiveAgentStatus(null);
      try {
        setIsLoadingMessages(true);
        const history = await chatSessionsApi.getMessages(id);
        const normalized = (history || []).map((m: any) => ({
          ...m,
          attachedFiles: m.attachedFiles || m.metadata?.attachedFiles,
        }));
        markHistoryStreamToolsCompleted(normalized);
        setMessages(normalized);
      } catch (err) {
        console.error("Lỗi khi tải lịch sử tin nhắn:", err);
      } finally {
        setIsLoadingMessages(false);
      }
    },
    [
      setPendingSubmission,
      markHistoryStreamToolsCompleted,
      setMessages,
      conversationId,
      effectiveSubjectId,
    ]
  );

  // Tự động phục hồi phiên chat đang mở: ưu tiên sessionStorage của tab, fallback từ server xuyên thiết bị
  useEffect(() => {
    if (
      !conversationId ||
      activeChatId ||
      isLoading ||
      chatSessions.length === 0
    ) {
      return;
    }

    if (typeof window !== "undefined") {
      const savedSessionId = window.sessionStorage.getItem(
        `studymate:active-session:${conversationId}`
      );
      if (savedSessionId && chatSessions.some((s) => s.id === savedSessionId)) {
        void handleSelectChat(savedSessionId);
        return;
      }
    }

    if (restoreStatus !== "bootstrapping") {
      const serverSessionId =
        peekConversationIntent(conversationId)?.chatSessionId ?? null;
      if (serverSessionId && chatSessions.some((s) => s.id === serverSessionId)) {
        void handleSelectChat(serverSessionId);
      }
      clearChatSessionIntent(conversationId);
    }
  }, [
    conversationId,
    activeChatId,
    isLoading,
    chatSessions,
    handleSelectChat,
    restoreStatus,
    peekConversationIntent,
    clearChatSessionIntent,
  ]);

  /** Ném lỗi nếu API thất bại → HistorySessionRow tự hiển thị thông báo */
  const handleRenameChat = useCallback(
    async (id: string, newTitle: string) => {
      await updateSession(id, newTitle);
    },
    [updateSession]
  );

  /** Ném lỗi nếu API thất bại → HistorySessionRow tự hiển thị thông báo */
  const handleDeleteChat = useCallback(
    async (id: string) => {
      await deleteSession(id);

      // Đang mở chính đoạn chat vừa xóa → quay về đoạn chat mới
      if (id === activeChatId) handleNewChat();
    },
    [deleteSession, activeChatId, handleNewChat]
  );

  const sendMessage = useCallback(
    async (rawText: string) => {
      const text = rawText.trim();
      if ((!text && attachedFiles.length === 0) || isSending) return;

      // Bảo vệ BUG-007: Chặn gửi tuyệt đối khi còn tệp đính kèm đang tải, đang xử lý hoặc bị lỗi
      const unreadyFiles = attachedFiles.filter((f) => f.status !== "ready");
      if (unreadyFiles.length > 0) {
        console.warn(
          "[RightSidebar] Chặn gửi tin nhắn vì có tệp đính kèm chưa sẵn sàng:",
          unreadyFiles.map((f) => ({ name: f.name, status: f.status }))
        );
        return;
      }

      // Xóa ngay các câu hỏi gợi ý cũ khi người dùng gửi câu hỏi mới hoặc bấm chọn gợi ý
      setSuggestions([]);
      setIsLoadingSuggestions(false);
      lastUserQuestionRef.current = text;

      let sessionId = activeChatIdRef.current;
      const isNewChat = !sessionId;

      try {
        if (isNewChat && conversationId) {
          setIsCreatingSession(true);
          try {
            const created = await createSession("Đoạn chat mới");
            if (created?.id) {
              sessionId = created.id;
              activeChatIdRef.current = created.id;
              setActiveChatId(created.id);
              if (typeof window !== "undefined" && conversationId) {
                window.sessionStorage.setItem(
                  `studymate:active-session:${conversationId}`,
                  created.id
                );
              }
              if (
                isValidUuid(effectiveSubjectId) &&
                isValidUuid(conversationId)
              ) {
                workspaceStateCoordinator.reportChatSession(
                  effectiveSubjectId,
                  conversationId,
                  created.id
                );
              }
            }
          } catch (createError) {
            console.error("Lỗi khi tạo ChatSession trên server:", createError);
          }
        }

        if (!sessionId) {
          console.warn(
            "Không thể gửi tin nhắn do chưa có ChatSession. conversationId:",
            conversationId
          );
          return;
        }

        // Toàn bộ tệp đính kèm đã ở trạng thái ready (hoặc không có tệp đính kèm) -> Gửi trực tiếp
        await executeDirectSend(text, sessionId, attachedFiles, isNewChat);
      } catch (error) {
        console.error("Lỗi khi gửi tin nhắn:", error);
      } finally {
        setIsCreatingSession(false);
      }
    },
    [
      attachedFiles,
      isSending,
      conversationId,
      effectiveSubjectId,
      createSession,
      executeDirectSend,
    ]
  );

  // Đồng bộ trạng thái AI đang phản hồi sang AskAiContext cho BubbleMenu
  useEffect(() => {
    setIsAiResponding(isSending);
    return () => {
      setIsAiResponding(false);
    };
  }, [isSending, setIsAiResponding]);

  // Tiếp nhận yêu cầu "Hỏi AI" từ đoạn văn bản được bôi đen trong Editor (BubbleMenu)
  useEffect(() => {
    if (!pendingAskRequest) return;

    // Bảo đảm khung Chat ở RightSidebar hiển thị ngay cho người dùng xem câu trả lời
    if (isCollapsed) {
      setIsRightSidebarCollapsed(false);
    }
    if (isSidePanelOpen) {
      if (isFullscreen) {
        setIsFullscreen(false);
      }
      closeSidePanelCitation();
    }

    if (isSending) {
      return;
    }

    const formattedMessage = formatSelectionAskPrompt({
      selectedText: pendingAskRequest.selectedText,
      prompt: pendingAskRequest.prompt,
      fileName: pendingAskRequest.source?.fileName,
      pageNo: pendingAskRequest.source?.pageNo,
    });

    consumeAskRequest();
    void sendMessage(formattedMessage);
  }, [
    pendingAskRequest,
    isSending,
    isCollapsed,
    isSidePanelOpen,
    isFullscreen,
    setIsRightSidebarCollapsed,
    closeSidePanelCitation,
    consumeAskRequest,
    sendMessage,
  ]);

  useEffect(() => {
    if (!pendingComposerPrompt) return;

    if (isCollapsed) {
      setIsRightSidebarCollapsed(false);
    }
    if (isSidePanelOpen) {
      if (isFullscreen) {
        setIsFullscreen(false);
      }
      closeSidePanelCitation();
    }

    if (!pendingComposerPrompt.autoSend) {
      if (pendingComposerPrompt.prompt) {
        setInputValue((prev) =>
          prev.trim().length > 0 ? prev : pendingComposerPrompt.prompt
        );
      }
      consumePendingComposerPrompt();
      return;
    }

    if (isSending) {
      return;
    }

    const promptToSend = pendingComposerPrompt.prompt;
    consumePendingComposerPrompt();
    if (promptToSend) {
      void sendMessage(promptToSend);
    }
  }, [
    pendingComposerPrompt,
    isSending,
    isCollapsed,
    isSidePanelOpen,
    isFullscreen,
    setIsRightSidebarCollapsed,
    closeSidePanelCitation,
    consumePendingComposerPrompt,
    sendMessage,
  ]);

  const handleApproveTool = useCallback(
    (approval: { id: string; approved: boolean; reason?: string }) => {
      void addToolApprovalResponse(approval);
    },
    [addToolApprovalResponse],
  );

  const applyWorkspaceAction = useCallback(
    (workspaceAction: WorkspaceActionEvent) => {
      if (workspaceAction.type === "theme_changed") {
        setTheme(workspaceAction.theme, { persistLocal: true });
      } else if (workspaceAction.type === "job_enqueued") {
        void refreshJobsRef.current();
      } else if (workspaceAction.type === "navigate") {
        const target = workspaceAction.target;
        const hasValidTargetSubject = Boolean(
          target.subjectId && isValidUuid(target.subjectId),
        );
        const hasValidTargetConv = Boolean(
          target.conversationId && isValidUuid(target.conversationId),
        );
        const hasValidTargetResource = Boolean(
          target.resourceId && isValidUuid(target.resourceId),
        );

        if (target.page === "profile") {
          router.push("/profile");
        } else if (target.page === "home") {
          router.push("/home");
        } else if (target.page === "subject" && hasValidTargetSubject) {
          router.push(`/home/${target.subjectId}`);
        } else if (
          hasValidTargetConv &&
          target.conversationId !== conversationId
        ) {
          const sub = hasValidTargetSubject
            ? target.subjectId
            : routeSubjectId;
          if (sub && isValidUuid(sub)) {
            const tabSuffix = target.tab
              ? `?tab=${encodeURIComponent(target.tab)}`
              : "";
            router.push(`/home/${sub}/${target.conversationId}${tabSuffix}`);
          }
        } else if (typeof window !== "undefined") {
          if (target.resourceType === "summary" && hasValidTargetResource) {
            window.dispatchEvent(
              new CustomEvent("studymate:open-summary", {
                detail: { summaryId: target.resourceId },
              }),
            );
          } else if (target.resourceType === "deck" && hasValidTargetResource) {
            window.dispatchEvent(
              new CustomEvent("studymate:open-flashcard-deck", {
                detail: { deckId: target.resourceId },
              }),
            );
          } else if (target.resourceType === "quiz" && hasValidTargetResource) {
            window.dispatchEvent(
              new CustomEvent("studymate:open-quiz", {
                detail: { quizId: target.resourceId },
              }),
            );
          } else if (
            target.resourceType === "document" &&
            hasValidTargetResource
          ) {
            window.dispatchEvent(
              new CustomEvent("studymate:open-document", {
                detail: { documentId: target.resourceId },
              }),
            );
          } else if (target.tab) {
            window.dispatchEvent(
              new CustomEvent("studymate:switch-tab", {
                detail: { tab: target.tab },
              }),
            );
          }
        }
      }
    },
    [conversationId, routeSubjectId, router, setTheme],
  );
  applyWorkspaceActionRef.current = applyWorkspaceAction;

  const handleUndoAction = useCallback(
    async (actionLogId: string) => {
      const result = await chatSessionsApi.undoAgentAction(actionLogId);
      if (Array.isArray(result.syncEvents)) {
        for (const event of result.syncEvents) {
          publishWorkspaceSync(event);
        }
      }
      if (Array.isArray(result.workspaceActions)) {
        for (const action of result.workspaceActions) {
          applyWorkspaceAction(action);
        }
      }
    },
    [applyWorkspaceAction],
  );

  const handleEditUserPrompt = useCallback((promptText: string) => {
    setInputValue(promptText);
    requestAnimationFrame(() => {
      const el = composerInputRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(promptText.length, promptText.length);
      }
    });
  }, []);

  const rawErrorKey = chatError ? `${chatError.name}:${chatError.message}` : null;
  const visibleChatError =
    rawErrorKey && dismissedErrorKey !== rawErrorKey ? chatError : null;

  const isStreamingResponse = status === "submitted" || status === "streaming";

  // Chỉ xuất hiện ở cấp độ Conversation (khi có conversationId hợp lệ)
  if (!conversationId) {
    return null;
  }

  const isMobileSheetOpen = !isFullscreen && isMobileViewport && !isCollapsed;

  const sidebarContent = (
    <aside
      ref={sidebarContainerRef}
      aria-hidden={isCollapsed}
      role={isMobileSheetOpen || isFullscreen ? "dialog" : undefined}
      aria-modal={isMobileSheetOpen || isFullscreen ? true : undefined}
      aria-label={isMobileSheetOpen || isFullscreen ? "Trợ lý AI StudyMate" : undefined}
      style={
        isFullscreen || isMobileSheetOpen
          ? undefined
          : {
              width: isCollapsed ? 0 : `${sidebarWidth}px`,
            }
      }
      className={`${
        isFullscreen
          ? "fixed inset-0 z-50 flex h-dvh w-screen flex-row border-none bg-white dark:bg-[#12151C] text-[#0B1C30] dark:text-[#EFF0F6] select-none animate-in fade-in-50 duration-150 motion-reduce:animate-none overflow-hidden"
          : isMobileSheetOpen
            ? "fixed inset-y-0 right-0 z-50 flex h-dvh w-full max-w-[420px] flex-col border-l border-[#E5EEFF] dark:border-white/[0.08] bg-white dark:bg-[#12151C] text-[#0B1C30] dark:text-[#EFF0F6] shadow-2xl select-none pb-[env(safe-area-inset-bottom)] vt-sidebar-sheet-in overflow-hidden @container/sidebar"
            : `relative flex h-full flex-col border-l border-[#E5EEFF] dark:border-white/[0.08] bg-white dark:bg-[#12151C] text-[#0B1C30] dark:text-[#EFF0F6] select-none @container/sidebar ${
                isDragging
                  ? "transition-none"
                  : "transition-[width,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
              } ${
                isCollapsed
                  ? "w-0 border-l-0 overflow-hidden opacity-0 pointer-events-none"
                  : "opacity-100"
              }`
      } ${className}`.trim()}
    >
      {/* Thanh kéo dãn chiều rộng bên trái (ẩn khi fullscreen, mobile sheet hoặc collapsed) */}
      {!isCollapsed && !isFullscreen && !isMobileViewport && (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Thay đổi độ rộng trợ lý AI"
          aria-valuemin={minSidebarWidth}
          aria-valuemax={maxSidebarWidth}
          aria-valuenow={sidebarWidth}
          tabIndex={0}
          onPointerDown={handleSeparatorPointerDown}
          onKeyDown={handleSeparatorKeyDown}
          title="Kéo sang trái/phải để thay đổi kích thước (Tối đa 60%)"
          className="group absolute -left-1.5 top-0 bottom-0 z-40 w-3 cursor-col-resize select-none touch-none flex items-center justify-center hover:bg-transparent focus-visible:outline-2 focus-visible:outline-[#4F46E5]"
        >
          <div
            className={`h-full w-1 transition-colors duration-150 ${
              isDragging
                ? "bg-[#4F46E5] shadow-xs"
                : "bg-transparent group-hover:bg-[#4F46E5]/70 group-focus-visible:bg-[#4F46E5]"
            }`}
          />
        </div>
      )}

      {/* Cột lịch sử trò chuyện 2-pane trong chế độ Fullscreen */}
      {isFullscreen && (
        <FullscreenHistoryRail
          isOpen={isFullscreenHistoryOpen}
          onClose={() => setIsFullscreenHistoryOpen(false)}
          sessions={sessions}
          isLoading={isLoading}
          activeChatId={activeChatId}
          onSelectChat={handleSelectChat}
          onRenameChat={handleRenameChat}
          onDeleteChat={handleDeleteChat}
          onNewChat={handleNewChat}
        />
      )}

      {/* Cột nội dung chính (chứa trình xem nguồn hoặc khung chat, là container query ở chế độ Fullscreen) */}
      <div
        style={
          isFullscreen && activeCanvasArtifactId && !isCanvasMaximized && !isMobileViewport
            ? { width: `${Math.round((1 - canvasWidthRatio) * 1000) / 10}%` }
            : undefined
        }
        className={`relative flex min-w-0 min-h-0 overflow-hidden ${
          isFullscreen && activeCanvasArtifactId
            ? isCanvasMaximized
              ? "hidden"
              : "hidden md:flex md:min-w-[300px] md:shrink-0 md:flex-col @container/sidebar"
            : `flex-1 flex-col ${isFullscreen ? "@container/sidebar" : ""}`
        }`.trim()}
      >
      {/* Input ẩn để chọn tệp từ thiết bị */}
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleLocalInputChange}
        aria-hidden="true"
        tabIndex={-1}
        className="hidden"
        multiple
        accept={`.pdf,.png,.jpg,.jpeg,.webp,.docx,.doc,.odt,${EDITABLE_TEXT_EXTENSIONS_ACCEPT}`}
      />

      {/* Trình xem nguồn PDF / Ảnh / Word / Text & Markdown tạm thời (mượn chỗ RightSidebar) */}
      {isSidePanelOpen && (
        <div className="flex flex-1 flex-col min-h-0 overflow-hidden">
          {sidePanelDocument?.mime_type === "application/pdf" ? (
            <SidePanelPdfViewer
              key={sidePanelDocument.id}
              document={sidePanelDocument}
              compactReaderMode
              isExternalFullscreen={isFullscreen}
              onToggleExternalFullscreen={() => setIsFullscreen((prev) => !prev)}
              onDocumentUpdated={updateDocumentInCache}
              onClose={() => {
                if (isFullscreen) {
                  setIsFullscreen(false);
                }
                closeSidePanelCitation();
              }}
            />
          ) : sidePanelDocument?.mime_type.startsWith("image/") ? (
            <SidePanelImageViewer
              documents={[sidePanelDocument]}
              initialDocumentId={sidePanelDocument.id}
              compactReaderMode
              onClose={() => {
                if (isFullscreen) {
                  setIsFullscreen(false);
                }
                closeSidePanelCitation();
              }}
              className="h-full flex-1 rounded-none border-none"
            />
          ) : sidePanelDocument && isDocxDocument(sidePanelDocument) ? (
            <SidePanelWordEditor
              key={sidePanelDocument.id}
              document={sidePanelDocument}
              compactReaderMode
              isExternalFullscreen={isFullscreen}
              onToggleExternalFullscreen={() => setIsFullscreen((prev) => !prev)}
              onDownload={downloadDocument}
              onDocumentUpdated={updateDocumentInCache}
              citationTarget={sidePanelCitationTarget}
              onCitationDismiss={() =>
                setDismissedSidePanelCitationNonce(sidePanelTarget?.nonce ?? null)
              }
              onClose={() => {
                if (isFullscreen) {
                  setIsFullscreen(false);
                }
                closeSidePanelCitation();
              }}
            />
          ) : sidePanelDocument && isLegacyWordOrOdtDocument(sidePanelDocument) ? (
            <SidePanelLegacyDocPreview
              key={sidePanelDocument.id}
              document={sidePanelDocument}
              compactReaderMode
              isExternalFullscreen={isFullscreen}
              onToggleExternalFullscreen={() => setIsFullscreen((prev) => !prev)}
              onDownload={downloadDocument}
              onClose={() => {
                if (isFullscreen) {
                  setIsFullscreen(false);
                }
                closeSidePanelCitation();
              }}
            />
          ) : sidePanelDocument &&
            !isWebHtmlPageDocument(sidePanelDocument) &&
            isEditableTextDocument(sidePanelDocument) ? (
            <SidePanelTextEditor
              key={sidePanelDocument.id}
              document={sidePanelDocument}
              compactReaderMode
              isExternalFullscreen={isFullscreen}
              onToggleExternalFullscreen={() => setIsFullscreen((prev) => !prev)}
              onDownload={downloadDocument}
              onDocumentUpdated={updateDocumentInCache}
              citationTarget={sidePanelCitationTarget}
              onCitationDismiss={() =>
                setDismissedSidePanelCitationNonce(sidePanelTarget?.nonce ?? null)
              }
              onClose={() => {
                if (isFullscreen) {
                  setIsFullscreen(false);
                }
                closeSidePanelCitation();
              }}
            />
          ) : (() => {
            const webSourceUrl = sidePanelDocument
              ? getWebSourceUrl(sidePanelDocument)
              : null;
            const webDomain = sidePanelDocument
              ? getWebSourceDomain(sidePanelDocument)
              : null;
            const isWebHtmlLink = Boolean(
              sidePanelDocument && isWebHtmlPageDocument(sidePanelDocument),
            );
            const fallbackTitle = sidePanelDocument
              ? getDisplayDocumentTitle(sidePanelDocument.file_name)
              : sidePanelTarget?.fileName || "Tài liệu nguồn";

            return (
              <div className="flex flex-1 flex-col">
                <div className="flex h-12 shrink-0 items-center justify-between border-b border-[#E5EEFF] dark:border-white/[0.08] px-3">
                  <button
                    type="button"
                    onClick={closeSidePanelCitation}
                    className="inline-flex h-8 items-center gap-1.5 rounded-full border border-black/[0.08] dark:border-white/[0.1] bg-white/80 dark:bg-white/[0.06] px-3 text-xs font-semibold text-neutral-700 dark:text-neutral-200 hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer"
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                    <span>Đóng nguồn</span>
                  </button>
                  <span className="truncate text-xs font-medium text-neutral-500 dark:text-neutral-400 max-w-[220px]">
                    {fallbackTitle}
                  </span>
                </div>
                <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EEF2FF] dark:bg-white/[0.06] text-[#4F46E5] dark:text-[#818CF8]">
                    {isWebHtmlLink ? (
                      <Globe className="h-6 w-6" aria-hidden="true" />
                    ) : (
                      <FileText className="h-6 w-6" aria-hidden="true" />
                    )}
                  </div>
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-[#0B1C30] dark:text-white">
                      {isWebHtmlLink
                        ? fallbackTitle
                        : sidePanelDocument
                          ? "Định dạng tài liệu này chưa hỗ trợ xem trực tiếp"
                          : "Không tìm thấy tài liệu nguồn trong phiên học hiện tại"}
                    </p>
                    {isWebHtmlLink && webDomain && (
                      <p className="text-xs text-neutral-500 dark:text-neutral-400">
                        {webDomain}
                      </p>
                    )}
                  </div>
                  {sidePanelTarget?.rawContent && (
                    <div className="max-h-64 w-full overflow-y-auto overscroll-contain rounded-2xl border border-[#E5EEFF] dark:border-white/[0.08] bg-[#F8F9FF] dark:bg-white/[0.04] p-3.5 text-left text-xs leading-relaxed text-[#464555] dark:text-neutral-300 select-text">
                      &ldquo;{sidePanelTarget.rawContent}&rdquo;
                    </div>
                  )}
                  {isWebHtmlLink && webSourceUrl && (
                    <a
                      href={webSourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#4F46E5] hover:bg-[#4338CA] px-4 text-xs font-semibold text-white shadow-xs transition-[background-color,transform] duration-150 active:scale-[0.98]"
                    >
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Mở trang web gốc</span>
                    </a>
                  )}
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* Giao diện Chatbox AI được giữ mounted để bảo toàn hoàn toàn state khi đóng nguồn */}
      <div
        className={
          isSidePanelOpen
            ? "hidden"
            : "relative flex flex-1 flex-col min-h-0 overflow-hidden"
        }
      >
        <ChatHeader
          headerRef={chatHeaderRef}
          title={headerTitle}
          sessions={sessions}
          isLoading={isLoading}
          activeChatId={activeChatId}
          onSelectChat={handleSelectChat}
          onRenameChat={handleRenameChat}
          onDeleteChat={handleDeleteChat}
          onNewChat={handleNewChat}
          isFullscreen={isFullscreen}
          onToggleFullscreen={() => setIsFullscreen((prev) => !prev)}
          isFullscreenHistoryOpen={isFullscreenHistoryOpen}
          onToggleFullscreenHistory={() =>
            setIsFullscreenHistoryOpen((prev) => !prev)
          }
          jobsCount={jobs.length}
          activeJobsCount={activeJobsCount}
          hasFailedJobs={jobs.some((j) => j.status === "failed")}
          headerRightSlot={
            <BackgroundJobsTray
              jobs={jobs}
              activeCount={activeJobsCount}
              onRetryJob={retryJob}
              onCancelJob={cancelJob}
              compact
            />
          }
          onClose={() => {
            if (isFullscreen) {
              setIsFullscreen(false);
            }
            onToggleCollapse?.();
          }}
        />

        {latestNotification && (
          <div
            role="status"
            aria-live="polite"
            className={`mx-4 ${isFullscreen ? "mt-14" : "mt-2"} flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
              latestNotification.status === "completed"
                ? "border-emerald-200 dark:border-emerald-900/50 bg-emerald-50/80 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200"
                : "border-rose-200 dark:border-rose-900/50 bg-rose-50/80 dark:bg-rose-950/30 text-rose-800 dark:text-rose-200"
            }`}
          >
            <span className="min-w-0 flex-1 truncate font-medium">
              {latestNotification.message}
            </span>
            <button
              type="button"
              onClick={dismissNotification}
              className="shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-semibold underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-[#4F46E5] cursor-pointer"
            >
              Đóng
            </button>
          </div>
        )}

        <div
          className={`flex flex-1 flex-col min-h-0 overflow-hidden ${
            isFullscreen ? "max-w-3xl mx-auto w-full px-4" : "w-full"
          }`}
        >
          {chatState === "empty" ? (
            <EmptyState onPromptSelect={(prompt) => void sendMessage(prompt)} />
          ) : (
            <MessageList
              messages={messages as unknown as ChatMessage[]}
              isLoading={isSending}
              isFullscreen={isFullscreen}
              liveAgentStatus={liveAgentStatus}
              chatError={visibleChatError}
              onRetryError={() => {
                setDismissedErrorKey(null);
                void regenerate();
              }}
              onDismissError={() => {
                if (rawErrorKey) setDismissedErrorKey(rawErrorKey);
              }}
              onEditUserPrompt={handleEditUserPrompt}
              suggestions={suggestions}
              isLoadingSuggestions={isLoadingSuggestions}
              onSelectSuggestion={(selectedSuggestion) =>
                void sendMessage(selectedSuggestion)
              }
              onAddToolOutput={addToolOutput as any}
              onApproveTool={handleApproveTool}
              onUndoAction={handleUndoAction}
              onOpenSummary={handleOpenSummary}
              onOpenFlashcardDeck={handleOpenFlashcardDeck}
              onOpenQuiz={handleOpenQuiz}
              onOpenCanvas={handleOpenCanvas}
              onPromoteToCanvas={(payload) => void handlePromoteToCanvas(payload)}
            />
          )}

          {/* Banner hiển thị khi có tệp đang tải lên hoặc xử lý ngầm và người dùng đã bấm gửi */}
          {pendingSubmission && (
            <div className="mx-4 mb-2 flex items-center justify-between gap-3 rounded-2xl border border-amber-200 dark:border-amber-900/40 bg-amber-50/90 dark:bg-amber-950/30 px-3.5 py-2.5 shadow-xs animate-in fade-in slide-in-from-bottom-2 duration-200 motion-reduce:animate-none select-none">
              <div className="flex items-center gap-2.5 min-w-0">
                <Loader2 className="h-4 w-4 shrink-0 animate-spin text-amber-600 dark:text-amber-400" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-amber-900 dark:text-amber-200 truncate">
                    Đang phân tích {pendingSubmission.attachedFiles.map((f) => f.name).join(", ")}…
                  </p>
                  <p className="text-[11px] text-amber-700/80 dark:text-amber-400/80">
                    Câu hỏi sẽ tự động được gửi khi tài liệu sẵn sàng tra cứu.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleCancelPendingSubmission}
                className="shrink-0 px-2.5 py-1 text-xs font-medium text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50 rounded-lg focus-visible:outline-2 focus-visible:outline-[#4F46E5] transition-colors cursor-pointer"
              >
                Hủy
              </button>
            </div>
          )}

          <ChatComposer
            inputRef={composerInputRef}
            value={inputValue}
            onChange={setInputValue}
            onSend={() => void sendMessage(inputValue)}
            disabled={isSending}
            isStreaming={isStreamingResponse}
            onStopStreaming={() => void stop()}
            placeholder={
              chatState === "empty"
                ? "Hỏi AI hoặc gõ @ để gắn tài liệu…"
                : "Hỏi tiếp hoặc gõ @ để gắn tài liệu…"
            }
            topContextSlot={
              <ComposerContextHeader
                isWordActive={isWordContextForConversation}
                wordDocument={activeWordDocument}
                wordChangeMode={wordChangeMode}
                onWordChangeMode={setWordChangeMode}
                wordSelectedText={wordSelection?.text}
                onClearWordSelection={clearWordSelection}
              />
            }
            attachedFiles={attachedFiles}
            onRemoveFile={removeFile}
            onRetryFile={(fileId) => void retryFile(fileId)}
            onSelectLocalFile={openLocalPicker}
            onPasteFiles={uploadLocalFiles}
            availableDocs={documents}
            onSelectWorkspaceDoc={addWorkspaceDoc}
            modelConfig={modelConfig}
            onModelConfigChange={updateModelConfig}
            contextLabel={shortContext}
            contextTitle={contextTitle}
            voiceResetKey={`${conversationId ?? ""}:${activeChatId ?? ""}`}
          />
        </div>
      </div>
      </div>

      {/* Thanh kéo dãn chiều rộng giữa Chat và Canvas */}
      {isFullscreen && activeCanvasArtifactId && !isCanvasMaximized && !isMobileViewport && (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Kéo để thay đổi độ rộng khung Canvas"
          aria-valuemin={38}
          aria-valuemax={78}
          aria-valuenow={Math.round(canvasWidthRatio * 100)}
          tabIndex={0}
          onPointerDown={handleCanvasSeparatorPointerDown}
          onKeyDown={handleCanvasSeparatorKeyDown}
          title="Kéo sang trái/phải để thay đổi kích thước Canvas"
          className="group relative z-40 hidden md:flex w-2.5 -mx-1.25 shrink-0 cursor-col-resize select-none touch-none items-center justify-center focus-visible:outline-2 focus-visible:outline-[#4F46E5]"
        >
          <div
            className={`h-full w-1 rounded-full transition-colors duration-150 ${
              isCanvasResizing
                ? "bg-[#4F46E5]"
                : "bg-transparent group-hover:bg-[#4F46E5]/65 group-focus-visible:bg-[#4F46E5]"
            }`}
          />
        </div>
      )}

      {/* Khung Canvas Split-pane bên cạnh Chat (mở khi isFullscreen && activeCanvasArtifactId) */}
      {isFullscreen && activeCanvasArtifactId && (
        <div className="flex flex-1 min-w-0 min-h-0 overflow-hidden">
          <CanvasWorkspaceShell
            artifactId={activeCanvasArtifactId}
            refreshNonce={canvasRefreshNonce}
            isMaximized={isCanvasMaximized}
            onToggleMaximize={() => setIsCanvasMaximized((prev) => !prev)}
            isResizing={isCanvasResizing}
            onClose={() => {
              setActiveCanvasArtifactId(null);
              setIsCanvasMaximized(false);
            }}
            onOpenSummary={handleOpenSummary}
          />
        </div>
      )}
    </aside>
  );

  let body: React.ReactNode = sidebarContent;

  if (isFullscreen && mounted && typeof document !== "undefined") {
    body = (
      <>
        {/* Placeholder trong layout flow để không gián đoạn giao diện nền */}
        <div
          style={{ width: isMobileViewport ? 0 : `${sidebarWidth}px` }}
          className="shrink-0 h-full border-l border-[#E5EEFF] dark:border-white/[0.08] bg-white dark:bg-[#12151C]"
        />
        {createPortal(sidebarContent, document.body)}
      </>
    );
  } else if (isMobileSheetOpen && mounted && typeof document !== "undefined") {
    body = (
      <>
        {/* Placeholder zero-width để không ép hẹp nội dung chính trên Mobile */}
        <div className="w-0 shrink-0" aria-hidden="true" />
        {createPortal(
          <>
            <div
              aria-hidden="true"
              onClick={() => onToggleCollapse?.()}
              className="fixed inset-0 z-40 bg-[#0B1C30]/35 backdrop-blur-xs transition-opacity duration-200 motion-reduce:transition-none"
            />
            {sidebarContent}
          </>,
          document.body
        )}
      </>
    );
  }

  return (
    <SidebarPopoverProvider
      sidebarRef={sidebarContainerRef}
      headerRef={chatHeaderRef}
    >
      {body}
    </SidebarPopoverProvider>
  );
}

export { RightSidebar };
