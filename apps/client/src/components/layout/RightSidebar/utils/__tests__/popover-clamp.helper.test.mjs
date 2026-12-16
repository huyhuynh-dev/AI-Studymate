import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { computeBoundedPopoverPosition } from "../popover-clamp.helper.ts";

describe("popover-clamp.helper", () => {
  it("kẹp popover BackgroundJobsTray hoàn toàn bên trong RightSidebar 320px và 384px", () => {
    const pos384 = computeBoundedPopoverPosition({
      triggerRect: { top: 12, bottom: 44, left: 1010, right: 1090, width: 80, height: 32 },
      containerRect: { top: 0, bottom: 720, left: 880, right: 1264, width: 384, height: 720 },
      viewportWidth: 1280,
      viewportHeight: 720,
      preferredWidth: 320,
      estimatedHeight: 280,
      headerBottom: 56,
      preferredPlacement: "bottom",
      align: "right",
    });

    assert.ok(pos384.left >= 880 + 12, "Không vượt quá mép trái 384px");
    assert.ok(pos384.left + pos384.width <= 1264 - 12, "Không vượt quá mép phải 384px");

    const pos320 = computeBoundedPopoverPosition({
      triggerRect: { top: 12, bottom: 44, left: 1020, right: 1100, width: 80, height: 32 },
      containerRect: { top: 0, bottom: 720, left: 944, right: 1264, width: 320, height: 720 },
      viewportWidth: 1280,
      viewportHeight: 720,
      preferredWidth: 320,
      estimatedHeight: 280,
      headerBottom: 56,
      preferredPlacement: "bottom",
      align: "right",
    });

    assert.equal(pos320.width, 296);
    assert.equal(pos320.left, 956);
    assert.ok(pos320.left + pos320.width <= 1252);
  });

  it("tự lật xuống dưới khi CitationBadge nằm sát dưới header", () => {
    const pos = computeBoundedPopoverPosition({
      triggerRect: { top: 72, bottom: 92, left: 1120, right: 1152, width: 32, height: 20 },
      containerRect: { top: 0, bottom: 720, left: 880, right: 1264, width: 384, height: 720 },
      viewportWidth: 1280,
      viewportHeight: 720,
      preferredWidth: 320,
      estimatedHeight: 210,
      headerBottom: 56,
      preferredPlacement: "top",
      align: "center",
    });

    assert.equal(pos.placement, "bottom");
    assert.ok(pos.top >= 92 + 8);
    assert.ok(pos.left + pos.width <= 1252);
  });

  it("kẹp CitationBadge ở sát mép trái không tràn sang main panel", () => {
    const pos = computeBoundedPopoverPosition({
      triggerRect: { top: 320, bottom: 340, left: 896, right: 926, width: 30, height: 20 },
      containerRect: { top: 0, bottom: 720, left: 880, right: 1264, width: 384, height: 720 },
      viewportWidth: 1280,
      viewportHeight: 720,
      preferredWidth: 320,
      estimatedHeight: 200,
      headerBottom: 56,
      preferredPlacement: "top",
      align: "center",
    });

    assert.equal(pos.placement, "top");
    assert.ok(pos.left >= 892);
    assert.ok(pos.left + pos.width <= 1252);
  });
});
