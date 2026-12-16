import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  isMarkdownOrPlainTextFileName,
  resolveCitationWebHtmlMeta,
  resolveWebHtmlDocumentMeta,
} from "../web-citation-meta.helper.ts";

describe("web-citation-meta.helper", () => {
  it("resolveWebHtmlDocumentMeta nhận diện đúng trang HTML chuyển Markdown và loại trừ README.md / PDF tải từ link", () => {
    const htmlDoc = resolveWebHtmlDocumentMeta({
      id: "doc-html-1",
      file_name: "React Hooks Guide.md",
      source_type: "web_url",
      mime_type: "text/markdown",
      source_url: "https://react.dev/reference/react/hooks",
      canonical_url: "https://react.dev/reference/react/hooks",
      source_meta: {
        domain: "react.dev",
        extractorUsed: "fetch_docling_html",
      },
    });
    assert.deepEqual(htmlDoc, {
      documentId: "doc-html-1",
      fileName: "React Hooks Guide.md",
      sourceUrl: "https://react.dev/reference/react/hooks",
      sourceDomain: "react.dev",
      isWebHtml: true,
    });

    const directMd = resolveWebHtmlDocumentMeta({
      id: "doc-md-1",
      file_name: "README.md",
      source_type: "web_url",
      mime_type: "text/markdown",
      source_url: "https://raw.githubusercontent.com/org/repo/main/README.md",
      canonical_url: "https://raw.githubusercontent.com/org/repo/main/README.md",
      source_meta: {
        domain: "raw.githubusercontent.com",
        extractorUsed: "direct_markdown",
      },
    });
    assert.equal(directMd, null);

    const webPdf = resolveWebHtmlDocumentMeta({
      id: "doc-pdf-1",
      file_name: "paper.pdf",
      source_type: "web_url",
      mime_type: "application/pdf",
      source_url: "https://arxiv.org/pdf/2108.02966",
      canonical_url: "https://arxiv.org/pdf/2108.02966",
      source_meta: {
        domain: "arxiv.org",
        extractorUsed: "direct_binary",
      },
    });
    assert.equal(webPdf, null);
  });

  it("resolveCitationWebHtmlMeta fallback sang map cho tin nhắn cũ và ưu tiên metadata trực tiếp", () => {
    const fallbackMap = new Map([
      [
        "doc-html-1",
        {
          documentId: "doc-html-1",
          fileName: "Hooks.md",
          sourceUrl: "https://react.dev/reference/hooks",
          sourceDomain: "react.dev",
          isWebHtml: true,
        },
      ],
    ]);

    const legacyCitation = resolveCitationWebHtmlMeta(
      { documentId: "doc-html-1", fileName: "Hooks.md" },
      fallbackMap,
    );
    assert.deepEqual(legacyCitation, {
      isWebHtml: true,
      sourceUrl: "https://react.dev/reference/hooks",
      sourceDomain: "react.dev",
    });

    const normalUpload = resolveCitationWebHtmlMeta(
      { documentId: "doc-upload-1", fileName: "Lecture.pdf" },
      fallbackMap,
    );
    assert.deepEqual(normalUpload, { isWebHtml: false });

    assert.equal(isMarkdownOrPlainTextFileName("README.md"), true);
    assert.equal(isMarkdownOrPlainTextFileName("notes.TXT"), true);
    assert.equal(isMarkdownOrPlainTextFileName("Lecture.pdf"), false);
  });
});
