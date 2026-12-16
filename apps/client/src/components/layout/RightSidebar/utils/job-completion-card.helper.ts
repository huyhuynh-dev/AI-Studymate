export interface ParsedJobCompletionInfo {
  kind: "flashcards" | "quiz" | "summary" | "study-chain";
  title: string;
  count?: number;
  deckId?: string;
  quizId?: string;
  summaryId?: string;
  cleanMessage: string;
}

/**
 * Loại bỏ chuỗi `(ID: ...)` kỹ thuật chứa UUID khỏi văn bản hiển thị.
 */
function stripRawIds(text: string): string {
  return text
    .replace(/\s*\(ID:\s*`?[^)]+?`?\)/gi, "")
    .replace(/\s*\(Note:\s*`?[^,)]+?`?,\s*Flashcards:\s*`?[^,)]+?`?,\s*Quiz:\s*`?[^)]+?`?\)/gi, "")
    .replace(/\s+\./g, ".")
    .trim();
}

/**
 * Nhận diện và chuẩn hóa thông báo hoàn tất tác vụ nền do `agent-jobs.processor.ts`
 * sinh ra trong lịch sử đoạn chat, ẩn UUID kỹ thuật và cấp dữ liệu điều hướng CTA trực tiếp.
 */
export function parseBackgroundJobCompletionMessage(
  rawText?: string | null,
): ParsedJobCompletionInfo | null {
  if (!rawText || typeof rawText !== "string") return null;
  const trimmed = rawText.trim();
  if (!trimmed) return null;

  // 1. Flashcards: Tác vụ nền **"title"** đã hoàn tất: tạo **N flashcards** mới trong bộ thẻ (ID: `deckId`).
  const flashcardMatch = trimmed.match(
    /Tác vụ nền\s+\*?\*?"([^"]+)"\*?\*?\s+đã hoàn tất:\s*tạo\s+\*?\*?(\d+)\s+flashcards?\*?\*?\s+mới trong bộ thẻ\s*\(ID:\s*`?([a-zA-Z0-9-]+)`?\)/i,
  );
  if (flashcardMatch) {
    const [, title, countStr, deckId] = flashcardMatch;
    return {
      kind: "flashcards",
      title: title.trim(),
      count: Number(countStr),
      deckId,
      cleanMessage: stripRawIds(trimmed),
    };
  }

  // 2. Quiz: Tác vụ nền **"title"** đã hoàn tất: tạo bài kiểm tra gồm **N câu hỏi** (ID: `quizId`).
  const quizMatch = trimmed.match(
    /Tác vụ nền\s+\*?\*?"([^"]+)"\*?\*?\s+đã hoàn tất:\s*tạo bài kiểm tra gồm\s+\*?\*?(\d+)\s+câu hỏi\*?\*?\s*\(ID:\s*`?([a-zA-Z0-9-]+)`?\)/i,
  );
  if (quizMatch) {
    const [, title, countStr, quizId] = quizMatch;
    return {
      kind: "quiz",
      title: title.trim(),
      count: Number(countStr),
      quizId,
      cleanMessage: stripRawIds(trimmed),
    };
  }

  // 3. Summary: Tác vụ nền **"title"** đã hoàn tất: bản ghi chú tổng hợp chuyên sâu đã được lưu vào tab Tóm tắt (ID: `summaryId`).
  const summaryMatch = trimmed.match(
    /Tác vụ nền\s+\*?\*?"([^"]+)"\*?\*?\s+đã hoàn tất:[^\n]*?tab Tóm tắt\s*\(ID:\s*`?([a-zA-Z0-9-]+)`?\)/i,
  );
  if (summaryMatch) {
    const [, title, summaryId] = summaryMatch;
    return {
      kind: "summary",
      title: title.trim(),
      summaryId,
      cleanMessage: stripRawIds(trimmed),
    };
  }

  // 4. Study Chain: Chuỗi học tập **"title"** đã hoàn tất toàn bộ 3 bước (Note: `summaryId`, Flashcards: `deckId`, Quiz: `quizId`).
  const chainMatch = trimmed.match(
    /Chuỗi học tập\s+\*?\*?"([^"]+)"\*?\*?\s+đã hoàn tất toàn bộ 3 bước\s*\(Note:\s*`?([a-zA-Z0-9-]+)`?,\s*Flashcards:\s*`?([a-zA-Z0-9-]+)`?,\s*Quiz:\s*`?([a-zA-Z0-9-]+)`?\)/i,
  );
  if (chainMatch) {
    const [, title, summaryId, deckId, quizId] = chainMatch;
    return {
      kind: "study-chain",
      title: title.trim(),
      summaryId,
      deckId,
      quizId,
      cleanMessage: stripRawIds(trimmed),
    };
  }

  return null;
}
