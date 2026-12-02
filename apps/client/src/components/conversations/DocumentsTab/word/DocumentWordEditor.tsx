"use client";

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { SuperDoc, type Config, type DocumentMode } from "superdoc";
import type { TextTarget } from "superdoc/ui";
import {
  SuperDocUIProvider,
  useSetSuperDoc,
  useSuperDocUI,
} from "superdoc/ui/react";
import "superdoc/style.css";
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CloudCheck,
  Download,
  ExternalLink,
  Eye,
  FileEdit,
  GitPullRequest,
  ListTree,
  Loader2,
  Maximize2,
  Minimize2,
  Pencil,
  RefreshCw,
  Ruler,
  Save,
  SlidersHorizontal,
  Sparkles,
  X,
} from "lucide-react";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useFocusMode } from "@/components/layout";
import { useBeforeUnloadWarning } from "@/hooks/useBeforeUnloadWarning";
import { UnsavedChangesDialog } from "@/components/ui";
import { documentsApi } from "@/services/documents.api";
import DocumentViewerHeader, {
  type DocumentViewerOverflowItem,
} from "../shared/DocumentViewerHeader";
import { RenameDocumentModal } from "../RenameDocumentModal";
import { CitationEvidenceBanner } from "../editor/CitationEvidenceBanner";
import type {
  CitationResolutionTier,
  EditorCitationTarget,
} from "../editor/text-anchor-resolver";
import TocMasterySidebar from "../TocMasterySidebar";
import { useWordAgent } from "@/contexts/WordAgentContext";
import { useWorkspaceContextStore } from "@/contexts/WorkspaceContextProvider";
import {
  resolveVisiblePageFromOffsets,
  resolveVisiblePageFromRects,
} from "../shared/page-viewport-tracker.helper";
import { WordDocumentToolbar } from "./toolbar/WordDocumentToolbar";
import { WordAiReviewBanner } from "./review/WordAiReviewBanner";
import { WordSelectionAiPill } from "./review/WordSelectionAiPill";
import { WordTrackedChangePopover } from "./review/WordTrackedChangePopover";
import { TrackedReplacementCaret } from "./review/TrackedReplacementCaret";
import {
  LiveAgentTypingCaret,
  type LiveAgentTypingCaretHandle,
} from "./review/LiveAgentTypingCaret";
import {
  BrowserTextStreamManager,
  isValidStreamTextInput,
} from "./stream/browser-text-stream";
import { useWordDocumentPersistence } from "./useWordDocumentPersistence";
import {
  buildCitationSearchQueries,
  buildSuperDocUser,
  DOCX_MIME_TYPE,
  getGoogleDocsSourceUrl,
  isGoogleDocsImported,
  stripExtensionForExport,
} from "./word-document.helpers";
import type { DocumentItem, TocMasterySection } from "@/types";

export interface DocumentWordEditorProps {
  document: DocumentItem;
  onClose: () => void;
  onDownload?: (documentId: string, fileName: string) => void;
  onRename?: (documentId: string, fileName: string) => Promise<DocumentItem>;
  onNotify?: (variant: "success" | "error", message: string) => void;
  onDocumentUpdated?: (doc: DocumentItem) => void;
  onCreateTargetedQuiz?: (opts: {
    chunkIds: string[];
    sectionTitle: string;
  }) => void;
  citationTarget?: EditorCitationTarget | null;
  onCitationDismiss?: () => void;
  compactReaderMode?: boolean;
  isExternalFullscreen?: boolean;
  onToggleExternalFullscreen?: () => void;
  className?: string;
}

type TrackedChangesView = "markup" | "final" | "original";

const COMPACT_VIEWING: NonNullable<Config["viewing"]> = {
  comments: true,
  trackedChanges: "final",
};

const COMPACT_INTERACTION: NonNullable<Config["interaction"]> = {
  comments: { level: "read" },
  trackedChanges: { allowDecisions: false },
};

const FULL_INTERACTION: NonNullable<Config["interaction"]> = {
  comments: { level: "resolve" },
  trackedChanges: { allowDecisions: true },
};

const FIT_WIDTH_ZOOM: NonNullable<Config["zoom"]> = {
  mode: "fit-width",
  fitWidth: { min: 20, max: 125, padding: 24 },
};

function findAndScrollDomText(
  hostElement: HTMLElement | null,
  queries: string[],
): boolean {
  if (!hostElement || queries.length === 0) return false;

  const normalize = (value: string) =>
    value.toLowerCase().replace(/\s+/g, " ").trim();

  const blockElements = Array.from(
    hostElement.querySelectorAll<HTMLElement>(
      "p, h1, h2, h3, h4, h5, h6, li, td, th, blockquote, [data-pm-node]",
    ),
  );

  for (const rawQuery of queries) {
    const query = normalize(rawQuery);
    if (query.length < 4) continue;

    for (const block of blockElements) {
      const text = normalize(block.textContent ?? "");
      if (text && text.includes(query)) {
        block.scrollIntoView({ behavior: "smooth", block: "center" });
        block.classList.add("studymate-word-citation-pulse");
        window.setTimeout(() => {
          block.classList.remove("studymate-word-citation-pulse");
        }, 2400);
        return true;
      }
    }

    const walker = window.document.createTreeWalker(
      hostElement,
      NodeFilter.SHOW_TEXT,
    );
    let node = walker.nextNode();
    while (node) {
      const text = normalize(node.textContent ?? "");
      if (text && text.includes(query) && node.parentElement) {
        const el = node.parentElement;
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        el.classList.add("studymate-word-citation-pulse");
        window.setTimeout(() => {
          el.classList.remove("studymate-word-citation-pulse");
        }, 2400);
        return true;
      }
      node = walker.nextNode();
    }
  }

  return false;
}

/** Đồng bộ độ rộng & căn lề của thanh thước dính phía trên theo trang đầu tiên. */
function WordRulerPositioner({
  rulerRef,
  stageRef,
  visible = true,
}: {
  rulerRef: React.RefObject<HTMLDivElement | null>;
  stageRef: React.RefObject<HTMLDivElement | null>;
  visible?: boolean;
}) {
  const ui = useSuperDocUI();

  const alignRuler = useCallback(() => {
    if (!visible) return;
    const stage = stageRef.current;
    const rulerElement = rulerRef.current;
    const firstPage = stage?.querySelector<HTMLElement>('[data-page-index="0"]');
    if (!stage || !rulerElement || !firstPage) return;

    const stageBounds = stage.getBoundingClientRect();
    const pageBounds = firstPage.getBoundingClientRect();
    rulerElement.style.width = `${pageBounds.width}px`;
    rulerElement.style.marginLeft = `${pageBounds.left - stageBounds.left + stage.scrollLeft}px`;
  }, [rulerRef, stageRef, visible]);

  useEffect(() => {
    if (!visible) return;
    const rafId = window.requestAnimationFrame(alignRuler);
    const stop = ui?.viewport.observe(alignRuler);
    const stage = stageRef.current;
    const resizeObserver =
      stage && typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(alignRuler)
        : null;
    if (stage && resizeObserver) {
      resizeObserver.observe(stage);
    }

    window.addEventListener("resize", alignRuler);
    stage?.addEventListener("scroll", alignRuler);

    return () => {
      window.cancelAnimationFrame(rafId);
      stop?.();
      resizeObserver?.disconnect();
      window.removeEventListener("resize", alignRuler);
      stage?.removeEventListener("scroll", alignRuler);
    };
  }, [alignRuler, stageRef, ui, visible]);

  return null;
}

