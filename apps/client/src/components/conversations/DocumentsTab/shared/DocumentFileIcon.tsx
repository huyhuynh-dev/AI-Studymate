"use client";

import React from "react";
import { FileIcon, defaultStyles } from "react-file-icon";
import { resolveFileIconDescriptor } from "./file-icon.helper";

export interface DocumentFileIconProps {
  /** Tên tài liệu đầy đủ kèm phần mở rộng (VD: "Bai_giang_01.pdf") */
  fileName: string;
  className?: string;
}

/**
 * Trả về React element icon tài liệu tương ứng từ INPUT "Tên tài liệu đầy đủ + Extension".
 */
export function getFileIconByFileName(
  fullFileName: string,
  className = "w-8 shrink-0",
): React.ReactElement {
  const { extension, displayLabel, preset } =
    resolveFileIconDescriptor(fullFileName);
  const libraryDefault = extension ? defaultStyles[extension] : undefined;

  return (
    <span
      aria-hidden="true"
      className={`inline-flex items-center justify-center select-none drop-shadow-[0_1px_1px_rgba(15,23,42,0.08)] ${className}`}
    >
      <FileIcon
        extension={displayLabel}
        {...libraryDefault}
        {...preset}
      />
    </span>
  );
}

export function DocumentFileIcon({
  fileName,
  className,
}: DocumentFileIconProps) {
  return getFileIconByFileName(fileName, className);
}
