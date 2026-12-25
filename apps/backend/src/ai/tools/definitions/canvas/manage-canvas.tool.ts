import { tool } from 'ai';
import { z } from 'zod';
import type {
  ManageCanvasCallback,
  ManageCanvasToolInput,
  ManageCanvasToolOutput,
  ToolCallTracker,
} from '../../types.js';

export const manageCanvasInputSchema = z.object({
  action: z
    .enum(['create', 'update', 'get'])
    .describe(
      'create: create a new Canvas artifact for long documents, code, interactive HTML, SVG, or Mermaid diagrams. update: append a new version (v2, v3...) to an existing Canvas artifact. get: read the current content of an existing Canvas artifact before updating it.',
    ),
  artifactId: z
    .string()
    .optional()
    .describe('UUID of the existing Canvas artifact (required for update and get).'),
  title: z
    .string()
    .max(255)
    .optional()
    .describe('Short, descriptive title for the Canvas artifact (required for create).'),
  kind: z
    .enum(['document', 'code', 'html', 'svg', 'mermaid'])
    .optional()
    .default('document')
    .describe(
      'document: long-form structured study guide, report, essay, outline, or explanation (Markdown rendered in BlockNote). code: standalone source code. html: interactive HTML/CSS/JS app/simulation rendered in sandboxed preview. svg: vector SVG diagram. mermaid: Mermaid diagram.',
    ),
  language: z
    .string()
    .max(40)
    .optional()
    .describe('Programming language when kind is code (e.g., typescript, python, sql).'),
  content: z
    .string()
    .max(150_000)
    .optional()
    .describe(
      'Full Markdown content (for document) or raw source code (for code/html/svg/mermaid). Required for create and update.',
    ),
  changeSummary: z
    .string()
    .max(500)
    .optional()
    .describe('Brief 1-sentence summary of what changed in this version.'),
  versionNumber: z
    .number()
    .int()
    .min(1)
    .optional()
    .describe('Optional specific version number when action is get.'),
});

/**
 * Giữ payload gọn nhẹ khi lưu vào messages.message_json và trả lại cho LLM,
 * tránh nhồi 50-150KB HTML/tài liệu làm phình lịch sử hội thoại.
 */
export function toManageCanvasLightweightOutput(
  output?: ManageCanvasToolOutput,
): Record<string, unknown> | undefined {
  if (!output) return undefined;
  return {
    ok: output.ok,
    action: output.action,
    artifactId: output.artifactId,
    title: output.title,
    kind: output.kind,
    language: output.language,
    versionNumber: output.versionNumber,
    changeSummary: output.changeSummary,
    previewSnippet: output.previewSnippet,
    message: output.message,
  };
}

export function createManageCanvasTool(
  callback: ManageCanvasCallback,
  tracker?: ToolCallTracker,
) {
  return tool({
    description:
      'Create, read, or update a standalone Canvas artifact (separate editable side-by-side workspace with version history) for complete long-form outputs that students will read, edit, or iterate on multiple times — such as long reports, study guides, detailed solutions, lecture outlines, standalone source code, interactive HTML/CSS/JS demos, complex SVG diagrams, or large Mermaid diagrams. WHEN TO USE: Prefer manageCanvas when the deliverable is substantial (~400+ words / multi-section report / complete code file / interactive HTML preview) or when revising an existing Canvas artifact. DO NOT USE for short answers, simple explanations, or when the student specifically asks to save directly into the Summaries/Notes tab (use createDocumentSummary / manageNotes). FORMATTING RULES: (1) Do NOT embed raw chat citation tags like [c1] or [w2] inside Canvas content. (2) Inside Mermaid flowchart/graph blocks, ALWAYS wrap node labels containing (), [], {}, ;, =, <, >, ?, or / in double quotes (e.g., C["left = 0; right = len(arr) - 1"], F{"arr[mid] == target?"}). (3) Inside document Canvases you may also embed ```svg and ```html-preview blocks. After calling create/update, write a concise summary message pointing the student to open the Canvas card — do NOT repeat the full document inside the chat bubble.',
    inputSchema: manageCanvasInputSchema,
    execute: async (
      input: ManageCanvasToolInput,
      { toolCallId },
    ): Promise<ManageCanvasToolOutput> => {
      const output = await callback(input, toolCallId);
      if (toolCallId && tracker) {
        tracker.recordOutput(
          toolCallId,
          'manageCanvas',
          output,
          toManageCanvasLightweightOutput(output),
        );
      }
      return output;
    },
    toModelOutput: ({ output }) => ({
      type: 'text',
      value: JSON.stringify(
        output.action === 'get'
          ? output
          : (toManageCanvasLightweightOutput(output) ?? output),
      ),
    }),
  });
}
