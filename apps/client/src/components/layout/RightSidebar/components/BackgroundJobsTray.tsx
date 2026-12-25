"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Loader2,
  RotateCw,
  X,
} from "lucide-react";
import type { AgentBackgroundJobDto } from "@/services/agentJobs.api";
import { useSidebarPopoverCoordinator } from "../hooks/useSidebarPopoverCoordinator";
import {
  computeBoundedPopoverPosition,
  type BoundedPopoverPosition,
} from "../utils/popover-clamp.helper";

export interface BackgroundJobsTrayProps {
  jobs: AgentBackgroundJobDto[];
  activeCount: number;
  onRetryJob: (jobId: string) => Promise<void>;
  onCancelJob: (jobId: string) => Promise<void>;
  /** Dùng kích thước nhỏ gọn hơn khi đặt trong Header thu gọn */
  compact?: boolean;
}

const STATUS_LABEL: Record<AgentBackgroundJobDto["status"], string> = {
  queued: "Đang chờ xử lý",
  running: "Đang chạy nền",
  completed: "Hoàn thành",
  failed: "Thất bại",
  cancelled: "Đã hủy",
};

const emptySubscribe = () => () => {};

export function BackgroundJobsTray({
  jobs,
  activeCount,
  onRetryJob,
  onCancelJob,
  compact = false,
}: BackgroundJobsTrayProps) {
  const {
    activePopover,
    openPopover,
    closePopover,
    headerRef,
    getContainerRect,
    getHeaderBottom,
  } = useSidebarPopoverCoordinator();
  const open = activePopover === "jobs";
  const isClient = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
  const [busyJobId, setBusyJobId] = useState<string | null>(null);
  const [popoverPos, setPopoverPos] = useState<BoundedPopoverPosition | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const hasFailedJobs = useMemo(
    () => jobs.some((job) => job.status === "failed"),
    [jobs],
  );
  const hasAttentionJobs = activeCount > 0 || hasFailedJobs;

  const updatePopoverPosition = useCallback(() => {
    if (typeof window === "undefined") return;
    const rawTriggerRect = triggerRef.current?.getBoundingClientRect();
    const headerRect = headerRef.current?.getBoundingClientRect();
    const anchorRect =
      rawTriggerRect && rawTriggerRect.width > 0
        ? rawTriggerRect
        : headerRect
          ? {
              top: headerRect.top + 8,
              bottom: headerRect.bottom - 4,
              left: headerRect.right - 44,
              right: headerRect.right - 12,
              width: 32,
              height: Math.max(24, headerRect.height - 12),
            }
          : {
              top: 12,
              bottom: 44,
              left: window.innerWidth - 56,
              right: window.innerWidth - 16,
              width: 40,
              height: 32,
            };

    const containerRect = getContainerRect() ?? {
      top: 0,
      bottom: window.innerHeight,
      left: Math.max(0, window.innerWidth - 384),
      right: window.innerWidth,
      width: Math.min(384, window.innerWidth),
      height: window.innerHeight,
    };

    setPopoverPos(
      computeBoundedPopoverPosition({
        triggerRect: anchorRect,
        containerRect,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        preferredWidth: 320,
        estimatedHeight: 340,
        headerBottom: getHeaderBottom(),
        preferredPlacement: "bottom",
        align: "right",
      }),
    );
  }, [getContainerRect, getHeaderBottom, headerRef]);

  useEffect(() => {
    if (!open) return;

    const raf = window.requestAnimationFrame(() => {
      updatePopoverPosition();
    });

    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;
      if (
        popoverRef.current?.contains(target) ||
        triggerRef.current?.contains(target) ||
        target.closest('[data-menu-trigger="true"]')
      ) {
        return;
      }
      closePopover("jobs");
    };

    const handleViewportChange = () => {
      updatePopoverPosition();
    };

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("touchstart", handlePointerDown);
    window.addEventListener("resize", handleViewportChange);

    return () => {
      window.cancelAnimationFrame(raf);
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("touchstart", handlePointerDown);
      window.removeEventListener("resize", handleViewportChange);
    };
  }, [open, closePopover, updatePopoverPosition]);

  if (jobs.length === 0) {
    return null;
  }

  const handleAction = async (
    jobId: string,
    fn: (id: string) => Promise<void>,
  ) => {
    setBusyJobId(jobId);
    try {
      await fn(jobId);
    } finally {
      setBusyJobId(null);
    }
  };

  return (
    <div
      className={
        hasAttentionJobs
          ? "relative inline-flex"
          : "relative hidden @[440px]/sidebar:inline-flex"
      }
    >
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          if (open) {
            closePopover("jobs");
          } else {
            updatePopoverPosition();
            openPopover("jobs");
          }
        }}
        title="Theo dõi các tác vụ AI chạy nền"
        className={`relative inline-flex cursor-pointer items-center rounded-full border font-semibold tabular-nums transition-[color,background-color,border-color,transform] duration-150 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4F46E5] after:content-[''] after:absolute after:-inset-y-1 after:-inset-x-0.5 [@media(pointer:fine)]:after:hidden ${
          compact
            ? "h-7 gap-1 px-2 text-[10.5px]"
            : "h-8 gap-1.5 px-2.5 text-[11px]"
        } ${
          activeCount > 0
            ? "border-[#C7D2FE] dark:border-[#4F46E5]/40 bg-[#EEF2FF] dark:bg-[#4F46E5]/15 text-[#3730A3] dark:text-[#A5B4FC] hover:border-[#4F46E5]"
            : hasFailedJobs
              ? "border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 hover:border-rose-400"
              : "border-[#E5EEFF] dark:border-white/[0.1] bg-[#F8F9FF] dark:bg-white/[0.04] text-[#0B1C30] dark:text-[#EFF0F6] hover:border-[#4F46E5]/50"
        }`}
      >
        {activeCount > 0 ? (
          <Loader2
            aria-hidden="true"
            className={`${compact ? "h-3 w-3" : "h-3.5 w-3.5"} animate-spin motion-reduce:animate-none text-[#4F46E5] dark:text-[#818CF8]`}
          />
        ) : hasFailedJobs ? (
          <AlertCircle
            aria-hidden="true"
            className={`${compact ? "h-3 w-3" : "h-3.5 w-3.5"} text-rose-600 dark:text-rose-400`}
          />
        ) : (
          <Clock
            aria-hidden="true"
            className={`${compact ? "h-3 w-3" : "h-3.5 w-3.5"} text-[#777587] dark:text-[#9DA3AF]`}
          />
        )}
        <span className="hidden @[360px]/sidebar:inline">
          {activeCount > 0
            ? `${activeCount} đang chạy`
            : hasFailedJobs
              ? "Lỗi tác vụ"
              : `${jobs.length} tác vụ`}
        </span>
        <span className="@[360px]/sidebar:hidden">
          {activeCount > 0 ? activeCount : jobs.length}
        </span>
      </button>

      {open &&
        isClient &&
        popoverPos &&
        createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label="Danh sách tác vụ nền"
            style={{
              position: "fixed",
              top: `${popoverPos.top}px`,
              left: `${popoverPos.left}px`,
              width: `${popoverPos.width}px`,
              transformOrigin: popoverPos.transformOrigin,
            }}
            className="z-[75] overflow-hidden rounded-2xl border border-[#E5EEFF] dark:border-white/[0.12] bg-white/95 dark:bg-[#161922]/95 backdrop-blur-xl p-3 shadow-2xl vt-sidebar-popover select-none"
          >
            <div className="mb-2 flex items-center justify-between border-b border-[#E5EEFF] dark:border-white/[0.08] pb-2">
              <span className="text-xs font-bold tabular-nums text-[#0B1C30] dark:text-white">
                Tác vụ nền ({jobs.length})
              </span>
              <button
                type="button"
                aria-label="Đóng danh sách tác vụ nền"
                title="Đóng"
                onClick={() => closePopover("jobs")}
                className="rounded-lg p-1 text-[#777587] hover:bg-[#F3F4F6] dark:hover:bg-white/[0.06] hover:text-[#0B1C30] dark:hover:text-white focus-visible:outline-2 focus-visible:outline-[#4F46E5] cursor-pointer"
              >
                <X aria-hidden="true" className="h-3.5 w-3.5" />
              </button>
            </div>

            <div
              style={{ maxHeight: `${Math.min(288, Math.max(160, popoverPos.maxHeight - 52))}px` }}
              className="space-y-2 overflow-y-auto overscroll-contain pr-0.5"
            >
              {jobs.map((job) => {
                const isActive =
                  job.status === "queued" || job.status === "running";
                const isBusy = busyJobId === job.id;
                const progressScale = Math.max(4, Math.min(100, job.progress)) / 100;
                return (
                  <div
                    key={job.id}
                    className="rounded-xl border border-[#E5EEFF] dark:border-white/[0.08] bg-[#F8FAFF] dark:bg-white/[0.03] p-2.5 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p
                          title={job.title}
                          className="truncate font-semibold text-[#0B1C30] dark:text-white"
                        >
                          {job.title}
                        </p>
                        <div className="mt-0.5 flex items-center gap-1.5 text-[10.5px] text-[#777587] dark:text-[#9DA3AF]">
                          {isActive && (
                            <Loader2
                              aria-hidden="true"
                              className="h-3 w-3 animate-spin motion-reduce:animate-none text-[#4F46E5]"
                            />
                          )}
                          {job.status === "completed" && (
                            <CheckCircle2
                              aria-hidden="true"
                              className="h-3 w-3 text-emerald-500"
                            />
                          )}
                          {job.status === "failed" && (
                            <AlertCircle
                              aria-hidden="true"
                              className="h-3 w-3 text-rose-500"
                            />
                          )}
                          <span>{STATUS_LABEL[job.status]}</span>
                          {isActive && (
                            <span className="tabular-nums">· {job.progress}%</span>
                          )}
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        {job.status === "failed" && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleAction(job.id, onRetryJob)}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#4F46E5] px-2 py-1 text-[10.5px] font-semibold text-white hover:bg-[#4338CA] active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-[#4F46E5] disabled:opacity-50"
                          >
                            <RotateCw aria-hidden="true" className="h-3 w-3" />
                            <span>Thử lại</span>
                          </button>
                        )}
                        {isActive && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleAction(job.id, onCancelJob)}
                            className="rounded-lg border border-[#E5EEFF] dark:border-white/[0.1] px-2 py-1 text-[10.5px] font-semibold text-[#777587] hover:text-rose-500 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-[#4F46E5] disabled:opacity-50 cursor-pointer"
                          >
                            Hủy
                          </button>
                        )}
                      </div>
                    </div>

                    {isActive && (
                      <div className="mt-2 space-y-1">
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#E5EEFF] dark:bg-white/[0.08]">
                          <div
                            className="h-full w-full origin-left rounded-full bg-[#4F46E5] transition-transform duration-300 ease-out motion-reduce:transition-none"
                            style={{ transform: `scaleX(${progressScale})` }}
                          />
                        </div>
                        {job.currentStep && (
                          <p className="truncate text-[10px] text-[#777587] dark:text-[#9DA3AF]">
                            {job.currentStep}
                          </p>
                        )}
                      </div>
                    )}

                    {job.status === "failed" && job.errorMessage && (
                      <p className="mt-1 text-[10.5px] text-rose-600 dark:text-rose-400">
                        {job.errorMessage}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
