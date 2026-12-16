import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  canonicalizeWebUrl,
  computeDocumentFilterCounts,
  computeKnowledgeSourceCounts,
  consumeSseJsonStream,
  extractWebDomain,
  filterAndSortWorkspaceDocuments,
  filterWorkspaceDocuments,
  getWebSourceDomain,
  getWebSourceFaviconCandidates,
  getWebSourceUrl,
  groupKnowledgeDocuments,
  isWebHtmlPageDocument,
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
    assert.equal(
      canonicalizeWebUrl("https://en.wikipedia.org/wiki/Transformer_(deep_learning)"),
      "https://en.wikipedia.org/wiki/Transformer_(deep_learning)",
    );
    assert.equal(
      canonicalizeWebUrl("(https://en.wikipedia.org/wiki/Transformer_(deep_learning));"),
      "https://en.wikipedia.org/wiki/Transformer_(deep_learning)",
    );
    assert.equal(
      canonicalizeWebUrl("(https://example.com/docs)"),
      "https://example.com/docs",
    );
  });

  it("tách danh sách URL theo dấu phẩy/xuống dòng và phát hiện trùng lặp + lỗi", () => {
    const parsed = parseMultiUrlInput(
      "https://www.react.dev/learn, https://react.dev/learn/\ninvalid-link\nhttps://arxiv.org/pdf/1706.03762.pdf\nhttps://en.wikipedia.org/wiki/Transformer_(deep_learning)",
    );
    assert.equal(parsed.valid.length, 3);
    assert.equal(
      parsed.valid[2].canonicalUrl,
      "https://en.wikipedia.org/wiki/Transformer_(deep_learning)",
    );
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

  it("isWebHtmlPageDocument phân biệt trang web HTML convert với tài liệu thật tải từ Web và tài liệu tải lên", () => {
    const htmlWebDoc = {
      file_name: "Prompt Engineering Guide.md",
      mime_type: "text/markdown",
      source_type: "web_url",
      source_meta: { domain: "github.com", extractorUsed: "fetch_docling_html" },
      doc_metadata: null,
    };
    const webPdfDoc = {
      file_name: "Attention Is All You Need.pdf",
      mime_type: "application/pdf",
      source_type: "web_url",
      source_meta: { domain: "arxiv.org", extractorUsed: "direct_binary" },
      doc_metadata: null,
    };
    const webDirectMdDoc = {
      file_name: "README.md",
      mime_type: "text/markdown",
      source_type: "web_url",
      source_meta: { domain: "raw.githubusercontent.com", extractorUsed: "direct_markdown" },
      doc_metadata: null,
    };
    const localMdDoc = {
      file_name: "Notes.md",
      mime_type: "text/markdown",
      source_type: "upload",
      source_meta: null,
      doc_metadata: null,
    };

    assert.equal(isWebHtmlPageDocument(htmlWebDoc), true);
    assert.equal(isWebHtmlPageDocument(webPdfDoc), false);
    assert.equal(isWebHtmlPageDocument(webDirectMdDoc), false);
    assert.equal(isWebHtmlPageDocument(localMdDoc), false);
  });

  it("computeKnowledgeSourceCounts, filterAndSortWorkspaceDocuments và groupKnowledgeDocuments hoạt động chính xác", () => {
    const docs = [
      {
        file_name: "Bai_giang_2.pdf",
        mime_type: "application/pdf",
        source_type: "upload",
        source_url: null,
        canonical_url: null,
        source_meta: null,
        doc_metadata: null,
        uploaded_at: "2026-12-01T10:00:00Z",
        created_at: "2026-12-01T10:00:00Z",
      },
      {
        file_name: "Arxiv_Paper.pdf",
        mime_type: "application/pdf",
        source_type: "web_url",
        source_url: "https://arxiv.org/pdf/1706.03762.pdf",
        canonical_url: "https://arxiv.org/pdf/1706.03762.pdf",
        source_meta: { domain: "arxiv.org", extractorUsed: "direct_binary" },
        doc_metadata: null,
        uploaded_at: "2026-12-03T10:00:00Z",
        created_at: "2026-12-03T10:00:00Z",
      },
      {
        file_name: "React Hooks.md",
        mime_type: "text/markdown",
        source_type: "web_url",
        source_url: "https://react.dev/reference",
        canonical_url: "https://react.dev/reference",
        source_meta: { domain: "react.dev", extractorUsed: "fetch_docling_html" },
        doc_metadata: null,
        uploaded_at: "2026-12-02T10:00:00Z",
        created_at: "2026-12-02T10:00:00Z",
      },
      {
        file_name: "Slide_Diagram.png",
        mime_type: "image/png",
        source_type: "upload",
        source_url: null,
        canonical_url: null,
        source_meta: null,
        doc_metadata: null,
        uploaded_at: "2026-12-04T10:00:00Z",
        created_at: "2026-12-04T10:00:00Z",
      },
    ];

    const counts = computeKnowledgeSourceCounts(docs);
    assert.deepEqual(counts, {
      totalCount: 4,
      documentsCount: 3,
      webLinksCount: 1,
    });

    const onlyDocs = filterAndSortWorkspaceDocuments(docs, {
      sourceFilter: "documents",
      sortBy: "name_asc",
    });
    assert.deepEqual(
      onlyDocs.map((d) => d.file_name),
      ["Arxiv_Paper.pdf", "Bai_giang_2.pdf", "Slide_Diagram.png"],
    );

    const onlyPdf = filterAndSortWorkspaceDocuments(docs, {
      sourceFilter: "all",
      formatFilter: "pdf",
      sortBy: "newest",
    });
    assert.deepEqual(
      onlyPdf.map((d) => d.file_name),
      ["Arxiv_Paper.pdf", "Bai_giang_2.pdf"],
    );

    const onlyWeb = filterAndSortWorkspaceDocuments(docs, {
      sourceFilter: "web",
      searchQuery: "react.dev",
    });
    assert.equal(onlyWeb.length, 1);
    assert.equal(onlyWeb[0]?.file_name, "React Hooks.md");

    const grouped = groupKnowledgeDocuments(docs);
    assert.equal(grouped.documents.length, 3);
    assert.equal(grouped.webLinks.length, 1);
  });

  it("getWebSourceFaviconCandidates ưu tiên favicon metadata và fallback Google S2 + DuckDuckGo theo domain", () => {
    const withMeta = getWebSourceFaviconCandidates({
      source_url: "https://github.com/dair-ai/Prompt-Engineering-Guide",
      canonical_url: "https://github.com/dair-ai/Prompt-Engineering-Guide",
      source_meta: {
        domain: "github.com",
        favicon: "https://github.githubassets.com/favicons/favicon.svg",
      },
      doc_metadata: null,
    });
    assert.deepEqual(withMeta, [
      "https://github.githubassets.com/favicons/favicon.svg",
      "https://www.google.com/s2/favicons?domain=github.com&sz=64",
      "https://icons.duckduckgo.com/ip3/github.com.ico",
    ]);

    const withoutMeta = getWebSourceFaviconCandidates({
      source_url: "https://react.dev/learn",
      canonical_url: null,
      source_meta: null,
      doc_metadata: null,
    });
    assert.deepEqual(withoutMeta, [
      "https://www.google.com/s2/favicons?domain=react.dev&sz=64",
      "https://icons.duckduckgo.com/ip3/react.dev.ico",
    ]);
  });
});
