import type { AIModelItem, ModelConfig } from "../types";
import type { PriorityOption } from "../constants";

export type ModelPresetKey = "fast" | "balanced" | "deep";

export interface ModelPresetDefinition {
  key: ModelPresetKey;
  label: string;
  desc: string;
  config: ModelConfig;
}

export const MODEL_PRESETS: ModelPresetDefinition[] = [
  {
    key: "fast",
    label: "Nhanh",
    desc: "Phản hồi tức thì cho hỏi đáp ngắn",
    config: { modelId: "studymate-flash", effort: "low", thinking: false },
  },
  {
    key: "balanced",
    label: "Cân bằng",
    desc: "Tối ưu cho tài liệu học tập & bài tập",
    config: { modelId: "studymate-standar", effort: "medium", thinking: false },
  },
  {
    key: "deep",
    label: "Suy luận sâu",
    desc: "Phân tích chuyên sâu & giải bài phức tạp",
    config: { modelId: "studymate-pro", effort: "high", thinking: true },
  },
];

export function resolveActivePresetKey(
  config: ModelConfig,
): ModelPresetKey | null {
  if (
    config.modelId === "studymate-flash" &&
    config.effort === "low" &&
    !config.thinking
  ) {
    return "fast";
  }
  if (
    config.modelId === "studymate-standar" &&
    config.effort === "medium" &&
    !config.thinking
  ) {
    return "balanced";
  }
  if (
    config.modelId === "studymate-pro" &&
    (config.thinking ||
      config.effort === "high" ||
      config.effort === "extra" ||
      config.effort === "max")
  ) {
    return "deep";
  }
  return null;
}

export function resolveActivePriorityKey(
  config: ModelConfig,
): PriorityOption["key"] {
  if (
    config.thinking ||
    config.effort === "high" ||
    config.effort === "extra" ||
    config.effort === "max"
  ) {
    return "deep";
  }
  if (config.effort === "low") {
    return "fast";
  }
  return "balanced";
}

export function formatModelTriggerLabel(
  config: ModelConfig,
  models: AIModelItem[],
  priorityOptions: PriorityOption[],
): { shortLabel: string; fullTitle: string } {
  const model = models.find((m) => m.id === config.modelId) ?? models[0];
  const priorityKey = resolveActivePriorityKey(config);
  const priorityLabel =
    priorityOptions.find((p) => p.key === priorityKey)?.label ?? "Cân bằng";
  const presetKey = resolveActivePresetKey(config);
  const preset = presetKey
    ? MODEL_PRESETS.find((p) => p.key === presetKey)
    : undefined;

  const modelShort = model.name.replace(/^StudyMate\s+/i, "");

  return {
    shortLabel: preset ? preset.label : `${modelShort} · ${priorityLabel}`,
    fullTitle: `${model.name} · Mức suy luận: ${priorityLabel}`,
  };
}
