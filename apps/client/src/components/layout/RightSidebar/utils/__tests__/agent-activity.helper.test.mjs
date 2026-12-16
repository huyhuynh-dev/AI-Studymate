import test from "node:test";
import assert from "node:assert/strict";
import {
  groupMessageRenderSegments,
  localizeAgentActivityText,
  summarizeActivityGroup,
} from "../agent-activity.helper.ts";

test("groupMessageRenderSegments gom reasoning và tool tra cứu liên tiếp kể cả qua step-start", () => {
  const parts = [
    { type: "reasoning", text: "Đang phân tích yêu cầu" },
    { type: "step-start" },
    {
      type: "tool-searchDocuments",
      toolCallId: "t1",
      state: "output-available",
      output: { totalChunks: 5 },
    },
    { type: "step-start" },
    {
      type: "tool-searchInternet",
      toolCallId: "t2",
      state: "output-available",
      output: { totalResults: 3 },
    },
    { type: "text", text: "Đây là câu trả lời [c1]." },
  ];

  const segments = groupMessageRenderSegments(parts);
  assert.equal(segments.length, 2);
  assert.equal(segments[0].kind, "activity-group");
  if (segments[0].kind === "activity-group") {
    assert.equal(segments[0].parts.length, 3);
  }
  assert.equal(segments[1].kind, "part");
});

test("groupMessageRenderSegments giữ nguyên approval card và artifact card bên ngoài nhóm tra cứu", () => {
  const parts = [
    {
      type: "tool-getConversationDocumentsMetadata",
      toolCallId: "t1",
      state: "output-available",
      output: { totalDocuments: 2, readyDocumentsCount: 2 },
    },
    {
      type: "tool-createFlashcards",
      toolCallId: "t2",
      state: "output-available",
      output: { deckId: "deck-1", deckName: "Bộ thẻ A", savedCount: 10 },
    },
  ];

  const segments = groupMessageRenderSegments(parts);
  assert.equal(segments.length, 2);
  assert.equal(segments[0].kind, "activity-group");
  assert.equal(segments[1].kind, "part");
});

test("localizeAgentActivityText dịch các chuỗi trạng thái tiếng Anh cũ sang tiếng Việt", () => {
  assert.equal(
    localizeAgentActivityText("Preparing flashcard request"),
    "Đang chuẩn bị tạo bộ thẻ Flashcard…",
  );
  assert.equal(
    localizeAgentActivityText("Searching document chunks"),
    "Đang tìm kiếm đoạn trích trong tài liệu…",
  );
});

test("summarizeActivityGroup ưu tiên hiển thị trạng thái đang chạy khi có bước chưa xong", () => {
  const summary = summarizeActivityGroup([
    {
      type: "tool-getConversationDocumentsMetadata",
      state: "output-available",
      output: { totalDocuments: 2, readyDocumentsCount: 2 },
    },
    {
      type: "tool-searchDocuments",
      state: "input-streaming",
    },
  ]);

  assert.equal(summary.status, "running");
  assert.match(summary.headline, /Đang tìm kiếm trong tài liệu/);
});

test("summarizeActivityGroup hiển thị trạng thái lỗi khi searchInternet trả output.error=true", () => {
  const summary = summarizeActivityGroup([
    {
      type: "tool-searchInternet",
      state: "output-available",
      output: {
        query: "Node.js Event Loop",
        totalResults: 0,
        results: [],
        error: true,
        message: "Tìm kiếm Internet bị lỗi.",
      },
    },
  ]);

  assert.equal(summary.status, "error");
  assert.equal(summary.headline, "Lỗi khi tìm kiếm Internet");
});
