"use client";

import React from "react";
import { Search, X } from "lucide-react";

export interface WorkspaceSearchInputProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
}

/**
 * Ô tìm kiếm Spotlight chuẩn Apple dùng chung cho thanh công cụ các Tab.
 */
export function WorkspaceSearchInput({
  value,
  onChange,
  placeholder = "Tìm kiếm…",
  ariaLabel = "Tìm kiếm",
  className = "min-w-[160px] flex-1 sm:w-56 sm:flex-none",
}: WorkspaceSearchInputProps) {
  return (
    <div className={`relative ${className}`}>
      <Search
        aria-hidden="true"
        className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5E5C6E] dark:text-[#9DA3AF]"
      />
      <input
        type="search"
        enterKeyHint="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={ariaLabel}
        autoComplete="off"
        className="h-10 sm:h-9 w-full rounded-full border border-black/[0.08] dark:border-white/[0.1] bg-black/[0.025] dark:bg-white/[0.04] pl-9.5 pr-8 text-[13.5px] text-[#0B1C30] dark:text-[#EFF0F6] placeholder:text-[#5E5C6E] dark:placeholder:text-[#9DA3AF] transition-[border-color,background-color,box-shadow] duration-150 focus:border-[#4F46E5] focus:bg-white dark:focus:bg-[#1A1E29] focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/20"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange("")}
          aria-label="Xóa từ khóa tìm kiếm"
          title="Xóa từ khóa tìm kiếm"
          className="absolute right-2 top-1/2 -translate-y-1/2 flex h-7 w-7 sm:h-6 sm:w-6 items-center justify-center rounded-full text-[#5E5C6E] dark:text-[#9DA3AF] hover:bg-black/[0.06] dark:hover:bg-white/[0.1] hover:text-[#0B1C30] dark:hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer"
        >
          <X aria-hidden="true" className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}
