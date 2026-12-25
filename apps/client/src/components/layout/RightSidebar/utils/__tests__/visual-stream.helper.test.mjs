import test from "node:test";
import assert from "node:assert/strict";
import {
  analyzeHtmlBlockState,
  analyzeSvgBlockState,
  buildSandboxedHtmlSrcDoc,
} from "../visual-stream.helper.ts";

test("analyzeSvgBlockState chờ đóng thẻ </svg> khi đang stream", () => {
  assert.equal(analyzeSvgBlockState("<svg viewBox='0 0 100 100'><circle", true), "streaming-incomplete");
  assert.equal(analyzeSvgBlockState("<svg viewBox='0 0 100 100'><circle/></svg>", true), "ready");
  assert.equal(analyzeSvgBlockState("<svg viewBox='0 0 100 100'>", false), "ready");
});

test("analyzeHtmlBlockState phát hiện script/html đang stream dở", () => {
  assert.equal(analyzeHtmlBlockState("<div><script>let x = 1;", true), "streaming-incomplete");
  assert.equal(analyzeHtmlBlockState("<div><p>Hello</p></div>", true), "ready");
  assert.equal(analyzeHtmlBlockState("<html><body><p>Hi</p>", true), "streaming-incomplete");
  assert.equal(analyzeHtmlBlockState("<html><body><p>Hi</p></body></html>", true), "ready");
});

test("buildSandboxedHtmlSrcDoc luôn chèn CSP meta nghiêm ngặt và bridge auto-resize", () => {
  const doc = buildSandboxedHtmlSrcDoc("<div>Demo</div>", {
    isDark: false,
    frameId: "frame-1",
  });
  assert.match(doc, /Content-Security-Policy/);
  assert.match(doc, /default-src 'none'/);
  assert.match(doc, /overflow-x:\s*auto/);
  assert.match(doc, /studymate:html-preview-height/);
  assert.match(doc, /<div>Demo<\/div>/);
});

test("buildSandboxedHtmlSrcDoc cho phép tắt resize script khi render trong modal", () => {
  const modalDoc = buildSandboxedHtmlSrcDoc("<div>Modal Demo</div>", {
    isDark: false,
    frameId: "frame-modal",
    enableResize: false,
  });
  assert.match(modalDoc, /Content-Security-Policy/);
  assert.doesNotMatch(modalDoc, /studymate:html-preview-height/);
});
