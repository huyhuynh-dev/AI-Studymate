"use client";

import React from "react";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";

export interface DeleteConversationModalProps {
  isOpen: boolean;
  conversationTitle?: string;
  onClose: () => void;
  onConfirm?: () => Promise<void> | void;
}

export default function DeleteConversationModal({
  isOpen,
  conversationTitle,
  onClose,
  onConfirm,
}: DeleteConversationModalProps) {
  if (!isOpen) return null;

  return (
    <ConfirmDialog
      isOpen={isOpen}
      title="Xóa phiên học"
      subtitle="Hành động này không thể hoàn tác"
      confirmLabel="Xác nhận xóa"
      pendingLabel="Đang xóa…"
      description={
        <>
          Bạn có chắc chắn muốn xóa phiên học{" "}
          {conversationTitle ? (
            <span className="font-bold text-[#0B1C30] dark:text-white break-words">
              &ldquo;{conversationTitle}&rdquo;
            </span>
          ) : (
            "này"
          )}
          ? Tất cả tin nhắn và tài liệu liên quan sẽ bị xóa vĩnh viễn khỏi danh sách.
        </>
      }
      onClose={onClose}
      onConfirm={async () => {
        await onConfirm?.();
        onClose();
      }}
    />
  );
}
