import test from "node:test";
import assert from "node:assert/strict";
import {
  formatTableAsMarkdown,
  formatTableAsTsv,
} from "../markdown-table.helper.ts";

test("formatTableAsMarkdown xuất bảng Markdown chuẩn và escape dấu |", () => {
  const md = formatTableAsMarkdown([
    ["Thuật toán", "Độ phức tạp"],
    ["Binary Search", "O(log N) | Tốt"],
  ]);

  assert.equal(
    md,
    "| Thuật toán | Độ phức tạp |\n| --- | --- |\n| Binary Search | O(log N) \\| Tốt |",
  );
});

test("formatTableAsTsv định dạng tab sạch cho Excel/Sheets", () => {
  const tsv = formatTableAsTsv([
    ["Cột 1", "Cột 2"],
    ["Giá\ntrị A", "Giá trị B"],
  ]);

  assert.equal(tsv, "Cột 1\tCột 2\nGiá trị A\tGiá trị B");
});
