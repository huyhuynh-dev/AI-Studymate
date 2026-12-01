"use client";

import { Card } from "./shared";

const SECTION_PLACEHOLDERS = ["personal", "security", "danger"] as const;

/** Skeleton giữ đúng kích thước thật của bố cục để tránh nhảy layout khi tải xong. */
export default function ProfileSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[290px_minmax(0,1fr)] animate-pulse motion-reduce:animate-none">
      <span role="status" aria-live="polite" className="sr-only">
        Đang tải thông tin tài khoản…
      </span>

      <Card className="p-6">
        <div className="flex flex-col items-center gap-4">
          <div className="size-24 rounded-full bg-well" />
          <div className="h-9 w-32 rounded-xl bg-well" />
          <div className="h-4 w-40 rounded bg-well" />
          <div className="h-3.5 w-52 rounded bg-well" />
          <div className="mt-1 grid w-full grid-cols-2 gap-2 border-t border-line pt-4">
            <div className="h-14 rounded-xl bg-well" />
            <div className="h-14 rounded-xl bg-well" />
            <div className="h-14 rounded-xl bg-well" />
            <div className="h-14 rounded-xl bg-well" />
          </div>
          <div className="w-full space-y-3 border-t border-line pt-4">
            <div className="h-9 w-full rounded-lg bg-well" />
            <div className="h-9 w-full rounded-lg bg-well" />
          </div>
          <div className="h-11 w-full rounded-xl bg-well sm:h-9" />
        </div>
      </Card>

      <div className="flex min-w-0 flex-col gap-6">
        {SECTION_PLACEHOLDERS.map((key) => (
          <Card key={key} className="p-6">
            <div className="flex items-center gap-3">
              <div className="size-10 rounded-xl bg-well" />
              <div className="space-y-2">
                <div className="h-4 w-40 rounded bg-well" />
                <div className="h-3 w-56 rounded bg-well" />
              </div>
            </div>
            <div className="mt-6 space-y-4">
              <div className="h-11 w-full rounded-xl bg-well" />
              <div className="h-11 w-full rounded-xl bg-well" />
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
