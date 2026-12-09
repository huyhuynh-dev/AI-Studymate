import test from "node:test";
import assert from "node:assert/strict";
import { mapSummary } from "../summaries.mapper.ts";

test("mapSummary ánh xạ chính xác bản ghi tóm tắt AI kèm sourceMeta và document", () => {
  const mapped = mapSummary({
    id: "sum-1",
    conversation_id: "conv-1",
    document_id: "doc-1",
    source: "ai",
    source_meta: {
      scope: "document",
      mode: "study_guide",
      length: "standard",
      documentNames: ["BaiGiang.pdf", "   "],
    },
    title: "Tóm tắt Chương 1",
    content_json: [{ type: "paragraph" }],
    pdf_storage_key: null,
    created_at: "2026-12-02T00:00:00.000Z",
    updated_at: "2026-12-02T01:00:00.000Z",
    document: {
      id: "doc-1",
      file_name: "BaiGiang.pdf",
      mime_type: "application/pdf",
    },
  });

  assert.equal(mapped.source, "ai");
  assert.deepEqual(mapped.sourceMeta, {
    scope: "document",
    mode: "study_guide",
    length: "standard",
    documentNames: ["BaiGiang.pdf"],
  });
  assert.deepEqual(mapped.document, {
    id: "doc-1",
    fileName: "BaiGiang.pdf",
    mimeType: "application/pdf",
  });
});

test("mapSummary nhận diện ghi chú thủ công và loại bỏ source_meta không hợp lệ", () => {
  const manual = mapSummary({
    id: "sum-2",
    conversation_id: "conv-1",
    document_id: null,
    source: "manual",
    source_meta: { scope: "invalid", mode: 123 },
    title: null,
    content_json: null,
    created_at: "2026-12-02T00:00:00.000Z",
    updated_at: "2026-12-02T00:00:00.000Z",
  });

  assert.equal(manual.source, "manual");
  assert.equal(manual.sourceMeta, null);
  assert.equal(manual.title, "");
  assert.deepEqual(manual.contentJson, []);

  const fallbackAi = mapSummary({
    id: "sum-3",
    conversation_id: "conv-1",
    source: null,
    created_at: "2026-12-02T00:00:00.000Z",
    updated_at: "2026-12-02T00:00:00.000Z",
  });
  assert.equal(fallbackAi.source, "ai");
});
