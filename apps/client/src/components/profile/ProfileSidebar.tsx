"use client";

import { useState } from "react";
import Image from "next/image";
import {
  BookOpen,
  Calendar,
  Camera,
  Check,
  Copy,
  FileText,
  Hash,
  Layers,
  Loader2,
  LogOut,
  MessageSquare,
  SquarePen,
} from "lucide-react";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { IconButton } from "@/components/ui/IconButton";
import { Button, Card, Pill, StatTile, cn, pressFeedback } from "./shared";
import type { UserProfile } from "@/types/user";

export interface ProfileSidebarProps {
  user: UserProfile | null;
  isUploadingAvatar?: boolean;
  isLoggingOut?: boolean;
  onUploadAvatar?: (file: File) => Promise<void>;
  onAvatarValidationError?: (message: string) => void;
  onLogout?: () => Promise<void>;
}

const ALLOWED_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);
const MAX_AVATAR_BYTES = 5 * 1024 * 1024;

const STAT_DEFINITIONS = [
  { key: "subjectsCount", label: "Môn học", Icon: BookOpen },
  { key: "conversationsCount", label: "Phiên học", Icon: MessageSquare },
  { key: "documentsCount", label: "Tài liệu", Icon: FileText },
  { key: "flashcardDecksCount", label: "Bộ thẻ", Icon: Layers },
  { key: "quizzesCount", label: "Bài kiểm tra", Icon: SquarePen },
] as const;

function getInitials(name?: string): string {
  if (!name) return "U";
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "U";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function formatCreatedAt(isoDate?: string): string {
  if (!isoDate) return "—";
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return "—";
  return new Intl.DateTimeFormat("vi-VN", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  }).format(parsed);
}

/**
 * Thẻ danh tính: avatar, trạng thái tài khoản, số liệu học tập và lối ra an toàn.
 * Mọi trạng thái đều có nhãn chữ đi kèm màu (không truyền tải thông tin chỉ bằng màu).
 */
