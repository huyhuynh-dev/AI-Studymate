import test from "node:test";
import assert from "node:assert/strict";
import {
  analyzeMermaidBlockState,
  buildMermaidSvgId,
  detectMermaidDiagramLabel,
} from "../mermaid-stream.helper.ts";

test("detectMermaidDiagramLabel nhận diện đúng nhãn tiếng Việt cho các sơ đồ phổ biến", () => {
  assert.equal(detectMermaidDiagramLabel("flowchart TD\nA-->B"), "Lưu đồ");
  assert.equal(
    detectMermaidDiagramLabel("sequenceDiagram\nAlice->>Bob: Hi"),
    "Sơ đồ tuần tự",
  );
  assert.equal(
    detectMermaidDiagramLabel("mindmap\n  root((CTDL))"),
    "Sơ đồ tư duy",
  );
});

test("analyzeMermaidBlockState giữ trạng thái đang vẽ khi stream dở cú pháp", () => {
  const partial1 = "flowchart TD";
  assert.equal(
    analyzeMermaidBlockState(partial1, true).phase,
    "streaming-incomplete",
  );

  const partial2 = "flowchart TD\n  A[Bắt đầu] -->";
  assert.equal(
    analyzeMermaidBlockState(partial2, true).phase,
    "streaming-incomplete",
  );

  const partial3 = "flowchart TD\n  subgraph G1\n  A --> B";
  assert.equal(
    analyzeMermaidBlockState(partial3, true).phase,
    "streaming-incomplete",
  );

  const partial4 = "flowchart TD\n  A[Check] -->|Chưa đóng";
  assert.equal(
    analyzeMermaidBlockState(partial4, true).phase,
    "streaming-incomplete",
  );
});

test("analyzeMermaidBlockState chuyển ready khi khối hoàn chỉnh hoặc hết stream", () => {
  const complete = "flowchart TD\n  A[Start] --> B[End]";
  assert.equal(analyzeMermaidBlockState(complete, true).phase, "ready");
  assert.equal(analyzeMermaidBlockState("invalid syntax", false).phase, "ready");
});

test("buildMermaidSvgId loại bỏ ký tự không hợp lệ", () => {
  assert.match(buildMermaidSvgId("r:12/abc"), /^studymate-mmd-[a-zA-Z0-9_-]+$/);
});
