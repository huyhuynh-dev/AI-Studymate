"use client";

import React from "react";
import { IconButton as SharedIconButton, type IconButtonProps as SharedIconButtonProps } from "@/components/ui/IconButton";

type IconButtonProps = Omit<SharedIconButtonProps, "shape"> & {
  shape?: SharedIconButtonProps["shape"];
};

/**
 * Wrapper giữ nguyên API nhập của RightSidebar nhưng tái sử dụng primitive dùng chung
 * (hỗ trợ mở rộng vùng chạm 44px trên mobile, focus-visible và reduced-motion).
 */
export function IconButton({ shape = "circle", ...props }: IconButtonProps) {
  return <SharedIconButton shape={shape} {...props} />;
}
