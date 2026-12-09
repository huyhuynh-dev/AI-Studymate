import React from "react";
import { StudyMateAiIcon } from "@/components/ui/StudyMateAiIcon";
import { STARTER_PROMPTS } from "../constants";
import { getGreeting } from "../utils";

interface EmptyStateProps {
  onPromptSelect?: (prompt: string) => void;
}

export function EmptyState({ onPromptSelect }: EmptyStateProps) {
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-6 overflow-y-auto overscroll-contain px-4 py-8 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden select-none">
      <div className="flex flex-col items-center gap-3.5 text-center">
        <StudyMateAiIcon
          variant="full"
          className="h-13 w-13 transition-transform duration-200 hover:scale-105 motion-reduce:transition-none motion-reduce:hover:scale-100"
        />
        <div className="space-y-1.5">
          <h3
            className="text-lg font-bold font-heading text-[#0B1C30] dark:text-[#EFF0F6] tracking-tight"
            suppressHydrationWarning
          >
            {getGreeting()}
          </h3>
          <p className="max-w-72 text-xs @[380px]/sidebar:text-[13px] leading-relaxed text-[#5E5C6E] dark:text-[#9DA3AF]">
            Đặt câu hỏi về tài liệu hoặc chọn nhanh một gợi ý bên dưới.
          </p>
        </div>
      </div>

      <div className="flex w-full max-w-md flex-wrap items-center justify-center gap-2">
        {STARTER_PROMPTS.map(({ icon: Icon, label, prompt }) => (
          <button
            key={label}
            type="button"
            onClick={() => {
              if (prompt) {
                onPromptSelect?.(prompt);
              }
            }}
            className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-[#E5EEFF] dark:border-white/[0.1] bg-white dark:bg-[#161922] px-3.5 py-2 text-xs font-medium font-heading text-[#464555] dark:text-[#EFF0F6] shadow-2xs transition-[border-color,color,background-color,transform] duration-150 motion-reduce:transition-none hover:border-[#4F46E5]/45 hover:bg-[#F8FAFC] dark:hover:bg-white/[0.06] hover:text-[#4F46E5] dark:hover:text-[#A5B4FC] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-[#4F46E5]"
          >
            <Icon aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-[#4F46E5] dark:text-[#818CF8]" />
            <span>{label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
