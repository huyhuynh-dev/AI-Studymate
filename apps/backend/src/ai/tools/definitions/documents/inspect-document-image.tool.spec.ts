import { describe, it, expect, vi } from 'vitest';
import { ChatSessionToolTracker } from '../../tool-registry.service.js';
import {
  createInspectDocumentImageTool,
  MAX_IMAGE_INSPECTIONS_PER_TURN,
} from './inspect-document-image.tool.js';
import {
  allocateChunkImages,
  formatChunkImagesForModel,
} from './format-chunk-images.helper.js';
import { createSearchDocumentChunksTool } from './search-document-chunks.tool.js';
import type { InspectDocumentImageToolOutput } from '../../types.js';

describe('Document Image Assets & inspectDocumentImage tool', () => {
  describe('ChatSessionToolTracker image asset registry', () => {
    it('cấp phát img1, img2 tuần tự và khử trùng lặp theo assetId', () => {
      const tracker = new ChatSessionToolTracker();

      const first = tracker.allocateImageAsset({
        assetId: 'asset-uuid-1',
        documentId: 'doc-1',
        fileName: 'BaoCao.pdf',
        assetType: 'diagram_chart',
        pageNo: 3,
        caption: 'Biểu đồ doanh thu',
        hasVlmDescription: true,
        citationId: 'c1',
      });
      const second = tracker.allocateImageAsset({
        assetId: 'asset-uuid-2',
        documentId: 'doc-1',
        fileName: 'BaoCao.pdf',
        assetType: 'picture',
        pageNo: 4,
        caption: null,
        hasVlmDescription: false,
        citationId: 'c2',
      });
      const dup = tracker.allocateImageAsset({
        assetId: 'asset-uuid-1',
        documentId: 'doc-1',
        fileName: 'BaoCao.pdf',
        assetType: 'diagram_chart',
        pageNo: 3,
        caption: 'Biểu đồ doanh thu',
        hasVlmDescription: true,
      });

      expect(first.imageRef).toBe('img1');
      expect(first.previewUrl).toBe('/api/proxy/documents/assets/asset-uuid-1');
      expect(second.imageRef).toBe('img2');
      expect(dup.imageRef).toBe('img1');
      expect(tracker.getAllImageAssets()).toHaveLength(2);
      expect(tracker.getImageAsset('IMG1')?.assetId).toBe('asset-uuid-1');
      expect(tracker.getImageAsset('asset-uuid-2')?.imageRef).toBe('img2');
    });

    it('formatChunkImagesForModel trả hướng dẫn ngắn gọn kèm imgX', () => {
      const tracker = new ChatSessionToolTracker();
      const allocated = allocateChunkImages({
        assets: [
          {
            id: 'asset-1',
            assetType: 'diagram_chart',
            storageKey: 'users/u/assets/p1.png',
            caption: 'Sơ đồ kiến trúc',
            vlmDescription: 'Gồm 3 tầng...',
            pageNo: 2,
          },
        ],
        documentId: 'doc-1',
        fileName: 'KienTruc.pdf',
        citationId: 'c1',
        tracker,
      });

      const formatted = formatChunkImagesForModel(allocated);
      expect(formatted).toContain('[img1]');
      expect(formatted).toContain('studymate-asset:imgX');
      expect(formatted).toContain('Trang 2');
      expect(formatted).toContain('Sơ đồ kiến trúc');
      expect(formatted).toContain('đã có mô tả văn bản');
    });
  });

  describe('searchDocumentChunks tích hợp imageAssets', () => {
    it('gắn imageAssets và xuất chỉ dẫn [img1] trong toModelOutput', async () => {
      const tracker = new ChatSessionToolTracker();
      const callback = vi.fn().mockResolvedValue([
        {
          id: 'chunk-img-1',
          documentId: 'doc-1',
          fileName: 'Slide.pdf',
          chunkIndex: 0,
          pageNumbers: [5],
          headings: ['Kết quả'],
          content: 'Xem hình minh họa kết quả thực nghiệm bên dưới.',
          chunkType: 'image_desc',
          hasImage: true,
          hasTable: false,
          assets: [
            {
              id: 'asset-99',
              assetType: 'diagram_chart',
              storageKey: 'users/u/assets/chart.png',
              caption: 'Biểu đồ độ chính xác',
              vlmDescription: 'Biểu đồ cột so sánh 3 mô hình',
              pageNo: 5,
            },
          ],
          rrfScore: 0.03,
          vectorRank: 1,
          keywordRank: 1,
        },
      ]);

      const searchTool = createSearchDocumentChunksTool(callback, tracker);
      const output = await searchTool.execute!(
        { semanticQuery: 'biểu đồ độ chính xác', keywords: ['biểu đồ'] },
        { toolCallId: 'tc-search-img', messages: [] },
      );

      expect((output as any).chunks[0].imageAssets).toHaveLength(1);
      expect((output as any).chunks[0].imageAssets[0].imageRef).toBe('img1');
      expect(tracker.getAllImageAssets()).toHaveLength(1);

      const modelOut = searchTool.toModelOutput!({
        toolCallId: 'tc-search-img',
        input: { semanticQuery: 'biểu đồ độ chính xác', keywords: ['biểu đồ'] },
        output: output as any,
      }) as { type: 'text'; value: string };
      expect(modelOut.value).toContain('[img1]');
      expect(modelOut.value).toContain('Biểu đồ độ chính xác');
    });
  });

  describe('inspectDocumentImage tool', () => {
    it('gọi callback thành công, cập nhật lightweightOutput và toModelOutput', async () => {
      const tracker = new ChatSessionToolTracker();
      tracker.allocateImageAsset({
        assetId: 'asset-uuid-1',
        documentId: 'doc-1',
        fileName: 'BaoCao.pdf',
        assetType: 'diagram_chart',
        pageNo: 4,
        caption: 'Biểu đồ 2024',
        hasVlmDescription: true,
        citationId: 'c1',
      });

      const callback = vi.fn().mockResolvedValue({
        found: true,
        imageRef: 'img1',
        assetId: 'asset-uuid-1',
        documentId: 'doc-1',
        fileName: 'BaoCao.pdf',
        pageNo: 4,
        assetType: 'diagram_chart',
        caption: 'Biểu đồ 2024',
        question: 'Giá trị cột năm 2024 là bao nhiêu?',
        answer: 'Cột năm 2024 đạt 64.2%.',
        previewUrl: '/api/proxy/documents/assets/asset-uuid-1',
      } satisfies InspectDocumentImageToolOutput);

      const inspectTool = createInspectDocumentImageTool(callback, tracker);
      const output = (await inspectTool.execute!(
        {
          imageRef: 'img1',
          question: 'Giá trị cột năm 2024 là bao nhiêu?',
        },
        { toolCallId: 'tc-img-1', messages: [] },
      )) as InspectDocumentImageToolOutput;

      expect(callback).toHaveBeenCalledTimes(1);
      expect(output.found).toBe(true);
      expect(output.answer).toBe('Cột năm 2024 đạt 64.2%.');

      const lw = tracker.getLightweightOutput('tc-img-1');
      expect(lw).toMatchObject({
        found: true,
        imageRef: 'img1',
        assetId: 'asset-uuid-1',
      });

      const modelOut = inspectTool.toModelOutput!({
        toolCallId: 'tc-img-1',
        input: {
          imageRef: 'img1',
          question: 'Giá trị cột năm 2024 là bao nhiêu?',
        },
        output,
      }) as { type: 'text'; value: string };
      expect(modelOut.value).toContain('64.2%');
      expect(modelOut.value).toContain('studymate-asset:img1');
    });

    it(`chặn vượt quá ${MAX_IMAGE_INSPECTIONS_PER_TURN} lần gọi trong cùng một lượt`, async () => {
      const tracker = new ChatSessionToolTracker();
      const callback = vi.fn().mockResolvedValue({
        found: true,
        imageRef: 'img1',
        assetId: 'asset-uuid-1',
        question: 'q',
        answer: 'ok',
      });

      const inspectTool = createInspectDocumentImageTool(callback, tracker);

      for (let i = 1; i <= MAX_IMAGE_INSPECTIONS_PER_TURN; i += 1) {
        const res = (await inspectTool.execute!(
          { imageRef: 'img1', question: `Câu hỏi ${i}` },
          { toolCallId: `tc-${i}`, messages: [] },
        )) as InspectDocumentImageToolOutput;
        expect(res.found).toBe(true);
      }

      const blocked = (await inspectTool.execute!(
        { imageRef: 'img1', question: 'Câu hỏi thứ 4' },
        { toolCallId: 'tc-4', messages: [] },
      )) as InspectDocumentImageToolOutput;

      expect(blocked.found).toBe(false);
      expect(blocked.limitReached).toBe(true);
      expect(callback).toHaveBeenCalledTimes(MAX_IMAGE_INSPECTIONS_PER_TURN);
    });
  });
});
