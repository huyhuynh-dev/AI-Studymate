import test from "node:test";
import assert from "node:assert/strict";
import {
  extractFileExtension,
  resolveFileIconDescriptor,
} from "../file-icon.helper.ts";

test("extractFileExtension trích xuất đúng đuôi tệp từ tên đầy đủ", () => {
  assert.equal(extractFileExtension("Bai_giang_01.PDF"), "pdf");
  assert.equal(extractFileExtension("Prompt Guide.v2.md"), "md");
  assert.equal(extractFileExtension("README"), "");
  assert.equal(extractFileExtension(".gitignore"), "");
});

test("resolveFileIconDescriptor ánh xạ đúng loại và preset cho từng định dạng tài liệu", () => {
  const pdf = resolveFileIconDescriptor("Chuong 1.pdf");
  assert.equal(pdf.extension, "pdf");
  assert.equal(pdf.displayLabel, "PDF");
  assert.equal(pdf.preset.type, "acrobat");

  const docx = resolveFileIconDescriptor("De_cuong.docx");
  assert.equal(docx.extension, "docx");
  assert.equal(docx.displayLabel, "DOCX");
  assert.equal(docx.preset.type, "document");

  const markdown = resolveFileIconDescriptor("Ghi chu.markdown");
  assert.equal(markdown.extension, "md");
  assert.equal(markdown.displayLabel, "MD");
  assert.equal(markdown.preset.type, "document");

  const yaml = resolveFileIconDescriptor("docker-compose.yaml");
  assert.equal(yaml.extension, "yml");
  assert.equal(yaml.displayLabel, "YML");
  assert.equal(yaml.preset.type, "code");

  const image = resolveFileIconDescriptor("So_do_thuat_toan.jpeg");
  assert.equal(image.extension, "jpg");
  assert.equal(image.displayLabel, "JPG");
  assert.equal(image.preset.type, "image");

  const unknown = resolveFileIconDescriptor("Tai lieu khong duoi");
  assert.equal(unknown.extension, "");
  assert.equal(unknown.displayLabel, "FILE");
  assert.equal(unknown.preset.type, "document");
});
