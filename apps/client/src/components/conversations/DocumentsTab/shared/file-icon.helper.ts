export type FileIconCategoryType =
  | "acrobat"
  | "code"
  | "document"
  | "image"
  | "presentation"
  | "spreadsheet"
  | "vector";

export interface FileIconStylePreset {
  color?: string;
  foldColor?: string;
  glyphColor?: string;
  labelColor?: string;
  labelTextColor?: string;
  labelUppercase?: boolean;
  radius?: number;
  type: FileIconCategoryType;
}

export interface FileIconDescriptor {
  extension: string;
  displayLabel: string;
  preset: FileIconStylePreset;
}

const EXTENSION_ALIASES: Readonly<Record<string, string>> = {
  markdown: "md",
  jpeg: "jpg",
  htm: "html",
  yaml: "yml",
};

const DISPLAY_LABEL_OVERRIDES: Readonly<Record<string, string>> = {
  markdown: "MD",
  jpeg: "JPG",
  htm: "HTML",
  yaml: "YML",
};

const PRESET_BY_EXTENSION: Readonly<Record<string, FileIconStylePreset>> = {
  pdf: {
    color: "#FFF1F2",
    foldColor: "#FECDD3",
    glyphColor: "#E11D48",
    labelColor: "#E11D48",
    labelUppercase: true,
    radius: 5,
    type: "acrobat",
  },
  doc: {
    color: "#2B579A",
    foldColor: "#204378",
    glyphColor: "rgba(255,255,255,0.45)",
    labelColor: "#2B579A",
    labelUppercase: true,
    radius: 5,
    type: "document",
  },
  docx: {
    color: "#2B579A",
    foldColor: "#204378",
    glyphColor: "rgba(255,255,255,0.45)",
    labelColor: "#2B579A",
    labelUppercase: true,
    radius: 5,
    type: "document",
  },
  odt: {
    color: "#2563EB",
    foldColor: "#1D4ED8",
    glyphColor: "rgba(255,255,255,0.45)",
    labelColor: "#2563EB",
    labelUppercase: true,
    radius: 5,
    type: "document",
  },
  xls: {
    color: "#1A754C",
    foldColor: "#145D3C",
    glyphColor: "rgba(255,255,255,0.45)",
    labelColor: "#1A754C",
    labelUppercase: true,
    radius: 5,
    type: "spreadsheet",
  },
  xlsx: {
    color: "#1A754C",
    foldColor: "#145D3C",
    glyphColor: "rgba(255,255,255,0.45)",
    labelColor: "#1A754C",
    labelUppercase: true,
    radius: 5,
    type: "spreadsheet",
  },
  csv: {
    color: "#059669",
    foldColor: "#047857",
    glyphColor: "rgba(255,255,255,0.45)",
    labelColor: "#059669",
    labelUppercase: true,
    radius: 5,
    type: "spreadsheet",
  },
  ppt: {
    color: "#D14423",
    foldColor: "#AB381D",
    glyphColor: "rgba(255,255,255,0.45)",
    labelColor: "#D14423",
    labelUppercase: true,
    radius: 5,
    type: "presentation",
  },
  pptx: {
    color: "#D14423",
    foldColor: "#AB381D",
    glyphColor: "rgba(255,255,255,0.45)",
    labelColor: "#D14423",
    labelUppercase: true,
    radius: 5,
    type: "presentation",
  },
  md: {
    color: "#4F46E5",
    foldColor: "#3730A3",
    glyphColor: "rgba(255,255,255,0.45)",
    labelColor: "#4F46E5",
    labelUppercase: true,
    radius: 5,
    type: "document",
  },
  txt: {
    color: "#0284C7",
    foldColor: "#0369A1",
    glyphColor: "rgba(255,255,255,0.45)",
    labelColor: "#0284C7",
    labelUppercase: true,
    radius: 5,
    type: "document",
  },
  log: {
    color: "#0369A1",
    foldColor: "#075985",
    glyphColor: "rgba(255,255,255,0.45)",
    labelColor: "#0369A1",
    labelUppercase: true,
    radius: 5,
    type: "document",
  },
  html: {
    color: "#D97706",
    foldColor: "#B45309",
    glyphColor: "rgba(255,255,255,0.45)",
    labelColor: "#D97706",
    labelUppercase: true,
    radius: 5,
    type: "code",
  },
  json: {
    color: "#7C3AED",
    foldColor: "#6D28D9",
    glyphColor: "rgba(255,255,255,0.45)",
    labelColor: "#7C3AED",
    labelUppercase: true,
    radius: 5,
    type: "code",
  },
  xml: {
    color: "#7C3AED",
    foldColor: "#6D28D9",
    glyphColor: "rgba(255,255,255,0.45)",
    labelColor: "#7C3AED",
    labelUppercase: true,
    radius: 5,
    type: "code",
  },
  yml: {
    color: "#0D9488",
    foldColor: "#0F766E",
    glyphColor: "rgba(255,255,255,0.45)",
    labelColor: "#0D9488",
    labelUppercase: true,
    radius: 5,
    type: "code",
  },
  toml: {
    color: "#0D9488",
    foldColor: "#0F766E",
    glyphColor: "rgba(255,255,255,0.45)",
    labelColor: "#0D9488",
    labelUppercase: true,
    radius: 5,
    type: "code",
  },
  png: {
    color: "#ECFDF5",
    foldColor: "#A7F3D0",
    glyphColor: "#059669",
    labelColor: "#059669",
    labelUppercase: true,
    radius: 5,
    type: "image",
  },
  jpg: {
    color: "#ECFDF5",
    foldColor: "#A7F3D0",
    glyphColor: "#059669",
    labelColor: "#059669",
    labelUppercase: true,
    radius: 5,
    type: "image",
  },
  webp: {
    color: "#ECFDF5",
    foldColor: "#A7F3D0",
    glyphColor: "#059669",
    labelColor: "#059669",
    labelUppercase: true,
    radius: 5,
    type: "image",
  },
  gif: {
    color: "#ECFDF5",
    foldColor: "#A7F3D0",
    glyphColor: "#059669",
    labelColor: "#059669",
    labelUppercase: true,
    radius: 5,
    type: "image",
  },
  svg: {
    color: "#F0FDF4",
    foldColor: "#BBF7D0",
    glyphColor: "#16A34A",
    labelColor: "#16A34A",
    labelUppercase: true,
    radius: 5,
    type: "vector",
  },
};

