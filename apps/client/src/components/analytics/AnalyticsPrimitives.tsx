"use client";

import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  FileQuestion,
  Info,
  Layers,
  RefreshCw,
} from 'lucide-react';

export function BentoCard({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`rounded-[24px] border border-[#E5EEFF] dark:border-white/[0.08] bg-white dark:bg-[#161922] shadow-2xs dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] transition-colors duration-200 motion-reduce:transition-none ${className}`}
    >
      {children}
    </section>
  );
}

export function InfoPopoverTip({
  label,
  content,
}: {
  label: string;
  content: string;
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative inline-flex items-center">
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="relative inline-flex h-6 w-6 items-center justify-center rounded-full text-[#5E5C6E] hover:bg-[#EFF4FF] hover:text-[#0B1C30] dark:text-[#9DA3AF] dark:hover:bg-white/[0.08] dark:hover:text-[#EFF0F6] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] transition-[color,background-color,transform] duration-150 motion-reduce:transition-none cursor-pointer after:content-[''] after:absolute after:-inset-2 [@media(pointer:fine)]:after:hidden"
      >
        <Info className="h-3.5 w-3.5" aria-hidden="true" />
      </button>

      {open ? (
        <div
          role="tooltip"
          className="apple-liquid-glass bg-white/95 dark:bg-[#161922]/95 absolute right-0 top-7 z-30 w-64 max-w-[calc(100vw-2rem)] origin-top-right rounded-2xl p-3 text-xs leading-relaxed text-[#464555] dark:text-[#EFF0F6] shadow-lg dark:shadow-[0_12px_32px_rgba(0,0,0,0.45)] animate-in fade-in zoom-in-95 duration-150 motion-reduce:animate-none"
        >
          {content}
        </div>
      ) : null}
    </div>
  );
}

export function AnalyticsSkeleton() {
  return (
    <div
      className="mx-auto w-full max-w-[1200px] space-y-6 animate-pulse motion-reduce:animate-none"
      aria-busy="true"
      aria-label="Đang tải phân tích học tập"
    >
      <div className="flex items-center justify-between gap-4">
        <div className="space-y-2">
          <div className="h-7 w-56 rounded-xl bg-neutral-200/80 dark:bg-white/[0.07]" />
          <div className="h-4 w-72 rounded-lg bg-neutral-200/60 dark:bg-white/[0.04]" />
        </div>
        <div className="h-9 w-9 rounded-xl bg-neutral-200/70 dark:bg-white/[0.06]" />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="h-56 rounded-[24px] bg-neutral-200/70 dark:bg-[#161922] border border-black/[0.04] dark:border-white/[0.06] lg:col-span-8" />
        <div className="h-56 rounded-[24px] bg-neutral-200/70 dark:bg-[#161922] border border-black/[0.04] dark:border-white/[0.06] lg:col-span-4" />
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="h-32 rounded-[24px] bg-neutral-200/70 dark:bg-[#161922] border border-black/[0.04] dark:border-white/[0.06]"
          />
        ))}
      </div>

      <div className="h-60 rounded-[24px] bg-neutral-200/70 dark:bg-[#161922]" />
    </div>
  );
}

export function AnalyticsErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <div
      role="alert"
      className="mx-auto my-12 flex max-w-md flex-col items-center rounded-[24px] border border-rose-500/20 dark:border-rose-500/25 bg-white dark:bg-[#161922] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] p-8 text-center"
    >
      <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-500/10 dark:bg-rose-500/[0.14] text-rose-600 dark:text-rose-400 mb-4">
        <AlertTriangle className="h-6 w-6" />
      </span>
      <h2 className="text-lg font-semibold font-heading tracking-tight text-[#0B1C30] dark:text-[#EFF0F6]">
        Không thể tải dữ liệu phân tích
      </h2>
      <p className="mt-1.5 text-sm text-[#464555] dark:text-[#9DA3AF] leading-relaxed">
        {message}
      </p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-5 inline-flex h-11 items-center gap-2 rounded-xl bg-primary hover:bg-primary-hover px-5 text-sm font-semibold text-white dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] transition-[background-color,transform] duration-150 motion-reduce:transition-none active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-[#161922] cursor-pointer"
      >
        <RefreshCw aria-hidden="true" className="h-4 w-4" />
        <span>Thử tải lại</span>
      </button>
    </div>
  );
}

export function AnalyticsEmptyState({
  scopeLabel,
  onGoToFlashcards,
  onGoToQuiz,
}: {
  scopeLabel: string;
  onGoToFlashcards?: () => void;
  onGoToQuiz?: () => void;
}) {
  return (
    <BentoCard className="mx-auto my-8 max-w-xl p-8 text-center">
      <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-500/10 dark:bg-indigo-500/[0.14] text-[#4F46E5] dark:text-[#818CF8]">
        <BarChart3 aria-hidden="true" className="h-7 w-7" />
      </div>
      <h2 className="text-xl font-semibold font-heading tracking-tight text-[#0B1C30] dark:text-[#EFF0F6] leading-snug">
        Chưa có dữ liệu học tập cho {scopeLabel}
      </h2>
      <p className="mx-auto mt-2 max-w-md text-sm text-[#464555] dark:text-[#9DA3AF] leading-relaxed">
        Hãy tạo bộ thẻ ghi nhớ hoặc hoàn thành bài kiểm tra đầu tiên. Hệ thống sẽ lập kế hoạch học mỗi ngày và chỉ ra các mục bạn cần ôn tập tại đây.
      </p>

      {(onGoToFlashcards || onGoToQuiz) && (
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          {onGoToFlashcards && (
            <button
              type="button"
              onClick={onGoToFlashcards}
              className="inline-flex h-11 items-center gap-2 rounded-xl bg-primary hover:bg-primary-hover px-5 text-sm font-semibold text-white shadow-xs dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] transition-[background-color,transform] duration-150 motion-reduce:transition-none active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-[#161922] cursor-pointer"
            >
              <Layers aria-hidden="true" className="h-4 w-4" />
              <span>Tạo bộ thẻ đầu tiên</span>
            </button>
          )}
          {onGoToQuiz && (
            <button
              type="button"
              onClick={onGoToQuiz}
              className="inline-flex h-11 items-center gap-2 rounded-xl border border-[#E5EEFF] dark:border-white/[0.12] bg-white dark:bg-white/[0.06] px-5 text-sm font-semibold text-[#0B1C30] dark:text-[#EFF0F6] hover:bg-[#F8F9FF] dark:hover:bg-white/[0.1] transition-[background-color,transform] duration-150 motion-reduce:transition-none active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-[#161922] cursor-pointer"
            >
              <FileQuestion aria-hidden="true" className="h-4 w-4" />
              <span>Làm bài kiểm tra đầu tiên</span>
            </button>
          )}
        </div>
      )}
    </BentoCard>
  );
}
