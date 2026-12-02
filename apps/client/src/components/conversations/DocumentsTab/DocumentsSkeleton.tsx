"use client";

import React from "react";

export function DocumentsSkeleton() {
  return (
    <div
      className="flex min-h-0 w-full flex-1 flex-col overflow-y-auto overscroll-y-contain p-4 sm:p-6"
      aria-busy="true"
      aria-label="Đang tải danh sách tài liệu…"
    >
      <div className="flex flex-col gap-6">
        {/* Header skeleton */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-subtle pb-4">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 animate-pulse motion-reduce:animate-none rounded-xl bg-bg-subtle" />
            <div className="space-y-1.5">
              <div className="h-4 w-36 animate-pulse motion-reduce:animate-none rounded-md bg-bg-subtle" />
              <div className="h-3 w-48 animate-pulse motion-reduce:animate-none rounded-md bg-bg-subtle/75" />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="h-9 w-40 animate-pulse motion-reduce:animate-none rounded-xl bg-bg-subtle" />
            <div className="h-9 w-28 animate-pulse motion-reduce:animate-none rounded-xl bg-bg-subtle" />
          </div>
        </div>

        {/* Document list skeleton */}
        <div className="flex flex-col gap-2.5">
          {[0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="flex items-center justify-between gap-3 rounded-2xl border border-border-default bg-surface-card p-3.5"
            >
              <div className="flex min-w-0 flex-1 items-center gap-3.5">
                <div className="h-10 w-10 shrink-0 animate-pulse motion-reduce:animate-none rounded-xl bg-bg-subtle" />
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="h-4 w-56 max-w-full animate-pulse motion-reduce:animate-none rounded-md bg-bg-subtle" />
                  <div className="flex items-center gap-2">
                    <div className="h-3 w-16 animate-pulse motion-reduce:animate-none rounded-md bg-bg-subtle/80" />
                    <div className="h-3 w-20 animate-pulse motion-reduce:animate-none rounded-md bg-bg-subtle/70" />
                    <div className="h-3 w-24 animate-pulse motion-reduce:animate-none rounded-md bg-bg-subtle/60" />
                  </div>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <div className="h-6 w-20 animate-pulse motion-reduce:animate-none rounded-full bg-bg-subtle" />
                <div className="h-8 w-8 animate-pulse motion-reduce:animate-none rounded-lg bg-bg-subtle" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