const FALLBACK_PRESET: FileIconStylePreset = {
  color: "#F1F5F9",
  foldColor: "#CBD5E1",
  glyphColor: "#475569",
  labelColor: "#475569",
  labelUppercase: true,
  radius: 5,
  type: "document",
};

/**
 * Trích xuất phần mở rộng chuẩn hóa (lowercase, không dấu chấm) từ "Tên tài liệu đầy đủ + Extension".
 */
export function extractFileExtension(fullFileName: string): string {
  const trimmed = fullFileName.trim();
  const lastDot = trimmed.lastIndexOf(".");
  if (lastDot <= 0 || lastDot === trimmed.length - 1) {
    return "";
  }
  return trimmed.slice(lastDot + 1).toLowerCase();
}

/**
 * Ánh xạ "Tên tài liệu đầy đủ + Extension" thành cấu hình hiển thị `react-file-icon`.
 */
export function resolveFileIconDescriptor(
  fullFileName: string,
): FileIconDescriptor {
  const rawExt = extractFileExtension(fullFileName);
  const canonicalExt = EXTENSION_ALIASES[rawExt] ?? rawExt;
  const preset = PRESET_BY_EXTENSION[canonicalExt] ?? FALLBACK_PRESET;
  const displayLabel =
    DISPLAY_LABEL_OVERRIDES[rawExt] ??
    (canonicalExt ? canonicalExt.slice(0, 4).toUpperCase() : "FILE");

  return {
    extension: canonicalExt,
    displayLabel,
    preset,
  };
}
