"use client";

import React, { useCallback, useRef } from "react";
import { Brain, Check, ChevronDown, Scale, Zap } from "lucide-react";
import { AVAILABLE_MODELS, PRIORITY_OPTIONS } from "../constants";
import { useClickOutside } from "../hooks/useClickOutside";
import { useSidebarPopoverCoordinator } from "../hooks/useSidebarPopoverCoordinator";
import type { ModelConfig } from "../types";
import {
  formatModelTriggerLabel,
  MODEL_PRESETS,
  resolveActivePresetKey,
  resolveActivePriorityKey,
  type ModelPresetKey,
} from "../utils/model-presets.helper";

interface ModelSelectorProps {
  config: ModelConfig;
  onChange: (patch: Partial<ModelConfig>) => void;
}

function PresetIcon({
  presetKey,
  className,
}: {
  presetKey: ModelPresetKey;
  className?: string;
}) {
  if (presetKey === "fast") {
    return <Zap aria-hidden="true" className={className} strokeWidth={1.75} />;
  }
  if (presetKey === "deep") {
    return <Brain aria-hidden="true" className={className} strokeWidth={1.75} />;
  }
  return <Scale aria-hidden="true" className={className} strokeWidth={1.75} />;
}

export function ModelSelector({ config, onChange }: ModelSelectorProps) {
  const { activePopover, openPopover, closePopover } =
    useSidebarPopoverCoordinator();
  const isOpen = activePopover === "model";
  const containerRef = useRef<HTMLDivElement>(null);

  const close = useCallback(() => {
    closePopover("model");
  }, [closePopover]);
  useClickOutside(containerRef, close, isOpen);

  const activePreset = resolveActivePresetKey(config);
  const activePriority = resolveActivePriorityKey(config);
  const { shortLabel, fullTitle } = formatModelTriggerLabel(
    config,
    AVAILABLE_MODELS,
    PRIORITY_OPTIONS,
  );

  return (
    <div ref={containerRef} className="contents">
      <button
        type="button"
        onClick={() => (isOpen ? close() : openPopover("model"))}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        title={fullTitle}
        className="flex h-8 min-w-0 max-w-full cursor-pointer items-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold font-heading text-[#464555] dark:text-[#EFF0F6] transition-[color,background-color,transform] duration-150 motion-reduce:transition-none hover:bg-[#F8F9FF] dark:hover:bg-white/[0.06] hover:text-[#0B1C30] dark:hover:text-white active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-[#4F46E5]"
      >
        <PresetIcon
          presetKey={activePriority}
          className="h-3.5 w-3.5 shrink-0 text-[#4F46E5] dark:text-[#A5B4FC]"
        />
        <span className="truncate">{shortLabel}</span>
        <ChevronDown
          aria-hidden="true"
          className={`h-3.5 w-3.5 shrink-0 text-[#777587] transition-transform duration-150 motion-reduce:transition-none ${
            isOpen ? "rotate-180" : ""
          }`}
        />
      </button>

      {isOpen && (
        <div
          role="menu"
          aria-label="Chọn chế độ phản hồi AI"
          className="origin-bottom absolute inset-x-0 bottom-full z-50 mb-2 max-h-[70vh] overflow-y-auto overscroll-contain rounded-[22px] border border-[#E5EEFF] dark:border-white/[0.12] bg-white/95 dark:bg-[#161922]/95 backdrop-blur-xl shadow-2xl animate-in fade-in-50 zoom-in-95 duration-100 motion-reduce:animate-none select-none [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
        >
          <p className="px-4 pb-1 pt-3 text-[11px] font-semibold font-heading uppercase tracking-wider text-[#777587] dark:text-[#9DA3AF]">
            Chế độ trả lời
          </p>

          <div className="space-y-1 px-2 pb-2">
            {MODEL_PRESETS.map((preset) => {
              const selected = activePreset === preset.key;
              return (
                <button
                  key={preset.key}
                  type="button"
                  role="menuitemradio"
                  aria-checked={selected}
                  onClick={() => {
                    onChange(preset.config);
                    close();
                  }}
                  className={`flex w-full cursor-pointer items-center justify-between gap-2.5 rounded-xl px-3 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-[#4F46E5] ${
                    selected
                      ? "bg-[#EEF2FF] dark:bg-[#4F46E5]/20 text-[#4F46E5] dark:text-[#A5B4FC]"
                      : "hover:bg-[#F8F9FF] dark:hover:bg-white/[0.04]"
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <span
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                        selected
                          ? "bg-[#4F46E5] text-white"
                          : "bg-[#F8F9FF] dark:bg-white/[0.06] text-[#5E5C6E] dark:text-[#9DA3AF]"
                      }`}
                    >
                      <PresetIcon presetKey={preset.key} className="h-3.5 w-3.5" />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-[13px] font-bold font-heading text-[#0B1C30] dark:text-[#EFF0F6]">
                        {preset.label}
                      </span>
                      <span className="block text-[11px] text-[#777587] dark:text-[#9DA3AF]">
                        {preset.desc}
                      </span>
                    </span>
                  </span>
                  {selected && (
                    <Check
                      aria-hidden="true"
                      className="h-4 w-4 shrink-0 text-[#4F46E5] dark:text-[#818CF8]"
                    />
                  )}
                </button>
              );
            })}
          </div>

          {/* Mục tùy chỉnh nâng cao gọn gàng (Model × Mức suy luận đầy đủ) */}
          <details
            onToggle={(e) => {
              if (e.currentTarget.open) {
                e.currentTarget.scrollIntoView({
                  block: "nearest",
                  behavior: "smooth",
                });
              }
            }}
            className="group border-t border-[#E5EEFF] dark:border-white/[0.08]"
          >
            <summary className="flex cursor-pointer items-center justify-between px-4 py-2.5 text-[11px] font-semibold font-heading text-[#5E5C6E] dark:text-[#9DA3AF] hover:text-[#4F46E5] dark:hover:text-[#A5B4FC] focus-visible:outline-2 focus-visible:outline-[#4F46E5]">
              <span>Tùy chỉnh nâng cao</span>
              <ChevronDown
                aria-hidden="true"
                className="h-3.5 w-3.5 transition-transform duration-150 motion-reduce:transition-none group-open:rotate-180"
              />
            </summary>

            <div className="space-y-3 border-t border-[#E5EEFF] dark:border-white/[0.06] px-3 pb-3 pt-2.5">
              <div>
                <p className="mb-1.5 px-1 text-[10px] font-semibold font-heading uppercase tracking-wider text-[#777587] dark:text-[#9DA3AF]">
                  Mô hình AI
                </p>
                <div className="space-y-0.5">
                  {AVAILABLE_MODELS.map((m) => {
                    const selected = m.id === config.modelId;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        role="menuitemradio"
                        aria-checked={selected}
                        onClick={() => onChange({ modelId: m.id })}
                        className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-[#4F46E5] ${
                          selected
                            ? "bg-[#EEF2FF] dark:bg-[#4F46E5]/20 text-[#4F46E5] dark:text-[#818CF8]"
                            : "hover:bg-[#F8F9FF] dark:hover:bg-white/[0.04]"
                        }`}
                      >
                        <span className="min-w-0">
                          <span className="block text-xs font-bold font-heading text-[#0B1C30] dark:text-[#EFF0F6]">
                            {m.name}
                          </span>
                          <span className="block text-[10.5px] text-[#777587] dark:text-[#9DA3AF]">
                            {m.desc}
                          </span>
                        </span>
                        {selected && (
                          <Check
                            aria-hidden="true"
                            className="h-3.5 w-3.5 shrink-0 text-[#4F46E5] dark:text-[#818CF8]"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <p className="mb-1.5 px-1 text-[10px] font-semibold font-heading uppercase tracking-wider text-[#777587] dark:text-[#9DA3AF]">
                  Mức suy luận
                </p>
                <div className="grid grid-cols-3 gap-1 rounded-xl border border-[#E5EEFF] dark:border-white/[0.06] bg-[#F8F9FF] dark:bg-white/[0.04] p-1">
                  {PRIORITY_OPTIONS.map((opt) => {
                    const isSelected = activePriority === opt.key;
                    const Icon = opt.icon;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => {
                          onChange({
                            effort: opt.effort,
                            thinking: opt.thinking,
                          });
                        }}
                        className={`flex items-center justify-center gap-1 rounded-lg py-1.5 px-1.5 text-[11px] transition-[color,background-color,box-shadow,transform] duration-150 motion-reduce:transition-none active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-[#4F46E5] cursor-pointer ${
                          isSelected
                            ? "bg-white dark:bg-[#12151C] border border-[#E5EEFF] dark:border-white/[0.1] text-[#4F46E5] dark:text-[#818CF8] shadow-xs font-bold"
                            : "border border-transparent text-[#777587] hover:text-[#0B1C30] dark:hover:text-white font-medium"
                        }`}
                      >
                        <Icon
                          aria-hidden="true"
                          className="h-3 w-3 shrink-0"
                          strokeWidth={1.75}
                        />
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </details>
        </div>
      )}
    </div>
  );
}
