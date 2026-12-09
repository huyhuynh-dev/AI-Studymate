"use client";

import React, {
  ViewTransition,
  startTransition,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  ArrowUpRight,
  BarChart3,
  MessageSquare,
  MoreVertical,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
} from "lucide-react";
import ConversationUpsertModal from "./ConversationUpsertModal";
import DeleteConversationModal from "./DeleteConversationModal";
import ConversationContextMenu, { ContextMenuPosition } from "./ConversationContextMenu";
import AnalyticsDashboardView from "@/components/analytics/AnalyticsDashboardView";
import EmptyState from "@/components/ui/EmptyState";
import { IconButton } from "@/components/ui/IconButton";
import { SubjectIconBadge } from "@/components/ui/SubjectIconBadge";
import { useConversations } from "@/hooks/useConversations";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useSubjects } from "@/hooks/useSubjects";
import { useSubjectAnalytics } from "@/hooks/useLearningAnalytics";
import { extractApiErrorMessage } from "@/services/subjects.api";
import { extractUserApiError } from "@/services/users.api";
import type { SourceReference, StudyRecommendation } from "@/types";
import { useRouter } from "next/navigation";

export interface ConversationItem {
  id: string;
  title: string;
  isActive?: boolean;
  updatedAt?: string;
}

// Giữ lại alias ConversationSession để đảm bảo tính tương thích
export type ConversationSession = ConversationItem;

export interface ConversationsListViewProps {
  title?: string;
  totalConversationsCount?: number;
  totalSessionsCount?: number;
  subjectId?: string;
  onSelectConversation?: (conversation: ConversationItem) => void;
  onNavigate?: (conversation: ConversationItem) => void;
  onCreateConversation?: () => void;
  onCreateSession?: () => void;
  onSearchChange?: (query: string) => void;
  className?: string;
}

const DATE_FORMATTER = new Intl.DateTimeFormat("vi-VN", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

const NUMBER_FORMATTER = new Intl.NumberFormat("vi-VN");

function formatConversationDate(isoDate?: string): string {
  if (!isoDate) return "Phiên hội thoại AI & tài liệu";
  const time = Date.parse(isoDate);
  if (Number.isNaN(time)) return "Phiên hội thoại AI & tài liệu";
  return `Cập nhật ${DATE_FORMATTER.format(time)}`;
}

function ConversationsSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-label="Đang tải danh sách phiên học…"
      className="space-y-3 animate-pulse motion-reduce:animate-none"
    >
      {[1, 2, 3].map((idx) => (
        <div
          key={idx}
          className="flex items-center justify-between p-4 rounded-2xl bg-white dark:bg-[#12151C] border border-[#E5EEFF] dark:border-white/[0.08]"
        >
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-[#EFF4FF] dark:bg-white/[0.06]" />
            <div className="space-y-2">
              <div className="h-4 w-48 rounded bg-[#E5EEFF] dark:bg-white/[0.08]" />
              <div className="h-3 w-32 rounded bg-[#EFF4FF] dark:bg-white/[0.04]" />
            </div>
          </div>
          <div className="h-8 w-8 rounded-full bg-[#EFF4FF] dark:bg-white/[0.06]" />
        </div>
      ))}
    </div>
  );
}

interface ConversationRowProps {
  conversation: ConversationItem;
  subjectId?: string;
  subjectColor: string;
  isFocused: boolean;
  onSelect: (conversation: ConversationItem) => void;
  onOpenMenu: (
    e: React.MouseEvent<HTMLElement>,
    conversation: ConversationItem
  ) => void;
}

