import test from "node:test";
import assert from "node:assert/strict";
import { parseBackgroundJobCompletionMessage } from "../job-completion-card.helper.ts";

test("nhận diện thông báo hoàn tất Flashcard và ẩn UUID thô", () => {
  const raw =
    'Tác vụ nền **"Ôn tập Chương 1"** đã hoàn tất: tạo **15 flashcards** mới trong bộ thẻ (ID: `550e8400-e29b-41d4-a716-446655440000`). Bạn có thể mở tab Flashcards để học ngay.';
  const parsed = parseBackgroundJobCompletionMessage(raw);
  assert.ok(parsed);
  assert.equal(parsed.kind, "flashcards");
  assert.equal(parsed.title, "Ôn tập Chương 1");
  assert.equal(parsed.count, 15);
  assert.equal(parsed.deckId, "550e8400-e29b-41d4-a716-446655440000");
  assert.equal(parsed.cleanMessage.includes("550e8400"), false);
  assert.equal(parsed.cleanMessage.includes("ID:"), false);
});

test("nhận diện thông báo hoàn tất Quiz", () => {
  const raw =
    'Tác vụ nền **"Kiểm tra giữa kỳ"** đã hoàn tất: tạo bài kiểm tra gồm **20 câu hỏi** (ID: `quiz-123-abc`).';
  const parsed = parseBackgroundJobCompletionMessage(raw);
  assert.ok(parsed);
  assert.equal(parsed.kind, "quiz");
  assert.equal(parsed.count, 20);
  assert.equal(parsed.quizId, "quiz-123-abc");
  assert.equal(parsed.cleanMessage.includes("quiz-123-abc"), false);
});

test("nhận diện thông báo hoàn tất Tóm tắt", () => {
  const raw =
    'Tác vụ nền **"Tổng hợp Giải tích"** đã hoàn tất: bản ghi chú tổng hợp chuyên sâu đã được lưu vào tab Tóm tắt (ID: `sum-999`).';
  const parsed = parseBackgroundJobCompletionMessage(raw);
  assert.ok(parsed);
  assert.equal(parsed.kind, "summary");
  assert.equal(parsed.summaryId, "sum-999");
  assert.equal(parsed.cleanMessage.includes("sum-999"), false);
});

test("nhận diện chuỗi học tập 3 bước và trả đủ 3 ID", () => {
  const raw =
    'Chuỗi học tập **"Hệ điều hành"** đã hoàn tất toàn bộ 3 bước (Note: `note-1`, Flashcards: `deck-2`, Quiz: `quiz-3`).';
  const parsed = parseBackgroundJobCompletionMessage(raw);
  assert.ok(parsed);
  assert.equal(parsed.kind, "study-chain");
  assert.equal(parsed.title, "Hệ điều hành");
  assert.equal(parsed.summaryId, "note-1");
  assert.equal(parsed.deckId, "deck-2");
  assert.equal(parsed.quizId, "quiz-3");
  assert.equal(parsed.cleanMessage.includes("note-1"), false);
});

test("trả về null đối với tin nhắn trò chuyện thông thường", () => {
  assert.equal(
    parseBackgroundJobCompletionMessage("Xin chào, tài liệu này nói về gì?"),
    null,
  );
});
