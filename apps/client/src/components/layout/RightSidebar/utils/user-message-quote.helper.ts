export interface ParsedUserSelectionQuote {
  sourceLabel?: string;
  text: string;
}

export interface ParsedUserMessageContent {
  quote?: ParsedUserSelectionQuote;
  promptText: string;
}

const SELECTION_HEADER_RE = /^>\s*\*\*(Trích đoạn[^*]+)\*\*:?\s*$/i;
const MAX_COLLAPSE_CHARS = 280;
const MAX_COLLAPSE_LINES = 5;

/**
 * Tách khối trích dẫn văn bản (được tạo bởi `formatSelectionAskPrompt`) ra khỏi phần câu hỏi chính
 * để UserMessage hiển thị Quote Block sạch sẽ thay vì ký tự Markdown thô `>`.
 */
export function parseUserSelectionQuote(
  rawText: string,
): ParsedUserMessageContent {
  if (!rawText) {
    return { promptText: "" };
  }

  const lines = rawText.replace(/\r\n/g, "\n").split("\n");
  let firstNonEmptyIdx = 0;
  while (
    firstNonEmptyIdx < lines.length &&
    lines[firstNonEmptyIdx].trim().length === 0
  ) {
    firstNonEmptyIdx++;
  }

  if (firstNonEmptyIdx >= lines.length) {
    return { promptText: rawText.trim() };
  }

  const headerMatch = SELECTION_HEADER_RE.exec(lines[firstNonEmptyIdx].trim());
  if (!headerMatch) {
    return { promptText: rawText };
  }

  const cleanedHeader = headerMatch[1]
    .replace(/`/g, "")
    .replace(/:+$/, "")
    .trim();

  const quoteLines: string[] = [];
  let cursor = firstNonEmptyIdx + 1;
  while (cursor < lines.length) {
    const current = lines[cursor];
    if (!current.trimStart().startsWith(">")) {
      break;
    }
    quoteLines.push(current.replace(/^\s*>\s?/, ""));
    cursor++;
  }

  const quoteText = quoteLines.join("\n").trim();
  if (!quoteText) {
    return { promptText: rawText };
  }

  while (cursor < lines.length && lines[cursor].trim().length === 0) {
    cursor++;
  }

  const promptText = lines.slice(cursor).join("\n").trim();

  return {
    quote: {
      ...(cleanedHeader ? { sourceLabel: cleanedHeader } : {}),
      text: quoteText,
    },
    promptText,
  };
}

/**
 * Kiểm tra prompt có quá dài (nhiều dòng hoặc vượt ngưỡng ký tự) cần thu gọn mặc định hay không.
 */
export function shouldCollapseUserPrompt(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;
  if (trimmed.length > MAX_COLLAPSE_CHARS) return true;
  const lineCount = trimmed.split(/\r?\n/).length;
  return lineCount > MAX_COLLAPSE_LINES;
}
