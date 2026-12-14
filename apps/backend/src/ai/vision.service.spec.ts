import { Test, TestingModule } from '@nestjs/testing';
import { NoObjectGeneratedError } from 'ai';
import { AiService } from './ai.service.js';
import { VisionService } from './vision.service.js';
import type { VisionIngestionOutput } from './schemas/vision-ingestion.schema.js';

describe('VisionService', () => {
  let service: VisionService;
  let aiService: {
    prepare: ReturnType<typeof vi.fn>;
    generateObjectForFeature: ReturnType<typeof vi.fn>;
    generateTextForFeature: ReturnType<typeof vi.fn>;
  };

  const mockVisionOutput: VisionIngestionOutput = {
    image_category: 'mixed',
    title_or_topic: 'Đề kiểm tra Giải tích Chương 1',
    extracted_markdown: '## Câu 1\nTính giới hạn $$\\lim_{x \\to 0} \\frac{\\sin x}{x}$$',
    visual_description: 'Đồ thị hàm số bậc 3 cắt trục tung tại (0, 2).',
    contains_table: false,
    contains_formula_or_code: true,
    chunks: [
      {
        content:
          '# Đề kiểm tra Giải tích Chương 1 > ## Câu 1\nTính giới hạn $$\\lim_{x \\to 0} \\frac{\\sin x}{x}$$\nĐồ thị hàm số bậc 3 cắt trục tung tại (0, 2).',
        raw_content:
          'Tính giới hạn $$\\lim_{x \\to 0} \\frac{\\sin x}{x}$$\nĐồ thị hàm số bậc 3 cắt trục tung tại (0, 2).',
        headings: ['Đề kiểm tra Giải tích Chương 1', 'Câu 1'],
        chunk_type: 'mixed',
        has_table: false,
        has_image: true,
      },
    ],
  };

  beforeEach(async () => {
    aiService = {
      prepare: vi.fn().mockReturnValue({ prompt: 'mocked-vision-prompt' }),
      generateObjectForFeature: vi
        .fn()
        .mockResolvedValue({ object: mockVisionOutput }),
      generateTextForFeature: vi.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        VisionService,
        {
          provide: AiService,
          useValue: aiService,
        },
      ],
    }).compile();

    service = module.get<VisionService>(VisionService);
  });

  it('analyzes and chunks an image in a single pass via generateObjectForFeature', async () => {
    const result = await service.analyzeAndChunkImage(
      Buffer.from('image-bytes'),
      'image/png',
      'exam.png',
    );

    expect(result).toEqual(mockVisionOutput);
    expect(aiService.prepare).toHaveBeenCalledWith('VISION_OCR', {
      fileName: 'exam.png',
    });
    expect(aiService.generateObjectForFeature).toHaveBeenCalledWith(
      'VISION_OCR',
      { fileName: 'exam.png' },
      expect.objectContaining({
        messages: [
          expect.objectContaining({
            role: 'user',
            content: expect.arrayContaining([
              expect.objectContaining({ type: 'text' }),
              expect.objectContaining({
                type: 'image',
                mediaType: 'image/png',
              }),
            ]),
          }),
        ],
      }),
    );
  });

  it('composes enriched markdown from vision output', async () => {
    const text = await service.extractTextFromImage(
      Buffer.from('image-bytes'),
      'image/png',
      'exam.png',
    );

    expect(text).toContain('# Đề kiểm tra Giải tích Chương 1');
    expect(text).toContain('## Nội dung văn bản trích xuất');
    expect(text).toContain('## Mô tả chi tiết hình ảnh / biểu đồ');
  });

  it('tự động fallback sang generateTextForFeature khi Output.object gặp NoObjectGeneratedError ("No output generated.")', async () => {
    const noObjError = new NoObjectGeneratedError({
      message: 'No output generated.',
      response: { id: 'resp-1', timestamp: new Date(), modelId: 'gemini/gemini-3.5-flash-lite' },
      usage: {
        inputTokens: 10,
        outputTokens: 0,
        totalTokens: 10,
        inputTokenDetails: {
          noCacheTokens: undefined,
          cacheReadTokens: undefined,
          cacheWriteTokens: undefined,
        },
        outputTokenDetails: {
          textTokens: undefined,
          reasoningTokens: undefined,
        },
      },
      finishReason: 'stop',
    });
    aiService.generateObjectForFeature.mockRejectedValueOnce(noObjError);
    aiService.generateTextForFeature.mockResolvedValueOnce({
      text: `\`\`\`json\n${JSON.stringify({
        image_category: 'document_photo',
        title_or_topic: 'Ghi chú SampleImg_1',
        extracted_markdown: 'Phương trình bậc 2: $ax^2 + bx + c = 0$',
        visual_description: '',
        contains_table: false,
        contains_formula_or_code: true,
      })}\n\`\`\``,
    });

    const result = await service.analyzeAndChunkImage(
      Buffer.from('img'),
      'image/jpeg',
      'SampleImg_1.jpg',
    );

    expect(aiService.generateTextForFeature).toHaveBeenCalledWith(
      'VISION_OCR',
      { fileName: 'SampleImg_1.jpg' },
      expect.objectContaining({
        messages: expect.any(Array),
      }),
    );
    expect(result.title_or_topic).toBe('Ghi chú SampleImg_1');
    expect(result.chunks).toHaveLength(1);
    expect(result.chunks[0].raw_content).toContain('$ax^2 + bx + c = 0$');
  });

  it('ném thông báo tiếng Việt dễ hiểu nếu cả Output.object lẫn fallback đều trả rỗng', async () => {
    const noObjError = new NoObjectGeneratedError({
      message: 'No output generated.',
      response: { id: 'resp-1', timestamp: new Date(), modelId: 'gemini/gemini-3.5-flash-lite' },
      usage: {
        inputTokens: 10,
        outputTokens: 0,
        totalTokens: 10,
        inputTokenDetails: {
          noCacheTokens: undefined,
          cacheReadTokens: undefined,
          cacheWriteTokens: undefined,
        },
        outputTokenDetails: {
          textTokens: undefined,
          reasoningTokens: undefined,
        },
      },
      finishReason: 'stop',
    });
    aiService.generateObjectForFeature.mockRejectedValueOnce(noObjError);
    aiService.generateTextForFeature.mockResolvedValueOnce({ text: '' });

    await expect(
      service.analyzeAndChunkImage(
        Buffer.from('img'),
        'image/jpeg',
        'SampleImg_1.jpg',
      ),
    ).rejects.toThrow('Mô hình Vision AI không trả về dữ liệu trích xuất hợp lệ');
  });

  it('chuẩn hóa mime image/jpg thành image/jpeg và fallback khi JSON trả về enum lạ', async () => {
    const noObjError = new NoObjectGeneratedError({
      message: 'No output generated.',
      response: { id: 'resp-2', timestamp: new Date(), modelId: 'gemini/gemini-3.5-flash-lite' },
      usage: {
        inputTokens: 10,
        outputTokens: 0,
        totalTokens: 10,
        inputTokenDetails: {
          noCacheTokens: undefined,
          cacheReadTokens: undefined,
          cacheWriteTokens: undefined,
        },
        outputTokenDetails: {
          textTokens: undefined,
          reasoningTokens: undefined,
        },
      },
      finishReason: 'stop',
    });
    aiService.generateObjectForFeature.mockRejectedValueOnce(noObjError);
    aiService.generateTextForFeature.mockResolvedValueOnce({
      text: JSON.stringify({
        image_category: 'custom_photo_type',
        title_or_topic: 'Sơ đồ SampleImg_2',
        extracted_markdown: 'Cây nhị phân tìm kiếm (BST)',
        visual_description: 'Sơ đồ nút gốc và các nhánh con.',
        chunks: [
          {
            content: 'Cây nhị phân tìm kiếm (BST)',
            raw_content: 'Cây nhị phân tìm kiếm (BST)',
            chunk_type: 'diagram',
          },
        ],
      }),
    });

    const result = await service.analyzeAndChunkImage(
      Buffer.from('jpg-bytes'),
      'image/jpg',
      'SampleImg_2.jpg',
    );

    expect(aiService.generateObjectForFeature).toHaveBeenCalledWith(
      'VISION_OCR',
      { fileName: 'SampleImg_2.jpg' },
      expect.objectContaining({
        messages: [
          expect.objectContaining({
            content: expect.arrayContaining([
              expect.objectContaining({
                type: 'image',
                mediaType: 'image/jpeg',
              }),
            ]),
          }),
        ],
      }),
    );
    expect(result.image_category).toBe('mixed');
    expect(result.chunks[0].chunk_type).toBe('mixed');
    expect(result.title_or_topic).toBe('Sơ đồ SampleImg_2');
  });
});
