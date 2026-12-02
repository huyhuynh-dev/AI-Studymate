"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import Image from "next/image";
import Link from "next/link";
import { Menu } from "lucide-react";
import { LeftSidebar, RightSidebar, FocusModeProvider, useFocusMode } from "@/components/layout";
import { AskAiProvider } from "@/contexts/AskAiContext";
import { CitationNavigationProvider, useCitationNavigation } from "@/contexts/CitationNavigationContext";
import { useThemePreference } from "@/contexts/ThemePreferenceProvider";
import { WordAgentProvider } from "@/contexts/WordAgentContext";
import {
    WorkspaceContextProvider,
    useWorkspaceContextStore,
} from "@/contexts/WorkspaceContextProvider";
import {
    WorkspaceRestoreProvider,
    useWorkspaceRestore,
} from "@/contexts/WorkspaceRestoreContext";
import type { WorkspacePageType } from "@/contexts/workspace-context.types";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { isValidUuid } from "@/lib/workspace-state-rules";
import { workspaceStateCoordinator } from "@/lib/workspace-state.singleton";
import { usePathname, useRouter } from "next/navigation";
import { StudyMateAiIcon } from "@/components/ui/StudyMateAiIcon";

function MainLayoutContent({ children }: { children: React.ReactNode }) {
    const [isLeftCollapsed, setIsLeftCollapsed] = useState(false);
    const [isMobileNavOpen, setIsMobileNavOpen] = useState(false);
    const mobileDrawerRef = useRef<HTMLDivElement>(null);
    const router = useRouter();
    const { user: currentUser } = useCurrentUser();
    const { setTheme } = useThemePreference();
    const lastSyncedServerThemeRef = useRef<string | undefined>(undefined);

    useEffect(() => {
        const prefTheme = currentUser?.preferences?.theme;
        if (!prefTheme) return;
        if (lastSyncedServerThemeRef.current === prefTheme) return;
        lastSyncedServerThemeRef.current = prefTheme;
        setTheme(prefTheme, { persistLocal: true });
    }, [currentUser?.preferences?.theme, setTheme]);

    const {
        isFocusMode,
        isViewingDocument,
        setFocusMode,
        setIsViewingDocument,
        isRightSidebarCollapsed,
        setIsRightSidebarCollapsed,
    } = useFocusMode();
    const { sidePanelTarget, closeSidePanelCitation } = useCitationNavigation();
    const workspaceStore = useWorkspaceContextStore();
    const {
        status: restoreStatus,
        isRedirectingFromHome,
        shouldHoldHomeRender,
        restoredLayout,
    } = useWorkspaceRestore();
    const appliedRestoredLayoutRef = useRef(false);
    const pathname = usePathname();

    // Trích xuất subjectId từ URL: /home/{subjectId}/...
    const currentSubjectId = useMemo(() => {
        if (!pathname) return null;
        const parts = pathname.split("/");
        // parts: ['', 'home', '{subjectId}', ...]
        if (parts[1] === "home" && parts[2]) return parts[2];
        return null;
    }, [pathname]);

    const currentConversationId = useMemo(() => {
        if (!pathname) return null;
        const segments = pathname.split("/").filter(Boolean);
        return segments[0] === "home" && segments.length >= 3 ? segments[2] : null;
    }, [pathname]);

    const currentPageType: WorkspacePageType = useMemo(() => {
        if (!pathname) return "home";
        const segments = pathname.split("/").filter(Boolean);
        if (segments[0] === "profile") return "profile";
        if (segments[0] === "home" && segments.length >= 3) return "conversation";
        if (segments[0] === "home" && segments.length === 2) return "subject";
        return "home";
    }, [pathname]);

    // RightSidebar chỉ xuất hiện ở cấp độ Conversation (/home/{subjectId}/{conversationId})
    const showRightSidebar = useMemo(() => {
        if (!pathname) return false;
        const segments = pathname.split("/").filter(Boolean);
        return segments[0] === "home" && segments.length >= 3;
    }, [pathname]);

    // Thoát Focus Mode & đóng trình xem nguồn bên phải khi chuyển route
    useEffect(() => {
        setFocusMode(false);
        setIsViewingDocument(false);
        closeSidePanelCitation();
    }, [pathname, setFocusMode, setIsViewingDocument, closeSidePanelCitation]);

    // Đồng bộ Location & Side-panel vào Context Engine Store
    useEffect(() => {
        workspaceStore?.setLocation({
            pathname: pathname ?? undefined,
            pageType: currentPageType,
            subjectId: currentSubjectId,
            conversationId: currentConversationId,
            isFocusMode,
        });
    }, [
        workspaceStore,
        pathname,
        currentPageType,
        currentSubjectId,
        currentConversationId,
        isFocusMode,
    ]);

    useEffect(() => {
        if (!workspaceStore) return;
        if (sidePanelTarget?.documentId) {
            workspaceStore.setSidePanel({
                documentId: sidePanelTarget.documentId,
                fileName: sidePanelTarget.fileName,
                pageNo: sidePanelTarget.pageNo,
                citationId: sidePanelTarget.citationId,
            });
        } else {
            workspaceStore.setSidePanel(null);
        }
    }, [workspaceStore, sidePanelTarget]);

    // Áp trạng thái thu gọn sidebar đã lưu một lần từ server (không kích hoạt ghi ngược)
    useEffect(() => {
        if (!restoredLayout || appliedRestoredLayoutRef.current) return;
        appliedRestoredLayoutRef.current = true;
        setIsLeftCollapsed(restoredLayout.leftSidebarCollapsed);
        setIsRightSidebarCollapsed(restoredLayout.rightSidebarCollapsed);
    }, [restoredLayout, setIsRightSidebarCollapsed]);

    // Đồng bộ vị trí route hiện tại vào WorkspaceStateCoordinator khi bootstrap đã xong
    useEffect(() => {
        if (restoreStatus === "bootstrapping") return;
        if (isRedirectingFromHome && currentPageType === "home") return;
        if (currentPageType === "profile") return;

        if (
            currentPageType === "conversation" &&
            isValidUuid(currentSubjectId) &&
            isValidUuid(currentConversationId)
        ) {
            workspaceStateCoordinator.reportConversation(
                currentSubjectId,
                currentConversationId,
            );
            return;
        }

        if (currentPageType === "subject" && isValidUuid(currentSubjectId)) {
            workspaceStateCoordinator.reportSubject(currentSubjectId);
            return;
        }

        if (currentPageType === "home") {
            workspaceStateCoordinator.reportHome();
        }
    }, [
        restoreStatus,
        isRedirectingFromHome,
        currentPageType,
        currentSubjectId,
        currentConversationId,
    ]);

    useEffect(() => {
        if (!isMobileNavOpen) return;
        const previousFocus = document.activeElement as HTMLElement | null;
        const focusTimer = window.requestAnimationFrame(() => {
            const container = mobileDrawerRef.current;
            if (!container) return;
            const firstFocusable = container.querySelector<HTMLElement>(
                'button:not(:disabled), a[href], input:not(:disabled), [tabindex]:not([tabindex="-1"])',
            );
            (firstFocusable ?? container).focus();
        });

        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === "Escape") {
                setIsMobileNavOpen(false);
                return;
            }
            if (event.key === "Tab" && mobileDrawerRef.current) {
                const focusables = mobileDrawerRef.current.querySelectorAll<HTMLElement>(
                    'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
                );
                if (focusables.length === 0) return;
                const first = focusables[0];
                const last = focusables[focusables.length - 1];
                const active = document.activeElement as HTMLElement | null;
                if (event.shiftKey) {
                    if (!active || active === first || !mobileDrawerRef.current.contains(active)) {
                        event.preventDefault();
                        last.focus();
                    }
                } else if (!active || active === last || !mobileDrawerRef.current.contains(active)) {
                    event.preventDefault();
                    first.focus();
                }
            }
        };
        window.addEventListener("keydown", handleKeyDown);
        return () => {
            window.cancelAnimationFrame(focusTimer);
            window.removeEventListener("keydown", handleKeyDown);
            previousFocus?.focus?.();
        };
    }, [isMobileNavOpen]);

    const effectiveRightCollapsed = sidePanelTarget
        ? !showRightSidebar
        : isRightSidebarCollapsed || !showRightSidebar;

    const sidebarUser = currentUser
        ? {
              name: currentUser.name,
              email: currentUser.email,
              avatarUrl: currentUser.avatarUrl ?? undefined,
          }
        : undefined;

    return (
        <div className="flex h-dvh w-full flex-col overflow-hidden bg-[#F8F9FF] dark:bg-[#090B10] text-[#0B1C30] dark:text-[#EFF0F6]">
            {/* Mobile Header Bar (< md) */}
            {!isFocusMode ? (
                <header className="flex md:hidden items-center justify-between gap-3 border-b border-[#E5EEFF] dark:border-white/[0.08] bg-white/95 dark:bg-[#12151C]/95 backdrop-blur-md px-3 pb-2.5 pt-[max(0.625rem,env(safe-area-inset-top))] shrink-0 z-30">
                    <div className="flex items-center gap-2 min-w-0">
                        <button
                            type="button"
                            onClick={() => setIsMobileNavOpen(true)}
                            aria-label="Mở menu điều hướng"
                            aria-expanded={isMobileNavOpen}
                            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[#464555] dark:text-[#EFF0F6] hover:bg-[#F8F9FF] dark:hover:bg-white/[0.08] active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-[#4F46E5] transition-[background-color,transform] duration-150 motion-reduce:transition-none cursor-pointer"
                        >
                            <Menu aria-hidden="true" className="h-5 w-5" />
                        </button>
                        <Link
                            href="/home"
                            className="flex items-center gap-2 min-w-0 rounded-lg focus-visible:outline-2 focus-visible:outline-[#4F46E5]"
                        >
                            <Image
                                src="/logo.svg"
                                alt="Logo AI StudyMate"
                                width={24}
                                height={24}
                                unoptimized
                                className="h-6 w-6 shrink-0"
                            />
                            <span
                                translate="no"
                                className="text-sm font-bold font-heading tracking-tight text-[#0B1C30] dark:text-[#EFF0F6] truncate"
                            >
                                AI StudyMate
                            </span>
                        </Link>
                    </div>
                </header>
            ) : null}

            {/* Mobile Navigation Drawer (< md) */}
            {isMobileNavOpen ? (
                <div className="fixed inset-0 z-50 flex md:hidden overscroll-contain">
                    <div
                        className="fixed inset-0 bg-[#0B1C30]/40 backdrop-blur-sm transition-opacity duration-200 motion-reduce:transition-none"
                        aria-hidden="true"
                        onClick={() => setIsMobileNavOpen(false)}
                    />
                    <div
                        ref={mobileDrawerRef}
                        tabIndex={-1}
                        role="dialog"
                        aria-modal="true"
                        aria-label="Menu điều hướng"
                        className="relative z-10 h-full w-[min(20rem,86vw)] pb-[env(safe-area-inset-bottom)] shadow-2xl overscroll-contain outline-none animate-in slide-in-from-left duration-200 motion-reduce:animate-none"
                    >
                        <React.Suspense
                            fallback={
                                <div className="w-full h-full bg-white dark:bg-[#12151C] animate-pulse motion-reduce:animate-none" />
                            }
                        >
                            <LeftSidebar
                                user={sidebarUser}
                                isCollapsed={false}
                                className="w-full"
                                onToggleCollapse={() => setIsMobileNavOpen(false)}
                                onNavigateItem={() => setIsMobileNavOpen(false)}
                                onSettingsClick={() => {
                                    setIsMobileNavOpen(false);
                                    router.push("/profile");
                                }}
                            />
                        </React.Suspense>
                    </div>
                </div>
            ) : null}

            {/* Main Split View Area */}
            <div className="relative flex flex-1 min-h-0 overflow-hidden">
                {/* Desktop Navigation Sidebar Area (macOS Split View style — tự ẩn khi bật Focus Mode / Toàn màn hình) */}
                <aside
                    className={`${
                        isFocusMode ? "hidden" : "hidden md:block"
                    } z-20 shrink-0 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none`}
                >
                    <React.Suspense
                        fallback={
                            <div className="w-68 h-full bg-white dark:bg-[#12151C] border-r border-black/[0.06] dark:border-white/[0.08] animate-pulse motion-reduce:animate-none" />
                        }
                    >
                        <LeftSidebar
                            user={sidebarUser}
                            isCollapsed={isLeftCollapsed}
                            onToggleCollapse={() => {
                                const nextLeft = !isLeftCollapsed;
                                setIsLeftCollapsed(nextLeft);
                                workspaceStateCoordinator.reportLayout({
                                    leftSidebarCollapsed: nextLeft,
                                    rightSidebarCollapsed: isRightSidebarCollapsed,
                                });
                            }}
                            onSettingsClick={() => router.push("/profile")}
                        />
                    </React.Suspense>
                </aside>

                {/* Center Content Area */}
                <main
                    className={`relative flex-1 min-w-0 min-h-0 flex flex-col transition-[padding] duration-200 ease-[var(--ease-apple)] motion-reduce:transition-none ${
                        isFocusMode
                            ? "p-0 overflow-hidden bg-white dark:bg-[#090B10]"
                            : showRightSidebar
                              ? isViewingDocument
                                ? "p-2 sm:p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] overflow-hidden"
                                : "p-2.5 sm:p-3.5 lg:p-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] overflow-hidden"
                              : "px-4 py-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:px-8 sm:py-8 lg:px-10 lg:py-10 overflow-y-auto"
                    }`}
                >
                    {showRightSidebar && effectiveRightCollapsed && !sidePanelTarget && !isFocusMode && (
                        <button
                            type="button"
                            onClick={() => {
                                setIsRightSidebarCollapsed(false);
                                workspaceStateCoordinator.reportLayout({
                                    leftSidebarCollapsed: isLeftCollapsed,
                                    rightSidebarCollapsed: false,
                                });
                            }}
                            aria-label="Mở Trợ lý StudyMate AI"
                            title="Mở Trợ lý StudyMate AI"
                            className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] right-4 z-[60] flex h-12 items-center gap-2 rounded-full border border-indigo-200/80 dark:border-indigo-500/40 bg-white/95 dark:bg-[#12151C]/95 px-3.5 text-xs font-semibold text-[#4F46E5] dark:text-[#818CF8] shadow-[0_12px_32px_-12px_rgba(79,70,229,0.45)] backdrop-blur-xl transition-[transform,background-color,border-color] duration-200 hover:-translate-y-0.5 hover:border-indigo-300 dark:hover:border-indigo-500/60 hover:bg-indigo-50/90 dark:hover:bg-indigo-950/50 active:translate-y-0 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4F46E5] motion-reduce:transition-none"
                        >
                            <StudyMateAiIcon
                                variant="simple"
                                className="h-4 w-4"
                            />
                            <span className="hidden sm:inline">Mở AI</span>
                        </button>
                    )}
                    {/* Inner content wrapper with maximum focus and fluid readability */}
                    <div
                        className={`w-full flex flex-col ${
                            isFocusMode
                                ? "flex-1 min-h-0 h-full"
                                : showRightSidebar
                                  ? "flex-1 min-h-0 h-full w-full max-w-[1600px] mx-auto"
                                  : "min-h-full max-w-7xl mx-auto"
                        }`}
                    >
                        {shouldHoldHomeRender ? (
                            <div
                                aria-busy="true"
                                aria-label="Đang khôi phục không gian học tập…"
                                className="flex flex-1 flex-col gap-5 py-4 animate-pulse motion-reduce:animate-none"
                            >
                                <div className="h-9 w-56 rounded-xl bg-neutral-200/70 dark:bg-white/[0.06]" />
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                                    <div className="h-36 rounded-2xl bg-neutral-200/60 dark:bg-white/[0.05]" />
                                    <div className="h-36 rounded-2xl bg-neutral-200/60 dark:bg-white/[0.05]" />
                                    <div className="h-36 rounded-2xl bg-neutral-200/60 dark:bg-white/[0.05]" />
                                </div>
                            </div>
                        ) : (
                            children
                        )}
                    </div>
                </main>

                {/* Contextual Right Sidebar Area */}
                {showRightSidebar && (
                    <aside className="z-20 shrink-0 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]">
                        <RightSidebar
                            isCollapsed={effectiveRightCollapsed}
                            onToggleCollapse={() => {
                                const nextRight = !effectiveRightCollapsed;
                                setIsRightSidebarCollapsed(nextRight);
                                workspaceStateCoordinator.reportLayout({
                                    leftSidebarCollapsed: isLeftCollapsed,
                                    rightSidebarCollapsed: nextRight,
                                });
                            }}
                            subjectId={currentSubjectId}
                        />
                    </aside>
                )}
            </div>
        </div>
    );
}

export default function MainLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    return (
        <FocusModeProvider>
            <WorkspaceContextProvider>
                <WordAgentProvider>
                    <AskAiProvider>
                        <CitationNavigationProvider>
                            <WorkspaceRestoreProvider>
                                <MainLayoutContent>{children}</MainLayoutContent>
                            </WorkspaceRestoreProvider>
                        </CitationNavigationProvider>
                    </AskAiProvider>
                </WordAgentProvider>
            </WorkspaceContextProvider>
        </FocusModeProvider>
    );
}
