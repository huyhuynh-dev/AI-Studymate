"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowLeft, RefreshCw } from "lucide-react";
import DangerZoneSection from "@/components/profile/DangerZoneSection";
import PersonalInfoSection from "@/components/profile/PersonalInfoSection";
import ProfileSidebar from "@/components/profile/ProfileSidebar";
import ProfileSkeleton from "@/components/profile/ProfileSkeleton";
import SecuritySection from "@/components/profile/SecuritySection";
import {
  Button,
  cn,
  focusRing,
  pressFeedback,
  touchTarget,
} from "@/components/profile/shared";
import { ToastViewport } from "@/components/ui/Toast";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useToast } from "@/hooks/useToast";
import { extractUserApiError } from "@/services/users.api";
import type { DeleteAccountInput } from "@/types/user";

export default function ProfilePage() {
  const router = useRouter();
  const {
    user,
    isLoading,
    errorMessage,
    updateProfile,
    uploadAvatar,
    changePassword,
    deleteAccount,
    logout,
    refreshUser,
  } = useCurrentUser();
  const { toast, show, dismiss, pause, resume } = useToast();

  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const handleSavePersonalInfo = async (data: { name: string }) => {
    try {
      await updateProfile({ name: data.name });
      show("success", "Đã cập nhật thông tin cá nhân.");
    } catch (error) {
      show("error", extractUserApiError(error, "Không thể cập nhật thông tin cá nhân."));
      throw error;
    }
  };

  const handleUploadAvatar = async (file: File) => {
    setIsUploadingAvatar(true);
    try {
      await uploadAvatar(file);
      show("success", "Đã cập nhật ảnh đại diện.");
    } catch (error) {
      show("error", extractUserApiError(error, "Không thể tải ảnh đại diện lên hệ thống."));
    } finally {
      setIsUploadingAvatar(false);
    }
  };

  const handleUpdatePassword = async (data: {
    currentPassword?: string;
    newPassword: string;
  }) => {
    try {
      const res = await changePassword(data);
      show("success", res.message || "Cập nhật mật khẩu thành công.");
    } catch (error) {
      show("error", extractUserApiError(error, "Không thể cập nhật mật khẩu."));
      throw error;
    }
  };

  const handleDeleteAccount = async (input: DeleteAccountInput) => {
    try {
      await deleteAccount(input);
      router.replace("/auth/login");
    } catch (error) {
      show("error", extractUserApiError(error, "Không thể xóa tài khoản. Vui lòng thử lại."));
      throw error;
    }
  };

  const handleLogout = async () => {
    setIsLoggingOut(true);
    try {
      await logout();
      router.replace("/auth/login");
    } catch (error) {
      show("error", extractUserApiError(error, "Đăng xuất thất bại. Vui lòng thử lại."));
    } finally {
      setIsLoggingOut(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6">
      <ToastViewport toast={toast} onDismiss={dismiss} onPause={pause} onResume={resume} />
      <div>
        <Link
          href="/home"
          className={cn(
            "inline-flex items-center gap-1.5 rounded-xl border border-line bg-card px-3 text-xs font-medium text-muted shadow-xs hover:bg-well hover:text-action",
            touchTarget,
            pressFeedback,
            focusRing,
          )}
        >
          <ArrowLeft aria-hidden="true" className="size-3.5" />
          Quay lại Không gian học tập
        </Link>
      </div>

      <header className="space-y-1">
        <h1 className="font-heading text-[26px] leading-tight font-bold tracking-tight text-foreground sm:text-3xl">
          Hồ sơ &amp; Cài đặt tài khoản
        </h1>
        <p className="max-w-2xl text-sm text-muted">
          Quản lý thông tin cá nhân, ảnh đại diện, phương thức bảo mật và dữ liệu tài
          khoản AI StudyMate.
        </p>
      </header>

      {errorMessage && !user && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-2xl border border-danger/25 bg-danger-soft p-4 text-sm font-medium text-danger sm:flex-row sm:items-center sm:justify-between"
        >
          <span className="min-w-0 break-words">{errorMessage}</span>
          <Button
            variant="secondary"
            className="shrink-0 self-start sm:self-auto"
            onClick={() => void refreshUser()}
          >
            <RefreshCw aria-hidden="true" className="size-3.5" />
            Thử lại
          </Button>
        </div>
      )}

      {isLoading ? (
        <ProfileSkeleton />
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[290px_minmax(0,1fr)]">
          {/* Cột trái: thẻ danh tính. Mobile/tablet: căn giữa, không dính. */}
          <div className="w-full sm:mx-auto sm:max-w-sm lg:mx-0 lg:max-w-none lg:sticky lg:top-4 lg:max-h-[calc(100dvh-3rem)] lg:self-start lg:overflow-y-auto lg:overscroll-contain">
            <ProfileSidebar
              user={user}
              isUploadingAvatar={isUploadingAvatar}
              isLoggingOut={isLoggingOut}
              onUploadAvatar={handleUploadAvatar}
              onAvatarValidationError={(message) => show("error", message)}
              onLogout={handleLogout}
            />
          </div>

          {/* Cột phải: các nhóm cài đặt */}
          <div className="flex min-w-0 flex-col gap-6">
            <PersonalInfoSection
              defaultName={user?.name ?? ""}
              defaultEmail={user?.email ?? ""}
              emailVerified={user?.isVerified ?? false}
              onSave={handleSavePersonalInfo}
            />
            <SecuritySection
              provider={user?.provider ?? "local"}
              email={user?.email ?? ""}
              isVerified={user?.isVerified ?? false}
              hasPassword={user?.hasPassword ?? true}
              onUpdatePassword={handleUpdatePassword}
            />
            <DangerZoneSection
              email={user?.email ?? ""}
              hasPassword={user?.hasPassword ?? true}
              stats={user?.stats}
              onDeleteAccount={handleDeleteAccount}
            />
          </div>
        </div>
      )}
    </div>
  );
}
