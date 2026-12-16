"use client";

import React, { useState, useEffect, use, useMemo, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";
import ConversationHeader from "@/components/conversations/ConversationHeader";
import ConversationHeaderTabs, {
  DEFAULT_TABS_CONFIG,
  TabConfig,
  TabKey,
} from "@/components/conversations/ConversationHeaderTabs";
import ConversationContextMenu, {
  type ContextMenuPosition,
} from "@/components/conversations/ConversationContextMenu";
import ConversationUpsertModal from "@/components/conversations/ConversationUpsertModal";
import DeleteConversationModal from "@/components/conversations/DeleteConversationModal";
import { FadeViewTransition, fadeWithViewTransition } from "@/components/ui/NavTransition";
import { ToastViewport } from "@/components/ui/Toast";
import { useToast } from "@/hooks/useToast";
import DocumentsTab from "@/components/conversations/DocumentsTab/DocumentsTab";
import type { TargetedQuizRequest } from "@/components/conversations/QuizTab";

function TabLazyFallback() {
  return (
    <div
      aria-busy="true"
      aria-label="Đang tải nội dung tab…"
      className="flex flex-1 min-h-0 flex-col gap-4 p-4 sm:p-6 animate-pulse motion-reduce:animate-none"
    >
      <div className="h-9 w-48 rounded-xl bg-neutral-200/70 dark:bg-white/[0.06]" />
      <div className="h-44 rounded-2xl bg-neutral-200/60 dark:bg-white/[0.05]" />
      <div className="h-44 rounded-2xl bg-neutral-200/50 dark:bg-white/[0.04]" />
    </div>
  );
}

import { createSafeDynamic } from "@/components/ui/DynamicChunkBoundary";

const SummaryTab = createSafeDynamic({
  loader: () => import("@/components/conversations/SummaryTab/SummaryTab"),
  loading: () => <TabLazyFallback />,
  errorTitle: "Không thể tải mục Ghi chú",
});
const FlashcardsTab = createSafeDynamic({
  loader: () => import("@/components/conversations/FlashcardTab"),
  loading: () => <TabLazyFallback />,
  errorTitle: "Không thể tải mục Flashcard",
});
const QuizTab = createSafeDynamic({
  loader: () => import("@/components/conversations/QuizTab"),
  loading: () => <TabLazyFallback />,
  errorTitle: "Không thể tải mục Trắc nghiệm",
});
const AnalyticsDashboardView = createSafeDynamic({
  loader: () => import("@/components/analytics/AnalyticsDashboardView"),
  loading: () => <TabLazyFallback />,
  errorTitle: "Không thể tải dữ liệu phân tích",
});
import { useFocusMode } from "@/components/layout";
import { useCitationNavigation } from "@/contexts/CitationNavigationContext";
import { useWorkspaceContextStore } from "@/contexts/WorkspaceContextProvider";
import { useWorkspaceRestore } from "@/contexts/WorkspaceRestoreContext";
import {
  isValidUuid,
  resolveConversationRestorePlan,
} from "@/lib/workspace-state-rules";
import { workspaceStateCoordinator } from "@/lib/workspace-state.singleton";
import type { WorkspaceDocumentState } from "@/types/workspace-state";
import { useSubjects } from "@/hooks/useSubjects";
import { useConversations } from "@/hooks/useConversations";
import { useDocuments } from "@/hooks/useDocuments";
import { useDecks } from "@/hooks/useDecks";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useConversationAnalytics } from "@/hooks/useLearningAnalytics";
import { resolveWebHtmlDocumentMeta } from "@/lib/web-citation-meta.helper";
import type { DocumentItem } from "@/types/document";
import { quizApi } from "@/services/quiz.api";
import { extractApiErrorMessage } from "@/services/subjects.api";
import { extractUserApiError } from "@/services/users.api";
import {
  publishWorkspaceSync,
  subscribeWorkspaceSync,
  type WorkspaceSyncResource,
} from "@/lib/workspace-sync";
import type { SourceReference, StudyRecommendation } from "@/types";

const SYNC_RESOURCE_TO_TAB: Partial<Record<WorkspaceSyncResource, TabKey>> = {
  summary: "summary",
  flashcard: "flashcard",
  quiz: "quiz",
  "word-document": "documents",
  document: "documents",
};

interface ConversationPageProps {
  params: Promise<{
    subjectId: string;
    conversationId: string;
  }>;
}

