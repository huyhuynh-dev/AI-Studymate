"use client";

import React from "react";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import type { ChatSessionItem } from "../types";

interface ConfirmDeleteDialogProps {
  /** null = đóng hộp thoại */
  session: ChatSessionItem | null;
  onCancel: () => void;
  /** Ném lỗi nếu xóa thất bại – hộp thoại giữ nguyên và báo lỗi */
  onConfirm: () => Promise<void>;
}

/**
 * Bọc ConfirmDialog dùng chung ([D-06]) để đảm bảo ModalShell focus trap,
 * Escape, overscroll-contain và khôi phục focus đồng bộ toàn ứng dụng.
 */
export function ConfirmDeleteDialog({
  session,
  onCancel,
  onConfirm,
}: ConfirmDeleteDialogProps) {
  return (
    <ConfirmDialog
      isOpen={Boolean(session)}
      title="Xóa đoạn chat này?"
      subtitle="Hành động này không thể hoàn tác"
      description={
        session ? (
          <>
            <span className="font-bold text-[#0B1C30] dark:text-white wrap-break-word">
              “{session.title}”
            </span>{" "}
            sẽ bị xóa vĩnh viễn cùng toàn bộ tin nhắn.
          </>
        ) : null
      }
      confirmLabel="Xóa đoạn chat"
      pendingLabel="Đang xóa…"
      cancelLabel="Hủy"
      tone="danger"
      onClose={onCancel}
      onConfirm={onConfirm}
    />
  );
}
