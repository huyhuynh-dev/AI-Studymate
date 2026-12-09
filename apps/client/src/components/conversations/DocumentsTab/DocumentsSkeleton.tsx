"use client";

import React from "react";

export function DocumentsSkeleton() {
  return (
    <div
      className="flex min-h-0 w-full flex-1 flex-col overflow-y-auto overscroll-y-contain p-4 sm:p-6"
      aria-busy="true"
      aria-label="Đang tải danh sách nguồn tri thức…"
    >
      <div className="flex flex-col gap-6">
        {/* Header 2 vế skeleton */}
        <div className="flex flex-col gap-3 border-b border-border-subtle pb-4 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <div className="h-6 w-32 animate-pulse motion-reduce:animate-none rounded-md bg-bg-subtle" />
            <div className="h-9 w-64 animate-pulse motion-reduce:animate-none rounded-full bg-bg-subtle/80" />
          </div>

          <div className="flex items-center gap-2">
            <div className="h-9 w-48 animate-pulse motion-reduce:animate-none rounded-full bg-bg-subtle" />
            <div className="h-9 w-9 animate-pulse motion-reduce:animate-none rounded-full bg-bg-subtle" />
            <div className="h-9 w-32 animate-pulse motion-reduce:animate-none rounded-full bg-bg-subtle" />
          </div>
        </div>

        {/* Minimal surface list skeleton */}
        <div className="space-y-2">
          <div className="h-3 w-20 animate-pulse motion-reduce:animate-none rounded bg-bg-subtle/80 ml-1" />
          <div className="rounded-2xl border border-black/[0.06] dark:border-white/[0.08] bg-white dark:bg-[#161922] divide-y divide-black/[0.06] dark:divide-white/[0.06] overflow-hidden">
            {[0, 1, 2, 3, 4].map((idx) => (
              <div
                key={idx}
                className="flex items-center justify-between gap-3 px-4 py-3"
              >
                <div className="flex min-w-0 flex-1 items-center gap-3.5">
                  <div className="h-9 w-9 shrink-0 animate-pulse motion-reduce:animate-none rounded-xl bg-bg-subtle" />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="h-4 w-60 max-w-full animate-pulse motion-reduce:animate-none rounded bg-bg-subtle" />
                    <div className="flex items-center gap-2">
                      <div className="h-3 w-12 animate-pulse motion-reduce:animate-none rounded bg-bg-subtle/80" />
                      <div className="h-3 w-16 animate-pulse motion-reduce:animate-none rounded bg-bg-subtle/70" />
                      <div className="h-3 w-20 animate-pulse motion-reduce:animate-none rounded bg-bg-subtle/60" />
                    </div>
                  </div>
                </div>
                <div className="h-8 w-8 shrink-0 animate-pulse motion-reduce:animate-none rounded-full bg-bg-subtle" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
