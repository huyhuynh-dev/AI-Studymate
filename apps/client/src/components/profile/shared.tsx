"use client";

/**
 * Primitives dùng chung cho thư mục profile (design system nội bộ).
 * Chỉ dùng design tokens đã khai báo trong globals.css nên Light/Dark đồng bộ
 * tự động, không phải lặp cặp `dark:` ở từng phần tử.
 */

import {
  useId,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type Ref,
} from "react";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { IconButton } from "@/components/ui/IconButton";

export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

/* ───────────────────── Hợp đồng tương tác dùng chung ───────────────────── */

/** Viền focus nhìn rõ trên cả hai theme (≥ 3:1). */
export const focusRing =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4F46E5] dark:focus-visible:outline-[#A5B4FC]";

/** Chỉ animate thuộc tính rẻ cho compositor + tôn trọng prefers-reduced-motion. */
export const pressFeedback =
  "transition-[background-color,border-color,color,box-shadow,transform] duration-150 ease-apple motion-reduce:transition-none active:scale-[0.98] motion-reduce:active:scale-100";

/** Vùng chạm tối thiểu 44px trên mobile, 36px từ desktop. */
export const touchTarget = "min-h-11 sm:min-h-9";

/* ───────────────────────────── IconTile ───────────────────────────── */

export type IconTileTone = "accent" | "success" | "warning" | "danger" | "neutral";

const ICON_TILE_TONES: Record<IconTileTone, string> = {
  accent: "bg-info-soft text-info",
  success: "bg-success-soft text-success",
  warning: "bg-warning-soft text-warning",
  danger: "bg-danger-soft text-danger",
  neutral: "bg-well text-muted",
};

/** Ô vuông chứa icon ở phần đầu thẻ — trang trí thuần tuý nên ẩn với AT. */
export function IconTile({
  tone = "accent",
  className,
  children,
}: {
  tone?: IconTileTone;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "flex size-10 shrink-0 items-center justify-center rounded-xl",
        ICON_TILE_TONES[tone],
        className,
      )}
    >
      {children}
    </div>
  );
}

/* ────────────────────────────── Button ────────────────────────────── */

export type ButtonVariant =
  | "primary"
  | "secondary"
  | "tertiary"
  | "danger"
  | "danger-quiet";

export type ButtonSize = "md" | "sm";

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary: "bg-action text-white shadow-xs hover:bg-action-hover",
  secondary: "border border-control-line bg-raised text-foreground hover:bg-well",
  tertiary: "text-action hover:bg-action/10",
  danger: "bg-action-danger text-white shadow-xs hover:bg-action-danger-hover",
  "danger-quiet": "border border-danger/35 bg-danger-soft text-danger hover:border-danger/60",
};

const BUTTON_SIZES: Record<ButtonSize, string> = {
  md: "px-4 text-sm",
  sm: "px-3 text-xs",
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  isLoading?: boolean;
  ref?: Ref<HTMLButtonElement>;
}

/**
 * Nút chuẩn: cao 44px (mobile) / 36px (desktop), phản hồi nhấn rõ, focus-visible
 * nhìn thấy được và spinner thay cho icon khi đang xử lý.
 */
export function Button({
  variant = "secondary",
  size = "md",
  isLoading = false,
  disabled,
  className,
  type = "button",
  children,
  ref,
  ...rest
}: ButtonProps) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || isLoading}
      aria-busy={isLoading || undefined}
      className={cn(
        "inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl font-semibold whitespace-nowrap",
        touchTarget,
        BUTTON_SIZES[size],
        pressFeedback,
        focusRing,
        "disabled:pointer-events-none",
        isLoading ? "disabled:opacity-70" : "disabled:opacity-40",
        BUTTON_VARIANTS[variant],
        className,
      )}
      {...rest}
    >
      {isLoading && (
        <Loader2 aria-hidden="true" className="size-4 animate-spin motion-reduce:animate-none" />
      )}
      {children}
    </button>
  );
}

/* ─────────────────────────────── Pill ─────────────────────────────── */

export type PillTone = "success" | "warning" | "danger" | "neutral" | "accent";

const PILL_TONES: Record<PillTone, string> = {
  success: "bg-success-soft text-success",
  warning: "bg-warning-soft text-warning",
  danger: "bg-danger-soft text-danger",
  neutral: "bg-well text-muted",
  accent: "bg-info-soft text-info",
};

export function Pill({
  tone = "neutral",
  icon,
  children,
}: {
  tone?: PillTone;
  icon?: ReactNode;
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium",
        PILL_TONES[tone],
      )}
    >
      {icon}
      {children}
    </span>
  );
}

/* ──────────────────────── Card / SectionCard ──────────────────────── */

export function Card({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "rounded-3xl border border-line bg-card shadow-[0_1px_2px_rgba(11,28,48,0.04)] dark:shadow-none",
        className,
      )}
    >
      {children}
    </div>
  );
}

/**
 * Thẻ nhóm kiểu iOS "inset grouped": tiêu đề có slot icon/hành động,
 * nội dung do nơi gọi quyết định (form, danh sách hàng, ...).
 */