/** Theo dõi trang đang xem trong SuperDoc v2 và đồng bộ sang Context Engine Store. */
function WordWorkspaceContextBridge({
  documentId,
  fileName,
  stageRef,
  superdocInstanceRef,
  isEditorReady,
  totalPages,
  initialPageCount,
  compactReaderMode,
}: {
  documentId: string;
  fileName: string;
  stageRef: React.RefObject<HTMLDivElement | null>;
  superdocInstanceRef: React.RefObject<SuperDoc | null>;
  isEditorReady: boolean;
  totalPages?: number;
  initialPageCount?: number | null;
  compactReaderMode?: boolean;
}) {
  const ui = useSuperDocUI();
  const workspaceStore = useWorkspaceContextStore();
  const lastReportedRef = useRef<{
    docId: string;
    page: number;
    total?: number;
  } | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const latestDepsRef = useRef({
    documentId,
    fileName,
    isEditorReady,
    totalPages,
    initialPageCount,
    compactReaderMode,
    workspaceStore,
  });

  useEffect(() => {
    latestDepsRef.current = {
      documentId,
      fileName,
      isEditorReady,
      totalPages,
      initialPageCount,
      compactReaderMode,
      workspaceStore,
    };
  });

  useEffect(() => {
    lastReportedRef.current = null;
  }, [documentId]);

  const syncPageNow = useCallback(() => {
    const {
      documentId: curDocId,
      fileName: curFileName,
      isEditorReady: curReady,
      totalPages: curTotalPagesProp,
      initialPageCount: curInitialPageCount,
      compactReaderMode: isCompact,
      workspaceStore: curStore,
    } = latestDepsRef.current;

    if (!curStore) return;

    const toPositiveInt = (val: unknown): number | undefined => {
      if (typeof val !== "number" || !Number.isFinite(val) || val < 1) {
        return undefined;
      }
      return Math.trunc(val);
    };

    const stageEl = stageRef.current;
    const snapshot =
      superdocInstanceRef.current?.activeEditor?.pageMetrics?.getSnapshot?.() ??
      null;

    const pageNodes = stageEl
      ? Array.from(
          stageEl.querySelectorAll<HTMLElement>(
            ".superdoc-page[data-page-index], [data-page-index]",
          ),
        )
      : [];

    let maxMountedPageIndex = -1;
    const domPageRects: Array<{
      pageNumber: number;
      top: number;
      bottom: number;
    }> = [];
    const seenPageNumbers = new Set<number>();

    for (const node of pageNodes) {
      const rawIdx = node.dataset.pageIndex;
      const idx = rawIdx !== undefined ? Number.parseInt(rawIdx, 10) : Number.NaN;
      if (!Number.isFinite(idx) || idx < 0) continue;
      if (idx > maxMountedPageIndex) {
        maxMountedPageIndex = idx;
      }
      const pageNumber = idx + 1;
      if (seenPageNumbers.has(pageNumber)) continue;
      const rect = node.getBoundingClientRect();
      if (rect.height <= 0) continue;
      seenPageNumbers.add(pageNumber);
      domPageRects.push({
        pageNumber,
        top: rect.top,
        bottom: rect.bottom,
      });
    }

    const metricsPagesCount =
      snapshot && Array.isArray(snapshot.pages) && snapshot.pages.length > 0
        ? snapshot.pages.length
        : undefined;
    const resolvedTotalPages =
      metricsPagesCount ??
      toPositiveInt(curTotalPagesProp) ??
      (maxMountedPageIndex >= 0 ? maxMountedPageIndex + 1 : undefined) ??
      toPositiveInt(curInitialPageCount);

    let resolvedCurrentPage: number | null = null;

    if (stageEl && domPageRects.length > 0) {
      const stageRect = stageEl.getBoundingClientRect();
      resolvedCurrentPage = resolveVisiblePageFromRects(
        { top: stageRect.top, bottom: stageRect.bottom },
        domPageRects,
        typeof window !== "undefined" ? window.innerHeight : undefined,
      );
    }

    if (
      resolvedCurrentPage === null &&
      stageEl &&
      snapshot &&
      Array.isArray(snapshot.pages) &&
      snapshot.pages.length > 0
    ) {
      const offsetPages = snapshot.pages
        .map((page) => ({
          pageNumber: page.pageIndex + 1,
          top: page.viewport.yPx,
          height: page.viewport.heightPx,
        }))
        .filter((p) => p.pageNumber >= 1 && p.height > 0);
      resolvedCurrentPage = resolveVisiblePageFromOffsets(
        stageEl.scrollTop,
        stageEl.clientHeight,
        offsetPages,
      );
    }

    if (resolvedCurrentPage === null && curReady) {
      resolvedCurrentPage = 1;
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
      prev.docId === curDocId &&
      prev.page === clampedPage &&
      prev.total === resolvedTotalPages
    ) {
      return;
    }

    lastReportedRef.current = {
      docId: curDocId,
      page: clampedPage,
      total: resolvedTotalPages,
    };

    if (isCompact) {
      curStore.patchSidePanelPage(curDocId, clampedPage);
    } else {
      curStore.patchDocumentsViewingDoc({
        documentId: curDocId,
        fileName: curFileName,
        viewerKind: "word",
        currentPage: clampedPage,
        totalPages: resolvedTotalPages,
      });
    }
  }, [stageRef, superdocInstanceRef]);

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
  }, [scheduleSync, isEditorReady, totalPages]);

  useEffect(() => {
    const stageEl = stageRef.current;
    const unsubs: Array<() => void> = [];
    const handleEvent = () => scheduleSync();

    if (stageEl) {
      stageEl.addEventListener("scroll", handleEvent, { passive: true });
      stageEl.addEventListener("scrollend", handleEvent, { passive: true });
      unsubs.push(() => {
        stageEl.removeEventListener("scroll", handleEvent);
        stageEl.removeEventListener("scrollend", handleEvent);
      });

      if (typeof ResizeObserver !== "undefined") {
        const ro = new ResizeObserver(handleEvent);
        ro.observe(stageEl);
        unsubs.push(() => ro.disconnect());
      }
    }

    if (typeof window !== "undefined") {
      window.addEventListener("scroll", handleEvent, {
        passive: true,
        capture: true,
      });
      window.addEventListener("resize", handleEvent, { passive: true });
      unsubs.push(() => {
        window.removeEventListener("scroll", handleEvent, { capture: true });
        window.removeEventListener("resize", handleEvent);
      });
    }

    if (ui?.viewport?.observe) {
      unsubs.push(ui.viewport.observe(handleEvent));
    }

    const pageMetrics = superdocInstanceRef.current?.activeEditor?.pageMetrics;
    if (isEditorReady && pageMetrics?.subscribe) {
      unsubs.push(pageMetrics.subscribe(() => scheduleSync()));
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
    isEditorReady,
    stageRef,
    superdocInstanceRef,
    ui,
    scheduleSync,
    syncPageNow,
  ]);

  return null;
}

export default function DocumentWordEditor(props: DocumentWordEditorProps) {
  return (
    <SuperDocUIProvider key={props.document.id}>
      <DocumentWordWorkspace {...props} />
    </SuperDocUIProvider>
  );
}

