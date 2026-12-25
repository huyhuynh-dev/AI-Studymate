import { Injectable, Logger } from '@nestjs/common';
import { NoObjectGeneratedError } from 'ai';
import { AiService } from './ai.service.js';
import {
  buildVisionOcrJsonFallbackInstruction,
  VISION_OCR_PROMPT,
} from './prompts/templates/vision-ocr.prompt.js';
import {
  visionIngestionSchema,
  type VisionIngestionOutput,
} from './schemas/vision-ingestion.schema.js';

export { VISION_OCR_PROMPT };

const ALLOWED_IMAGE_CATEGORIES = new Set([
  'document_photo',
  'diagram_chart',
  'code_screenshot',
  'natural_image',
  'mixed',
]);

const ALLOWED_CHUNK_TYPES = new Set([
  'text',
  'table',
  'code',
  'formula',
  'image_desc',
  'mixed',
]);

function normalizeImageMimeType(mimeType: string): string {
  const lowered = mimeType.trim().toLowerCase();
  if (lowered === 'image/jpg') {
    return 'image/jpeg';
  }
  return mimeType;
}

function isNoObjectGeneratedFailure(error: unknown): boolean {
  if (NoObjectGeneratedError.isInstance(error)) {
    return true;
  }
  if (!(error instanceof Error)) {
    return false;
  }
  return (
    error.name === 'AI_NoObjectGeneratedError' ||
    /no output generated/i.test(error.message)
  );
}

function stripJsonCodeFences(rawText: string): string {
  const trimmed = rawText.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return candidate.slice(firstBrace, lastBrace + 1);
  }
  return candidate;
}

function parseVisionJsonFromText(
  rawText: string,
  fileName?: string,
): VisionIngestionOutput | null {
  if (!rawText?.trim()) {
    return null;
  }

  let parsedRaw: unknown;
  try {
    parsedRaw = JSON.parse(stripJsonCodeFences(rawText));
  } catch {
    return null;
  }

  if (!parsedRaw || typeof parsedRaw !== 'object' || Array.isArray(parsedRaw)) {
    return null;
  }

  const record = parsedRaw as Record<string, unknown>;
  const titleOrTopic =
    typeof record.title_or_topic === 'string' && record.title_or_topic.trim()
      ? record.title_or_topic.trim()
      : fileName?.trim() || 'Tài liệu hình ảnh';
  const extractedMarkdown =
    typeof record.extracted_markdown === 'string'
      ? record.extracted_markdown
      : '';
  const visualDescription =
    typeof record.visual_description === 'string'
      ? record.visual_description
      : '';

  const fallbackBody =
    extractedMarkdown.trim() || visualDescription.trim() || titleOrTopic;

  const rawChunks = Array.isArray(record.chunks) ? record.chunks : [];
  const normalizedChunks =
    rawChunks.length > 0
      ? rawChunks.map((chunk) => {
          const c =
            chunk && typeof chunk === 'object'
              ? (chunk as Record<string, unknown>)
              : {};
          const rawBody =
            typeof c.raw_content === 'string' && c.raw_content.trim()
              ? c.raw_content.trim()
              : typeof c.content === 'string' && c.content.trim()
                ? c.content.trim()
                : fallbackBody;
          const headings = Array.isArray(c.headings)
            ? c.headings.filter((h): h is string => typeof h === 'string')
            : [titleOrTopic];
          const content =
            typeof c.content === 'string' && c.content.trim()
              ? c.content.trim()
              : rawBody;
          return {
            content,
            raw_content: rawBody,
            headings,
            chunk_type:
              typeof c.chunk_type === 'string' &&
              ALLOWED_CHUNK_TYPES.has(c.chunk_type)
                ? c.chunk_type
                : 'mixed',
            has_table: Boolean(c.has_table),
            has_image:
              typeof c.has_image === 'boolean'
                ? c.has_image
                : Boolean(visualDescription.trim()),
          };
        })
      : [
          {
            content: `# ${titleOrTopic}\n${fallbackBody}`,
            raw_content: fallbackBody,
            headings: [titleOrTopic],
            chunk_type: visualDescription.trim() ? 'mixed' : 'text',
            has_table: Boolean(record.contains_table),
            has_image: Boolean(visualDescription.trim()),
          },
        ];

  const normalizedCategory =
    typeof record.image_category === 'string' &&
    ALLOWED_IMAGE_CATEGORIES.has(record.image_category)
      ? record.image_category
      : 'mixed';

  const normalized = {
    image_category: normalizedCategory,
    title_or_topic: titleOrTopic,
    extracted_markdown: extractedMarkdown,
    visual_description: visualDescription,
    contains_table: Boolean(record.contains_table),
    contains_formula_or_code: Boolean(record.contains_formula_or_code),
    chunks: normalizedChunks,
  };

  const validation = visionIngestionSchema.safeParse(normalized);
  return validation.success ? validation.data : null;
}

