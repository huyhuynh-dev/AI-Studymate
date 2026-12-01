"use client";

import { useRef, useState, type FormEvent } from "react";
import { Info, Lock, Mail } from "lucide-react";
import { evaluatePasswordStrength, validatePasswordPolicy } from "@/lib/password-policy";
import {
  Button,
  IconTile,
  PasswordField,
  Pill,
  Row,
  RowGroup,
  SectionCard,
  cn,
} from "./shared";

export interface SecuritySectionProps {
  provider?: string | null;
  email?: string;
  isVerified?: boolean;
  hasPassword?: boolean;
  onUpdatePassword?: (data: {
    currentPassword?: string;
    newPassword: string;
  }) => Promise<void>;
}

interface FieldErrors {
  current?: string;
  next?: string;
  confirm?: string;
}

const STRENGTH_SEGMENTS = [0, 1, 2, 3] as const;

const STRENGTH_TONES = {
  empty: { text: "text-muted", filled: 0 },
  weak: { text: "text-danger", filled: 1 },
  medium: { text: "text-warning", filled: 2 },
  strong: { text: "text-success", filled: 4 },
} as const;

function GoogleGlyph() {
  return (
    <svg viewBox="0 0 24 24" className="size-4" aria-hidden="true">
      <path
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
        fill="#4285F4"
      />
      <path
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
        fill="#34A853"
      />
      <path
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
        fill="#FBBC05"
      />
      <path
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
        fill="#EA4335"
      />
    </svg>
  );
}

/**
 * Bảo mật & phương thức đăng nhập.
 * Mỗi field mật khẩu có lỗi riêng, liên kết bằng aria-describedby và tự focus
 * vào field sai đầu tiên khi submit.
 */