function DocumentWordWorkspace({
  document,
  onClose,
  onDownload,
  onRename,
  onNotify,
  onDocumentUpdated,
  onCreateTargetedQuiz,
  citationTarget = null,
  onCitationDismiss,
  compactReaderMode = false,
  isExternalFullscreen,
  onToggleExternalFullscreen,
  className = "",
}: DocumentWordEditorProps) {
  const { user } = useCurrentUser();
  const setSuperDoc = useSetSuperDoc();
  const persistence = useWordDocumentPersistence({
    document,
    compactReaderMode,
    onDocumentUpdated,
  });

  const {
    documentBlob,
    collaborationSession,
    isLoadingBlob,
    loadError,
    isDirty,
    isSaving,
    saveError,
    conflictMessage,
    ocrStatus,
    embedStatus,
    syncError,
    isAiSyncing,
    lastSavedAt,
    attachSuperDocInstance,
    saveDocument,
    reloadDocument,
    clearSaveFeedback,
    markDirty,
  } = persistence;

  useBeforeUnloadWarning(isDirty && !compactReaderMode);

  const [collabConnectionState, setCollabConnectionState] = useState<
    "idle" | "connecting" | "synced" | "disconnected"
  >("idle");
  const collabSyncedRef = useRef(false);
  const collabEnabledRef = useRef(false);
  collabEnabledRef.current = Boolean(
    !compactReaderMode &&
      collaborationSession?.enabled &&
      collaborationSession.collaborationUrl,
  );

  const { registerEditor, triggerQuickPrompt, setChangeMode } = useWordAgent();

  const [documentMode, setDocumentMode] = useState<DocumentMode>(() =>
    compactReaderMode ? "viewing" : "editing",
  );
  const [trackedChangesView, setTrackedChangesView] =
    useState<TrackedChangesView>(() => (compactReaderMode ? "final" : "markup"));
  const [isEditorReady, setIsEditorReady] = useState(false);
  const [fatalEditorError, setFatalEditorError] = useState<string | null>(null);
  const [transientNotice, setTransientNotice] = useState<string | null>(null);
  const [isRenameModalOpen, setIsRenameModalOpen] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [showTocSidebar, setShowTocSidebar] = useState(false);
  const [isWordToolbarOpen, setIsWordToolbarOpen] = useState(true);
  const [showWordRuler, setShowWordRuler] = useState(false);
  const showWordToolbar = documentMode !== "viewing" && isWordToolbarOpen;
  const [showUnsavedDialog, setShowUnsavedDialog] = useState(false);
  const [wordTotalPages, setWordTotalPages] = useState<number | undefined>(() =>
    typeof document.page_count === "number" && document.page_count > 0
      ? document.page_count
      : undefined,
  );
  const [resolvedCitationTier, setResolvedCitationTier] =
    useState<CitationResolutionTier>(2);

  const superdocInstanceRef = useRef<SuperDoc | null>(null);
  const streamManagerRef = useRef<BrowserTextStreamManager | null>(null);
  const liveCaretRef = useRef<LiveAgentTypingCaretHandle | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const editorOverlayRef = useRef<HTMLDivElement | null>(null);
  const mountRef = useRef<HTMLDivElement | null>(null);
  const rulerRef = useRef<HTMLDivElement | null>(null);
  const isReadyRef = useRef(false);
  const [reviewExpandSignal, setReviewExpandSignal] = useState(0);
  const [isAiStreamingText, setIsAiStreamingText] = useState(false);
  const isAiStreamingTextRef = useRef(false);
  const lockedScrollTopRef = useRef<number | null>(null);
  const isProgrammaticMutationRef = useRef(false);
  const hasUnstagedUserEditsRef = useRef(false);
  const lastManualScrollAtRef = useRef(0);

  const isDirtyRef = useRef(isDirty);
  isDirtyRef.current = isDirty;

  const initialModeRef = useRef(documentMode);
  const initialTrackedViewRef = useRef(trackedChangesView);
  const attachRef = useRef(attachSuperDocInstance);

  useEffect(() => {
    initialModeRef.current = documentMode;
  }, [documentMode]);

  useEffect(() => {
    initialTrackedViewRef.current = trackedChangesView;
  }, [trackedChangesView]);

  useEffect(() => {
    attachRef.current = attachSuperDocInstance;
  }, [attachSuperDocInstance]);

  useEffect(() => {
    if (!isEditorReady || compactReaderMode) {
      return undefined;
    }

    return registerEditor({
      document,
      conversationId: document.conversation_id,
      isDirty: () => isDirtyRef.current,
      hasUnstagedUserEdits: () =>
        collabEnabledRef.current && collabSyncedRef.current
          ? false
          : hasUnstagedUserEditsRef.current,
      markAgentSynced: () => {
        hasUnstagedUserEditsRef.current = false;
      },
      isCollaborationActive: () => collabEnabledRef.current,
      markRemoteMutated: markDirty,
      exportWorkingBlob: async () => {
        const instance = superdocInstanceRef.current;
        if (!instance || !isReadyRef.current) return null;
        const result = await instance.export({
          exportType: ["docx"],
          triggerDownload: false,
          exportedName: stripExtensionForExport(document.file_name),
          policies: {
            trackedChanges: "review-preserving",
            comments: "preserve",
            contentControls: "preserve",
          },
        });
        return result instanceof Blob && result.size > 0 ? result : null;
      },
      applyAgentSnapshotBlob: async (blob, options) => {
        const instance = superdocInstanceRef.current;
        if (!instance || !isReadyRef.current) return;
        isProgrammaticMutationRef.current = true;
        try {
          const replacement = await instance.replaceDocument(blob);
          if (!replacement.ok) {
            throw new Error(
              "Không thể nạp bản chỉnh sửa DOCX mới vào trình soạn thảo SuperDoc.",
            );
          }
          if (options?.changeMode !== "direct") {
            setTrackedChangesView("markup");
            instance.setViewingOptions({
              comments: true,
              trackedChanges: "markup",
            });
          }
          hasUnstagedUserEditsRef.current = false;
          markDirty();
        } finally {
          isProgrammaticMutationRef.current = false;
        }
      },
      pushStreamText: (toolCallId, args, targetChangeMode, isFinal) => {
        const manager = streamManagerRef.current;
        if (!manager || !isValidStreamTextInput(args)) return;
        manager.pushUpdate(toolCallId, args, targetChangeMode, isFinal);
      },
      pushPerformAction: (toolCallId, args, targetChangeMode) => {
        const manager = streamManagerRef.current;
        if (!manager) return false;
        return manager.pushPerformAction(toolCallId, args, targetChangeMode);
      },
      waitForPendingStreams: async (options) => {
        const manager = streamManagerRef.current;
        if (!manager) {
          return { anyLiveSucceeded: false, anyFailed: false };
        }
        return manager.waitForAll(options);
      },
      acceptAllChanges: async () => {
        const instance = superdocInstanceRef.current;
        const tcHandle = instance?.ui?.trackChanges;
        if (!tcHandle) return 0;
        const totalBefore = tcHandle.list().length;
        const result = await tcHandle.acceptAllAsync();
        if (result !== false) {
          markDirty();
          return totalBefore;
        }
        return 0;
      },
      rejectAllChanges: async () => {
        const instance = superdocInstanceRef.current;
        const tcHandle = instance?.ui?.trackChanges;
        if (!tcHandle) return 0;
        const totalBefore = tcHandle.list().length;
        const result = await tcHandle.rejectAllAsync();
        if (result !== false) {
          markDirty();
          return totalBefore;
        }
        return 0;
      },
      openReviewPanel: () => {
        const instance = superdocInstanceRef.current;
        if (instance && isReadyRef.current) {
          setTrackedChangesView("markup");
          instance.setViewingOptions({
            comments: true,
            trackedChanges: "markup",
          });
        }
        setReviewExpandSignal((n) => n + 1);
      },
    });
  }, [compactReaderMode, document, isEditorReady, markDirty, registerEditor]);

  const { isFocusMode, toggleFocusMode, setFocusMode } = useFocusMode();
  const isFullscreen =
    compactReaderMode
      ? Boolean(isExternalFullscreen)
      : isFocusMode;

  const handleToggleFullscreen = useCallback(() => {
    if (compactReaderMode) {
      onToggleExternalFullscreen?.();
      return;
    }
    toggleFocusMode();
  }, [compactReaderMode, onToggleExternalFullscreen, toggleFocusMode]);

  const superdocUser = useMemo(
    () => buildSuperDocUser(user),
    [user?.id, user?.name, user?.email],
  );

  const isGoogleDoc = isGoogleDocsImported(document);
  const googleDocUrl = getGoogleDocsSourceUrl(document);

  // Khởi tạo trực tiếp SuperDoc v2 với `ui.toolbar: false`, Zoom Fit-Width và Sticky Ruler
  useEffect(() => {
    const mountEl = mountRef.current;
    const rulerEl = rulerRef.current;

    if (!documentBlob || !mountEl || loadError) {
      return;
    }

    let disposed = false;
    isReadyRef.current = false;
    setIsEditorReady(false);
    setFatalEditorError(null);
    setTransientNotice(null);

    const useCollab = Boolean(
      !compactReaderMode &&
        collaborationSession?.enabled &&
        collaborationSession.collaborationUrl,
    );
    let pendingInitialToken: string | null = useCollab
      ? (collaborationSession?.token ?? null)
      : null;
    collabSyncedRef.current = false;
    setCollabConnectionState(useCollab ? "connecting" : "idle");

    const documentConfig: Config["document"] = useCollab
      ? {
          id: document.id,
          type: DOCX_MIME_TYPE,
          data: documentBlob,
          collaboration: {
            providerType: "hocuspocus",
            documentId: document.id,
            serverUrl: collaborationSession!.collaborationUrl,
            token: async () => {
              if (pendingInitialToken) {
                const token = pendingInitialToken;
                pendingInitialToken = null;
                return token;
              }
              const refreshed = await documentsApi.refreshCollaborationToken(
                document.id,
              );
              return refreshed.token;
            },
            roomMode: "join",
            syncTimeoutMs: 30_000,
          },
        }
      : documentBlob;

    const instance = new SuperDoc({
      selector: mountEl,
      document: documentConfig,
      documentMode: compactReaderMode ? "viewing" : initialModeRef.current,
      viewing: compactReaderMode
        ? COMPACT_VIEWING
        : { comments: true, trackedChanges: initialTrackedViewRef.current },
      user: superdocUser,
      interaction: compactReaderMode ? COMPACT_INTERACTION : FULL_INTERACTION,
      zoom: FIT_WIDTH_ZOOM,
      ui: {
        toolbar: false,
        comments: false,
        contextMenu: !compactReaderMode,
        loading: false,
        search: true,
        linkPopover: false,
        ruler:
          !compactReaderMode && rulerEl ? { container: rulerEl } : false,
        contentControls: true,
      },
      onCollaborationConnectionChange: ({ state }) => {
        if (disposed) return;
        const synced = state === "synced";
        collabSyncedRef.current = synced;
        if (synced) {
          setCollabConnectionState("synced");
        } else if (state === "connecting") {
          setCollabConnectionState("connecting");
        } else {
          setCollabConnectionState("disconnected");
        }
      },
      onPaginationUpdate: ({ totalPages }) => {
        if (!disposed && typeof totalPages === "number" && totalPages > 0) {
          setWordTotalPages(totalPages);
        }
      },
      onPageCountKnown: ({ pageCount }) => {
        if (!disposed && typeof pageCount === "number" && pageCount > 0) {
          setWordTotalPages(pageCount);
        }
      },
      onReady: ({ superdoc: readySuperDoc }) => {
        if (disposed) return;
        superdocInstanceRef.current = readySuperDoc;
        const initialMetricsPages =
          readySuperDoc.activeEditor?.pageMetrics?.getSnapshot?.()?.pages
            ?.length;
        if (
          typeof initialMetricsPages === "number" &&
          initialMetricsPages > 0
        ) {
          setWordTotalPages(initialMetricsPages);
        }
        hasUnstagedUserEditsRef.current = false;
        void streamManagerRef.current?.dispose();
        const docApi = readySuperDoc.activeEditor?.doc;
        streamManagerRef.current =
          !compactReaderMode && !useCollab && docApi
            ? new BrowserTextStreamManager({
                doc: docApi,
                onMutated: markDirty,
                onCursorMove: (cursor) => {
                  liveCaretRef.current?.updateCursor(cursor);
                },
                onStreamTargetResolved: (target) => {
                  liveCaretRef.current?.updateCursor(target);
                },
                onError: (err, toolCallId) => {
                  console.error(
                    `[DocumentWordEditor] Lỗi stream live (${toolCallId}):`,
                    err,
                  );
                },
                onStreamingChange: (streaming) => {
                  isAiStreamingTextRef.current = streaming;
                  setIsAiStreamingText(streaming);
                  liveCaretRef.current?.setStreaming(streaming);

                  const stageEl = stageRef.current;
                  const hostEl = mountRef.current;

                  if (streaming) {
                    if (stageEl && stageEl.scrollTop > 0) {
                      lockedScrollTopRef.current = stageEl.scrollTop;
                    }
                    if (hostEl) {
                      hostEl.classList.add("studymate-ai-streaming-active");
                      const activeEl = window.document.activeElement;
                      if (
                        activeEl instanceof HTMLElement &&
                        hostEl.contains(activeEl)
                      ) {
                        const savedTop = stageEl?.scrollTop ?? null;
                        activeEl.blur();
                        if (stageEl && savedTop !== null) {
                          stageEl.scrollTop = savedTop;
                        }
                      }
                    }
                  } else {
                    hostEl?.classList.remove("studymate-ai-streaming-active");
                    lockedScrollTopRef.current = null;
                  }
                },
                runWithScrollGuard: async (fn) => {
                  const stageEl = stageRef.current;
                  const beforeTop = stageEl ? stageEl.scrollTop : null;
                  if (beforeTop !== null && beforeTop > 0) {
                    lockedScrollTopRef.current = beforeTop;
                  }
                  isProgrammaticMutationRef.current = true;
                  try {
                    return await fn();
                  } finally {
                    if (
                      stageEl &&
                      beforeTop !== null &&
                      beforeTop > 80 &&
                      stageEl.scrollTop < 8 &&
                      Date.now() - lastManualScrollAtRef.current > 1200
                    ) {
                      stageEl.scrollTop = beforeTop;
                    }
                    isProgrammaticMutationRef.current = false;
                  }
                },
              })
            : null;
        isReadyRef.current = true;
        setIsEditorReady(true);
        setFatalEditorError(null);
        setSuperDoc(readySuperDoc);
        attachRef.current(readySuperDoc);
      },
      onEditorUpdate: () => {
        if (
          !disposed &&
          isReadyRef.current &&
          !isAiStreamingTextRef.current &&
          !isProgrammaticMutationRef.current
        ) {
          hasUnstagedUserEditsRef.current = true;
        }
      },
      onContentError: (event) => {
        if (disposed) return;
        const errRecord =
          event.error && typeof event.error === "object"
            ? (event.error as { diagnosticCode?: unknown; message?: unknown })
            : null;
        const diagnosticCode =
          ("diagnosticCode" in event
            ? (event as { diagnosticCode?: unknown }).diagnosticCode
            : undefined) ?? errRecord?.diagnosticCode;

        if (diagnosticCode === "UNSUPPORTED_FEATURE") {
          console.warn(
            "[DocumentWordEditor] Tính năng OOXML chưa hỗ trợ đầy đủ:",
            event,
          );
          return;
        }
        if (!isReadyRef.current) {
          const message =
            typeof event.error === "string"
              ? event.error
              : event.error instanceof Error
                ? event.error.message
                : typeof errRecord?.message === "string"
                  ? errRecord.message
                  : "Tệp DOCX có cấu trúc không tương thích hoặc bị hỏng.";
          setFatalEditorError(message);
        } else {
          console.warn("[DocumentWordEditor] Cảnh báo nội dung DOCX:", event);
        }
      },
      onException: (exception) => {
        if (disposed) return;
        if ("code" in exception && exception.code === "edit-rejected") {
          setTransientNotice("Vùng này đang được khóa hoặc ở chế độ chỉ đọc.");
          window.setTimeout(() => {
            setTransientNotice((curr) =>
              curr === "Vùng này đang được khóa hoặc ở chế độ chỉ đọc."
                ? null
                : curr,
            );
          }, 3000);
          return;
        }
        if (!isReadyRef.current) {
          const err = exception.error;
          const message =
            err instanceof Error
              ? err.message
              : typeof err === "string"
                ? err
                : "Không thể khởi tạo trình soạn thảo SuperDoc cho tệp này.";
          setFatalEditorError(message);
        }
      },
    });

    return () => {
      disposed = true;
      isReadyRef.current = false;
      collabSyncedRef.current = false;
      setCollabConnectionState("idle");
      isAiStreamingTextRef.current = false;
      isProgrammaticMutationRef.current = false;
      hasUnstagedUserEditsRef.current = false;
      lockedScrollTopRef.current = null;
      liveCaretRef.current?.updateCursor(null);
      mountEl.classList.remove("studymate-ai-streaming-active");
      void streamManagerRef.current?.dispose();
      streamManagerRef.current = null;
      superdocInstanceRef.current = null;
      attachRef.current(null);
      instance.destroy();
      mountEl.replaceChildren();
      rulerEl?.replaceChildren();
    };
  }, [
    collaborationSession,
    compactReaderMode,
    document.id,
    documentBlob,
    loadError,
    setSuperDoc,
    superdocUser,
  ]);

  const handleChangeDocumentMode = useCallback(
    (nextMode: DocumentMode) => {
      setDocumentMode(nextMode);
      if (!compactReaderMode) {
        if (nextMode === "editing") {
          setChangeMode("direct");
        } else if (nextMode === "suggesting") {
          setChangeMode("tracked");
        }
      }
      const instance = superdocInstanceRef.current;
      if (!instance || !isReadyRef.current) return;
      instance.setDocumentMode(nextMode);
      if (nextMode === "viewing") {
        instance.setViewingOptions({
          comments: true,
          trackedChanges: trackedChangesView,
        });
      }
    },
    [compactReaderMode, setChangeMode, trackedChangesView],
  );

  const handleChangeTrackedChangesView = useCallback(
    (nextView: TrackedChangesView) => {
      setTrackedChangesView(nextView);
      const instance = superdocInstanceRef.current;
      if (!instance || !isReadyRef.current) return;
      instance.setViewingOptions({
        comments: true,
        trackedChanges: nextView,
      });
    },
    [],
  );

  // Ghi nhận thao tác cuộn thủ công của người dùng để tôn trọng quán tính cuộn
  useEffect(() => {
    const stageEl = stageRef.current;
    if (!stageEl) return undefined;

    const markManualInput = () => {
      lastManualScrollAtRef.current = Date.now();
    };

    const markScrollKey = (e: KeyboardEvent) => {
      if (
        e.key === "PageUp" ||
        e.key === "PageDown" ||
        e.key === "ArrowUp" ||
        e.key === "ArrowDown" ||
        e.key === "Home" ||
        e.key === "End"
      ) {
        lastManualScrollAtRef.current = Date.now();
      }
    };

    stageEl.addEventListener("wheel", markManualInput, { passive: true });
    stageEl.addEventListener("touchmove", markManualInput, { passive: true });
    stageEl.addEventListener("pointerdown", markManualInput, { passive: true });
    stageEl.addEventListener("keydown", markScrollKey, { passive: true });

    return () => {
      stageEl.removeEventListener("wheel", markManualInput);
      stageEl.removeEventListener("touchmove", markManualInput);
      stageEl.removeEventListener("pointerdown", markManualInput);
      stageEl.removeEventListener("keydown", markScrollKey);
    };
  }, [isEditorReady]);

  // Phím tắt Ctrl+S / Cmd+S để lưu & Esc để đóng popup/banner
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        if (!compactReaderMode) {
          e.preventDefault();
          void saveDocument();
        }
        return;
      }

      if (e.key === "Escape") {
        if (showUnsavedDialog || isRenameModalOpen) {
          return;
        }
        if (citationTarget) {
          onCitationDismiss?.();
          return;
        }
        if (!compactReaderMode && isFocusMode) {
          setFocusMode(false);
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    compactReaderMode,
    saveDocument,
    showUnsavedDialog,
    isRenameModalOpen,
    citationTarget,
    onCitationDismiss,
    isFocusMode,
    setFocusMode,
  ]);

  const scrollToQueries = useCallback(
    async (queries: string[], isCancelled?: () => boolean): Promise<boolean> => {
      const instance = superdocInstanceRef.current;
      if (!instance || queries.length === 0) return false;

      const doc = instance.activeEditor?.doc;
      const ui = instance.ui;

      // 1. Ưu tiên định vị bằng Document API + cuộn trang ảo qua `ui.viewport.scrollIntoView`
      if (doc?.query?.match && ui?.viewport?.scrollIntoView) {
        for (const q of queries) {
          if (q.length < 4 || isCancelled?.()) continue;
          try {
            const matches = await doc.query.match({
              select: { type: "text", pattern: q, caseSensitive: false },
            });
            if (isCancelled?.()) return false;
            const match = matches.items[0];
            if (match && match.matchKind === "text" && match.blocks.length > 0) {
              const [first, ...rest] = match.blocks;
              const target: TextTarget = {
                kind: "text",
                segments: [
                  { blockId: first.blockId, range: first.range },
                  ...rest.map((block) => ({
                    blockId: block.blockId,
                    range: block.range,
                  })),
                ],
                ...(match.target.story ? { story: match.target.story } : {}),
              };
              for (let step = 0; step < 8 && !isCancelled?.(); step++) {
                const res = await ui.viewport.scrollIntoView({
                  target,
                  block: "center",
                  behavior: "instant",
                });
                if (res.success) {
                  findAndScrollDomText(mountRef.current, [q, ...queries]);
                  return true;
                }
              }
            }
          } catch {
            // Tiếp tục fallback search API / DOM nếu query phức tạp
          }
        }
      }

      if (isCancelled?.()) return false;

      // 2. Fallback SuperDoc search + DOM TreeWalker
      for (const q of queries) {
        if (q.length >= 4 && ui?.search?.find) {
          try {
            ui.search.find(q);
            break;
          } catch {
            // Bỏ qua nếu search controller chưa sẵn sàng
          }
        }
      }

      return findAndScrollDomText(mountRef.current, queries);
    },
    [],
  );

  // Tự động nhảy tới vị trí trích dẫn khi mở từ AI Chatbox / Flashcard / Quiz
  useEffect(() => {
    if (!isEditorReady || !citationTarget) return;

    let cancelled = false;
    const queries = buildCitationSearchQueries({
      quoteExact: citationTarget.textAnchor?.quoteExact,
      rawContent: citationTarget.rawContent,
      headings: citationTarget.headings,
    });

    const timer = window.setTimeout(() => {
      void scrollToQueries(queries, () => cancelled).then((matched) => {
        if (!cancelled) {
          setResolvedCitationTier(matched ? 2 : 3);
        }
      });
    }, 180);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    isEditorReady,
    citationTarget?.nonce,
    citationTarget?.rawContent,
    citationTarget?.textAnchor?.quoteExact,
    citationTarget?.headings,
    scrollToQueries,
  ]);

  const handleAttemptClose = useCallback(() => {
    if (isDirty && !compactReaderMode) {
      setShowUnsavedDialog(true);
      return;
    }
    onClose();
  }, [isDirty, compactReaderMode, onClose]);

  const handleSaveAndClose = useCallback(async () => {
    const ok = await saveDocument();
    if (ok) {
      onNotify?.("success", "Đã lưu thay đổi tài liệu Word.");
      setShowUnsavedDialog(false);
      onClose();
    }
  }, [saveDocument, onClose, onNotify]);

  const handleExportDocx = useCallback(
    async (cleanFinal: boolean) => {
      const instance = superdocInstanceRef.current;
      if (!instance || isExporting) return;

      setIsExporting(true);
      try {
        const baseName = stripExtensionForExport(document.file_name);
        await instance.export({
          exportType: ["docx"],
          triggerDownload: true,
          exportedName: cleanFinal ? `${baseName}-final` : baseName,
          policies: cleanFinal
            ? {
                trackedChanges: "final",
                comments: "remove",
                contentControls: "flatten",
              }
            : {
                trackedChanges: "review-preserving",
                comments: "preserve",
                contentControls: "preserve",
              },
        });
        onNotify?.("success", "Đã xuất tệp DOCX.");
      } catch (err) {
        console.error("[DocumentWordEditor] Export DOCX failed:", err);
        setTransientNotice(
          "Không thể xuất tệp DOCX lúc này. Vui lòng thử lại.",
        );
        onNotify?.("error", "Không thể xuất tệp DOCX lúc này. Vui lòng thử lại.");
      } finally {
        setIsExporting(false);
      }
    },
    [document.file_name, isExporting, onNotify],
  );

  const handleSelectTocSection = useCallback(
    (section: TocMasterySection) => {
      void scrollToQueries([section.text]).then((matched) => {
        if (!matched) {
          setTransientNotice(
            `Không tìm thấy tiêu đề "${section.text}" trong khung hiện tại.`,
          );
          window.setTimeout(() => setTransientNotice(null), 2600);
        }
      });
    },
    [scrollToQueries],
  );

  const containerClass = `relative flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden bg-neutral-100/75 dark:bg-[#0F1218] ${className}`;

  const showEditorSurface =
    !isLoadingBlob && !loadError && !fatalEditorError && Boolean(documentBlob);

  const overflowItems: DocumentViewerOverflowItem[] = compactReaderMode
    ? onDownload
      ? [
          {
            id: "download",
            label: "Tải tệp DOCX gốc",
            icon: <Download className="h-4 w-4" />,
            onSelect: () => onDownload(document.id, document.file_name),
          },
        ]
      : []
    : [
        {
          id: "mode-editing",
          label:
            documentMode === "editing"
              ? "Chế độ: Chỉnh sửa (Đang chọn)"
              : "Chuyển sang chế độ Chỉnh sửa",
          icon: <FileEdit className="h-4 w-4" />,
          onSelect: () => handleChangeDocumentMode("editing"),
        },
        {
          id: "mode-suggesting",
          label:
            documentMode === "suggesting"
              ? "Chế độ: Đề xuất (Đang chọn)"
              : "Chuyển sang chế độ Đề xuất",
          icon: <GitPullRequest className="h-4 w-4" />,
          onSelect: () => handleChangeDocumentMode("suggesting"),
        },
        {
          id: "mode-viewing",
          label:
            documentMode === "viewing"
              ? "Chế độ: Xem (Đang chọn)"
              : "Chuyển sang chế độ Xem",
          icon: <Eye className="h-4 w-4" />,
          onSelect: () => handleChangeDocumentMode("viewing"),
        },
        ...(documentMode !== "viewing"
          ? [
              {
                id: "toggle-toolbar",
                label: isWordToolbarOpen
                  ? "Ẩn thanh định dạng"
                  : "Hiện thanh định dạng",
                icon: <SlidersHorizontal className="h-4 w-4" />,
                onSelect: () => setIsWordToolbarOpen((prev) => !prev),
              },
            ]
          : []),
        {
          id: "toggle-ruler",
          label: showWordRuler ? "Ẩn thước kẻ căn lề" : "Hiện thước kẻ căn lề",
          icon: <Ruler className="h-4 w-4" />,
          onSelect: () => setShowWordRuler((prev) => !prev),
        },
        {
          id: "export-review",
          label: "Xuất DOCX (Bản đầy đủ Review)",
          description: "Giữ nguyên Nhận xét & Theo dõi thay đổi",
          icon: <Download className="h-4 w-4" />,
          disabled: !isEditorReady || isExporting,
          onSelect: () => void handleExportDocx(false),
        },
        {
          id: "export-final",
          label: "Xuất DOCX (Bản sạch Final)",
          description: "Áp dụng mọi chỉnh sửa & xóa nhận xét",
          icon: <Download className="h-4 w-4" />,
          disabled: !isEditorReady || isExporting,
          onSelect: () => void handleExportDocx(true),
        },
        ...(onRename
          ? [
              {
                id: "rename",
                label: "Đổi tên tài liệu",
                icon: <Pencil className="h-4 w-4" />,
                onSelect: () => setIsRenameModalOpen(true),
              },
            ]
          : []),
        ...(onDownload
          ? [
              {
                id: "download",
                label: "Tải tệp gốc",
                icon: <Download className="h-4 w-4" />,
                onSelect: () => onDownload(document.id, document.file_name),
              },
            ]
          : []),
        ...(handleToggleFullscreen
          ? [
              {
                id: "fullscreen",
                label: isFullscreen
                  ? "Thu nhỏ trình soạn thảo"
                  : "Toàn màn hình trình soạn thảo",
                icon: isFullscreen ? (
                  <Minimize2 className="h-4 w-4" />
                ) : (
                  <Maximize2 className="h-4 w-4" />
                ),
                onSelect: () => handleToggleFullscreen(),
              },
            ]
          : []),
      ];

  const headerStatusSlot = !compactReaderMode ? (
    <div className="hidden xl:flex items-center gap-1.5 mr-1">
      {collabConnectionState === "synced" ? (
        <span
          title="Đang đồng bộ thời gian thực qua phòng cộng tác Hocuspocus"
          className="inline-flex items-center gap-1 rounded-full bg-indigo-500/10 px-2.5 py-1 text-[11px] font-medium text-indigo-600 dark:text-indigo-300"
        >
          <span
            className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse motion-reduce:animate-none"
            aria-hidden="true"
          />
          Live
        </span>
      ) : collabConnectionState === "connecting" ? (
        <span className="inline-flex items-center gap-1 rounded-full bg-neutral-100 dark:bg-white/[0.06] px-2.5 py-1 text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
          <Loader2
            className="h-3 w-3 animate-spin motion-reduce:animate-none"
            aria-hidden="true"
          />
          Đang kết nối…
        </span>
      ) : null}

      {isSaving ? (
        <span className="inline-flex items-center gap-1 rounded-full bg-blue-500/10 px-2.5 py-1 text-[11px] font-medium text-blue-600 dark:text-blue-400">
          <Loader2
            className="h-3 w-3 animate-spin motion-reduce:animate-none"
            aria-hidden="true"
          />
          Đang lưu…
        </span>
      ) : isDirty ? (
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/12 px-2.5 py-1 text-[11px] font-medium text-amber-700 dark:text-amber-300">
          <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
          Chưa lưu
        </span>
      ) : lastSavedAt ? (
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
          <Check className="h-3 w-3" aria-hidden="true" />
          Đã lưu
        </span>
      ) : null}

      {syncError || embedStatus === "failed" || ocrStatus === "failed" ? (
        <span
          title={
            syncError ??
            document.processing_error ??
            "Lỗi đồng bộ chỉ mục AI"
          }
          className="inline-flex items-center gap-1 rounded-full bg-rose-500/10 px-2.5 py-1 text-[11px] font-medium text-rose-600 dark:text-rose-400"
        >
          <AlertCircle className="h-3 w-3" aria-hidden="true" />
          Lỗi Sync AI
        </span>
      ) : isAiSyncing ? (
        <span className="inline-flex items-center gap-1 rounded-full bg-indigo-500/10 px-2.5 py-1 text-[11px] font-medium text-indigo-600 dark:text-indigo-300">
          <Sparkles
            className="h-3 w-3 animate-pulse motion-reduce:animate-none"
            aria-hidden="true"
          />
          Đang đồng bộ AI…
        </span>
      ) : (
        <span className="inline-flex items-center gap-1 rounded-full bg-neutral-100 dark:bg-white/[0.06] px-2.5 py-1 text-[11px] font-medium text-neutral-600 dark:text-neutral-300">
          <CloudCheck className="h-3 w-3 text-emerald-500" aria-hidden="true" />
          AI đã đồng bộ
        </span>
      )}
    </div>
  ) : null;

  return (
    <div className={containerClass}>
      {/* Unified Apple Liquid Glass Header */}
      <DocumentViewerHeader
        onBack={handleAttemptClose}
        backLabel={compactReaderMode ? "Đóng nguồn" : "Quay lại"}
        backAriaLabel={
          compactReaderMode
            ? "Đóng trình xem nguồn"
            : "Quay lại danh sách tài liệu"
        }
        badgeLabel={isGoogleDoc ? "GDOCS" : "DOCX"}
        badgeClassName="border-blue-500/20 bg-blue-500/10 text-blue-600 dark:text-blue-400"
        fileName={document.file_name}
        fileNameAdornment={
          googleDocUrl && !compactReaderMode ? (
            <a
              href={googleDocUrl}
              target="_blank"
              rel="noopener noreferrer"
              title="Mở liên kết Google Docs gốc"
              aria-label="Mở liên kết Google Docs gốc"
              className="hidden lg:inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-neutral-400 hover:bg-neutral-100 dark:hover:bg-white/[0.08] hover:text-blue-600 dark:hover:text-blue-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5]"
            >
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          ) : null
        }
        centerSlot={
          !compactReaderMode ? (
            <div className="hidden 2xl:flex items-center gap-2">
              <div
                role="group"
                aria-label="Chế độ soạn thảo Word"
                className="inline-flex h-8 items-center rounded-full border border-black/[0.06] dark:border-white/[0.08] bg-neutral-100/90 dark:bg-white/[0.05] p-0.5"
              >
                {(
                  [
                    { id: "editing", label: "Chỉnh sửa", Icon: FileEdit },
                    { id: "suggesting", label: "Đề xuất", Icon: GitPullRequest },
                    { id: "viewing", label: "Xem", Icon: Eye },
                  ] as const
                ).map(({ id, label, Icon }) => {
                  const active = documentMode === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => handleChangeDocumentMode(id)}
                      className={`inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-[11px] font-semibold transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer ${
                        active
                          ? "bg-white dark:bg-[#1E222D] text-blue-600 dark:text-blue-400 shadow-2xs"
                          : "text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white"
                      }`}
                    >
                      <Icon className="h-3 w-3" aria-hidden="true" />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>

              {documentMode === "viewing" && (
                <div
                  role="group"
                  aria-label="Hiển thị Track Changes"
                  className="inline-flex h-8 items-center rounded-full border border-black/[0.06] dark:border-white/[0.08] bg-neutral-100/80 dark:bg-white/[0.04] p-0.5"
                >
                  {(
                    [
                      { id: "markup", label: "Đánh dấu" },
                      { id: "final", label: "Bản cuối" },
                      { id: "original", label: "Bản gốc" },
                    ] as const
                  ).map(({ id, label }) => {
                    const active = trackedChangesView === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => handleChangeTrackedChangesView(id)}
                        className={`h-7 rounded-full px-2 text-[11px] font-medium transition-[background-color,color] duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer ${
                          active
                            ? "bg-white dark:bg-[#1E222D] text-neutral-900 dark:text-white shadow-2xs"
                            : "text-neutral-500 dark:text-neutral-400 hover:text-neutral-800 dark:hover:text-neutral-200"
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          ) : null
        }
        statusSlot={headerStatusSlot}
        actionsSlot={
          <>
            {!compactReaderMode && (
              <button
                type="button"
                disabled={!isDirty || isSaving || !isEditorReady}
                onClick={() => void saveDocument()}
                title="Lưu tài liệu lên đám mây (Ctrl+S)"
                aria-label="Lưu tài liệu"
                className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer ${
                  isDirty && !isSaving && isEditorReady
                    ? "bg-blue-600 hover:bg-blue-700 text-white shadow-xs active:scale-[0.97]"
                    : "border border-black/[0.07] dark:border-white/[0.1] bg-neutral-100/70 dark:bg-white/[0.04] text-neutral-400 dark:text-neutral-500 cursor-not-allowed"
                }`}
              >
                {isSaving ? (
                  <Loader2
                    className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none"
                    aria-hidden="true"
                  />
                ) : (
                  <Save className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span className="hidden sm:inline">Lưu</span>
              </button>
            )}

            {!compactReaderMode && documentMode !== "viewing" && (
              <button
                type="button"
                onClick={() => setIsWordToolbarOpen((prev) => !prev)}
                aria-pressed={isWordToolbarOpen}
                aria-label={
                  isWordToolbarOpen ? "Ẩn thanh định dạng" : "Mở thanh định dạng"
                }
                title={
                  isWordToolbarOpen
                    ? "Thu gọn thanh định dạng để mở rộng không gian"
                    : "Mở thanh định dạng Word"
                }
                className={`hidden sm:inline-flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-xs font-semibold transition-colors motion-reduce:transition-none cursor-pointer ${
                  isWordToolbarOpen
                    ? "border-indigo-500/30 bg-indigo-500/10 text-indigo-600 dark:text-indigo-300"
                    : "border-black/[0.07] dark:border-white/[0.1] bg-white/85 dark:bg-white/[0.06] text-neutral-700 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-white/[0.1]"
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden xl:inline">Định dạng</span>
              </button>
            )}

            {!compactReaderMode && (
              <button
                type="button"
                onClick={() => setShowTocSidebar((prev) => !prev)}
                aria-pressed={showTocSidebar}
                aria-label="Mục lục và tiến độ nắm vững"
                title="Mục lục & Tiến độ nắm vững"
                className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-xs font-semibold transition-colors motion-reduce:transition-none cursor-pointer ${
                  showTocSidebar
                    ? "border-indigo-500/30 bg-indigo-500/10 text-indigo-600 dark:text-indigo-300"
                    : "border-black/[0.07] dark:border-white/[0.1] bg-white/85 dark:bg-white/[0.06] text-neutral-700 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-white/[0.1]"
                }`}
              >
                <ListTree className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden lg:inline">Mục lục</span>
              </button>
            )}

            {!compactReaderMode && (
              <button
                type="button"
                onClick={() =>
                  triggerQuickPrompt({ action: "custom", autoSend: false })
                }
                aria-label="Mở AI Agent chỉnh sửa tài liệu Word"
                title="Mở trợ lý AI Agent để thêm, sửa hoặc đề xuất thay đổi trực tiếp trên tài liệu"
                className="inline-flex h-8 items-center gap-1.5 rounded-full border border-indigo-500/30 bg-indigo-500/10 px-2.5 text-xs font-semibold text-indigo-700 dark:text-indigo-200 hover:bg-indigo-500/20 transition-colors motion-reduce:transition-none cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden lg:inline">AI Agent</span>
              </button>
            )}

            {handleToggleFullscreen && (
              <button
                type="button"
                onClick={handleToggleFullscreen}
                aria-pressed={isFullscreen}
                aria-label={
                  isFullscreen
                    ? "Thu nhỏ trình soạn thảo"
                    : "Toàn màn hình trình soạn thảo"
                }
                title={
                  isFullscreen
                    ? "Thu nhỏ về mặc định (Esc)"
                    : "Chế độ tập trung toàn màn hình"
                }
                className={`${compactReaderMode ? "flex" : "hidden sm:flex"} h-8 w-8 items-center justify-center rounded-full border border-black/[0.07] dark:border-white/[0.1] bg-white/85 dark:bg-white/[0.06] text-neutral-600 dark:text-neutral-300 hover:text-indigo-600 dark:hover:text-indigo-400 active:scale-[0.97] transition-[background-color,color,transform] duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer shrink-0`}
              >
                {isFullscreen ? (
                  <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>
            )}
          </>
        }
        overflowItems={overflowItems}
        overflowMenuWidthClass="w-72"
        overflowMenuOpaque
      />

      {/* Thanh công cụ React thuần — tự ẩn ở chế độ Xem hoặc khi người dùng thu gọn */}
      {!compactReaderMode && showWordToolbar && <WordDocumentToolbar />}
      {!compactReaderMode && (
        <WordAiReviewBanner
          documentId={document.id}
          forceExpandSignal={reviewExpandSignal}
          onDecisionSettled={markDirty}
        />
      )}

      {/* Banners phản hồi */}
      {conflictMessage && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/25 bg-amber-500/[0.1] px-4 py-2 text-xs text-amber-800 dark:text-amber-200"
        >
          <div className="flex items-center gap-2">
            <AlertTriangle
              className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400"
              aria-hidden="true"
            />
            <span>{conflictMessage}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={reloadDocument}
              className="inline-flex h-7 items-center gap-1 rounded-full bg-amber-600 px-3 text-[11px] font-semibold text-white hover:bg-amber-700 cursor-pointer"
            >
              <RefreshCw className="h-3 w-3" aria-hidden="true" />
              Tải lại bản mới nhất
            </button>
            <button
              type="button"
              onClick={clearSaveFeedback}
              className="text-amber-700 dark:text-amber-300 hover:opacity-80 cursor-pointer"
              aria-label="Đóng thông báo xung đột"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {saveError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 border-b border-rose-500/20 bg-rose-500/[0.08] px-4 py-2 text-xs text-rose-700 dark:text-rose-300"
        >
          <div className="flex items-center gap-2">
            <AlertCircle
              className="h-4 w-4 shrink-0 text-rose-500"
              aria-hidden="true"
            />
            <span>{saveError}</span>
          </div>
          <button
            type="button"
            onClick={clearSaveFeedback}
            className="text-rose-500 hover:opacity-80 cursor-pointer"
            aria-label="Đóng thông báo lỗi lưu"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {transientNotice && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center justify-between gap-2 border-b border-blue-500/20 bg-blue-500/[0.08] px-4 py-1.5 text-xs text-blue-800 dark:text-blue-200"
        >
          <span>{transientNotice}</span>
          <button
            type="button"
            aria-label="Đóng thông báo"
            onClick={() => setTransientNotice(null)}
            className="opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {citationTarget && (
        <div className="border-b border-black/[0.05] dark:border-white/[0.08] bg-white/80 dark:bg-[#141720]/80 px-3 py-2">
          <CitationEvidenceBanner
            target={citationTarget}
            resolvedTier={resolvedCitationTier}
            onScrollToLocation={() => {
              const queries = buildCitationSearchQueries({
                quoteExact: citationTarget.textAnchor?.quoteExact,
                rawContent: citationTarget.rawContent,
                headings: citationTarget.headings,
              });
              void scrollToQueries(queries);
            }}
            onDismiss={() => onCitationDismiss?.()}
          />
        </div>
      )}

      {/* Main Content Area: Stage + Sticky Ruler + SuperDoc + TocMasterySidebar */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {isLoadingBlob ? (
          <div className="flex min-w-0 flex-1 flex-col items-center justify-center gap-3 text-neutral-500 dark:text-neutral-400">
            <Loader2
              className="h-7 w-7 animate-spin text-blue-600 dark:text-blue-400"
              aria-hidden="true"
            />
            <p className="text-xs font-medium">
              Đang tải tài liệu Word từ máy chủ…
            </p>
          </div>
        ) : loadError || fatalEditorError ? (
          <div className="flex min-w-0 flex-1 items-center justify-center p-6">
            <div className="flex max-w-md flex-col items-center gap-3 rounded-2xl border border-rose-500/20 bg-white dark:bg-[#161922] p-6 text-center shadow-xs">
              <AlertTriangle
                className="h-8 w-8 text-rose-500"
                aria-hidden="true"
              />
              <h4 className="text-sm font-semibold text-neutral-900 dark:text-white">
                Không thể mở tệp DOCX trong SuperDoc
              </h4>
              <p className="text-xs leading-relaxed text-neutral-500 dark:text-neutral-400">
                {loadError || fatalEditorError}
              </p>
              <div className="mt-1 flex items-center gap-2">
                <button
                  type="button"
                  onClick={reloadDocument}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-700 cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Thử tải lại
                </button>
                {onDownload && (
                  <button
                    type="button"
                    onClick={() => onDownload(document.id, document.file_name)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full border border-black/[0.1] dark:border-white/[0.12] px-4 text-xs font-semibold text-neutral-700 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-white/[0.06] cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    Tải tệp gốc
                  </button>
                )}
              </div>
            </div>
          </div>
        ) : showEditorSurface ? (
          <div
            ref={stageRef}
            className="studymate-word-stage relative min-w-0 flex-1 overflow-auto"
          >
            {!compactReaderMode && (
              <div
                className={showWordRuler ? "studymate-word-ruler-strip" : "hidden"}
                aria-hidden={!showWordRuler}
              >
                <div
                  ref={rulerRef}
                  className="studymate-word-ruler"
                  aria-label="Thước căn lề tài liệu"
                />
              </div>
            )}
            {!compactReaderMode && (
              <WordRulerPositioner
                rulerRef={rulerRef}
                stageRef={stageRef}
                visible={showWordRuler}
              />
            )}
            <WordWorkspaceContextBridge
              documentId={document.id}
              fileName={document.file_name}
              stageRef={stageRef}
              superdocInstanceRef={superdocInstanceRef}
              isEditorReady={isEditorReady}
              totalPages={wordTotalPages}
              initialPageCount={document.page_count}
              compactReaderMode={compactReaderMode}
            />

            <div ref={editorOverlayRef} className="relative w-full min-h-full">
              <div
                ref={mountRef}
                className="studymate-superdoc-host"
                aria-label={`Trình soạn thảo ${document.file_name}`}
              />
              {!compactReaderMode && (
                <LiveAgentTypingCaret
                  ref={liveCaretRef}
                  overlayContainerRef={editorOverlayRef}
                  stageContainerRef={stageRef}
                  onAutoFollowScroll={(nextTop) => {
                    lockedScrollTopRef.current = nextTop;
                  }}
                />
              )}
              {!compactReaderMode && (
                <WordSelectionAiPill overlayContainerRef={editorOverlayRef} />
              )}
            </div>

            {!isEditorReady && (
              <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-white/95 dark:bg-[#141720]/95 text-neutral-500 dark:text-neutral-400">
                <Loader2
                  className="h-7 w-7 animate-spin text-blue-600 dark:text-blue-400"
                  aria-hidden="true"
                />
                <p className="text-xs font-medium">
                  Đang dựng tài liệu Word trong SuperDoc…
                </p>
              </div>
            )}
          </div>
        ) : null}

        {showTocSidebar && !compactReaderMode && (
          <div className="absolute inset-0 z-30 flex md:static md:inset-auto md:z-auto h-full">
            <div className="relative z-10 flex h-full w-80 max-w-[85vw] shrink-0 border-l border-black/[0.06] dark:border-white/[0.08] bg-white dark:bg-[#141720]">
              <TocMasterySidebar
                documentId={document.id}
                onJumpToPage={() => undefined}
                onSelectSection={handleSelectTocSection}
                onCreateTargetedQuiz={onCreateTargetedQuiz}
                onClose={() => setShowTocSidebar(false)}
              />
            </div>
            <button
              type="button"
              aria-label="Đóng mục lục"
              onClick={() => setShowTocSidebar(false)}
              className="flex-1 bg-black/25 backdrop-blur-[1px] md:hidden"
            />
          </div>
        )}
      </div>

      {!compactReaderMode && (
        <WordTrackedChangePopover
          stageContainerRef={stageRef}
          onDecisionSettled={markDirty}
        />
      )}

      {!compactReaderMode && (
        <TrackedReplacementCaret
          stageContainerRef={stageRef}
          documentMode={documentMode}
        />
      )}

      {!compactReaderMode && isAiStreamingText && (
        <div className="pointer-events-none apple-liquid-glass absolute bottom-4 left-1/2 z-40 -translate-x-1/2 rounded-full px-3.5 py-1.5 text-xs font-semibold text-indigo-700 dark:text-indigo-200 shadow-lg flex items-center gap-2">
          <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none text-indigo-600 dark:text-indigo-400" />
          <span>StudyMate AI đang viết trực tiếp lên tài liệu…</span>
        </div>
      )}

      {onRename && (
        <RenameDocumentModal
          isOpen={isRenameModalOpen}
          currentFileName={document.file_name}
          onClose={() => setIsRenameModalOpen(false)}
          onSubmit={async (nextFileName) => {
            await onRename(document.id, nextFileName);
            onNotify?.("success", `Đã đổi tên thành "${nextFileName}".`);
          }}
        />
      )}

      <UnsavedChangesDialog
        isOpen={showUnsavedDialog}
        description="Bạn đã chỉnh sửa tài liệu Word này. Lưu thay đổi để cập nhật tệp gốc và đồng bộ lại chỉ mục AI?"
        isSaving={isSaving}
        errorMessage={saveError}
        onSaveAndClose={handleSaveAndClose}
        onDiscardAndClose={() => {
          setShowUnsavedDialog(false);
          onClose();
        }}
        onClose={() => {
          if (!isSaving) setShowUnsavedDialog(false);
        }}
      />
    </div>
  );
}
