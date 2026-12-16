import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { validateEmailFormat } from "./auth-validation.ts";

describe("auth-validation", () => {
  it("trả về thông báo khi email rỗng hoặc chỉ có khoảng trắng", () => {
    assert.equal(validateEmailFormat(""), "Vui lòng nhập địa chỉ email của bạn.");
    assert.equal(
      validateEmailFormat("   ", "Vui lòng nhập địa chỉ email học tập."),
      "Vui lòng nhập địa chỉ email học tập.",
    );
  });

  it("trả về thông báo tiếng Việt khi email thiếu @ hoặc sai định dạng", () => {
    assert.equal(validateEmailFormat("minh.sinhvien"), "Địa chỉ email không đúng định dạng.");
    assert.equal(validateEmailFormat("minh@"), "Địa chỉ email không đúng định dạng.");
    assert.equal(validateEmailFormat("minh@student"), "Địa chỉ email không đúng định dạng.");
  });

  it("trả về null khi email hợp lệ (kể cả có khoảng trắng hai đầu)", () => {
    assert.equal(validateEmailFormat("  minh@student.edu.vn "), null);
  });
});
