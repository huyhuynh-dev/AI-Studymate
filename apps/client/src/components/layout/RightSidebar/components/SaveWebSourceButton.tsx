"use client";

import React from "react";
import { BookmarkCheck, BookmarkPlus, Loader2 } from "lucide-react";
import { useOptionalWebSourcesContext } from "@/contexts/WebSourcesContext";

interface SaveWebSourceButtonProps {
  url?: string;
  title?: string;
  favicon?: string;
  publishedDate?: string;
  compact?: boolean;
}

export function SaveWebSourceButton({
  url,
  title,
  favicon,
  publishedDate,
  compact = false,
}: SaveWebSourceButtonProps) {
  const webSources = useOptionalWebSourcesContext();

  if (!webSources || !webSources.conversationId || !url) {
    return null;
  }

  const saveState = webSources.getUrlSaveState(url);

  if (saveState === "saved") {
    return (
      <span
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
        title="Nguồn Web này đã được lưu trong kho tri thức phiên học"
        className="inline-flex shrink-0 items-center gap-1 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300 select-none"
      >
        <BookmarkCheck className="h-3 w-3" aria-hidden="true" />
        <span>Đã lưu ✓</span>
      </span>
    );
  }

  if (saveState === "saving") {
    return (
      <span
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
        className="inline-flex shrink-0 items-center gap-1 rounded-full border border-indigo-500/25 bg-indigo-500/10 px-2 py-0.5 text-[10px] font-semibold text-indigo-700 dark:text-indigo-300 select-none"
      >
        <Loader2
          className="h-3 w-3 animate-spin motion-reduce:animate-none"
          aria-hidden="true"
        />
        <span>Đang nạp…</span>
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        void webSources.quickSaveWebUrl({
          url,
          title,
          favicon,
          publishedDate,
          sourceProvider: "tavily",
        });
      }}
      title="Lưu trang web này vào kho tài liệu của phiên học để AI trích xuất & dùng lâu dài"
      className="inline-flex shrink-0 items-center gap-1 rounded-full border border-indigo-500/25 bg-indigo-50/90 dark:bg-[#4F46E5]/15 hover:bg-indigo-100 dark:hover:bg-[#4F46E5]/25 px-2 py-0.5 text-[10px] font-semibold text-[#4F46E5] dark:text-[#A5B4FC] transition-colors active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer"
    >
      <BookmarkPlus className="h-3 w-3" aria-hidden="true" />
      <span>{compact ? "Lưu" : "+ Lưu vào nguồn"}</span>
    </button>
  );
}
