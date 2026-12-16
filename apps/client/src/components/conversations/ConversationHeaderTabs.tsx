"use client";

import React, { useRef, useState } from "react";
import { BarChart3, PlayingCards, FileQuestion, NotebookPen } from "lucide-react";

export type TabKey = "documents" | "summary" | "flashcard" | "quiz" | "analytics";

export interface TabConfig<T extends string = TabKey> {
  id: T;
  label: string;
  shortLabel?: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: React.ReactNode;
  disabled?: boolean;
  tooltip?: string;
}

export interface ConversationHeaderTabsProps {
  /** Tab hiện tại đang được chọn (Controlled) */
  activeTab?: TabKey;
  /** Callback khi người dùng chuyển tab */
  onTabChange?: (tabId: TabKey) => void;
  /** Danh sách cấu hình các Tab (Tùy chọn, mặc định sử dụng DEFAULT_TABS_CONFIG) */
  tabs?: TabConfig<TabKey>[];
  /** Class tùy chọn cho container ngoài cùng */
  className?: string;
}

/** Icon tài liệu phong cách Apple Vector */
function DocumentPdfIcon({ className = "" }: { className?: string }) {
  return (
    <svg
      className={`shrink-0 ${className}`}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <path
        d="M4 4C4 2.89543 4.89543 2 6 2H14L20 8V20C20 21.1046 19.1046 22 18 22H6C4.89543 22 4 21.1046 4 20V4Z"
        fill="currentColor"
        fillOpacity="0.8"
      />
      <path
        d="M14 2V7C14 7.55228 14.4477 8 15 8H20"
        fill="currentColor"
        fillOpacity="0.4"
      />
      <line
        x1="7.5"
        y1="12"
        x2="16.5"
        y2="12"
        stroke="white"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <line
        x1="7.5"
        y1="16"
        x2="14"
        y2="16"
        stroke="white"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** Cấu hình mặc định cho các Tab trong Conversation Workspace */
export const DEFAULT_TABS_CONFIG: TabConfig<TabKey>[] = [
  {
    id: "documents",
    label: "Tài liệu",
    shortLabel: "Tài liệu",
    icon: DocumentPdfIcon,
    tooltip: "Tài liệu học tập & Đính kèm",
  },
  {
    id: "summary",
    label: "Ghi chú",
    shortLabel: "Ghi chú",
    icon: NotebookPen,
    tooltip: "Ghi chú học tập & Tóm tắt AI",
  },
  {
    id: "flashcard",
    label: "Flashcard",
    shortLabel: "Thẻ nhớ",
    icon: PlayingCards,
    tooltip: "Ôn tập qua thẻ ghi nhớ",
  },
  {
    id: "quiz",
    label: "Trắc nghiệm",
    shortLabel: "Quiz",
    icon: FileQuestion,
    tooltip: "Kiểm tra kiến thức trắc nghiệm",
  },
  {
    id: "analytics",
    label: "Phân tích",
    shortLabel: "Thống kê",
    icon: BarChart3,
    tooltip: "Phân tích tiến độ, lỗ hổng kiến thức & gợi ý học tập",
  },
];

export default function ConversationHeaderTabs({
  activeTab: controlledActiveTab,
  onTabChange,
  tabs = DEFAULT_TABS_CONFIG,
  className = "",
}: ConversationHeaderTabsProps) {
  const [internalActiveTab, setInternalActiveTab] = useState<TabKey>("documents");
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const currentTab = controlledActiveTab ?? internalActiveTab;
  const activeIndex = Math.max(
    0,
    tabs.findIndex((t) => t.id === currentTab),
  );

  const activateTab = (tabId: TabKey, disabled?: boolean) => {
    if (disabled) return;
    if (controlledActiveTab === undefined) {
      setInternalActiveTab(tabId);
    }
    onTabChange?.(tabId);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    const enabledIndices = tabs
      .map((t, i) => (t.disabled ? -1 : i))
      .filter((i) => i >= 0);
    if (enabledIndices.length === 0) return;

    const currentEnabledPos = enabledIndices.indexOf(index);
    let nextIndex: number | null = null;

    if (event.key === "ArrowRight") {
      const nextPos = (currentEnabledPos + 1) % enabledIndices.length;
      nextIndex = enabledIndices[nextPos];
    } else if (event.key === "ArrowLeft") {
      const prevPos =
        (currentEnabledPos - 1 + enabledIndices.length) % enabledIndices.length;
      nextIndex = enabledIndices[prevPos];
    } else if (event.key === "Home") {
      nextIndex = enabledIndices[0];
    } else if (event.key === "End") {
      nextIndex = enabledIndices[enabledIndices.length - 1];
    }

    if (nextIndex !== null) {
      event.preventDefault();
      const targetTab = tabs[nextIndex];
      tabRefs.current[nextIndex]?.focus();
      activateTab(targetTab.id, targetTab.disabled);
    }
  };

  return (
    <nav
      className={`w-full bg-black/[0.045] dark:bg-white/[0.06] p-1 rounded-2xl border border-black/[0.04] dark:border-white/[0.06] select-none ${className}`}
      aria-label="Điều hướng nội dung phiên học"
    >
      <div
        role="tablist"
        aria-label="Các mục học tập trong phiên"
        className="relative grid w-full gap-1"
        style={{
          gridTemplateColumns: `repeat(${Math.max(1, tabs.length)}, minmax(0, 1fr))`,
        }}
      >
        {/* Apple Segmented Control Sliding Pill — chỉ animate transform trên compositor */}
        {tabs.length > 0 && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 rounded-xl bg-white dark:bg-[#1E2330] border border-black/[0.04] dark:border-white/[0.08] shadow-xs transition-transform duration-200 ease-[var(--ease-apple)] motion-reduce:transition-none"
            style={{
              width: `calc((100% - ${(tabs.length - 1) * 4}px) / ${tabs.length})`,
              transform: `translateX(calc(${activeIndex} * (100% + 4px)))`,
            }}
          />
        )}

        {tabs.map((tab, index) => {
          const isActive = currentTab === tab.id;
          const Icon = tab.icon;

          return (
            <button
              key={tab.id}
              ref={(el) => {
                tabRefs.current[index] = el;
              }}
              id={`conversation-tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-controls={`conversation-tabpanel-${tab.id}`}
              tabIndex={isActive ? 0 : -1}
              disabled={tab.disabled}
              onClick={() => activateTab(tab.id, tab.disabled)}
              onKeyDown={(e) => handleKeyDown(e, index)}
              title={tab.tooltip || tab.label}
              className={`group relative z-10 min-w-0 flex flex-col sm:flex-row min-h-12 sm:min-h-9 items-center justify-center gap-0.5 sm:gap-2 py-1.5 sm:py-2 px-1 sm:px-3 text-[11px] leading-[1.15] sm:text-[13.5px] sm:leading-normal font-heading rounded-xl transition-[color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer ${
                tab.disabled
                  ? "opacity-40 pointer-events-none"
                  : isActive
                    ? "text-[#4F46E5] dark:text-[#A5B4FC] font-semibold"
                    : "text-[#5E5C6E] dark:text-[#9DA3AF] font-medium hover:text-[#0B1C30] dark:hover:text-white"
              }`}
            >
              {/* Tab Icon */}
              <Icon
                aria-hidden="true"
                className={`h-4 w-4 shrink-0 transition-colors duration-150 ${
                  isActive
                    ? "text-[#4F46E5] dark:text-[#A5B4FC]"
                    : "text-neutral-400 dark:text-neutral-500 group-hover:text-neutral-600 dark:group-hover:text-neutral-300"
                }`}
              />

              {/* Responsive Tab Label */}
              <span className="truncate hidden sm:inline">{tab.label}</span>
              <span className="max-w-full whitespace-nowrap text-center tracking-[-0.01em] sm:hidden">
                {tab.shortLabel || tab.label}
              </span>

              {/* Optional Mini Status Badge */}
              {tab.badge && (
                <span className="shrink-0 flex items-center sm:static absolute top-1 right-1.5">
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
