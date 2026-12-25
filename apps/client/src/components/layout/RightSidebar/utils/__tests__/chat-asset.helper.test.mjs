import test from "node:test";
import assert from "node:assert/strict";
import {
  buildAssetsByProxyUrlMap,
  extractAssetsMap,
  formatAssetCaptionWithPage,
  normalizeLatexDelimiters,
  rewriteInlineAssetMarkdown,
} from "../chat-asset.helper.ts";

test("extractAssetsMap ưu tiên metadata.assets và bổ sung từ streaming tool parts", () => {
  const message = {
    metadata: {
      assets: [
        {
          imageRef: "img1",
          assetId: "uuid-1",
          documentId: "doc-1",
          fileName: "BaoCao.pdf",
          assetType: "diagram_chart",
          pageNo: 4,
          caption: "Biểu đồ gốc",
          previewUrl: "/api/proxy/documents/assets/uuid-1",
        },
      ],
    },
    parts: [
      {
        type: "tool-searchDocumentChunks",
        output: {
          chunks: [
            {
              imageAssets: [
                {
                  imageRef: "img1",
                  assetId: "uuid-override-ignored",
                  documentId: "doc-1",
                  fileName: "BaoCao.pdf",
                  assetType: "diagram_chart",
                  pageNo: 4,
                  previewUrl: "/api/proxy/documents/assets/uuid-override-ignored",
                },
                {
                  imageRef: "img2",
                  assetId: "uuid-2",
                  documentId: "doc-1",
                  fileName: "BaoCao.pdf",
                  assetType: "picture",
                  pageNo: 6,
                  caption: "Sơ đồ quy trình",
                  previewUrl: "/api/proxy/documents/assets/uuid-2",
                },
              ],
            },
          ],
        },
      },
    ],
  };

  const map = extractAssetsMap(message);
  assert.equal(map.size, 2);
  assert.equal(map.get("img1")?.assetId, "uuid-1");
  assert.equal(map.get("img2")?.assetId, "uuid-2");

  const byUrl = buildAssetsByProxyUrlMap(map);
  assert.equal(
    byUrl.get("/api/proxy/documents/assets/uuid-2")?.caption,
    "Sơ đồ quy trình",
  );
});

test("rewriteInlineAssetMarkdown thay studymate-asset:imgX hợp lệ và chặn mã bịa đặt", () => {
  const map = extractAssetsMap({
    metadata: {
      assets: [
        {
          imageRef: "img1",
          assetId: "abc-123",
          documentId: "doc-1",
          fileName: "TaiLieu.pdf",
          assetType: "diagram_chart",
          pageNo: 2,
          caption: "Biểu đồ A",
          previewUrl: "/api/proxy/documents/assets/abc-123",
        },
      ],
    },
  });

  const input =
    "Giải thích:\n![Biểu đồ doanh thu](studymate-asset:img1)\nẢnh giả: ![Fake](studymate-asset:img999)";
  const output = rewriteInlineAssetMarkdown(input, map, false);

  assert.equal(
    output,
    "Giải thích:\n![Biểu đồ doanh thu](/api/proxy/documents/assets/abc-123)\nẢnh giả: ",
  );
});

test("rewriteInlineAssetMarkdown cắt gọn cú pháp ảnh đang stream dở ở cuối chuỗi", () => {
  const map = extractAssetsMap({});
  const streaming = "Đây là biểu đồ minh họa:\n![Biểu đồ](studymate-ass";
  const output = rewriteInlineAssetMarkdown(streaming, map, true);

  assert.equal(output, "Đây là biểu đồ minh họa:\n");
});

test("formatAssetCaptionWithPage định dạng caption kèm số trang và tên file", () => {
  const formatted = formatAssetCaptionWithPage("Biểu đồ cột", {
    imageRef: "img1",
    assetId: "abc-123",
    documentId: "doc-1",
    fileName: "BaoCao.pdf",
    assetType: "diagram_chart",
    pageNo: 5,
    caption: "Biểu đồ cột",
    previewUrl: "/api/proxy/documents/assets/abc-123",
  });

  assert.equal(formatted, "Biểu đồ cột (Trang 5 · BaoCao.pdf)");
});

test("extractAssetsMap hỗ trợ webimgX từ searchInternet và genX từ generateIllustrationImage", () => {
  const message = {
    parts: [
      {
        type: "tool-searchInternet",
        output: {
          images: [
            {
              imageRef: "webimg1",
              url: "https://example.org/heart.png",
              domain: "example.org",
              description: "Cấu tạo tim người",
            },
          ],
        },
      },
      {
        type: "tool-generateIllustrationImage",
        output: {
          found: true,
          imageRef: "gen1",
          assetId: "media-99",
          alt: "Mạng nơ-ron",
          previewUrl: "/api/proxy/chat-agent/media/media-99",
        },
      },
    ],
  };

  const map = extractAssetsMap(message);
  assert.equal(map.get("webimg1")?.sourceKind, "web");
  assert.equal(map.get("webimg1")?.previewUrl, "https://example.org/heart.png");
  assert.equal(map.get("gen1")?.sourceKind, "generated");
  assert.equal(map.get("gen1")?.previewUrl, "/api/proxy/chat-agent/media/media-99");

  const resolved = rewriteInlineAssetMarkdown(
    "![Tim](studymate-asset:webimg1)\n![NN](studymate-asset:gen1)",
    map,
    false,
  );
  assert.equal(
    resolved,
    "![Tim](https://example.org/heart.png)\n![NN](/api/proxy/chat-agent/media/media-99)",
  );
  assert.equal(
    formatAssetCaptionWithPage("Tim", map.get("webimg1")),
    "Tim",
  );
  assert.equal(
    formatAssetCaptionWithPage("Mạng nơ-ron", map.get("gen1")),
    "Mạng nơ-ron (Ảnh tạo bởi AI)",
  );
});

test("normalizeLatexDelimiters chuyển \\(...\\) và \\[...\\] mà không đụng code", () => {
  const input =
    "Độ phức tạp là \\(O(\\log n)\\) với \\(n=100\\).\n\\[T(n) = T(n/2) + O(1)\\]\nCode: `\\(x+1\\)`\n```\n\\(keep_me\\)\n```";
  const output = normalizeLatexDelimiters(input);
  assert.equal(
    output,
    "Độ phức tạp là $O(\\log n)$ với $n=100$.\n$$T(n) = T(n/2) + O(1)$$\nCode: `\\(x+1\\)`\n```\n\\(keep_me\\)\n```",
  );
});
