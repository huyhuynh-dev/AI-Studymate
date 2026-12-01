"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, CheckCircle2, X } from "lucide-react";
import { IconButton } from "./IconButton";
import type { ToastPhase, ToastVariant } from "@/hooks/useToast";

export interface ToastViewportProps {
  toast: {
    id: number;
    variant: ToastVariant;
    message: string;
    phase: ToastPhase;
  } | null;
  onDismiss: () => void;
  onPause: () => void;
  onResume: () => void;
}

const TONE_CLASSES: Record<ToastVariant, string> = {
  success: "border-success/30 bg-success-soft text-success",
  error: "border-danger/30 bg-danger-soft text-danger",
};

/**
 * Toast toàn cục: portal ở góc dưới, không chặn tương tác, contrast đạt AA,
 * tự tạm dừng đồng hồ khi người dùng hover/focus.
 */
export function ToastViewport({ toast, onDismiss, onPause, onResume }: ToastViewportProps) {
  const [isMounted, setIsMounted] = useState(false);

  useEffect(() => {
    setIsMounted(true);
  }, []);

  if (!isMounted || !toast) return null;

  const isError = toast.variant === "error";

  return createPortal(
    <div className="pointer-events-none fixed inset-x-4 bottom-[max(1.25rem,env(safe-area-inset-bottom))] z-[70] flex sm:inset-x-auto sm:right-6 sm:bottom-6">
      <div
        key={toast.id}
        role={isError ? "alert" : "status"}
        aria-atomic="true"
        onMouseEnter={onPause}
        onMouseLeave={onResume}
        onFocus={onPause}
        onBlur={onResume}
        className={[
          "pointer-events-auto flex w-full items-start gap-2.5 rounded-2xl border px-4 py-3 text-sm font-medium shadow-lg backdrop-blur-md",
          "sm:w-[min(24rem,calc(100vw-2rem))]",
          "transition-[opacity,transform] duration-200 ease-apple motion-reduce:transition-none",
          TONE_CLASSES[toast.variant],
          toast.phase === "visible" ? "translate-y-0 opacity-100" : "translate-y-1 opacity-0",
        ].join(" ")}
      >
        {isError ? (
          <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        ) : (
          <CheckCircle2 aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        )}
        <span className="min-w-0 flex-1 break-words">{toast.message}</span>
        <IconButton size="sm" label="Đóng thông báo" onClick={onDismiss} className="-mt-1 -mr-1.5">
          <X aria-hidden="true" className="size-4" />
        </IconButton>
      </div>
    </div>,
    document.body,
  );
}