export default function ProfileSidebar({
  user,
  isUploadingAvatar = false,
  isLoggingOut = false,
  onUploadAvatar,
  onAvatarValidationError,
  onLogout,
}: ProfileSidebarProps) {
  const [copiedId, setCopiedId] = useState(false);
  const [isLogoutConfirmOpen, setIsLogoutConfirmOpen] = useState(false);
  const [failedAvatarUrl, setFailedAvatarUrl] = useState<string | null>(null);
  const [avatarError, setAvatarError] = useState<string | null>(null);

  const avatarUrl = user?.avatarUrl ?? null;
  const avatarSrc = avatarUrl && failedAvatarUrl !== avatarUrl ? avatarUrl : null;

  const handleCopyId = async () => {
    if (!user?.id) return;
    try {
      await navigator.clipboard.writeText(user.id);
      setCopiedId(true);
      window.setTimeout(() => setCopiedId(false), 2000);
    } catch {
      // Trình duyệt chặn clipboard: giữ im lặng, mã vẫn hiển thị để chọn tay.
    }
  };

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setAvatarError(null);

    if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
      const message = "Vui lòng chọn ảnh định dạng JPG, PNG, WEBP hoặc GIF.";
      setAvatarError(message);
      onAvatarValidationError?.(message);
      return;
    }

    if (file.size > MAX_AVATAR_BYTES) {
      const message = "Dung lượng ảnh đại diện tối đa cho phép là 5MB.";
      setAvatarError(message);
      onAvatarValidationError?.(message);
      return;
    }

    await onUploadAvatar?.(file);
  };

  const handleConfirmLogout = async () => {
    await onLogout?.();
    setIsLogoutConfirmOpen(false);
  };

  const roleLabel = user?.role === "admin" ? "Quản trị viên" : "Thành viên";
  const isActive = user?.isActive !== false;

  return (
    <Card className="flex w-full flex-col items-center gap-4 p-6">
      <div className="relative">
        <div className="relative flex size-24 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-indigo-500 to-violet-600 font-heading text-2xl font-bold text-white shadow-xs">
          {avatarSrc ? (
            <Image
              src={avatarSrc}
              alt=""
              width={96}
              height={96}
              unoptimized
              onError={() => setFailedAvatarUrl(avatarUrl)}
              className="size-full object-cover"
            />
          ) : (
            <span aria-hidden="true">{getInitials(user?.name)}</span>
          )}
          {isUploadingAvatar && (
            <span className="absolute inset-0 flex items-center justify-center bg-black/45">
              <Loader2 aria-hidden="true" className="size-6 animate-spin text-white motion-reduce:animate-none" />
              <span className="sr-only">Đang tải ảnh đại diện lên</span>
            </span>
          )}
        </div>
      </div>

      <label
        className={cn(
          "relative inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-control-line bg-raised px-3 text-xs font-semibold text-foreground",
          "h-11 hover:bg-well sm:h-9",
          pressFeedback,
          "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[#4F46E5]",
          "dark:has-[:focus-visible]:outline-[#A5B4FC]",
          "has-[:disabled]:pointer-events-none has-[:disabled]:opacity-50",
        )}
      >
        {isUploadingAvatar ? (
          <Loader2 aria-hidden="true" className="size-3.5 animate-spin motion-reduce:animate-none" />
        ) : (
          <Camera aria-hidden="true" className="size-3.5" />
        )}
        {isUploadingAvatar ? "Đang tải ảnh…" : "Thay đổi ảnh"}
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          onChange={handleFileChange}
          disabled={!user || isUploadingAvatar}
          aria-invalid={avatarError ? true : undefined}
          aria-describedby={avatarError ? "avatar-upload-error" : undefined}
          className="sr-only"
        />
      </label>

      {avatarError && (
        <p
          id="avatar-upload-error"
          role="alert"
          aria-live="polite"
          className="w-full rounded-xl border border-danger/25 bg-danger-soft px-3 py-2 text-center text-xs font-medium text-danger"
        >
          {avatarError}
        </p>
      )}

      <div className="w-full text-center">
        <p className="truncate font-heading text-base font-bold text-foreground">
          {user?.name || "—"}
        </p>
        <p className="mt-0.5 truncate text-xs text-muted">{user?.email || "—"}</p>
        <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5">
          <Pill tone="accent">{roleLabel}</Pill>
          <Pill
            tone={isActive ? "success" : "neutral"}
            icon={<span aria-hidden="true" className="size-1.5 rounded-full bg-current" />}
          >
            {isActive ? "Đang hoạt động" : "Tạm khóa"}
          </Pill>
        </div>
      </div>

      <div className="grid w-full grid-cols-2 gap-2 border-t border-line pt-4">
        {STAT_DEFINITIONS.map(({ key, label, Icon }, index) => (
          <StatTile
            key={key}
            label={label}
            value={user?.stats[key] ?? 0}
            icon={<Icon className="size-3.5" />}
            className={index === STAT_DEFINITIONS.length - 1 ? "col-span-2" : undefined}
          />
        ))}
      </div>

      <div className="w-full space-y-3 border-t border-line pt-4">
        <div className="flex items-start gap-3">
          <Calendar aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted" />
          <div className="min-w-0">
            <p className="text-xs text-muted">Ngày tạo tài khoản</p>
            <p className="text-sm font-semibold text-foreground">
              {formatCreatedAt(user?.createdAt)}
            </p>
          </div>
        </div>

        {user?.id && (
          <div className="flex items-start gap-3">
            <Hash aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted" />
            <div className="min-w-0 flex-1">
              <p className="text-xs text-muted">Mã định danh (User ID)</p>
              <div className="flex items-center gap-1">
                <p className="min-w-0 truncate font-mono text-xs text-muted">{user.id}</p>
                <IconButton
                  size="sm"
                  isActive={copiedId}
                  label={copiedId ? "Đã sao chép mã định danh" : "Sao chép mã định danh"}
                  onClick={() => void handleCopyId()}
                >
                  {copiedId ? (
                    <Check aria-hidden="true" className="size-3.5" />
                  ) : (
                    <Copy aria-hidden="true" className="size-3.5" />
                  )}
                </IconButton>
              </div>
            </div>
          </div>
        )}

        <span role="status" aria-live="polite" className="sr-only">
          {copiedId ? "Đã sao chép mã định danh tài khoản" : ""}
        </span>
      </div>

      <Button
        variant="secondary"
        className="mt-1 w-full"
        isLoading={isLoggingOut}
        onClick={() => setIsLogoutConfirmOpen(true)}
      >
        {isLoggingOut ? "Đang đăng xuất…" : "Đăng xuất tài khoản"}
      </Button>

      <ConfirmDialog
        isOpen={isLogoutConfirmOpen}
        title="Đăng xuất khỏi thiết bị này?"
        subtitle="Bạn sẽ cần đăng nhập lại để tiếp tục học"
        description="Dữ liệu đã lưu trên máy chủ vẫn được giữ nguyên. Phiên làm việc hiện tại trên trình duyệt sẽ kết thúc ngay sau khi bạn xác nhận."
        confirmLabel="Đăng xuất"
        pendingLabel="Đang đăng xuất…"
        tone="primary"
        confirmIcon={<LogOut aria-hidden="true" className="size-3.5" />}
        onClose={() => setIsLogoutConfirmOpen(false)}
        onConfirm={handleConfirmLogout}
      />
    </Card>
  );
}

export { ProfileSidebar };
