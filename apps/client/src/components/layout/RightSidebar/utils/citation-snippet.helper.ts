/**
 * Làm sạch cú pháp Markdown, bảng biểu, thẻ LaTeX và mã trích dẫn thô
 * khỏi đoạn trích nguồn để người dùng đọc trực tiếp mượt mà trên tooltip / source card.
 */
export function sanitizeCitationSnippet(
  raw?: string | null,
  maxLength = 240,
): string {
  if (!raw || typeof raw !== "string") return "";

  let cleaned = raw
    // Bỏ dòng kẻ phân tách bảng Markdown (| --- | --- |)
    .replace(/^\s*\|?(?:\s*:?-{2,}:?\s*\|)+\s*$/gm, " ")
    // Chuyển dấu | trong bảng Markdown thành dấu chấm giữa gọn nhẹ
    .replace(/\|/g, " · ")
    // Bỏ ký hiệu heading Markdown (#, ##, ...)
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    // Bỏ dấu danh sách đầu dòng (- , * , 1. )
    .replace(/^\s{0,3}(?:[-*+]|\d+\.)\s+/gm, "")
    // Bỏ link Markdown [text](url) -> text
    .replace(/\[([^\]]+)\]\((?:[^)]+)\)/g, "$1")
    // Bỏ mã trích dẫn nội bộ [c1], [w2], [c1, c2]
    .replace(/\[\s*[cw]\d+(?:\s*,\s*[cw]\d+)*\s*\]/gi, "")
    // Bỏ backtick, bold, italic, strikethrough
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/~~([^~]+)~~/g, "$1")
    // Làm gọn ký tự LaTeX ($$...$$, $...$, \(...\), \[...\])
    .replace(/\$\$([\s\S]*?)\$\$/g, "$1")
    .replace(/\$([^$]+)\$/g, "$1")
    .replace(/\\\[([\s\S]*?)\\\]/g, "$1")
    .replace(/\\\(([\s\S]*?)\\\)/g, "$1")
    // Gom các dấu · thừa
    .replace(/(?:\s*·\s*){2,}/g, " · ")
    .replace(/^\s*·\s*|\s*·\s*$/g, "")
    // Gom xuống dòng / khoảng trắng liên tiếp
    .replace(/\s+/g, " ")
    .trim();

  if (cleaned.length <= maxLength) {
    return cleaned;
  }

  const sliced = cleaned.slice(0, maxLength);
  const lastSpace = sliced.lastIndexOf(" ");
  if (lastSpace > Math.floor(maxLength * 0.6)) {
    cleaned = sliced.slice(0, lastSpace).trim();
  } else {
    cleaned = sliced.trim();
  }
  return cleaned;
}
