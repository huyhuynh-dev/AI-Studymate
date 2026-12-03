import test from "node:test";
import assert from "node:assert/strict";
import {
  filterAndSortSummaries,
  hasMeaningfulNoteContent,
  resolveSummarySourceDocuments,
} from "../noteHelpers.ts";

test("hasMeaningfulNoteContent phân biệt ghi chú rỗng và ghi chú có nội dung", () => {
  assert.equal(hasMeaningfulNoteContent("", []), false);
  assert.equal(
    hasMeaningfulNoteContent("   ", [
      { id: "1", type: "paragraph", content: [{ type: "text", text: "   ", styles: {} }] },
    ]),
    false,
  );
  assert.equal(hasMeaningfulNoteContent("A", []), true);
  assert.equal(
    hasMeaningfulNoteContent("", [
      { id: "1", type: "paragraph", content: [{ type: "text", text: "Xin chào", styles: {} }] },
    ]),
    true,
  );
  assert.equal(
    hasMeaningfulNoteContent("", [{ id: "2", type: "image", props: { url: "x" } }]),
    true,
  );
});

test("resolveSummarySourceDocuments ánh xạ cả 1 nguồn lẫn nhiều nguồn không trùng lặp", () => {
  const docs = [
    {
      id: "doc-1",
      conversation_id: "c1",
      user_id: "u1",
      file_name: "Popular_Search_Algorithms.pdf",
      mime_type: "application/pdf",
      file_size: 1000,
      storage_key: "k1",
      uploaded_at: "2026-12-01T00:00:00Z",
      ocr_status: "done",
      embed_status: "done",
      created_at: "2026-12-01T00:00:00Z",
      updated_at: "2026-12-01T00:00:00Z",
    },
    {
      id: "doc-2",
      conversation_id: "c1",
      user_id: "u1",
      file_name: "SampleImg.png",
      mime_type: "image/png",
      file_size: 500,
      storage_key: "k2",
      uploaded_at: "2026-12-01T00:00:00Z",
      ocr_status: "done",
      embed_status: "done",
      created_at: "2026-12-01T00:00:00Z",
      updated_at: "2026-12-01T00:00:00Z",
    },
  ];

  const resolved = resolveSummarySourceDocuments(
    {
      documentId: "doc-1",
      document: {
        id: "doc-1",
        fileName: "Popular_Search_Algorithms.pdf",
        mimeType: "application/pdf",
      },
      sourceMeta: {
        scope: "conversation",
        documentNames: ["Popular_Search_Algorithms.pdf", "SampleImg.png"],
      },
    },
    docs,
  );

  assert.equal(resolved.length, 2);
  assert.equal(resolved[0]?.document?.id, "doc-1");
  assert.equal(resolved[1]?.document?.id, "doc-2");
});

test("filterAndSortSummaries lọc theo nguồn, kiểu tóm tắt và sắp xếp đúng", () => {
  const items = [
    {
      id: "s1",
      conversationId: "c1",
      documentId: null,
      source: "manual",
      sourceMeta: null,
      title: "Zebra Note",
      contentJson: [{ type: "paragraph", content: [{ type: "text", text: "abc" }] }],
      pdfStorageKey: null,
      createdAt: "2026-12-01T10:00:00Z",
      updatedAt: "2026-12-01T10:00:00Z",
    },
    {
      id: "s2",
      conversationId: "c1",
      documentId: "d1",
      source: "ai",
      sourceMeta: { mode: "study_guide", documentNames: ["Algo.pdf"] },
      title: "Alpha Guide",
      contentJson: [{ type: "paragraph", content: [{ type: "text", text: "def" }] }],
      pdfStorageKey: null,
      createdAt: "2026-12-03T10:00:00Z",
      updatedAt: "2026-12-03T10:00:00Z",
    },
    {
      id: "s3",
      conversationId: "c1",
      documentId: "d2",
      source: "ai",
      sourceMeta: { mode: "qa_style", documentNames: ["Bio.pdf"] },
      title: "Beta QA",
      contentJson: [{ type: "paragraph", content: [{ type: "text", text: "ghi" }] }],
      pdfStorageKey: null,
      createdAt: "2026-12-02T10:00:00Z",
      updatedAt: "2026-12-02T10:00:00Z",
    },
  ];

  const byName = filterAndSortSummaries(items, { sortBy: "name_asc" });
  assert.deepEqual(
    byName.map((i) => i.id),
    ["s2", "s3", "s1"],
  );

  const studyGuides = filterAndSortSummaries(items, {
    sourceFilter: "ai",
    modeFilter: "study_guide",
  });
  assert.deepEqual(
    studyGuides.map((i) => i.id),
    ["s2"],
  );
});