export default function SecuritySection({
  provider = "local",
  email = "",
  isVerified = false,
  hasPassword = true,
  onUpdatePassword,
}: SecuritySectionProps) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [nextPassword, setNextPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [isUpdating, setIsUpdating] = useState(false);
  const currentRef = useRef<HTMLInputElement>(null);
  const nextRef = useRef<HTMLInputElement>(null);
  const confirmRef = useRef<HTMLInputElement>(null);

  const isGoogleProvider = provider === "google";
  const strength = evaluatePasswordStrength(nextPassword);
  const strengthTone = STRENGTH_TONES[strength.level];

  const clearError = (key: keyof FieldErrors) =>
    setErrors((previous) => (previous[key] ? { ...previous, [key]: undefined } : previous));

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isUpdating) return;

    const nextErrors: FieldErrors = {
      current:
        hasPassword && !currentPassword ? "Vui lòng nhập mật khẩu hiện tại." : undefined,
      next: !nextPassword
        ? "Vui lòng nhập mật khẩu mới."
        : (validatePasswordPolicy(nextPassword, { email }) ?? undefined),
      confirm: !confirmPassword
        ? "Vui lòng nhập lại mật khẩu mới."
        : nextPassword !== confirmPassword
          ? "Mật khẩu xác nhận không khớp với mật khẩu mới."
          : undefined,
    };
    setErrors(nextErrors);

    if (nextErrors.current) {
      currentRef.current?.focus();
      return;
    }
    if (nextErrors.next) {
      nextRef.current?.focus();
      return;
    }
    if (nextErrors.confirm) {
      confirmRef.current?.focus();
      return;
    }

    setIsUpdating(true);
    try {
      await onUpdatePassword?.({
        ...(hasPassword ? { currentPassword } : {}),
        newPassword: nextPassword,
      });
      setCurrentPassword("");
      setNextPassword("");
      setConfirmPassword("");
      setErrors({});
    } catch {
      // Trang cha đã hiển thị toast lỗi; giữ nguyên dữ liệu người dùng đã nhập.
    } finally {
      setIsUpdating(false);
    }
  };

  return (
    <SectionCard
      id="security"
      title="Bảo mật & phương thức đăng nhập"
      description="Kiểm tra cách bạn đăng nhập và cập nhật mật khẩu truy cập tài khoản."
      leading={
        <IconTile tone="warning">
          <Lock className="size-5" />
        </IconTile>
      }
    >
      <RowGroup>
        <Row
          label={isGoogleProvider ? "Đăng nhập qua Google" : "Đăng nhập bằng Email & mật khẩu"}
          description={email || "—"}
          leading={
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-line bg-card">
              {isGoogleProvider ? (
                <GoogleGlyph />
              ) : (
                <Mail aria-hidden="true" className="size-4 text-muted" />
              )}
            </span>
          }
        >
          <Pill tone={isVerified ? "success" : "warning"}>
            {isVerified ? "Đã xác thực" : "Chưa xác thực"}
          </Pill>
        </Row>
      </RowGroup>

      <form onSubmit={handleSubmit} noValidate className="space-y-4 px-6 py-5">
        <div>
          <h3 className="font-heading text-sm font-semibold text-foreground">
            {hasPassword ? "Đổi mật khẩu tài khoản" : "Thiết lập mật khẩu đăng nhập"}
          </h3>
          <p className="mt-1 text-xs text-muted">
            {hasPassword
              ? "Xác nhận mật khẩu hiện tại trước khi đổi sang mật khẩu mới an toàn hơn."
              : "Tài khoản Google chưa có mật khẩu riêng. Thiết lập mật khẩu để có thể đăng nhập trực tiếp bằng email."}
          </p>
        </div>

        {hasPassword && (
          <PasswordField
            ref={currentRef}
            label="Mật khẩu hiện tại"
            revealName="mật khẩu hiện tại"
            name="current-password"
            autoComplete="current-password"
            value={currentPassword}
            onChange={(event) => {
              setCurrentPassword(event.target.value);
              clearError("current");
            }}
            error={errors.current}
          />
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <PasswordField
              ref={nextRef}
              label="Mật khẩu mới"
              revealName="mật khẩu mới"
              name="new-password"
              autoComplete="new-password"
              value={nextPassword}
              onChange={(event) => {
                setNextPassword(event.target.value);
                clearError("next");
              }}
              hint="Tối thiểu 8 ký tự, gồm chữ cái và chữ số."
              error={errors.next}
            />
            <div className="flex items-center gap-2">
              <div className="flex flex-1 gap-1" aria-hidden="true">
                {STRENGTH_SEGMENTS.map((segment) => (
                  <span
                    key={segment}
                    className={cn(
                      "h-1 flex-1 rounded-full",
                      segment < strengthTone.filled
                        ? strength.level === "weak"
                          ? "bg-danger"
                          : strength.level === "medium"
                            ? "bg-warning"
                            : "bg-success"
                        : "bg-well",
                    )}
                  />
                ))}
              </div>
              <span className={cn("text-xs font-medium", strengthTone.text)}>
                {strength.text}
              </span>
            </div>
          </div>

          <PasswordField
            ref={confirmRef}
            label="Xác nhận mật khẩu mới"
            revealName="mật khẩu xác nhận"
            name="confirm-password"
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(event) => {
              setConfirmPassword(event.target.value);
              clearError("confirm");
            }}
            error={errors.confirm}
          />
        </div>

        <p className="flex items-start gap-1.5 text-xs text-muted">
          <Info aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-info" />
          Mật khẩu không được chứa email hoặc tên của bạn; passphrase từ 15 ký tự cũng
          được chấp nhận.
        </p>

        <div className="flex justify-end">
          <Button type="submit" variant="primary" isLoading={isUpdating}>
            {isUpdating
              ? "Đang cập nhật…"
              : hasPassword
                ? "Cập nhật mật khẩu"
                : "Thiết lập mật khẩu"}
          </Button>
        </div>
      </form>
    </SectionCard>
  );
}

export { SecuritySection };
