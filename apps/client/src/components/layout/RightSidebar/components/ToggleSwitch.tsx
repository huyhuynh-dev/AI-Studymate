import React from "react";

interface ToggleSwitchProps {
  checked: boolean;
  onChange: () => void;
  label: string;
  size?: "md" | "sm";
}

export function ToggleSwitch({
  checked,
  onChange,
  label,
  size = "md",
}: ToggleSwitchProps) {
  const isSmall = size === "sm";
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      title={label}
      onClick={onChange}
      className={`relative inline-flex shrink-0 cursor-pointer items-center rounded-full transition-colors duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4F46E5] ${
        isSmall ? "h-4 w-7" : "h-5 w-9"
      } ${
        checked ? "bg-[#4F46E5]" : "bg-slate-300 dark:bg-neutral-700"
      }`}
    >
      <span
        className={`inline-block rounded-full bg-white shadow-xs transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
          isSmall
            ? `h-3 w-3 ${checked ? "translate-x-3.5" : "translate-x-0.5"}`
            : `h-4 w-4 ${checked ? "translate-x-4.5" : "translate-x-0.5"}`
        }`}
      />
    </button>
  );
}
