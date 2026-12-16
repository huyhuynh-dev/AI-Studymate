import test from "node:test";
import assert from "node:assert/strict";
import { sanitizeCitationSnippet } from "../citation-snippet.helper.ts";

test("sanitizeCitationSnippet loại bỏ ký tự Markdown, LaTeX và mã trích dẫn thô", () => {
  const raw =
    "## **Chương 1**: Công thức $E = mc^2$ [c1] và [bảng điểm](https://example.com) với `code`.";
  const result = sanitizeCitationSnippet(raw, 240);
  assert.equal(
    result,
    "Chương 1: Công thức E = mc^2 và bảng điểm với code.",
  );
});

test("sanitizeCitationSnippet xử lý bảng Markdown và khoảng trắng gọn gàng", () => {
  const raw = `| Tên | Giá trị |
| --- | --- |
| Alpha | 100 |`;
  const result = sanitizeCitationSnippet(raw, 240);
  assert.equal(result.includes("---"), false);
  assert.match(result, /Tên · Giá trị · Alpha · 100/);
});

test("sanitizeCitationSnippet cắt đúng biên từ không xén chữ", () => {
  const raw = "Một hai ba bốn năm sáu bảy tám chín mười mười một mười hai";
  const result = sanitizeCitationSnippet(raw, 24);
  assert.ok(result.length <= 24);
  assert.equal(result.endsWith("m"), false);
});
