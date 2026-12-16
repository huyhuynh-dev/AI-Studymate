"use client";

import React, { ViewTransition } from "react";

export interface WorkspaceSegmentedPillOption<T extends string> {
  id: T;
  label: string;
  count?: number;
}

export interface WorkspaceSegmentedPillsProps<T extends string> {
  options: ReadonlyArray<WorkspaceSegmentedPillOption<T>>;
  value: T;
  onChange: (next: T) => void;
  ariaLabel: string;
  transitionName: string;
}

/**
 * Cụm pill phân đoạn chuẩn Apple Segmented Control dùng chung giữa các Tab Workspace,
 * hỗ trợ trượt mượt qua React `<ViewTransition>`.
 */
export function WorkspaceSegmentedPills<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  transitionName,
}: WorkspaceSegmentedPillsProps<T>) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className="inline-flex max-w-full flex-wrap items-center gap-0.5 rounded-full border border-black/[0.06] dark:border-white/[0.08] bg-black/[0.035] dark:bg-white/[0.05] p-1"
    >
      {options.map((pill) => {
        const isActive = value === pill.id;

        return (
          <button
            key={pill.id}
            type="button"
            onClick={() => onChange(pill.id)}
            aria-pressed={isActive}
            className={`relative inline-flex h-7.5 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-[color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer ${
              isActive
                ? "text-[#0B1C30] dark:text-white"
                : "text-[#5E5C6E] dark:text-[#9DA3AF] hover:text-[#0B1C30] dark:hover:text-white"
            }`}
          >
            {isActive &&
              (typeof ViewTransition === "function" ? (
                <ViewTransition name={transitionName} share="vt-tab-pill">
                  <span
                    aria-hidden="true"
                    className="absolute inset-0 rounded-full bg-white dark:bg-[#232838] shadow-[0_1px_3px_rgba(15,23,42,0.08)]"
                  />
                </ViewTransition>
              ) : (
                <span
                  aria-hidden="true"
                  className="absolute inset-0 rounded-full bg-white dark:bg-[#232838] shadow-[0_1px_3px_rgba(15,23,42,0.08)]"
                />
              ))}
            <span className="relative z-10">{pill.label}</span>
            {typeof pill.count === "number" && (
              <span
                className={`relative z-10 tabular-nums text-[11px] font-semibold ${
                  isActive
                    ? "text-[#4F46E5] dark:text-[#A5B4FC]"
                    : "text-neutral-400 dark:text-neutral-500"
                }`}
              >
                {pill.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