@Injectable()
export class VisionService {
  private readonly logger = new Logger(VisionService.name);

  constructor(private readonly aiService: AiService) {}

  /**
   * Thực hiện Single-Pass Multimodal Analysis trên hình ảnh:
   * 1. Trích xuất toàn bộ chữ, bảng biểu (Markdown), công thức (LaTeX) và code.
   * 2. Mô tả chi tiết hình ảnh, biểu đồ, sơ đồ bằng Tiếng Việt.
   * 3. Phân đoạn thành các semantic chunks chuẩn Zod Schema cho Database RAG.
   */
  async analyzeAndChunkImage(
    imageBuffer: Buffer,
    mimeType: string,
    fileName?: string,
  ): Promise<VisionIngestionOutput> {
    const prepared = this.aiService.prepare('VISION_OCR', { fileName });
    const normalizedMimeType = normalizeImageMimeType(mimeType);

    try {
      const { object } = await this.aiService.generateObjectForFeature(
        'VISION_OCR',
        { fileName },
        {
          messages: [
            {
              role: 'user',
              content: [
                { type: 'text', text: prepared.prompt },
                {
                  type: 'image',
                  image: imageBuffer,
                  mediaType: normalizedMimeType,
                },
              ],
            },
          ],
        },
      );

      return object;
    } catch (error: unknown) {
      if (isNoObjectGeneratedFailure(error)) {
        const inlineText = (error as { text?: unknown }).text;
        if (typeof inlineText === 'string' && inlineText.trim()) {
          const inlineParsed = parseVisionJsonFromText(inlineText, fileName);
          if (inlineParsed) {
            this.logger.warn(
              `Vision OCR [${fileName ?? 'image'}]: khôi phục thành công JSON từ NoObjectGeneratedError.text.`,
            );
            return inlineParsed;
          }
        }

        this.logger.warn(
          `Vision OCR [${fileName ?? 'image'}]: Output.object trả về rỗng ("No output generated"), chuyển sang fallback generateText JSON...`,
        );

        try {
          const fallbackResult = await this.aiService.generateTextForFeature(
            'VISION_OCR',
            { fileName },
            {
              messages: [
                {
                  role: 'user',
                  content: [
                    {
                      type: 'text',
                      text: `${prepared.prompt}\n\n${buildVisionOcrJsonFallbackInstruction()}`,
                    },
                    {
                      type: 'image',
                      image: imageBuffer,
                      mediaType: normalizedMimeType,
                    },
                  ],
                },
              ],
            },
          );

          const parsedFallback = parseVisionJsonFromText(
            fallbackResult.text ?? '',
            fileName,
          );
          if (parsedFallback) {
            return parsedFallback;
          }
        } catch (fallbackErr: unknown) {
          const fallbackMsg =
            fallbackErr instanceof Error
              ? fallbackErr.message
              : String(fallbackErr);
          this.logger.warn(
            `Fallback generateText cho Vision OCR [${fileName ?? 'image'}] thất bại: ${fallbackMsg}`,
          );
        }

        throw new Error(
          'Mô hình Vision AI không trả về dữ liệu trích xuất hợp lệ từ hình ảnh. Vui lòng kiểm tra chất lượng ảnh hoặc thử lại sau.',
        );
      }

      const message = error instanceof Error ? error.message : String(error);
      const stack = error instanceof Error ? error.stack : undefined;
      this.logger.error(
        `Lỗi khi gọi Vision Ingestion LLM: ${message}`,
        stack,
      );
      throw new Error(`Vision LLM phân tích hình ảnh thất bại: ${message}`);
    }
  }

