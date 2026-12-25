import { tool } from 'ai';
import { z } from 'zod';
import type {
  GenerateIllustrationImageCallback,
  GenerateIllustrationImageToolOutput,
  ToolCallTracker,
} from '../../types.js';

export const MAX_IMAGE_GENERATIONS_PER_TURN = 2;

export const generateIllustrationImageInputSchema = z.object({
  prompt: z
    .string()
    .min(5)
    .max(2000)
    .describe(
      'Detailed visual description of the illustration to generate (English produces sharper results with FLUX.1 schnell). Describe subject, style (e.g., clean flat educational illustration, minimalist vector-style graphic), lighting, color palette, and layout clearly. STRICT: prefer pure visual metaphor, geometric shapes, and icons with NO text, NO words, NO letters, and NO labels inside the raster image (FLUX.1 schnell often garbles embedded text — use ```mermaid or ```svg whenever text labels are needed).',
    ),
  alt: z
    .string()
    .max(160)
    .optional()
    .describe(
      'Short Vietnamese caption/alt text describing the generated illustration.',
    ),
  steps: z
    .number()
    .int()
    .min(1)
    .max(8)
    .default(4)
    .optional()
    .describe('Diffusion steps (1-8, default 4 for fast generation).'),
  seed: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe('Optional deterministic seed for reproducibility.'),
});

export function toGenerateIllustrationImageLightweightOutput(
  output?: GenerateIllustrationImageToolOutput,
): Record<string, unknown> | undefined {
  if (!output) return undefined;
  return {
    found: output.found,
    imageRef: output.imageRef,
    ...(output.assetId ? { assetId: output.assetId } : {}),
    ...(output.alt ? { alt: output.alt } : {}),
    ...(output.modelName ? { modelName: output.modelName } : {}),
    ...(output.previewUrl ? { previewUrl: output.previewUrl } : {}),
    ...(output.limitReached ? { limitReached: true } : {}),
    ...(output.message ? { message: output.message } : {}),
  };
}

export function createGenerateIllustrationImageTool(
  callback: GenerateIllustrationImageCallback,
  tracker?: ToolCallTracker,
) {
  return tool({
    description:
      'Generate a brand-new illustrative image using AI (Cloudflare Workers AI FLUX.1 schnell) and save it persistently to storage. Use when the student explicitly requests generating an image OR when a custom visual illustration (concept art, metaphor, visual scene) genuinely improves understanding and no document/web image fits. For flowcharts, sequence diagrams, ER diagrams, or text-heavy labeled diagrams, prefer ```mermaid or ```svg instead. Max 2 calls per turn.',
    inputSchema: generateIllustrationImageInputSchema,
    execute: async (
      { prompt, alt, steps, seed },
      { toolCallId, abortSignal },
    ): Promise<GenerateIllustrationImageToolOutput> => {
      const normalizedPrompt = prompt.trim();
      const currentCount = tracker?.getImageGenerationCount?.() ?? 0;

      if (currentCount >= MAX_IMAGE_GENERATIONS_PER_TURN) {
        const limitOutput: GenerateIllustrationImageToolOutput = {
          found: false,
          imageRef: '',
          prompt: normalizedPrompt,
          alt,
          limitReached: true,
          message: `Đã đạt giới hạn tối đa ${MAX_IMAGE_GENERATIONS_PER_TURN} ảnh AI tạo mới trong một lượt trả lời.`,
        };
        if (toolCallId && tracker) {
          tracker.recordOutput(
            toolCallId,
            'generateIllustrationImage',
            limitOutput,
            toGenerateIllustrationImageLightweightOutput(limitOutput),
          );
        }
        return limitOutput;
      }

      tracker?.recordImageGeneration?.();

      const result = await callback(
        {
          prompt: normalizedPrompt,
          alt: alt?.trim(),
          steps: steps ?? 4,
          seed,
        },
        abortSignal,
      );

      if (
        result.found &&
        result.assetId &&
        result.previewUrl &&
        tracker?.allocateGeneratedImage
      ) {
        const allocated = tracker.allocateGeneratedImage({
          assetId: result.assetId,
          alt: result.alt ?? alt?.trim(),
          previewUrl: result.previewUrl,
          caption: result.alt ?? alt?.trim() ?? null,
        });
        result.imageRef = allocated.imageRef;
        result.previewUrl = allocated.previewUrl;
      }

      if (toolCallId && tracker) {
        tracker.recordOutput(
          toolCallId,
          'generateIllustrationImage',
          result,
          toGenerateIllustrationImageLightweightOutput(result),
        );
      }

      return result;
    },
    toModelOutput: ({ output }) => {
      if (!output?.found) {
        return {
          type: 'text',
          value:
            output?.message ||
            'Không thể tạo hình ảnh minh họa lúc này. Hãy thử minh họa bằng Mermaid/SVG hoặc giải thích bằng văn bản.',
        };
      }
      const label = output.alt?.trim() || 'Hình minh họa AI';
      return {
        type: 'text',
        value: `Đã tạo thành công hình ảnh [${output.imageRef}]. Hãy chèn trực tiếp vào vị trí phù hợp trong câu trả lời bằng cú pháp: ![${label}](studymate-asset:${output.imageRef})`,
      };
    },
  });
}
