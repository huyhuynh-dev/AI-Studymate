"use client";

import React, { useMemo } from "react";
import { Edit3, Trash2 } from "lucide-react";
import {
  FloatingActionMenu,
  FloatingActionMenuItem,
  computePointerMenuPosition,
} from "@/components/ui/FloatingActionMenu";

export interface ContextMenuPosition {
  x: number;
  y: number;
}

export interface ConversationContextMenuProps {
  isOpen: boolean;
  position: ContextMenuPosition;
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => void;
}

export default function ConversationContextMenu({
  isOpen,
  position,
  onClose,
  onEdit,
  onDelete,
}: ConversationContextMenuProps) {
  const resolvedPosition = useMemo(() => {
    if (!isOpen) return null;
    return computePointerMenuPosition(position.x, position.y, {
      menuWidth: 176,
      menuHeight: 96,
    });
  }, [isOpen, position.x, position.y]);

  return (
    <FloatingActionMenu
      isOpen={isOpen}
      position={resolvedPosition}
      onClose={onClose}
      widthClass="min-w-44"
      ariaLabel="Tùy chọn phiên học"
    >
      <FloatingActionMenuItem
        icon={<Edit3 className="w-3.5 h-3.5" />}
        onClick={() => {
          onEdit();
          onClose();
        }}
      >
        Chỉnh sửa tên
      </FloatingActionMenuItem>

      <div
        role="separator"
        className="h-px bg-[#E5EEFF] dark:bg-white/[0.08] my-1"
      />

      <FloatingActionMenuItem
        tone="danger"
        icon={<Trash2 className="w-3.5 h-3.5" />}
        onClick={() => {
          onDelete();
          onClose();
        }}
      >
        Xóa phiên học
      </FloatingActionMenuItem>
    </FloatingActionMenu>
  );
}
