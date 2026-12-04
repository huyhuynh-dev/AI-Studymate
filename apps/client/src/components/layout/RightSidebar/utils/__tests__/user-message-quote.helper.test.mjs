import test from "node:test";
import assert from "node:assert/strict";
import {
  parseUserSelectionQuote,
  shouldCollapseUserPrompt,
} from "../user-message-quote.helper.ts";

test("parseUserSelectionQuote tách chính xác trích đoạn PDF kèm số trang và câu hỏi", () => {
  const input =
    "> **Trích đoạn từ `Popular_Search_Algorithms.pdf` (Trang 3):**\n> Binary search operates on sorted arrays.\n> Time complexity is O(log N).\n\nGiải thích đoạn này kèm ví dụ.";

  const parsed = parseUserSelectionQuote(input);
  assert.equal(
    parsed.quote?.sourceLabel,
    "Trích đoạn từ Popular_Search_Algorithms.pdf (Trang 3)",
  );
  assert.equal(
    parsed.quote?.text,
    "Binary search operates on sorted arrays.\nTime complexity is O(log N).",
  );
  assert.equal(parsed.promptText, "Giải thích đoạn này kèm ví dụ.");
});

test("parseUserSelectionQuote giữ nguyên tin nhắn thường không phải format bôi đen", () => {
  const input = "Hãy so sánh Binary Search và Interpolation Search";
  const parsed = parseUserSelectionQuote(input);
  assert.equal(parsed.quote, undefined);
  assert.equal(parsed.promptText, input);
});

test("parseUserSelectionQuote không phá hủy markdown blockquote thông thường của người dùng", () => {
  const input = "> Đoạn ghi chú của mình\n\nBạn nhận xét giúp nhé.";
  const parsed = parseUserSelectionQuote(input);
  assert.equal(parsed.quote, undefined);
  assert.equal(parsed.promptText, input);
});

test("shouldCollapseUserPrompt chỉ thu gọn khi vượt ngưỡng dòng hoặc ký tự", () => {
  assert.equal(shouldCollapseUserPrompt("Câu hỏi ngắn"), false);
  assert.equal(shouldCollapseUserPrompt("A".repeat(281)), true);
  assert.equal(shouldCollapseUserPrompt("1\n2\n3\n4\n5\n6"), true);
  assert.equal(shouldCollapseUserPrompt("1\n2\n3\n4\n5"), false);
});