export default function ConversationPage({ params }: ConversationPageProps) {
  const resolvedParams = use(params);
  const { subjectId, conversationId } = resolvedParams;

  const [activeTab, setActiveTab] = useState<TabKey>("documents");
  const [summaryOpenRequest, setSummaryOpenRequest] = useState<{
    summaryId: string;
    nonce: number;
  } | null>(null);
  const [flashcardOpenRequest, setFlashcardOpenRequest] = useState<{
    deckId: string;
    nonce: number;
  } | null>(null);
  const [quizOpenRequest, setQuizOpenRequest] = useState<{
    quizId: string;
    nonce: number;
  } | null>(null);
  const [quizTargetedRequest, setQuizTargetedRequest] =
    useState<TargetedQuizRequest | null>(null);
  const [analyticsWindowDays, setAnalyticsWindowDays] = useState<number>(30);
  const [unseenByConversation, setUnseenByConversation] = useState<
    Record<string, Partial<Record<TabKey, number>>>
  >({});
  const [restoredDoc, setRestoredDoc] = useState<WorkspaceDocumentState | null>(
    null,
  );
  const [restoredSummaryId, setRestoredSummaryId] = useState<string | null>(
    null,
  );
  const [restoredDeckId, setRestoredDeckId] = useState<string | null>(null);
  const [restoredQuizId, setRestoredQuizId] = useState<string | null>(null);
  const [restoredForConvId, setRestoredForConvId] = useState<string | null>(
    null,
  );
  const activeTabRef = useRef<TabKey>(activeTab);
  const documentsRef = useRef<DocumentItem[]>([]);
  const workspaceStore = useWorkspaceContextStore();
  const {
    status: restoreStatus,
    isHoldingConversationTab,
    peekConversationIntent,
    clearTabDetailIntent,
  } = useWorkspaceRestore();
  const isHoldingTabRender =
    restoredForConvId !== conversationId &&
    isHoldingConversationTab(conversationId);

  useEffect(() => {
    activeTabRef.current = activeTab;
    workspaceStore?.setLocation({
      pageType: "conversation",
      subjectId,
      conversationId,
      activeTab,
    });
  }, [activeTab, subjectId, conversationId, workspaceStore]);

  useEffect(() => {
    return () => {
      workspaceStore?.setLocation({ activeTab: null });
    };
  }, [workspaceStore]);

  useEffect(() => {
    if (!workspaceStore) return;
    if (activeTab === "analytics") {
      workspaceStore.patchAnalyticsState({ windowDays: analyticsWindowDays });
    } else {
      workspaceStore.clearTabSlice("analytics");
    }
  }, [activeTab, analyticsWindowDays, workspaceStore]);

  const clearTabUnseen = useCallback(
    (tab: TabKey) => {
      setUnseenByConversation((prev) => {
        const current = prev[conversationId];
        if (!current || !(tab in current)) return prev;
        const nextForConv = { ...current };
        delete nextForConv[tab];
        return { ...prev, [conversationId]: nextForConv };
      });
    },
    [conversationId]
  );

  // Ghi nhận thông báo thay đổi dữ liệu ở các tab không active để hiển thị badge nhắc nhẹ
  useEffect(() => {
    return subscribeWorkspaceSync(
      conversationId,
      ["summary", "flashcard", "quiz", "document"],
      (event) => {
        const targetTab = SYNC_RESOURCE_TO_TAB[event.resource];
        if (!targetTab || activeTabRef.current === targetTab) return;
        setUnseenByConversation((prev) => {
          const current = prev[conversationId] ?? {};
          return {
            ...prev,
            [conversationId]: {
              ...current,
              [targetTab]: (current[targetTab] ?? 0) + 1,
            },
          };
        });
      }
    );
  }, [conversationId]);

  const headerTabs = useMemo<TabConfig<TabKey>[]>(() => {
    const unseenCounts = unseenByConversation[conversationId] ?? {};
    return DEFAULT_TABS_CONFIG.map((tab) => {
      const count = activeTab === tab.id ? 0 : (unseenCounts[tab.id] ?? 0);
      if (count <= 0) return tab;
      return {
        ...tab,
        badge: (
          <span
            aria-label={`${count} mục mới vừa được tạo`}
            className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[#4F46E5] px-1 text-[10px] font-bold leading-none text-white shadow-2xs dark:bg-[#818CF8] dark:text-[#0B0D13]"
          >
            +{count}
          </span>
        ),
      };
    });
  }, [activeTab, conversationId, unseenByConversation]);
  const {
    isFocusMode,
    isViewingDocument,
    setFocusMode,
  } = useFocusMode();
  const {
    activeTarget,
    navigateToDocumentCitation,
    navigateToWebCitation,
    openSidePanelCitation,
    closeSidePanelCitation,
  } = useCitationNavigation();

  const {
    analytics: conversationAnalytics,
    isLoading: isAnalyticsLoading,
    isValidating: isAnalyticsValidating,
    errorMessage: analyticsError,
    refresh: refreshConversationAnalytics,
  } = useConversationAnalytics(
    conversationId,
    activeTab === "analytics",
    analyticsWindowDays
  );

  // Áp dụng kế hoạch khôi phục tab & mục chi tiết một lần khi shell bootstrap xong (an toàn với React Strict Mode)
  useEffect(() => {
    if (isHoldingConversationTab(conversationId)) return;
    if (restoredForConvId === conversationId) return;

    const searchParams =
      typeof window !== "undefined"
        ? new URLSearchParams(window.location.search)
        : null;
    const rawPage = searchParams?.get("page");
    const parsedPage = rawPage ? Number(rawPage) : undefined;
    const intent = peekConversationIntent(conversationId);

    const plan = resolveConversationRestorePlan(
      {
        queryTab: searchParams?.get("tab"),
        queryDeckId: searchParams?.get("deckId"),
        queryDocId: searchParams?.get("docId"),
        queryPage:
          parsedPage && Number.isFinite(parsedPage) && parsedPage > 0
            ? parsedPage
            : undefined,
        openSummaryId:
          typeof window !== "undefined"
            ? window.sessionStorage.getItem("studymate:open-summary-id")
            : null,
        openDeckId:
          typeof window !== "undefined"
            ? window.sessionStorage.getItem("studymate:open-deck-id")
            : null,
        openQuizId:
          typeof window !== "undefined"
            ? window.sessionStorage.getItem("studymate:open-quiz-id")
            : null,
      },
      intent
        ? {
            tab: intent.tab,
            document: intent.document,
            summaryId: intent.summaryId,
            deckId: intent.deckId,
            quizId: intent.quizId,
          }
        : null,
    );

    setActiveTab(plan.tab);
    setRestoredDoc(plan.documentToRestore);
    setRestoredSummaryId(plan.summaryIdToRestore);
    setRestoredDeckId(plan.deckIdToRestore);
    setRestoredQuizId(plan.quizIdToRestore);
    setRestoredForConvId(conversationId);
  }, [
    conversationId,
    restoredForConvId,
    isHoldingConversationTab,
    peekConversationIntent,
  ]);

  // Chỉ xóa intent sau khi commit state khôi phục thành công, và đồng bộ mọi thay đổi tab lên coordinator
  useEffect(() => {
    if (restoreStatus === "bootstrapping") return;
    if (restoredForConvId !== conversationId) return;
    clearTabDetailIntent(conversationId);
    if (!isValidUuid(subjectId) || !isValidUuid(conversationId)) return;
    workspaceStateCoordinator.reportTab(subjectId, conversationId, activeTab);
  }, [
    activeTab,
    subjectId,
    conversationId,
    restoreStatus,
    restoredForConvId,
    clearTabDetailIntent,
  ]);

  // Đồng bộ trạng thái activeTab lên URL query (?tab=...) sau khi quá trình khôi phục hoàn tất ([D-04])
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (restoreStatus === "bootstrapping") return;
    if (restoredForConvId !== conversationId) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get("tab") === activeTab) return;
    url.searchParams.set("tab", activeTab);
    window.history.replaceState(
      window.history.state,
      "",
      `${url.pathname}${url.search}${url.hash}`,
    );
  }, [activeTab, conversationId, restoreStatus, restoredForConvId]);

  const handleRestoreDocumentConsumed = useCallback(() => {
    setRestoredDoc(null);
  }, []);

  const handleActiveDocumentChange = useCallback(
    (doc: WorkspaceDocumentState | null) => {
      if (!isValidUuid(subjectId) || !isValidUuid(conversationId)) return;
      const isPageOnly = Boolean(
        doc && restoredDoc === null && typeof doc.page === "number" && doc.page > 1,
      );
      workspaceStateCoordinator.reportDocument(
        subjectId,
        conversationId,
        doc,
        isPageOnly,
      );
    },
    [subjectId, conversationId, restoredDoc],
  );

  const handleActiveSummaryChange = useCallback(
    (summaryId: string | null) => {
      if (!isValidUuid(subjectId) || !isValidUuid(conversationId)) return;
      workspaceStateCoordinator.reportSummary(
        subjectId,
        conversationId,
        summaryId,
      );
    },
    [subjectId, conversationId],
  );

  const handleActiveDeckChange = useCallback(
    (deckId: string | null) => {
      if (!isValidUuid(subjectId) || !isValidUuid(conversationId)) return;
      workspaceStateCoordinator.reportDeck(subjectId, conversationId, deckId);
    },
    [subjectId, conversationId],
  );

  const handleActiveQuizChange = useCallback(
    (quizId: string | null) => {
      if (!isValidUuid(subjectId) || !isValidUuid(conversationId)) return;
      workspaceStateCoordinator.reportQuiz(subjectId, conversationId, quizId);
    },
    [subjectId, conversationId],
  );

  // Đọc tham số điều hướng ban đầu từ Subject Analytics (?tab=analytics|flashcard|quiz|documents&docId=&page=)
  useEffect(() => {
    if (typeof window === "undefined") return;
    let cancelled = false;
    const params = new URLSearchParams(window.location.search);
    const tabParam = params.get("tab");
    const deckIdParam = params.get("deckId");
    const docIdParam = params.get("docId");
    const pageParam = Number(params.get("page") ?? "1");

    void Promise.resolve().then(() => {
      if (cancelled) return;
      if (
        tabParam === "documents" ||
        tabParam === "summary" ||
        tabParam === "flashcard" ||
        tabParam === "quiz" ||
        tabParam === "analytics"
      ) {
        setActiveTab(tabParam);
      }
      if (tabParam === "flashcard" && deckIdParam) {
        setFlashcardOpenRequest({ deckId: deckIdParam, nonce: Date.now() });
      }
      if (docIdParam) {
        navigateToDocumentCitation({
          documentId: docIdParam,
          pageNo: Number.isFinite(pageParam) && pageParam > 0 ? pageParam : 1,
        });
      }
    });

    return () => {
      cancelled = true;
    };
  }, [navigateToDocumentCitation]);

  // Tự động chuyển sang Tab "Tài liệu" khi người dùng bấm vào một Badge trích dẫn từ Chatbox (bỏ qua nếu mở ở cột phải)
  useEffect(() => {
    if (!activeTarget?.documentId || activeTarget.mode === "side-panel") return;
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) {
        setActiveTab("documents");
      }
    });
    return () => {
      cancelled = true;
    };
  }, [activeTarget]);

  // Lắng nghe sự kiện mở trực tiếp bản tóm tắt từ Badge trong RightSidebar AI Chat
  useEffect(() => {
    const handleOpenSummaryEvent = (event: Event) => {
      const customEvent = event as CustomEvent<{ summaryId?: string }>;
      const targetId =
        customEvent.detail?.summaryId ||
        (typeof window !== "undefined"
          ? window.sessionStorage.getItem("studymate:open-summary-id") || ""
          : "");
      if (targetId) {
        clearTabUnseen("summary");
        setActiveTab("summary");
        setSummaryOpenRequest({ summaryId: targetId, nonce: Date.now() });
      }
    };

    window.addEventListener("studymate:open-summary", handleOpenSummaryEvent);
    return () => {
      window.removeEventListener(
        "studymate:open-summary",
        handleOpenSummaryEvent
      );
    };
  }, [clearTabUnseen]);

  // Lắng nghe sự kiện mở trực tiếp bộ thẻ Flashcard từ Badge trong RightSidebar AI Chat
  useEffect(() => {
    const handleOpenFlashcardDeckEvent = (event: Event) => {
      const customEvent = event as CustomEvent<{ deckId?: string }>;
      const targetId =
        customEvent.detail?.deckId ||
        (typeof window !== "undefined"
          ? window.sessionStorage.getItem("studymate:open-deck-id") || ""
          : "");
      if (targetId) {
        clearTabUnseen("flashcard");
        setFocusMode(false);
        setActiveTab("flashcard");
        setFlashcardOpenRequest({ deckId: targetId, nonce: Date.now() });
      }
    };

    window.addEventListener(
      "studymate:open-flashcard-deck",
      handleOpenFlashcardDeckEvent
    );
    return () => {
      window.removeEventListener(
        "studymate:open-flashcard-deck",
        handleOpenFlashcardDeckEvent
      );
    };
  }, [setFocusMode, clearTabUnseen]);

  // Lắng nghe sự kiện mở trực tiếp đề kiểm tra Quiz từ Badge trong RightSidebar AI Chat
  useEffect(() => {
    const handleOpenQuizEvent = (event: Event) => {
      const customEvent = event as CustomEvent<{ quizId?: string }>;
      const targetId =
        customEvent.detail?.quizId ||
        (typeof window !== "undefined"
          ? window.sessionStorage.getItem("studymate:open-quiz-id") || ""
          : "");
      if (targetId) {
        clearTabUnseen("quiz");
        setFocusMode(false);
        setActiveTab("quiz");
        setQuizOpenRequest({ quizId: targetId, nonce: Date.now() });
      }
    };

    window.addEventListener("studymate:open-quiz", handleOpenQuizEvent);
    return () => {
      window.removeEventListener("studymate:open-quiz", handleOpenQuizEvent);
    };
  }, [setFocusMode, clearTabUnseen]);

  // Lắng nghe sự kiện chuyển tab trực tiếp từ AI RightSidebar (`manageWorkspaceAndJobs`)
  useEffect(() => {
    const handleSwitchTabEvent = (event: Event) => {
      const customEvent = event as CustomEvent<{ tab?: TabKey }>;
      const targetTab = customEvent.detail?.tab;
      if (
        targetTab === "documents" ||
        targetTab === "summary" ||
        targetTab === "flashcard" ||
        targetTab === "quiz" ||
        targetTab === "analytics"
      ) {
        clearTabUnseen(targetTab);
        setFocusMode(false);
        setActiveTab(targetTab);
      }
    };

    const handleOpenDocumentEvent = (event: Event) => {
      const customEvent = event as CustomEvent<{
        documentId?: string;
        pageNo?: number;
      }>;
      const docId = customEvent.detail?.documentId;
      if (!docId) return;
      const matchedDoc = documentsRef.current.find((d) => d.id === docId);
      const webHtmlMeta = resolveWebHtmlDocumentMeta(matchedDoc);
      if (webHtmlMeta?.sourceUrl) {
        navigateToWebCitation(webHtmlMeta.sourceUrl);
        return;
      }
      clearTabUnseen("documents");
      setFocusMode(false);
      setActiveTab("documents");
      navigateToDocumentCitation({
        documentId: docId,
        fileName: matchedDoc?.file_name || "Tài liệu",
        pageNo: customEvent.detail?.pageNo ?? 1,
      });
    };

    window.addEventListener("studymate:switch-tab", handleSwitchTabEvent);
    window.addEventListener("studymate:open-document", handleOpenDocumentEvent);
    return () => {
      window.removeEventListener("studymate:switch-tab", handleSwitchTabEvent);
      window.removeEventListener("studymate:open-document", handleOpenDocumentEvent);
    };
  }, [setFocusMode, clearTabUnseen, navigateToDocumentCitation, navigateToWebCitation]);

  // Lấy dữ liệu người dùng, môn học và danh sách cuộc hội thoại thực tế
  const router = useRouter();
  const { toast, show: showToast, dismiss, pause, resume } = useToast();
  const { user, updateProfile } = useCurrentUser();
  const {
    subjects,
    isLoading: isSubjectsLoading,
    updateSubject,
  } = useSubjects();
  const {
    conversations,
    isLoading: isConversationsLoading,
    updateSession,
    deleteSession,
  } = useConversations(subjectId);

  const [contextMenuPos, setContextMenuPos] = useState<ContextMenuPosition | null>(
    null,
  );
  const [isRenameModalOpen, setIsRenameModalOpen] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);

  // Hook quản lý danh sách và tiến trình tải lên tài liệu
  const {
    documents,
    isLoading: isDocumentsLoading,
    isUploading,
    uploadQueue,
    errorMessage: documentsError,
    clearError: clearDocumentsError,
    uploadFiles,
    retryUploadItem,
    dismissUploadItem,
    retryDocumentProcessing,
    importGoogleDoc,
    renameDocument,
    deleteDocument,
    downloadDocument,
    updateDocumentInCache,
  } = useDocuments(conversationId);

  useEffect(() => {
    documentsRef.current = documents;
  }, [documents]);

  // Hook quản lý danh sách bộ thẻ flashcard để liên kết với QuizTab
  const { decks } = useDecks(conversationId);
  const deckOptions = useMemo(
    () =>
      decks.map((d) => ({
        id: d.id,
        name: d.name,
        cardCount: d.stats?.total ?? 0,
      })),
    [decks]
  );
  const documentOptions = useMemo(
    () =>
      documents.map((document) => ({
        id: document.id,
        name: document.file_name,
        meta: `${document.mime_type.toUpperCase()} · ${Math.ceil(document.file_size / 1024)} KB`,
      })),
    [documents],
  );

  const currentSubject = subjects.find((s) => s.id === subjectId);
  const currentConversation = conversations.find((c) => c.id === conversationId);

  const isHeaderLoading =
    (isSubjectsLoading && !currentSubject) ||
    (isConversationsLoading && !currentConversation);
  const subjectName = currentSubject?.name ?? (isSubjectsLoading ? "" : "Không gian học tập");
  const sessionTitle =
    currentConversation?.title ?? (isConversationsLoading ? "" : "Phiên học");

  const handleOpenMoreOptions = (event: React.MouseEvent<HTMLButtonElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    setContextMenuPos((prev) =>
      prev
        ? null
        : {
            x: Math.max(8, rect.right - 176),
            y: rect.bottom + 6,
          },
    );
  };

  const handleRenameConversation = async (nextTitle: string) => {
    try {
      await updateSession(conversationId, nextTitle);
      showToast("success", "Đã cập nhật tên phiên học");
    } catch (error) {
      showToast("error", extractApiErrorMessage(error, "Không thể đổi tên phiên học"));
      throw error;
    }
  };

  const handleDeleteConversation = async () => {
    try {
      await deleteSession(conversationId);
      router.replace(`/home/${subjectId}`);
    } catch (error) {
      showToast("error", extractApiErrorMessage(error, "Không thể xóa phiên học"));
      throw error;
    }
  };

  const handleGoToDocuments = () => {
    fadeWithViewTransition(() => {
      setActiveTab("documents");
    });
  };

  const handleTabChange = (tab: TabKey) => {
    clearTabUnseen(tab);
    fadeWithViewTransition(() => {
      setRestoredDoc(null);
      setRestoredSummaryId(null);
      setRestoredDeckId(null);
      setRestoredQuizId(null);
      setActiveTab(tab);
    });
    if (tab === "documents") {
      closeSidePanelCitation();
    }
    if (tab !== "documents" && tab !== "summary") {
      setFocusMode(false);
    }
    if (tab === "analytics") {
      void refreshConversationAnalytics();
    }
  };

  const handleJumpToSourceRef = (ref: SourceReference) => {
    openSidePanelCitation({
      documentId: ref.documentId,
      fileName: ref.fileName,
      pageNo: ref.pageNumbers[0] ?? 1,
      bboxes: ref.bboxes,
      rawContent: ref.snippet,
    });
  };

  const handleOpenDocumentFromAnalytics = (
    documentId: string,
    fileName: string,
    pageNo = 1
  ) => {
    setFocusMode(false);
    navigateToDocumentCitation({
      documentId,
      fileName,
      pageNo: pageNo > 0 ? pageNo : 1,
    });
  };

  const [goalActionFeedback, setGoalActionFeedback] = useState<string | null>(null);

  const handleUpdateDailyGoal = async (minutes: number) => {
    setGoalActionFeedback(null);
    try {
      await updateProfile({ dailyGoalMinutes: minutes });
      await refreshConversationAnalytics();
    } catch (error) {
      setGoalActionFeedback(
        extractUserApiError(error, "Không thể cập nhật mục tiêu học hằng ngày")
      );
      throw error;
    }
  };

  const handleUpdateExamGoal = async (input: {
    examDate: string | null;
    targetScore?: number | null;
  }) => {
    setGoalActionFeedback(null);
    try {
      await updateSubject(subjectId, {
        examDate: input.examDate,
        targetScore: input.targetScore ?? null,
      });
      await refreshConversationAnalytics();
    } catch (error) {
      setGoalActionFeedback(
        extractApiErrorMessage(error, "Không thể cập nhật ngày thi cho môn học")
      );
      throw error;
    }
  };

  const handleTriggerTargetedQuiz = (opts: {
    chunkIds?: string[];
    sectionTitle?: string;
    bloomPreset?: "familiarize" | "balanced" | "exam_prep";
  }) => {
    clearTabUnseen("quiz");
    setFocusMode(false);
    setQuizTargetedRequest({
      nonce: Date.now(),
      chunkIds: opts.chunkIds,
      sectionTitle: opts.sectionTitle,
      bloomPreset: opts.bloomPreset,
    });
    fadeWithViewTransition(() => {
      setActiveTab("quiz");
    });
  };

  const handleExecuteStudyAction = (rec: StudyRecommendation) => {
    const p = rec.payload;
    if (
      rec.actionType === "review_due_cards" ||
      rec.actionType === "remediate_leech_cards"
    ) {
      clearTabUnseen("flashcard");
      setFocusMode(false);
      if (p.deckId) {
        setFlashcardOpenRequest({ deckId: p.deckId, nonce: Date.now() });
      }
      setActiveTab("flashcard");
      return;
    }

    if (
      rec.actionType === "targeted_quiz_weak_chunk" ||
      rec.actionType === "address_bloom_gap"
    ) {
      handleTriggerTargetedQuiz({
        chunkIds: p.chunkIds,
        sectionTitle: p.sectionTitle,
        bloomPreset: p.bloomPreset ?? "exam_prep",
      });
      return;
    }

    if (rec.actionType === "read_unstudied_section" && p.documentId) {
      setFocusMode(false);
      navigateToDocumentCitation({
        documentId: p.documentId,
        pageNo: p.pageNo ?? 1,
      });
    }
  };

  const isDocumentViewerActive =
    (activeTab === "documents" || activeTab === "summary") && isViewingDocument;

  return (
    <div
      className={`flex flex-1 min-h-0 h-full w-full flex-col ${
        isFocusMode ? "gap-0" : isDocumentViewerActive ? "gap-2 sm:gap-2.5" : "gap-3 sm:gap-3.5"
      }`}
    >
      {/* 1 & 2. Header Toolbar + Apple Segmented Tab Controller — không animate max-height gây reflow */}
      {!isFocusMode && (
        <>
          <div className="shrink-0 animate-in fade-in slide-in-from-top-1 duration-200 motion-reduce:animate-none">
            <ConversationHeader
              subjectName={subjectName}
              subjectHref={`/home/${subjectId}`}
              sessionTitle={sessionTitle}
              isLoading={isHeaderLoading}
              // Tạm thời để trống onShare: sẽ triển khai tính năng chia sẻ công khai khi sau này dự án có chức năng Cộng đồng
              onMoreOptions={handleOpenMoreOptions}
              isMoreMenuOpen={Boolean(contextMenuPos)}
            />
          </div>

          <div className="shrink-0 animate-in fade-in duration-200 motion-reduce:animate-none">
            <ConversationHeaderTabs
              activeTab={activeTab}
              onTabChange={handleTabChange}
              tabs={headerTabs}
            />
          </div>
        </>
      )}

      {/* 3. Vùng Nội dung Tab (Tab Content Outlet) — Kiến trúc cuộn một lớp ([D-05]) */}
      <div
        className={`flex flex-1 min-h-0 flex-col overflow-hidden transition-[border-radius,background-color] duration-200 ease-[var(--ease-apple)] motion-reduce:transition-none ${
          isFocusMode
            ? "rounded-none border-0 shadow-none bg-white dark:bg-[#0B0D13]"
            : "rounded-[20px] sm:rounded-[24px] border border-black/[0.06] dark:border-white/[0.08] shadow-xs bg-white dark:bg-[#12151C]"
        }`}
      >
        <div
          id={`conversation-tabpanel-${activeTab}`}
          role="tabpanel"
          aria-labelledby={`conversation-tab-${activeTab}`}
          className="relative flex flex-1 min-h-0 flex-col overflow-hidden"
        >
          {isHoldingTabRender ? (
            <div
              aria-busy="true"
              aria-label="Đang khôi phục nội dung phiên học…"
              className="flex flex-1 flex-col gap-4 p-4 sm:p-6 animate-pulse motion-reduce:animate-none"
            >
              <div className="h-9 w-48 rounded-xl bg-neutral-200/70 dark:bg-white/[0.06]" />
              <div className="h-44 rounded-2xl bg-neutral-200/60 dark:bg-white/[0.05]" />
              <div className="h-44 rounded-2xl bg-neutral-200/50 dark:bg-white/[0.04]" />
            </div>
          ) : (
            <FadeViewTransition key={activeTab}>
              {activeTab === "documents" ? (
                <div className="flex flex-1 min-h-0 flex-col overflow-hidden">
                  <DocumentsTab
                    documents={documents}
                    isLoading={isDocumentsLoading}
                    isUploading={isUploading}
                    uploadQueue={uploadQueue}
                    errorMessage={documentsError}
                    onClearError={clearDocumentsError}
                    onUpload={uploadFiles}
                    onRetryUploadItem={retryUploadItem}
                    onDismissUploadItem={dismissUploadItem}
                    onRetryDocument={retryDocumentProcessing}
                    onImportGoogleDoc={importGoogleDoc}
                    onRename={renameDocument}
                    onDelete={deleteDocument}
                    onDownload={downloadDocument}
                    onDocumentUpdated={updateDocumentInCache}
                    onNotify={showToast}
                    restoreDocument={restoredDoc}
                    onRestoreDocumentConsumed={handleRestoreDocumentConsumed}
                    onActiveDocumentChange={handleActiveDocumentChange}
                    onCreateTargetedQuiz={(opts) =>
                      handleTriggerTargetedQuiz({
                        chunkIds: opts.chunkIds,
                        sectionTitle: opts.sectionTitle,
                        bloomPreset: "exam_prep",
                      })
                    }
                    className="w-full flex-1 min-h-0"
                  />
                </div>
              ) : activeTab === "summary" ? (
                <SummaryTab
                  key={summaryOpenRequest ? `summary-${summaryOpenRequest.nonce}` : "summary-default"}
                  conversationId={conversationId}
                  documents={documents}
                  initialSummaryId={summaryOpenRequest?.summaryId ?? restoredSummaryId ?? undefined}
                  onActiveSummaryChange={handleActiveSummaryChange}
                  onUploadDocument={handleGoToDocuments}
                  onNotify={showToast}
                  className="w-full flex-1 min-h-0"
                />
              ) : activeTab === "flashcard" ? (
                <FlashcardsTab
                  conversationId={conversationId}
                  initialDeckId={flashcardOpenRequest?.deckId ?? restoredDeckId ?? undefined}
                  openNonce={flashcardOpenRequest?.nonce}
                  onActiveDeckChange={handleActiveDeckChange}
                  documents={documentOptions}
                  onUploadDocument={handleGoToDocuments}
                  hasDocuments={documents.length > 0}
                  className="w-full flex-1 min-h-0"
                />
              ) : activeTab === "quiz" ? (
                <QuizTab
                  conversationId={conversationId}
                  initialQuizId={quizOpenRequest?.quizId ?? restoredQuizId ?? undefined}
                  openNonce={quizOpenRequest?.nonce}
                  onActiveQuizChange={handleActiveQuizChange}
                  targetedRequest={quizTargetedRequest}
                  decks={deckOptions}
                  documents={documentOptions}
                  api={quizApi}
                  hasDocuments={documents.length > 0}
                  onUploadDocument={handleGoToDocuments}
                  onFlashcardsCreated={(info) => {
                    publishWorkspaceSync({
                      resource: "flashcard",
                      action: "updated",
                      conversationId,
                      entityId: info.deckId,
                      targetKind: "deck",
                      count: info.created,
                      occurredAt: new Date().toISOString(),
                    });
                  }}
                  className="w-full flex-1 min-h-0"
                />
              ) : (
                <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain p-4 pb-[max(6rem,calc(env(safe-area-inset-bottom)+5rem))] sm:p-6 sm:pb-24 space-y-4">
                  {goalActionFeedback && (
                    <div
                      role="alert"
                      className="mx-auto max-w-[1200px] rounded-2xl border border-rose-500/20 bg-rose-50/80 dark:bg-[#FF453A]/10 px-4 py-2.5 text-xs font-medium text-rose-700 dark:text-[#FF6961]"
                    >
                      {goalActionFeedback}
                    </div>
                  )}
                  <AnalyticsDashboardView
                    mode="conversation"
                    data={conversationAnalytics}
                    isLoading={isAnalyticsLoading}
                    isValidating={isAnalyticsValidating}
                    errorMessage={analyticsError}
                    windowDays={analyticsWindowDays}
                    onWindowDaysChange={setAnalyticsWindowDays}
                    onRetry={() => void refreshConversationAnalytics()}
                    onExecuteAction={handleExecuteStudyAction}
                    onJumpToSource={handleJumpToSourceRef}
                    onCreateTargetedQuiz={(opts) =>
                      handleTriggerTargetedQuiz({
                        chunkIds: opts.chunkIds,
                        sectionTitle: opts.sectionTitle,
                        bloomPreset: "exam_prep",
                      })
                    }
                    onOpenDeck={(deckId) => {
                      clearTabUnseen("flashcard");
                      setFocusMode(false);
                      setFlashcardOpenRequest({ deckId, nonce: Date.now() });
                      fadeWithViewTransition(() => setActiveTab("flashcard"));
                    }}
                    onOpenDocument={handleOpenDocumentFromAnalytics}
                    userName={user?.name}
                    onUpdateDailyGoal={handleUpdateDailyGoal}
                    onUpdateExamGoal={handleUpdateExamGoal}
                    onGoToFlashcards={() => {
                      clearTabUnseen("flashcard");
                      setFocusMode(false);
                      fadeWithViewTransition(() => setActiveTab("flashcard"));
                    }}
                    onGoToQuiz={() => {
                      clearTabUnseen("quiz");
                      setFocusMode(false);
                      fadeWithViewTransition(() => setActiveTab("quiz"));
                    }}
                    onGoToDocuments={() => {
                      setFocusMode(false);
                      fadeWithViewTransition(() => setActiveTab("documents"));
                    }}
                  />
                </div>
              )}
            </FadeViewTransition>
          )}
        </div>
      </div>

      {/* Menu tùy chọn & Modal chỉnh sửa/xóa phiên học ngay từ Header */}
      <ConversationContextMenu
        isOpen={Boolean(contextMenuPos)}
        position={contextMenuPos ?? { x: 0, y: 0 }}
        onClose={() => setContextMenuPos(null)}
        onEdit={() => setIsRenameModalOpen(true)}
        onDelete={() => setIsDeleteModalOpen(true)}
      />

      <ConversationUpsertModal
        isOpen={isRenameModalOpen}
        mode="edit"
        initialTitle={currentConversation?.title ?? ""}
        onClose={() => setIsRenameModalOpen(false)}
        onSubmit={handleRenameConversation}
      />

      <DeleteConversationModal
        isOpen={isDeleteModalOpen}
        conversationTitle={currentConversation?.title}
        onClose={() => setIsDeleteModalOpen(false)}
        onConfirm={handleDeleteConversation}
      />

      <ToastViewport
        toast={toast}
        onDismiss={dismiss}
        onPause={pause}
        onResume={resume}
      />
    </div>
  );
}
