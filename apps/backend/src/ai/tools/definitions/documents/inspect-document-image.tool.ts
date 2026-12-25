import { tool } from 'ai';
import { z } from 'zod';
import type {
  InspectDocumentImageCallback,
  InspectDocumentImageToolOutput,
  ToolCallTracker,
} from '../../types.js';

export const MAX_IMAGE_INSPECTIONS_PER_TURN = 3;

export const inspectDocumentImageInputSchema = z.object({
  imageRef: z
    .string()
    .describe(
      'Short image reference ID returned by document tools (e.g., "img1", "img2") or a valid document asset UUID.',
    ),
  question: z
    .string()
    .min(2)
    .max(500)
    .describe(
      'Specific visual question to answer directly from the image pixels (e.g., "Read the exact bar values for 2024 on the Y-axis", "Transcribe the blurry formula in the bottom right box").',
    ),
});

export function toInspectDocumentImageLightweightOutput(
  output?: InspectDocumentImageToolOutput,
): Record<string, unknown> | undefined {
  if (!output) return undefined;
  return {
    found: output.found,
    imageRef: output.imageRef,
    ...(output.assetId ? { assetId: output.assetId } : {}),
    ...(output.documentId ? { documentId: output.documentId } : {}),
    ...(output.fileName ? { fileName: output.fileName } : {}),
    ...(output.pageNo !== undefined ? { pageNo: output.pageNo } : {}),
    ...(output.assetType ? { assetType: output.assetType } : {}),
    ...(output.caption ? { caption: output.caption } : {}),
    ...(output.previewUrl ? { previewUrl: output.previewUrl } : {}),
    question: output.question.slice(0, 200),
    ...(output.answer ? { summary: output.answer.slice(0, 240) } : {}),
    ...(output.limitReached ? { limitReached: true } : {}),
    ...(output.message ? { message: output.message } : {}),
  };
}

export function createInspectDocumentImageTool(
  callback: InspectDocumentImageCallback,
  tracker?: ToolCallTracker,
) {
  return tool({
    description:
      'Directly inspect an extracted document image using Vision AI when its existing text description/caption is missing or lacks fine visual details (axis numbers, small labels, blurry text, diagram arrows, colors, layout, or exact formulas). Use text descriptions first for speed; call this tool only when pixel-level inspection is genuinely needed. Max 3 calls per turn.',
    inputSchema: inspectDocumentImageInputSchema,
    execute: async (
      { imageRef, question },
      { toolCallId, abortSignal },
    ): Promise<InspectDocumentImageToolOutput> => {
      const normalizedRef = imageRef.trim();
      const normalizedQuestion = question.trim();

      const currentCount = tracker?.getImageInspectionCount?.() ?? 0;
      if (currentCount >= MAX_IMAGE_INSPECTIONS_PER_TURN) {
        const limitOutput: InspectDocumentImageToolOutput = {
          found: false,
          imageRef: normalizedRef,
          question: normalizedQuestion,
          limitReached: true,
          message: `Đã đạt giới hạn tối đa ${MAX_IMAGE_INSPECTIONS_PER_TURN} lần đọc trực tiếp hình ảnh trong một lượt trả lời. Hãy tổng hợp câu trả lời từ thông tin đã có.`,
        };
        if (toolCallId && tracker) {
          tracker.recordOutput(
            toolCallId,
            'inspectDocumentImage',
            limitOutput,
            toInspectDocumentImageLightweightOutput(limitOutput),
          );
        }
        return limitOutput;
      }

      tracker?.recordImageInspection?.(normalizedRef);

      const resolvedAsset = tracker?.getImageAsset?.(normalizedRef);
      const result = await callback(
        { imageRef: normalizedRef, question: normalizedQuestion },
        resolvedAsset,
        abortSignal,
      );

      if (result.found && result.assetId && tracker?.allocateImageAsset) {
        const allocated = tracker.allocateImageAsset({
          assetId: result.assetId,
          documentId: result.documentId ?? '',
          fileName: result.fileName ?? 'Tài liệu',
          assetType: result.assetType ?? 'image',
          pageNo: result.pageNo ?? null,
          caption: result.caption ?? null,
          hasVlmDescription: true,
          citationId: resolvedAsset?.citationId,
          previewUrl: result.previewUrl,
        });
        result.imageRef = allocated.imageRef;
        result.previewUrl = allocated.previewUrl;
      }

      if (toolCallId && tracker) {
        tracker.recordOutput(
          toolCallId,
          'inspectDocumentImage',
          result,
          toInspectDocumentImageLightweightOutput(result),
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
            `Không thể đọc trực tiếp hình ảnh "${output?.imageRef ?? ''}". Hãy dựa trên mô tả văn bản sẵn có hoặc báo rõ giới hạn cho học viên.`,
        };
      }

      const metaParts = [
        `[${output.imageRef}]`,
        output.fileName ? `Tài liệu: "${output.fileName}"` : null,
        typeof output.pageNo === 'number' ? `Trang ${output.pageNo}` : null,
        output.assetType ? `Loại: ${output.assetType}` : null,
      ].filter(Boolean);

      return {
        type: 'text',
        value: `Kết quả đọc trực tiếp hình ảnh ${metaParts.join(' | ')} (chèn ảnh bằng ![Mô tả ngắn](studymate-asset:${output.imageRef}) nếu hữu ích):\n${output.answer ?? ''}`,
      };
    },
  });
}