function ConversationRow({
  conversation,
  subjectId,
  subjectColor,
  isFocused,
  onSelect,
  onOpenMenu,
}: ConversationRowProps) {
  const href = subjectId ? `/home/${subjectId}/${conversation.id}` : "/home";
  const subtitle = formatConversationDate(conversation.updatedAt);

  return (
    <div
      className="group relative [content-visibility:auto] [contain-intrinsic-size:auto_76px]"
      data-conversation-item="true"
      data-session-item="true"
    >
      <Link
        href={href}
        onClick={(e) => {
          if (!subjectId) e.preventDefault();
          onSelect(conversation);
        }}
        onContextMenu={(e) => onOpenMenu(e, conversation)}
        className={`relative flex items-center justify-between p-4 sm:p-4.5 pr-24 rounded-2xl border shadow-xs [@media(hover:hover)_and_(pointer:fine)]:hover:-translate-y-0.5 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4F46E5] transition-[background-color,border-color,box-shadow,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none select-none [-webkit-touch-callout:none] ${
          isFocused
            ? "bg-[#EEF2FF] dark:bg-white/[0.08] border-[#4F46E5] ring-2 ring-[#4F46E5]/20 shadow-sm"
            : "bg-white dark:bg-[#12151C] border-[#E5EEFF] dark:border-white/[0.08] hover:border-[#C7C4D8] dark:hover:border-white/[0.18] hover:shadow-[0_8px_20px_-4px_rgba(79,70,229,0.08)]"
        }`}
      >
        <div className="flex items-center gap-3.5 min-w-0 pr-2">
          <span
            aria-hidden="true"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-transform duration-150 [@media(hover:hover)_and_(pointer:fine)]:group-hover:scale-105 motion-reduce:transform-none"
            style={{
              backgroundColor: `${subjectColor}14`,
              border: `1px solid ${subjectColor}25`,
              color: subjectColor,
            }}
          >
            <MessageSquare className="h-5 w-5 stroke-[1.8]" />
          </span>

          <div className="min-w-0">
            <h2
              title={conversation.title}
              className={`text-[15px] font-bold font-heading line-clamp-2 [overflow-wrap:anywhere] tracking-tight transition-colors duration-150 ${
                isFocused
                  ? "text-[#4F46E5] dark:text-[#818CF8]"
                  : "text-[#0B1C30] dark:text-[#EFF0F6] group-hover:text-[#4F46E5] dark:group-hover:text-[#818CF8]"
              }`}
            >
              {conversation.title}
            </h2>
            <p className="text-xs text-[#5E5C6E] dark:text-[#9DA3AF] mt-0.5 truncate tabular-nums">
              {subtitle}
            </p>
          </div>
        </div>

        {/* Circular Navigation Affordance (decorative inside Link) */}
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 flex h-8 w-8 items-center justify-center rounded-full border shadow-2xs transition-[background-color,border-color,color,transform] duration-150 motion-reduce:transition-none [@media(hover:hover)_and_(pointer:fine)]:group-hover:scale-105 ${
            isFocused
              ? "bg-[#4F46E5] border-[#4F46E5] text-white"
              : "bg-[#F8F9FF] dark:bg-white/[0.06] border-[#E5EEFF] dark:border-white/[0.1] text-[#5E5C6E] dark:text-[#9DA3AF] group-hover:bg-[#4F46E5] group-hover:border-[#4F46E5] group-hover:text-white"
          }`}
        >
          <ArrowUpRight className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 motion-reduce:transform-none" />
        </span>
      </Link>

      {/* Sibling Context Menu Trigger (not nested inside Link) */}
      <div className="absolute right-14 top-1/2 -translate-y-1/2 z-10">
        <IconButton
          data-menu-trigger="true"
          label={`Tùy chọn cho ${conversation.title}`}
          aria-haspopup="menu"
          onClick={(e) => onOpenMenu(e, conversation)}
          className="rounded-lg"
        >
          <MoreVertical aria-hidden="true" className="h-4 w-4" />
        </IconButton>
      </div>
    </div>
  );
}

export default function ConversationsListView({
  title: externalTitle,
  totalConversationsCount,
  totalSessionsCount,
  subjectId,
  onSelectConversation,
  onNavigate,
  onCreateConversation,
  onCreateSession,
  onSearchChange,
  className = "",
}: ConversationsListViewProps) {
  const router = useRouter();

  const { user, updateProfile } = useCurrentUser();
  const { subjects, updateSubject } = useSubjects();
  const currentSubject = subjects.find((s) => s.id === subjectId);
  const displayTitle = externalTitle || currentSubject?.name || "Không gian học tập";
  const subjectColor = currentSubject?.color || "#4F46E5";

  const {
    conversations: apiConversations,
    isLoading,
    error: conversationsError,
    createSession,
    updateSession,
    deleteSession,
    refresh: refreshConversations,
  } = useConversations(subjectId);

  const conversations = useMemo<ConversationItem[]>(() => {
    return apiConversations.map((c) => ({
      id: c.id,
      title: c.title,
      updatedAt: c.updated_at || c.created_at,
    }));
  }, [apiConversations]);

  const [viewMode, setViewMode] = useState<"sessions" | "analytics">("sessions");
  const [analyticsWindowDays, setAnalyticsWindowDays] = useState<number>(30);
  const [searchQuery, setSearchQuery] = useState("");
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const [focusedConversationId, setFocusedConversationId] = useState<string | null>(null);
  const sessionsTabRef = useRef<HTMLButtonElement>(null);
  const analyticsTabRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const syncFromUrl = () => {
      const params = new URLSearchParams(window.location.search);
      const urlTab = params.get("tab") === "analytics" ? "analytics" : "sessions";
      const urlQuery = params.get("q") ?? "";
      setViewMode(urlTab);
      setSearchQuery(urlQuery);
    };
    syncFromUrl();
    window.addEventListener("popstate", syncFromUrl);
    return () => window.removeEventListener("popstate", syncFromUrl);
  }, []);

  const syncUrlParams = (nextMode: "sessions" | "analytics", nextQuery: string) => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (nextMode === "analytics") {
      url.searchParams.set("tab", "analytics");
    } else {
      url.searchParams.delete("tab");
    }
    const trimmed = nextQuery.trim();
    if (trimmed) {
      url.searchParams.set("q", nextQuery);
    } else {
      url.searchParams.delete("q");
    }
    const nextHref = `${url.pathname}${url.search}${url.hash}`;
    const currentHref = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (nextHref !== currentHref) {
      window.history.replaceState(window.history.state, "", nextHref);
    }
  };

  const {
    analytics: subjectAnalytics,
    isLoading: isSubjectAnalyticsLoading,
    isValidating: isSubjectAnalyticsValidating,
    errorMessage: subjectAnalyticsError,
    refresh: refreshSubjectAnalytics,
  } = useSubjectAnalytics(
    subjectId,
    viewMode === "analytics",
    analyticsWindowDays
  );

  const handleSwitchMode = (nextMode: "sessions" | "analytics") => {
    if (nextMode === viewMode) return;
    syncUrlParams(nextMode, searchQuery);
    startTransition(() => {
      setViewMode(nextMode);
    });
  };

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      const nextMode = viewMode === "sessions" ? "analytics" : "sessions";
      handleSwitchMode(nextMode);
      const nextRef = nextMode === "sessions" ? sessionsTabRef : analyticsTabRef;
      nextRef.current?.focus();
    } else if (e.key === "Home") {
      e.preventDefault();
      handleSwitchMode("sessions");
      sessionsTabRef.current?.focus();
    } else if (e.key === "End") {
      e.preventDefault();
      handleSwitchMode("analytics");
      analyticsTabRef.current?.focus();
    }
  };

  const handleSubjectAction = (rec: StudyRecommendation) => {
    if (!subjectId) return;
    const convId = rec.payload.conversationId || conversations[0]?.id;
    if (!convId) return;

    if (
      rec.actionType === "review_due_cards" ||
      rec.actionType === "remediate_leech_cards"
    ) {
      const deckParam = rec.payload.deckId
        ? `&deckId=${encodeURIComponent(rec.payload.deckId)}`
        : "";
      router.push(`/home/${subjectId}/${convId}?tab=flashcard${deckParam}`);
      return;
    }

    if (
      rec.actionType === "targeted_quiz_weak_chunk" ||
      rec.actionType === "address_bloom_gap"
    ) {
      router.push(`/home/${subjectId}/${convId}?tab=quiz`);
      return;
    }

    router.push(`/home/${subjectId}/${convId}?tab=documents`);
  };

  const handleJumpFromSubject = (
    ref: SourceReference,
    targetConversationId?: string
  ) => {
    const convId = targetConversationId || conversations[0]?.id;
    if (subjectId && convId) {
      const docParam = ref.documentId
        ? `&docId=${encodeURIComponent(ref.documentId)}`
        : "";
      const pageParam = ref.pageNumbers?.[0]
        ? `&page=${ref.pageNumbers[0]}`
        : "";
      router.push(`/home/${subjectId}/${convId}?tab=documents${docParam}${pageParam}`);
    }
  };

  const [subjectGoalError, setSubjectGoalError] = useState<string | null>(null);

  const handleUpdateSubjectDailyGoal = async (minutes: number) => {
    setSubjectGoalError(null);
    try {
      await updateProfile({ dailyGoalMinutes: minutes });
      await refreshSubjectAnalytics();
    } catch (error) {
      setSubjectGoalError(
        extractUserApiError(error, "Không thể cập nhật mục tiêu học hằng ngày")
      );
      throw error;
    }
  };

  const handleUpdateSubjectExamGoal = async (input: {
    examDate: string | null;
    targetScore?: number | null;
  }) => {
    if (!subjectId) return;
    setSubjectGoalError(null);
    try {
      await updateSubject(subjectId, {
        examDate: input.examDate,
        targetScore: input.targetScore ?? null,
      });
      await refreshSubjectAnalytics();
    } catch (error) {
      setSubjectGoalError(
        extractApiErrorMessage(error, "Không thể cập nhật ngày thi cho môn học")
      );
      throw error;
    }
  };

  const [contextMenu, setContextMenu] = useState<{
    isOpen: boolean;
    position: ContextMenuPosition;
    conversation: ConversationItem | null;
  }>({
    isOpen: false,
    position: { x: 0, y: 0 },
    conversation: null,
  });

  const [upsertModal, setUpsertModal] = useState<{
    isOpen: boolean;
    mode: "create" | "edit";
    conversation: ConversationItem | null;
  }>({
    isOpen: false,
    mode: "create",
    conversation: null,
  });

  const [deleteModal, setDeleteModal] = useState<{
    isOpen: boolean;
    conversation: ConversationItem | null;
  }>({
    isOpen: false,
    conversation: null,
  });

  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setSearchQuery(value);
    syncUrlParams(viewMode, value);
    onSearchChange?.(value);
  };

  const filteredConversations = useMemo(() => {
    if (!deferredSearchQuery.trim()) return conversations;
    const lowerQuery = deferredSearchQuery.toLowerCase();
    return conversations.filter((item) =>
      item.title.toLowerCase().includes(lowerQuery)
    );
  }, [conversations, deferredSearchQuery]);

  useEffect(() => {
    if (focusedConversationId === null) return;

    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target?.closest('[data-conversation-item="true"]') ||
        target?.closest('[data-session-item="true"]') ||
        target?.closest('[data-context-menu="true"]') ||
        target?.closest('[role="dialog"]') ||
        target?.closest('[role="alertdialog"]')
      ) {
        return;
      }
      setFocusedConversationId(null);
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [focusedConversationId]);

  const handleConversationSelect = (conversation: ConversationItem) => {
    setFocusedConversationId(conversation.id);
    onSelectConversation?.(conversation);
    onNavigate?.(conversation);
  };

  const handleContextMenu = (
    e: React.MouseEvent<HTMLElement>,
    conversation: ConversationItem
  ) => {
    e.preventDefault();
    e.stopPropagation();
    setFocusedConversationId(conversation.id);

    // Nếu kích hoạt từ bàn phím (clientX/Y = 0), neo menu theo vị trí nút trigger
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX !== 0 || e.clientY !== 0 ? e.clientX : rect.right - 176;
    const y = e.clientX !== 0 || e.clientY !== 0 ? e.clientY : rect.bottom + 4;

    setContextMenu({
      isOpen: true,
      position: { x, y },
      conversation,
    });
  };

  const handleOpenCreateModal = () => {
    if (onCreateConversation) {
      onCreateConversation();
    } else {
      onCreateSession?.();
    }
    setUpsertModal({
      isOpen: true,
      mode: "create",
      conversation: null,
    });
  };

  const handleOpenEditModal = () => {
    if (!contextMenu.conversation) return;
    setUpsertModal({
      isOpen: true,
      mode: "edit",
      conversation: contextMenu.conversation,
    });
  };

  const handleOpenDeleteModal = () => {
    if (!contextMenu.conversation) return;
    setDeleteModal({
      isOpen: true,
      conversation: contextMenu.conversation,
    });
  };

  const displayCount =
    totalConversationsCount ?? totalSessionsCount ?? conversations.length;

  return (
    <div className={`w-full flex flex-col ${className}`.trim()}>
      {/* Breadcrumb Back Navigation */}
      <div className="mb-4">
        <Link
          href="/home"
          className="inline-flex min-h-9 sm:min-h-0 items-center gap-1.5 text-xs font-semibold text-[#5E5C6E] hover:text-[#4F46E5] dark:text-[#9DA3AF] dark:hover:text-[#818CF8] rounded-md px-1 py-1.5 sm:py-0.5 -ml-1 focus-visible:outline-2 focus-visible:outline-[#4F46E5] transition-colors duration-150 cursor-pointer group"
        >
          <ArrowLeft aria-hidden="true" className="w-3.5 h-3.5 transition-transform duration-150 group-hover:-translate-x-0.5 motion-reduce:transform-none" />
          <span>Tất cả không gian học tập</span>
        </Link>
      </div>

      {/* Section Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-6 mb-5 border-b border-[#E5EEFF] dark:border-white/[0.08]">
        <div className="flex items-center gap-3.5 min-w-0">
          <SubjectIconBadge
            color={subjectColor}
            size="lg"
            className="h-12 w-12 rounded-2xl transition-transform duration-200 [@media(hover:hover)_and_(pointer:fine)]:hover:scale-105 motion-reduce:transform-none"
          />
          <div className="text-left min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl sm:text-3xl font-bold font-heading text-[#0B1C30] dark:text-[#EFF0F6] tracking-tight leading-tight text-balance [overflow-wrap:anywhere]">
                {displayTitle}
              </h1>
              <span className="tabular-nums text-xs font-semibold text-[#4F46E5] dark:text-[#818CF8] bg-[#EEF2FF] dark:bg-[#4F46E5]/20 border border-[#C7D2FE] dark:border-[#4F46E5]/30 px-2.5 py-0.5 rounded-full shadow-2xs">
                {NUMBER_FORMATTER.format(displayCount)} phiên học
              </span>
            </div>
            <p className="text-xs sm:text-sm text-[#464555] dark:text-[#9DA3AF] font-normal mt-0.5">
              Quản lý các phiên hội thoại, ghi chú và tài liệu học tập
            </p>
          </div>
        </div>

        {/* Right: Search (chỉ hiện ở tab Phiên học) & Primary CTA */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 w-full lg:w-auto shrink-0">
          {viewMode === "sessions" ? (
            <div className="relative flex-1 sm:w-64">
              <Search
                aria-hidden="true"
                className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#5E5C6E] dark:text-[#9DA3AF] pointer-events-none"
              />
              <input
                type="search"
                name="conversationSearch"
                autoComplete="off"
                aria-label="Tìm kiếm phiên học"
                value={searchQuery}
                onChange={handleSearchChange}
                placeholder="Tìm kiếm phiên học…"
                className="w-full pl-9 pr-3.5 py-2 text-sm text-[#0B1C30] dark:text-[#EFF0F6] placeholder-[#5E5C6E] dark:placeholder-[#9DA3AF] bg-white dark:bg-[#12151C] border border-[#E5EEFF] dark:border-white/[0.1] rounded-xl outline-none focus:border-[#4F46E5] focus:ring-3 focus:ring-[#4F46E5]/15 transition-[border-color,box-shadow] duration-150 shadow-2xs"
              />
            </div>
          ) : null}

          <button
            type="button"
            onClick={handleOpenCreateModal}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 sm:py-2 bg-[#4F46E5] hover:bg-[#3525CD] active:scale-[0.97] text-white rounded-xl shadow-md shadow-[#4F46E5]/20 hover:shadow-[#4F46E5]/30 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4F46E5] transition-[background-color,box-shadow,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none shrink-0 cursor-pointer self-start sm:self-auto select-none"
          >
            <Plus aria-hidden="true" className="w-4 h-4 stroke-[2.5]" />
            <span className="whitespace-nowrap">Tạo phiên học</span>
          </button>
        </div>
      </div>

      {/* Segmented Switch: Phiên học vs Phân tích môn học */}
      {subjectId ? (
        <div className="mb-5 flex items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="Chế độ xem môn học"
            className="inline-flex rounded-xl border border-[#E5EEFF] dark:border-white/[0.08] bg-[#EFF4FF] dark:bg-white/[0.06] p-1 select-none"
          >
            <button
              ref={sessionsTabRef}
              id="subject-tab-sessions"
              type="button"
              role="tab"
              aria-selected={viewMode === "sessions"}
              aria-controls="subject-tabpanel"
              tabIndex={viewMode === "sessions" ? 0 : -1}
              onClick={() => handleSwitchMode("sessions")}
              onKeyDown={handleTabKeyDown}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs sm:text-[13px] font-heading font-semibold active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-[#4F46E5] transition-[background-color,color,transform] duration-150 motion-reduce:transition-none cursor-pointer tabular-nums ${
                viewMode === "sessions"
                  ? "bg-white dark:bg-[#1E2330] text-[#4F46E5] dark:text-[#818CF8] shadow-2xs"
                  : "text-[#5E5C6E] dark:text-[#9DA3AF] hover:text-[#0B1C30] dark:hover:text-white"
              }`}
            >
              <MessageSquare aria-hidden="true" className="h-3.5 w-3.5" />
              <span>Phiên học ({displayCount})</span>
            </button>
            <button
              ref={analyticsTabRef}
              id="subject-tab-analytics"
              type="button"
              role="tab"
              aria-selected={viewMode === "analytics"}
              aria-controls="subject-tabpanel"
              tabIndex={viewMode === "analytics" ? 0 : -1}
              onClick={() => handleSwitchMode("analytics")}
              onKeyDown={handleTabKeyDown}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs sm:text-[13px] font-heading font-semibold active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-[#4F46E5] transition-[background-color,color,transform] duration-150 motion-reduce:transition-none cursor-pointer ${
                viewMode === "analytics"
                  ? "bg-white dark:bg-[#1E2330] text-[#4F46E5] dark:text-[#818CF8] shadow-2xs"
                  : "text-[#5E5C6E] dark:text-[#9DA3AF] hover:text-[#0B1C30] dark:hover:text-white"
              }`}
            >
              <BarChart3 aria-hidden="true" className="h-3.5 w-3.5" />
              <span>Phân tích môn học</span>
            </button>
          </div>
        </div>
      ) : null}

      <ViewTransition key={viewMode} enter="vt-fade-in" exit="vt-fade-out" default="none">
        <div
          id="subject-tabpanel"
          role={subjectId ? "tabpanel" : undefined}
          aria-labelledby={
            subjectId
              ? viewMode === "sessions"
                ? "subject-tab-sessions"
                : "subject-tab-analytics"
              : undefined
          }
        >
          {viewMode === "analytics" ? (
            <div className="space-y-4">
              {subjectGoalError ? (
                <div
                  role="alert"
                  className="mx-auto max-w-[1200px] rounded-2xl border border-rose-500/20 bg-rose-50/80 dark:bg-[#FF453A]/10 px-4 py-2.5 text-xs font-medium text-rose-700 dark:text-[#FF6961]"
                >
                  {subjectGoalError}
                </div>
              ) : null}
              <AnalyticsDashboardView
                mode="subject"
                hideHeaderTitle
                data={subjectAnalytics}
                isLoading={isSubjectAnalyticsLoading}
                isValidating={isSubjectAnalyticsValidating}
                errorMessage={subjectAnalyticsError}
                windowDays={analyticsWindowDays}
                onWindowDaysChange={setAnalyticsWindowDays}
                onRetry={() => void refreshSubjectAnalytics()}
                onExecuteAction={handleSubjectAction}
                onJumpToSource={handleJumpFromSubject}
                onCreateTargetedQuiz={({ conversationId: cid }) => {
                  if (subjectId && cid) {
                    router.push(`/home/${subjectId}/${cid}?tab=quiz`);
                  }
                }}
                onOpenDeck={(deckId, cid) => {
                  if (subjectId && cid) {
                    router.push(
                      `/home/${subjectId}/${cid}?tab=flashcard&deckId=${encodeURIComponent(deckId)}`
                    );
                  }
                }}
                onOpenDocument={(docId, _fileName, pageNo = 1, convId) => {
                  const cid = convId || conversations[0]?.id;
                  if (subjectId && cid) {
                    router.push(
                      `/home/${subjectId}/${cid}?tab=documents&docId=${encodeURIComponent(docId)}&page=${pageNo}`
                    );
                  }
                }}
                onOpenConversation={(cid) => {
                  if (subjectId && cid) {
                    router.push(`/home/${subjectId}/${cid}`);
                  }
                }}
                userName={user?.name}
                onUpdateDailyGoal={handleUpdateSubjectDailyGoal}
                onUpdateExamGoal={handleUpdateSubjectExamGoal}
                onGoToFlashcards={() => {
                  const firstCid = conversations[0]?.id;
                  if (subjectId && firstCid) {
                    router.push(`/home/${subjectId}/${firstCid}?tab=flashcard`);
                  } else {
                    handleOpenCreateModal();
                  }
                }}
                onGoToQuiz={() => {
                  const firstCid = conversations[0]?.id;
                  if (subjectId && firstCid) {
                    router.push(`/home/${subjectId}/${firstCid}?tab=quiz`);
                  } else {
                    handleOpenCreateModal();
                  }
                }}
                onGoToDocuments={() => {
                  const firstCid = conversations[0]?.id;
                  if (subjectId && firstCid) {
                    router.push(`/home/${subjectId}/${firstCid}?tab=documents`);
                  }
                }}
              />
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {isLoading && conversations.length === 0 ? (
                <ConversationsSkeleton />
              ) : conversationsError && conversations.length === 0 ? (
                <EmptyState
                  tone="error"
                  surface="card"
                  icon={<AlertCircle className="h-6 w-6" />}
                  title="Không thể tải danh sách phiên học"
                  description={extractApiErrorMessage(
                    conversationsError,
                    "Đã xảy ra lỗi khi kết nối tới máy chủ. Vui lòng thử lại."
                  )}
                  action={
                    <button
                      type="button"
                      onClick={() => void refreshConversations()}
                      className="inline-flex items-center gap-2 rounded-xl bg-[#4F46E5] hover:bg-[#3525CD] px-4 py-2 text-xs font-semibold text-white shadow-xs active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4F46E5] transition-[background-color,transform] duration-150 cursor-pointer"
                    >
                      <RefreshCw aria-hidden="true" className="h-3.5 w-3.5" />
                      <span>Thử lại</span>
                    </button>
                  }
                />
              ) : !subjectId ? (
                <EmptyState
                  surface="card"
                  title="Chưa chọn không gian học tập"
                  description="Vui lòng chọn một Không gian học tập để xem danh sách phiên học."
                />
              ) : filteredConversations.length > 0 ? (
                filteredConversations.map((conversation) => (
                  <ConversationRow
                    key={conversation.id}
                    conversation={conversation}
                    subjectId={subjectId}
                    subjectColor={subjectColor}
                    isFocused={focusedConversationId === conversation.id}
                    onSelect={handleConversationSelect}
                    onOpenMenu={handleContextMenu}
                  />
                ))
              ) : (
                <EmptyState
                  surface="card"
                  icon={
                    searchQuery ? (
                      <Search className="h-5 w-5" />
                    ) : (
                      <Sparkles className="h-6 w-6 stroke-[1.8]" />
                    )
                  }
                  title={
                    searchQuery
                      ? "Không tìm thấy phiên học nào"
                      : "Chưa có phiên học nào"
                  }
                  description={
                    searchQuery
                      ? "Thử tìm kiếm với từ khóa khác hoặc xóa bộ lọc để xem toàn bộ danh sách."
                      : "Bắt đầu bằng cách tạo một phiên học mới để cùng AI ôn tập và giải bài tập."
                  }
                  action={
                    searchQuery ? (
                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery("");
                          syncUrlParams(viewMode, "");
                          onSearchChange?.("");
                        }}
                        className="rounded-xl border border-[#E5EEFF] dark:border-white/[0.1] bg-[#F8F9FF] dark:bg-white/[0.06] hover:bg-[#E5EEFF] dark:hover:bg-white/[0.1] px-4 py-2 text-xs font-semibold text-[#464555] dark:text-[#EFF0F6] active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-[#4F46E5] transition-[background-color,transform] duration-150 cursor-pointer"
                      >
                        Xóa bộ lọc
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={handleOpenCreateModal}
                        className="inline-flex items-center gap-2 rounded-xl bg-[#4F46E5] hover:bg-[#3525CD] px-4 py-2 text-xs font-semibold text-white shadow-xs active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4F46E5] transition-[background-color,transform] duration-150 cursor-pointer"
                      >
                        <Plus aria-hidden="true" className="h-3.5 w-3.5 stroke-[2.5]" />
                        <span>Tạo phiên học đầu tiên</span>
                      </button>
                    )
                  }
                />
              )}
            </div>
          )}
        </div>
      </ViewTransition>

      {/* Context Menu */}
      <ConversationContextMenu
        isOpen={contextMenu.isOpen}
        position={contextMenu.position}
        onClose={() => setContextMenu((prev) => ({ ...prev, isOpen: false }))}
        onEdit={handleOpenEditModal}
        onDelete={handleOpenDeleteModal}
      />

      {/* Modal Tạo mới / Chỉnh sửa Phiên học */}
      <ConversationUpsertModal
        isOpen={upsertModal.isOpen}
        mode={upsertModal.mode}
        initialTitle={upsertModal.conversation?.title || ""}
        onClose={() => setUpsertModal((prev) => ({ ...prev, isOpen: false }))}
        onSubmit={async (title) => {
          if (upsertModal.mode === "create") {
            await createSession(title);
          } else if (upsertModal.mode === "edit" && upsertModal.conversation) {
            await updateSession(upsertModal.conversation.id, title);
          }
          setUpsertModal((prev) => ({ ...prev, isOpen: false }));
        }}
      />

      {/* Modal Xác nhận Xóa Phiên học */}
      <DeleteConversationModal
        isOpen={deleteModal.isOpen}
        conversationTitle={deleteModal.conversation?.title}
        onClose={() => setDeleteModal((prev) => ({ ...prev, isOpen: false }))}
        onConfirm={async () => {
          if (deleteModal.conversation) {
            await deleteSession(deleteModal.conversation.id);
            setDeleteModal((prev) => ({ ...prev, isOpen: false }));
          }
        }}
      />
    </div>
  );
}
