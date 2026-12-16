import test from "node:test";
import assert from "node:assert/strict";
import {
  formatModelTriggerLabel,
  MODEL_PRESETS,
  resolveActivePresetKey,
} from "../model-presets.helper.ts";

test("resolveActivePresetKey nhận diện đúng 3 preset mặc định và giữ nguyên studymate-standar", () => {
  assert.equal(resolveActivePresetKey(MODEL_PRESETS[0].config), "fast");
  assert.equal(MODEL_PRESETS[1].config.modelId, "studymate-standar");
  assert.equal(resolveActivePresetKey(MODEL_PRESETS[1].config), "balanced");
  assert.equal(resolveActivePresetKey(MODEL_PRESETS[2].config), "deep");
});

test("resolveActivePresetKey trả về null khi người dùng chọn kết hợp nâng cao", () => {
  assert.equal(
    resolveActivePresetKey({
      modelId: "studymate-flash",
      effort: "high",
      thinking: true,
    }),
    null,
  );
});

test("formatModelTriggerLabel không cắt chữ Cân bằng / Suy luận sâu", () => {
  const models = [
    { id: "studymate-flash", name: "StudyMate Flash", desc: "" },
    { id: "studymate-standar", name: "StudyMate Standard", desc: "" },
    { id: "studymate-pro", name: "StudyMate Pro", desc: "" },
  ];
  const priorityOptions = [
    { key: "fast", label: "Nhanh" },
    { key: "balanced", label: "Cân bằng" },
    { key: "deep", label: "Suy luận sâu" },
  ];

  const balanced = formatModelTriggerLabel(
    MODEL_PRESETS[1].config,
    models,
    priorityOptions,
  );
  assert.equal(balanced.shortLabel, "Cân bằng");

  const custom = formatModelTriggerLabel(
    { modelId: "studymate-pro", effort: "low", thinking: false },
    models,
    priorityOptions,
  );
  assert.equal(custom.shortLabel, "Pro · Nhanh");
});
