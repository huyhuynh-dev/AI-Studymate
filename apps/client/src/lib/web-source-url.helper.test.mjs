import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  canonicalizeWebUrl,
  computeDocumentFilterCounts,
  consumeSseJsonStream,
  extractWebDomain,
  filterWorkspaceDocuments,
  getWebSourceDomain,
  getWebSourceUrl,
  isWebSourceDocument,
  parseMultiUrlInput,
  pruneSelectedIdsToSet,
} from "./web-source-url.helper.ts";

describe("web-source-url.helper", () => {
  it("chuẩn hóa URL bỏ www, tracking query, trailing slash và sắp xếp tham số", () => {
    assert.equal(
      canonicalizeWebUrl(
        "https://www.arxiv.org/abs/1706.03762/?utm_source=x&b=2&a=1#abstract",
      ),
      "https://arxiv.org/abs/1706.03762?a=1&b=2",
    );
    assert.equal(canonicalizeWebUrl("ftp://bad.org/a.pdf"), null);
    assert.equal(canonicalizeWebUrl("https://u:p@example.com/"), null);
  });

  it("tách danh sách URL theo dấu phẩy/xuống dòng và phát hiện trùng lặp + lỗi", () => {
    const parsed = parseMultiUrlInput(
      "https://www.react.dev/learn, https://react.dev/learn/\ninvalid-link\nhttps://arxiv.org/pdf/1706.03762.pdf",
    );
    assert.equal(parsed.valid.length, 2);
    assert.equal(parsed.duplicatesInInput.length, 1);
    assert.deepEqual(parsed.invalid, ["invalid-link"]);
    assert.equal(extractWebDomain("https://docs.python.org/3/"), "docs.python.org");
  });

  it("nhận diện metadata nguồn Web từ DocumentItem", () => {
    const webDoc = {
      source_type: "web_url",
      source_url: "https://nextjs.org/docs",
      canonical_url: "https://nextjs.org/docs",
      source_meta: { domain: "nextjs.org" },
      doc_metadata: null,
    };
    assert.equal(isWebSourceDocument(webDoc), true);
    assert.equal(getWebSourceUrl(webDoc), "https://nextjs.org/docs");
    assert.equal(getWebSourceDomain(webDoc), "nextjs.org");
  });

  it("consumeSseJsonStream đọc đúng SSE JSON tách qua nhiều chunks", async () => {
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode('data: {"type":"stage","va'));
        controller.enqueue(encoder.encode('lue":1}\n\n: ping\n\ndata: {"type":"done"}\n\n'));
        controller.close();
      },
    });

    const events = [];
    await consumeSseJsonStream(stream, (e) => events.push(e));
    assert.deepEqual(events, [
      { type: "stage", value: 1 },
      { type: "done" },
    ]);
  });

  it("computeDocumentFilterCounts và filterWorkspaceDocuments tách rạch ròi tệp tải lên, ảnh và nguồn Web", () => {
    const docs = [
      {
        file_name: "Lecture.pdf",
        mime_type: "application/pdf",
        source_type: "upload",
        source_url: null,
        canonical_url: null,
        source_meta: null,
        doc_metadata: null,
      },
      {
        file_name: "Diagram.png",
        mime_type: "image/png",
        source_type: "upload",
        source_url: null,
        canonical_url: null,
        source_meta: null,
        doc_metadata: null,
      },
      {
        file_name: "React Hooks Guide.md",
        mime_type: "text/markdown",
        source_type: "web_url",
        source_url: "https://react.dev/reference",
        canonical_url: "https://react.dev/reference",
        source_meta: { domain: "react.dev" },
        doc_metadata: null,
      },
    ];

    const counts = computeDocumentFilterCounts(docs);
    assert.deepEqual(counts, {
      totalCount: 3,
      pdfCount: 1,
      imageCount: 1,
      webCount: 1,
    });
    assert.equal(counts.pdfCount + counts.imageCount + counts.webCount, counts.totalCount);

    assert.equal(filterWorkspaceDocuments(docs, "pdf", "").length, 1);
    assert.equal(filterWorkspaceDocuments(docs, "image", "").length, 1);
    assert.equal(filterWorkspaceDocuments(docs, "web", "react.dev").length, 1);
    assert.equal(filterWorkspaceDocuments(docs, "all", "diagram").length, 1);
  });

  it("pruneSelectedIdsToSet loại bỏ ID không còn nằm trong tập cho phép", () => {
    const pruned = pruneSelectedIdsToSet(
      new Set(["a", "b", "stale"]),
      new Set(["a", "b", "c"]),
    );
    assert.deepEqual([...pruned], ["a", "b"]);
  });
});
