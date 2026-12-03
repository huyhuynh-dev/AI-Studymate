export interface FileNameParts {
  baseName: string;
  extension: string;
}

export const MAX_DOCUMENT_FILENAME_LENGTH = 255;

function stripUnsafeFileNameChars(value: string): string {
  let result = "";
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code >= 0 && code <= 31) continue;
    const ch = value[i];
    if (ch === "/" || ch === "\\") continue;
    result += ch;
  }
  return result.trim();
}

export function splitFileNameParts(fileName: string): FileNameParts {
  const trimmed = fileName.trim();
  const lastDot = trimmed.lastIndexOf(".");
  if (lastDot <= 0 || lastDot === trimmed.length - 1) {
    return {
      baseName: trimmed,
      extension: "",
    };
  }
  return {
    baseName: trimmed.slice(0, lastDot),
    extension: trimmed.slice(lastDot),
  };
}

/**
 * Trả về tên tài liệu hiển thị đã lược bỏ phần đuôi mở rộng (ví dụ .pdf, .md, .docx).
 */
export function getDisplayDocumentTitle(fileName: string): string {
  const { baseName } = splitFileNameParts(fileName);
  return baseName || fileName.trim();
}

export function buildRenamedFileName(
  rawBaseName: string,
  lockedExtension: string
): { fileName: string; error: string | null } {
  let cleaned = stripUnsafeFileNameChars(rawBaseName);

  if (
    lockedExtension &&
    cleaned.toLowerCase().endsWith(lockedExtension.toLowerCase())
  ) {
    cleaned = cleaned.slice(0, cleaned.length - lockedExtension.length).trim();
  }

  if (!cleaned) {
    return {
      fileName: "",
      error: "Tên tài liệu không được để trống.",
    };
  }

  const finalFileName = `${cleaned}${lockedExtension}`;
  if (finalFileName.length > MAX_DOCUMENT_FILENAME_LENGTH) {
    return {
      fileName: "",
      error: `Tên tài liệu quá dài (tối đa ${MAX_DOCUMENT_FILENAME_LENGTH} ký tự bao gồm phần mở rộng).`,
    };
  }

  return {
    fileName: finalFileName,
    error: null,
  };
}
