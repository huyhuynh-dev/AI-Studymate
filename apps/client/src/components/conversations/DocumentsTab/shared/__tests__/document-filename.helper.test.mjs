import test from "node:test";
import assert from "node:assert/strict";
import {
  buildRenamedFileName,
  MAX_DOCUMENT_FILENAME_LENGTH,
  splitFileNameParts,
} from "../document-filename.helper.ts";

test("splitFileNameParts tách đúng baseName và phần mở rộng cuối", () => {
  assert.deepEqual(splitFileNameParts("report.v2.pdf"), {
    baseName: "report.v2",
    extension: ".pdf",
  });
  assert.deepEqual(splitFileNameParts("README"), {
    baseName: "README",
    extension: "",
  });
  assert.deepEqual(splitFileNameParts(".gitignore"), {
    baseName: ".gitignore",
    extension: "",
  });
});

test("buildRenamedFileName giữ nguyên phần mở rộng gốc và loại bỏ phần mở rộng lặp", () => {
  assert.deepEqual(buildRenamedFileName("Chuong 1", ".pdf"), {
    fileName: "Chuong 1.pdf",
    error: null,
  });
  assert.deepEqual(buildRenamedFileName("Chuong 1.PDF", ".pdf"), {
    fileName: "Chuong 1.pdf",
    error: null,
  });
});

test("buildRenamedFileName làm sạch ký tự điều khiển, dấu đường dẫn và kiểm tra độ dài", () => {
  assert.deepEqual(buildRenamedFileName("  tai/lieu\\moi\u0007  ", ".docx"), {
    fileName: "tailieumoi.docx",
    error: null,
  });

  const empty = buildRenamedFileName("   ", ".pdf");
  assert.equal(empty.fileName, "");
  assert.ok(empty.error);

  const tooLong = buildRenamedFileName(
    "a".repeat(MAX_DOCUMENT_FILENAME_LENGTH),
    ".pdf",
  );
  assert.equal(tooLong.fileName, "");
  assert.ok(tooLong.error);
});
