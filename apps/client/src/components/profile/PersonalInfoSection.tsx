"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Pencil, User } from "lucide-react";
import { Button, IconTile, Pill, SectionCard, TextField } from "./shared";

export interface PersonalInfoSectionProps {
  defaultName?: string;
  defaultEmail?: string;
  emailVerified?: boolean;
  onSave?: (data: { name: string }) => Promise<void>;
}

/**
 * Thông tin cá nhân: mặc định ở chế độ đọc, chuyển sang form khi người dùng
 * chủ động chọn "Chỉnh sửa" để tránh nhầm lẫn giữa hiển thị và nhập liệu.
 */
export default function PersonalInfoSection({
  defaultName = "",
  defaultEmail = "",
  emailVerified = false,
  onSave,
}: PersonalInfoSectionProps) {
  const [name, setName] = useState(defaultName);
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const editButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isEditing) return;
    nameInputRef.current?.focus();
    nameInputRef.current?.select();
  }, [isEditing]);

  const closeEditor = () => {
    setName(defaultName);
    setValidationError(null);
    setIsEditing(false);
    window.requestAnimationFrame(() => editButtonRef.current?.focus());
  };

  const handleStartEdit = () => {
    setName(defaultName);
    setValidationError(null);
    setIsEditing(true);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSaving) return;

    const trimmed = name.trim();
    if (trimmed.length < 2) {
      setValidationError("Họ và tên phải có ít nhất 2 ký tự.");
      nameInputRef.current?.focus();
      return;
    }
    if (trimmed.length > 100) {
      setValidationError("Họ và tên không được vượt quá 100 ký tự.");
      nameInputRef.current?.focus();
      return;
    }

    setValidationError(null);
    setIsSaving(true);
    try {
      await onSave?.({ name: trimmed });
      closeEditor();
    } catch {
      // Trang cha đã thông báo lỗi qua toast; giữ nguyên chế độ chỉnh sửa.
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <SectionCard
      id="personal-info"
      title="Thông tin cá nhân"
      description="Danh xưng hiển thị và trạng thái xác thực email của bạn."
      leading={
        <IconTile>
          <User className="size-5" />
        </IconTile>
      }
      action={isEditing ? <Pill tone="accent">Đang chỉnh sửa</Pill> : undefined}
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-5 px-6 pb-6">
        <TextField
          ref={nameInputRef}
          label="Họ và tên"
          badge={<span className="text-xs text-muted">Bắt buộc</span>}
          name="name"
          autoComplete="name"
          maxLength={100}
          value={isEditing ? name : defaultName}
          readOnly={!isEditing}
          onChange={(event) => {
            setName(event.target.value);
            if (validationError) setValidationError(null);
          }}
          hint={
            isEditing
              ? "Tên hiển thị trên không gian học tập và các học liệu cá nhân."
              : "Chọn “Chỉnh sửa” để thay đổi tên hiển thị."
          }
          error={validationError ?? undefined}
        />

        <TextField
          label="Địa chỉ Email"
          badge={
            <Pill tone={emailVerified ? "success" : "warning"}>
              {emailVerified ? "Đã xác thực" : "Chưa xác thực"}
            </Pill>
          }
          name="email"
          type="email"
          autoComplete="email"
          value={defaultEmail}
          readOnly
          hint="Email định danh dùng để đăng nhập và khôi phục tài khoản (không thể thay đổi)."
        />

        <div className="flex flex-col gap-2 pt-1 sm:flex-row sm:justify-end">
          {isEditing ? (
            <>
              <Button variant="secondary" onClick={closeEditor}>
                Hủy
              </Button>
              <Button
                type="submit"
                variant="primary"
                isLoading={isSaving}
                className="sm:min-w-36"
              >
                {isSaving ? "Đang lưu…" : "Lưu thay đổi"}
              </Button>
            </>
          ) : (
            <Button ref={editButtonRef} variant="primary" onClick={handleStartEdit}>
              <Pencil aria-hidden="true" className="size-4" />
              Chỉnh sửa
            </Button>
          )}
        </div>
      </form>
    </SectionCard>
  );
}

export { PersonalInfoSection };
