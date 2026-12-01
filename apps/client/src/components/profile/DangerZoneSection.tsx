"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { AlertTriangle, Trash2 } from "lucide-react";
import { Button, IconTile, PasswordField, Pill, SectionCard, TextField } from "./shared";
import type { DeleteAccountInput, UserAccountStats } from "@/types/user";

export interface DangerZoneSectionProps {
  email?: string;
  hasPassword?: boolean;
  stats?: UserAccountStats;
  onDeleteAccount?: (input: DeleteAccountInput) => Promise<void>;
}

/**
 * Vùng nguy hiểm: không dùng đỏ đặc ở trạng thái nghỉ, yêu cầu xác nhận hai lớp
 * (mở panel → nhập mật khẩu/email) và liệt kê rõ dữ liệu sẽ mất.
 */
export default function DangerZoneSection({
  email = "",
  hasPassword = true,
  stats,
  onDeleteAccount,
}: DangerZoneSectionProps) {
  const [isConfirming, setIsConfirming] = useState(false);
  const [confirmInput, setConfirmInput] = useState("");
  const [isDeleting, setIsDeleting] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const panelTitleId = useId();

  useEffect(() => {
    if (!isConfirming) return;
    const frame = window.requestAnimationFrame(() => inputRef.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, [isConfirming]);

  const lossItems = [
    `${stats?.subjectsCount ?? 0} môn học cùng toàn bộ tài liệu đã tải lên`,
    `${stats?.conversationsCount ?? 0} phiên hội thoại AI và tóm tắt bài giảng`,
    `${stats?.flashcardDecksCount ?? 0} bộ thẻ ghi nhớ kèm tiến độ ôn tập SM-2`,
    `${stats?.quizzesCount ?? 0} bài kiểm tra cùng lịch sử làm bài`,
  ];

  const handleCancel = () => {
    setIsConfirming(false);
    setConfirmInput("");
    setValidationError(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isDeleting) return;

    const trimmed = confirmInput.trim();
    if (hasPassword && !trimmed) {
      setValidationError("Vui lòng nhập mật khẩu hiện tại để xác nhận xoá tài khoản.");
      inputRef.current?.focus();
      return;
    }
    if (!hasPassword && trimmed.toLowerCase() !== email.trim().toLowerCase()) {
      setValidationError(`Vui lòng nhập chính xác địa chỉ email (${email}) để xác nhận.`);
      inputRef.current?.focus();
      return;
    }

    setValidationError(null);
    setIsDeleting(true);
    try {
      await onDeleteAccount?.(
        hasPassword ? { currentPassword: trimmed } : { confirmEmail: trimmed },
      );
    } catch {
      // Trang cha đã thông báo lỗi qua toast; giữ panel mở để người dùng thử lại.
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <SectionCard
      id="danger-zone"
      title="Vùng nguy hiểm"
      description="Thao tác dưới đây xoá vĩnh viễn dữ liệu học tập và không thể khôi phục."
      tone="danger"
      leading={
        <IconTile tone="danger">
          <AlertTriangle className="size-5" />
        </IconTile>
      }
      action={<Pill tone="danger">Không thể hoàn tác</Pill>}
    >
      <div className="px-6 pb-6">
        <div className="rounded-2xl border border-line bg-well p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <p className="font-heading text-sm font-semibold text-foreground">
                Xoá tài khoản vĩnh viễn
              </p>
              <p className="mt-1 text-xs text-muted">
                Mọi môn học, tài liệu, tóm tắt AI, bộ thẻ và lịch sử kiểm tra sẽ bị xoá
                hoàn toàn khỏi hệ thống.
              </p>
            </div>
            {!isConfirming && (
              <Button
                variant="danger-quiet"
                className="shrink-0"
                onClick={() => setIsConfirming(true)}
              >
                <Trash2 aria-hidden="true" className="size-4" />
                Xoá tài khoản
              </Button>
            )}
          </div>

          {isConfirming && (
            <form
              onSubmit={handleSubmit}
              noValidate
              aria-labelledby={panelTitleId}
              className="mt-4 rounded-2xl border border-danger/30 bg-card p-4"
            >
              <h3 id={panelTitleId} className="font-heading text-sm font-semibold text-danger">
                Xác nhận xoá vĩnh viễn
              </h3>
              <p className="mt-1 text-xs text-muted">
                Hành động này không thể hoàn tác. Dữ liệu sau sẽ bị xoá khỏi hệ thống:
              </p>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-muted">
                {lossItems.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>

              <div className="mt-3">
                {hasPassword ? (
                  <PasswordField
                    ref={inputRef}
                    label="Mật khẩu hiện tại"
                    revealName="mật khẩu xác nhận xoá"
                    name="confirm-password"
                    autoComplete="current-password"
                    value={confirmInput}
                    onChange={(event) => {
                      setConfirmInput(event.target.value);
                      if (validationError) setValidationError(null);
                    }}
                    error={validationError ?? undefined}
                    hint="Nhập mật khẩu đang đăng nhập để xác nhận danh tính."
                  />
                ) : (
                  <TextField
                    ref={inputRef}
                    label="Địa chỉ email xác nhận"
                    name="confirm-email"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    spellCheck={false}
                    value={confirmInput}
                    onChange={(event) => {
                      setConfirmInput(event.target.value);
                      if (validationError) setValidationError(null);
                    }}
                    error={validationError ?? undefined}
                    hint={`Nhập chính xác “${email}” để xác nhận.`}
                  />
                )}
              </div>

              <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-end">
                <Button variant="secondary" onClick={handleCancel}>
                  Huỷ bỏ
                </Button>
                <Button type="submit" variant="danger" isLoading={isDeleting}>
                  {isDeleting ? "Đang xoá…" : "Xác nhận xoá vĩnh viễn"}
                </Button>
              </div>
            </form>
          )}
        </div>
      </div>
    </SectionCard>
  );
}

export { DangerZoneSection };