  /**
   * Ghép kết quả trích xuất văn bản và mô tả thị giác từ Vision LLM
   * thành một tài liệu Enriched Markdown thống nhất để lưu vào cột documents.raw_text.
   */
  composeEnrichedMarkdown(output: VisionIngestionOutput): string {
    const sections: string[] = [];

    const title = output.title_or_topic.trim();
    if (title) {
      sections.push(`# ${title}`);
    }

    const extracted = output.extracted_markdown.trim();
    if (extracted) {
      sections.push(`## Nội dung văn bản trích xuất\n\n${extracted}`);
    }

    const visualDesc = output.visual_description.trim();
    if (visualDesc) {
      sections.push(
        `## Mô tả chi tiết hình ảnh / biểu đồ\n\n${visualDesc}`,
      );
    }

    return sections.join('\n\n').trim();
  }

  /**
   * Đọc trực tiếp hình ảnh theo yêu cầu cụ thể của Chat Agent (On-Demand Vision).
   * Tái sử dụng profile VISION qua AiService, đặt timeout mặc định 25s và không log base64.
   */
  async inspectImageForQuestion(params: {
    imageBuffer: Buffer;
    mimeType: string;
    question: string;
    caption?: string | null;
    existingDescription?: string | null;
    fileName?: string;
    pageNo?: number | null;
    assetType?: string;
    abortSignal?: AbortSignal;
    timeoutMs?: number;
  }): Promise<{ answer: string; inspected: true }> {
    const payload = {
      question: params.question.trim(),
      caption: params.caption ?? null,
      existingDescription: params.existingDescription ?? null,
      fileName: params.fileName,
      pageNo: params.pageNo ?? null,
      assetType: params.assetType,
    };

    const prepared = this.aiService.prepare('VISION_INSPECT', payload);
    const normalizedMimeType = normalizeImageMimeType(params.mimeType);

    const timeoutController = new AbortController();
    const timeoutMs = params.timeoutMs ?? 25_000;
    const timeoutId = setTimeout(() => timeoutController.abort(), timeoutMs);
    const effectiveSignal = params.abortSignal
      ? AbortSignal.any([params.abortSignal, timeoutController.signal])
      : timeoutController.signal;

    try {
      const result = await this.aiService.generateTextForFeature(
        'VISION_INSPECT',
        payload,
        {
          abortSignal: effectiveSignal,
          messages: [
            {
              role: 'user',
              content: [
                { type: 'text', text: prepared.prompt },
                {
                  type: 'image',
                  image: params.imageBuffer,
                  mediaType: normalizedMimeType,
                },
              ],
            },
          ],
        },
      );

      const answer = (result.text ?? '').trim();
      if (!answer) {
        throw new Error('Mô hình Vision trả về nội dung rỗng.');
      }

      return { answer, inspected: true };
    } catch (error: unknown) {
      if (timeoutController.signal.aborted && !params.abortSignal?.aborted) {
        throw new Error(
          `Quá thời gian đọc trực tiếp hình ảnh (${Math.round(timeoutMs / 1000)}s).`,
        );
      }
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `Vision inspect [${params.fileName ?? 'image'}#p${params.pageNo ?? '?'}] thất bại: ${message}`,
      );
      throw new Error(`Không thể phân tích trực tiếp hình ảnh: ${message}`);
    } finally {
      clearTimeout(timeoutId);
    }
  }

  /**
   * Giữ tương thích ngược cho các lời gọi chỉ cần lấy chuỗi Markdown từ ảnh.
   */
  async extractTextFromImage(
    imageBuffer: Buffer,
    mimeType: string,
    fileName?: string,
  ): Promise<string> {
    const output = await this.analyzeAndChunkImage(
      imageBuffer,
      mimeType,
      fileName,
    );
    return this.composeEnrichedMarkdown(output);
  }
}