export function SectionCard({
  id,
  title,
  description,
  leading,
  action,
  tone = "default",
  children,
}: {
  id: string;
  title: string;
  description?: string;
  leading?: ReactNode;
  action?: ReactNode;
  tone?: "default" | "danger";
  children: ReactNode;
}) {
  const titleId = `${id}-title`;
  return (
    <section
      id={id}
      aria-labelledby={titleId}
      className={cn(
        "overflow-hidden rounded-3xl border bg-card shadow-[0_1px_2px_rgba(11,28,48,0.04)] dark:shadow-none",
        tone === "danger" ? "border-danger/25" : "border-line",
      )}
    >
      <header className="flex items-start justify-between gap-4 px-6 pt-6 pb-4">
        <div className="flex min-w-0 items-center gap-3">
          {leading}
          <div className="min-w-0">
            <h2
              id={titleId}
              className="font-heading text-lg leading-tight font-semibold tracking-tight text-foreground"
            >
              {title}
            </h2>
            {description && <p className="mt-1 text-sm text-muted">{description}</p>}
          </div>
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </header>
      {children}
    </section>
  );
}

/* ────────────────────────── RowGroup / Row ────────────────────────── */

export function RowGroup({ children }: { children: ReactNode }) {
  return <div className="divide-y divide-line border-t border-line">{children}</div>;
}

/** Hàng "nhãn trái – giá trị/hành động phải"; xếp dọc trên mobile. */
export function Row({
  label,
  description,
  leading,
  children,
}: {
  label: string;
  description?: ReactNode;
  leading?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 px-6 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
      <div className="flex min-w-0 items-center gap-3">
        {leading}
        <div className="min-w-0">
          <p className="text-sm font-medium text-foreground">{label}</p>
          {description && (
            <p className="mt-0.5 text-sm break-words text-muted">{description}</p>
          )}
        </div>
      </div>
      {children && <div className="min-w-0 sm:shrink-0">{children}</div>}
    </div>
  );
}

/* ──────────────────────────── StatTile ────────────────────────────── */

export function StatTile({
  label,
  value,
  icon,
  className,
}: {
  label: string;
  value: ReactNode;
  icon: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("rounded-xl bg-well p-2.5", className)}>
      <div className="flex items-center gap-1.5 text-xs text-muted">
        <span aria-hidden="true" className="flex shrink-0 items-center">
          {icon}
        </span>
        <span className="truncate">{label}</span>
      </div>
      <p className="mt-1 font-heading text-base font-bold text-foreground tabular-nums">
        {value}
      </p>
    </div>
  );
}

/* ───────────────────────────── TextField ──────────────────────────── */

export interface TextFieldProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "id"> {
  label: string;
  hint?: string;
  error?: string;
  /** Nhãn phụ ở góc phải (ví dụ: Bắt buộc, Đã xác thực). */
  badge?: ReactNode;
  trailing?: ReactNode;
  ref?: Ref<HTMLInputElement>;
}

const INPUT_CLASS = [
  "h-11 w-full rounded-xl border border-control-line bg-well px-4 text-base text-foreground sm:text-sm",
  "transition-[border-color,background-color,box-shadow] duration-150 ease-apple motion-reduce:transition-none",
  "placeholder:text-muted hover:border-muted/60",
  "focus-visible:border-[#4F46E5] focus-visible:bg-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4F46E5]",
  "dark:focus-visible:border-[#A5B4FC] dark:focus-visible:outline-[#A5B4FC]",
  "read-only:cursor-default read-only:text-muted disabled:cursor-not-allowed disabled:opacity-60",
  "aria-invalid:border-danger",
].join(" ");

export function TextField({
  label,
  hint,
  error,
  badge,
  trailing,
  className,
  ref,
  ...input
}: TextFieldProps) {
  const id = useId();
  const messageId = `${id}-message`;
  const message = error ?? hint;

  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-sm font-medium text-foreground">
          {label}
        </label>
        {badge}
      </div>
      <div className="relative">
        <input
          ref={ref}
          id={id}
          aria-invalid={error ? true : undefined}
          aria-describedby={message ? messageId : undefined}
          className={cn(INPUT_CLASS, trailing ? "pr-12" : false, className)}
          {...input}
        />
        {trailing && (
          <div className="absolute inset-y-0 right-1 flex items-center">{trailing}</div>
        )}
      </div>
      {message && (
        <p
          id={messageId}
          role={error ? "alert" : undefined}
          className={cn("mt-1.5 text-xs", error ? "font-medium text-danger" : "text-muted")}
        >
          {message}
        </p>
      )}
    </div>
  );
}

/* ─────────────────────────── PasswordField ─────────────────────────── */

export interface PasswordFieldProps extends Omit<TextFieldProps, "type" | "trailing"> {
  /** Tên field dùng cho nhãn của nút ẩn/hiện, ví dụ "mật khẩu hiện tại". */
  revealName?: string;
}

/** Field mật khẩu tự quản lý trạng thái ẩn/hiện và nhãn trợ năng của nút mắt. */
export function PasswordField({ revealName = "mật khẩu", ...props }: PasswordFieldProps) {
  const [revealed, setRevealed] = useState(false);

  return (
    <TextField
      {...props}
      type={revealed ? "text" : "password"}
      trailing={
        <IconButton
          size="sm"
          label={`${revealed ? "Ẩn" : "Hiện"} ${revealName}`}
          isActive={revealed}
          aria-pressed={revealed}
          onClick={() => setRevealed((current) => !current)}
        >
          {revealed ? (
            <EyeOff aria-hidden="true" className="size-4" />
          ) : (
            <Eye aria-hidden="true" className="size-4" />
          )}
        </IconButton>
      }
    />
  );
}
