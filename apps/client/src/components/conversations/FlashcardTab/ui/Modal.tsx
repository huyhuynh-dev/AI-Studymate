"use client";

import { X } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { IconButton } from "./IconButton";
import { cx, FONT_HEADING, GLASS_MODAL, SHADOW_3, SQUIRCLE } from "./tokens";

const SIZES = { sm: "max-w-sm", md: "max-w-lg", lg: "max-w-2xl" } as const;

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not(:disabled)",
  "input:not(:disabled)",
  "select:not(:disabled)",
  "textarea:not(:disabled)",
  "[tabindex]:not([tabindex='-1'])",
].join(", ");

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  description?: string;
  size?: keyof typeof SIZES;
  footer?: ReactNode;
  /** Không vẽ header mặc định (dùng cho hộp thoại xác nhận) */
  bare?: boolean;
  children: ReactNode;
}

export function Modal({ open, onClose, title, description, size = "md", footer, bare, children }: ModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const titleId = useId();
  const descId = useId();

  useEffect(() => {
    if (!open) return;

    previousFocusRef.current = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const focusTimer = window.requestAnimationFrame(() => {
      dialogRef.current?.focus();
    });

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
        return;
      }

      if (e.key === "Tab" && dialogRef.current) {
        const focusable = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
        ).filter((el) => el.offsetParent !== null || el === document.activeElement);

        if (focusable.length === 0) {
          e.preventDefault();
          dialogRef.current.focus();
          return;
        }

        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        const active = document.activeElement as HTMLElement | null;

        if (e.shiftKey) {
          if (!active || active === first || !dialogRef.current.contains(active)) {
            e.preventDefault();
            last.focus();
          }
        } else if (!active || active === last || !dialogRef.current.contains(active)) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener("keydown", onKey);
    return () => {
      window.cancelAnimationFrame(focusTimer);
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
      previousFocusRef.current?.focus?.();
    };
  }, [open, onClose]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 overscroll-contain">
      {/* Dimming scrim (không chồng 2 lớp backdrop-blur lên GLASS_MODAL) */}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-black/45 animate-in fade-in duration-150 motion-reduce:animate-none"
        onClick={onClose}
      />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        aria-label={title ? undefined : "Hộp thoại"}
        aria-describedby={description ? descId : undefined}
        tabIndex={-1}
        style={SQUIRCLE}
        className={cx(
          GLASS_MODAL,
          SHADOW_3,
          "relative flex max-h-[90dvh] w-full flex-col rounded-[24px] outline-none overscroll-contain animate-in fade-in zoom-in-95 duration-200 motion-reduce:animate-none",
          SIZES[size]
        )}
      >
        {bare ? (
          <div className="overflow-y-auto overscroll-contain p-6">{children}</div>
        ) : (
          <>
            <div className="flex items-start justify-between gap-4 border-b border-black/[0.06] dark:border-white/[0.08] px-6 py-4">
              <div>
                <h2 id={titleId} className={cx(FONT_HEADING, "text-lg font-bold text-neutral-900 dark:text-white")}>{title}</h2>
                {description && <p id={descId} className="mt-0.5 text-[13px] text-neutral-500 dark:text-neutral-400">{description}</p>}
              </div>
              <IconButton label="Đóng" onClick={onClose}>
                <X aria-hidden="true" className="h-4 w-4" />
              </IconButton>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 py-5">{children}</div>
            {footer && (
              <div className="border-t border-black/[0.06] dark:border-white/[0.08] px-6 py-4">
                {footer}
              </div>
            )}
          </>
        )}
      </div>
    </div>,
    document.body
  );
}
