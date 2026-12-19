import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  RetrievalService,
  shouldDecomposeQuery,
  containsVietnameseDiacritics,
  evaluateConditionalRerankBypass,
  type RetrievalTelemetryMetrics,
} from './retrieval.service.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { EmbeddingService } from '../../ai/embedding.service.js';
import type { AiService } from '../../ai/ai.service.js';

describe('RetrievalService', () => {
  let service: RetrievalService;
  let prismaMock: {
    $queryRaw: ReturnType<typeof vi.fn>;
    document: { findMany: ReturnType<typeof vi.fn>; findFirst: ReturnType<typeof vi.fn> };
    documentChunk: { findMany: ReturnType<typeof vi.fn> };
  };
  let embeddingMock: { embedSingle: ReturnType<typeof vi.fn> };

  const dummyVector = Array.from({ length: 768 }, (_, i) =>
    Number((i * 0.001).toFixed(4)),
  );
  const validUserId = '11111111-1111-4111-8111-111111111111';
  const validConversationId = '22222222-2222-4222-8222-222222222222';
  const validDocId = '33333333-3333-4333-8333-333333333333';
  const validDocId2 = '44444444-4444-4444-8444-444444444444';

  beforeEach(() => {
    prismaMock = {
      $queryRaw: vi.fn().mockResolvedValue([]),
      document: {
        findMany: vi.fn().mockResolvedValue([]),
        findFirst: vi.fn().mockResolvedValue(null),
      },
      documentChunk: {
        findMany: vi.fn().mockResolvedValue([]),
      },
    };
    embeddingMock = {
      embedSingle: vi.fn().mockResolvedValue(dummyVector),
    };

    service = new RetrievalService(
      prismaMock as unknown as PrismaService,
      embeddingMock as unknown as EmbeddingService,
    );
  });

  describe('buildPgroongaOrQuery', () => {
    it('nên ghép các từ khóa bằng toán tử OR và bọc trong dấu ngoặc kép', () => {
      const query = service.buildPgroongaOrQuery([
        'cây nhị phân',
        'AVL',
        'xoay trái',
      ]);
      expect(query).toBe('"cây nhị phân" OR "AVL" OR "xoay trái"');
    });

    it('nên giới hạn tối đa 5 từ khóa và loại bỏ các từ khóa trùng lặp hoặc rỗng', () => {
      const query = service.buildPgroongaOrQuery([
        'k1',
        'K1',
        '  ',
        'k2',
        'k3',
        'k4',
        'k5',
        'k6',
        'k7',
      ]);
      expect(query).toBe('"k1" OR "k2" OR "k3" OR "k4" OR "k5"');
    });

    it('nên loại bỏ các ký tự điều khiển đặc biệt của PGRoonga', () => {
      const query = service.buildPgroongaOrQuery(['(cây* "AVL")', '-nhánh']);
      expect(query).toBe('"cây AVL" OR "nhánh"');
    });

    it('nên trả về chuỗi rỗng nếu mảng từ khóa rỗng', () => {
      expect(service.buildPgroongaOrQuery([])).toBe('');
    });

    it('nên giữ nguyên cụm ngắn <= 3 từ và bổ sung bigram nội dung cho cụm tiếng Việt dài >= 4 từ', () => {
      const query = service.buildPgroongaOrQuery([
        'hướng dẫn thực hành khám chữa bệnh',
        '05 người',
      ]);
      expect(query).toContain('"hướng dẫn thực hành khám chữa bệnh"');
      expect(query).toContain('"hướng dẫn"');
      expect(query).toContain('"thực hành"');
      expect(query).toContain('"chữa bệnh"');
      expect(query).toContain('"05 người"');
    });
  });

  describe('getAvailableDocumentsCatalog', () => {
    it('nên trả về danh mục các tài liệu đã hoàn tất OCR kèm page_count và toc', async () => {
      const now = new Date();
      prismaMock.document.findMany.mockResolvedValueOnce([
        {
          id: validDocId,
          file_name: 'Chuong_1.pdf',
          uploaded_at: now,
          page_count: 25,
          doc_metadata: {
            toc: [
              { text: 'Chương 1: Giới thiệu', level: 1, page_no: 1 },
              { text: '1.1 Khái niệm cơ bản', level: 2, page_no: 3 },
              { text: '1.1.1 Chi tiết sâu', level: 3, page_no: 4 }, // level 3 sẽ bị lọc bỏ
            ],
          },
        },
      ]);

      const catalog = await service.getAvailableDocumentsCatalog(
        validUserId,
        validConversationId,
      );

      expect(prismaMock.document.findMany).toHaveBeenCalledWith({
        where: {
          conversation_id: validConversationId,
          user_id: validUserId,
          ocr_status: 'done',
        },
        select: {
          id: true,
          file_name: true,
          uploaded_at: true,
          page_count: true,
          doc_metadata: true,
          source_type: true,
          source_url: true,
          source_meta: true,
        },
        orderBy: {
          uploaded_at: 'asc',
        },
      });
      expect(catalog).toEqual([
        {
          documentId: validDocId,
          fileName: 'Chuong_1.pdf',
          uploadedAt: now,
          pageCount: 25,
          sourceType: 'upload',
          sourceUrl: null,
          sourceDomain: null,
          toc: [
            { text: 'Chương 1: Giới thiệu', level: 1, pageNo: 1 },
            { text: '1.1 Khái niệm cơ bản', level: 2, pageNo: 3 },
          ],
        },
      ]);
    });

    it('nên đính kèm sourceType, sourceUrl và sourceDomain cho tài liệu web_url', async () => {
      const now = new Date();
      prismaMock.document.findMany.mockResolvedValueOnce([
        {
          id: validDocId,
          file_name: 'Attention Is All You Need.pdf',
          uploaded_at: now,
          page_count: 15,
          source_type: 'web_url',
          source_url: 'https://arxiv.org/pdf/1706.03762.pdf',
          source_meta: { domain: 'arxiv.org' },
          doc_metadata: { toc: [] },
        },
      ]);

      const catalog = await service.getAvailableDocumentsCatalog(
        validUserId,
        validConversationId,
      );

      expect(catalog[0]).toMatchObject({
        documentId: validDocId,
        sourceType: 'web_url',
        sourceUrl: 'https://arxiv.org/pdf/1706.03762.pdf',
        sourceDomain: 'arxiv.org',
      });
    });
  });

  describe('getDocumentsFullContent', () => {
    it('nên lấy toàn bộ tài liệu trong conversation khi fetchAllDocuments = true', async () => {
      prismaMock.document.findMany.mockResolvedValueOnce([
        {
          id: validDocId,
          file_name: 'Tai_lieu_A.pdf',
          raw_text: 'Nội dung đầy đủ của tài liệu A',
        },
        {
          id: validDocId2,
          file_name: 'Tai_lieu_B.pdf',
          raw_text: 'Nội dung đầy đủ của tài liệu B',
        },
      ]);

      const docs = await service.getDocumentsFullContent({
        userId: validUserId,
        conversationId: validConversationId,
        fetchAllDocuments: true,
      });

      expect(docs).toHaveLength(2);
      expect(docs[0]).toEqual({
        documentId: validDocId,
        fileName: 'Tai_lieu_A.pdf',
        rawText: 'Nội dung đầy đủ của tài liệu A',
        characterCount: 'Nội dung đầy đủ của tài liệu A'.length,
      });
    });

    it('nên lấy đúng các tài liệu được chỉ định trong documentIds', async () => {
      prismaMock.document.findMany.mockResolvedValueOnce([
        {
          id: validDocId,
          file_name: 'Tai_lieu_A.pdf',
          raw_text: 'Nội dung tài liệu A',
        },
      ]);

      const docs = await service.getDocumentsFullContent({
        userId: validUserId,
        conversationId: validConversationId,
        documentIds: [validDocId],
      });

      expect(prismaMock.document.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: { in: [validDocId] },
          }),
        }),
      );
      expect(docs).toHaveLength(1);
      expect(docs[0].documentId).toBe(validDocId);
    });

    it('nên ưu tiên lấy tài liệu đính kèm (preferredDocumentIds) nếu không chỉ định documentIds', async () => {
      prismaMock.document.findMany.mockResolvedValueOnce([
        {
          id: validDocId2,
          file_name: 'Slide_Dinh_Kem.pdf',
          raw_text: 'Nội dung slide đính kèm',
        },
      ]);

      const docs = await service.getDocumentsFullContent({
        userId: validUserId,
        conversationId: validConversationId,
        preferredDocumentIds: [validDocId2],
      });

      expect(prismaMock.document.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: { in: [validDocId2] },
          }),
        }),
      );
      expect(docs).toHaveLength(1);
      expect(docs[0].fileName).toBe('Slide_Dinh_Kem.pdf');
    });
  });

  describe('searchRelevantChunks', () => {
    it('nên trả về mảng rỗng nếu cả semanticQuery và keywords đều rỗng', async () => {
      const result = await service.searchRelevantChunks({
        userId: validUserId,
        conversationId: validConversationId,
        semanticQuery: '   ',
        keywords: [],
      });

      expect(result).toEqual([]);
      expect(embeddingMock.embedSingle).not.toHaveBeenCalled();
      expect(prismaMock.$queryRaw).not.toHaveBeenCalled();
    });

    it('nên gọi embedSingle và truy vấn SQL CTE RRF toàn cục khi không có tài liệu đính kèm', async () => {
      prismaMock.$queryRaw.mockResolvedValueOnce([
        {
          id: '44444444-4444-4444-8444-444444444444',
          documentId: validDocId,
          fileName: 'Giao_trinh_CTDL.pdf',
          chunkIndex: 2,
          pageNumbers: [12, 13],
          content: 'Cây AVL là cây nhị phân tìm kiếm tự cân bằng.',
          rawContent: '# Cây AVL...',
          headings: ['Cây AVL'],
          chunkType: 'text',
          hasImage: false,
          hasTable: false,
          bboxes: null,
          assetsJson: [],
          rrfScore: 0.03278,
          vectorRank: 1,
          keywordRank: 1,
        },
      ]);

      const results = await service.searchRelevantChunks({
        userId: validUserId,
        conversationId: validConversationId,
        semanticQuery: 'Cây AVL tự cân bằng hoạt động như thế nào?',
        keywords: ['cây AVL', 'tự cân bằng'],
      });

      expect(embeddingMock.embedSingle).toHaveBeenCalledWith(
        'Cây AVL tự cân bằng hoạt động như thế nào?',
      );
      expect(prismaMock.$queryRaw).toHaveBeenCalledTimes(1);
      expect(results).toHaveLength(1);
      expect(results[0]).toEqual({
        id: '44444444-4444-4444-8444-444444444444',
        documentId: validDocId,
        fileName: 'Giao_trinh_CTDL.pdf',
        chunkIndex: 2,
        pageNumbers: [12, 13],
        content: 'Cây AVL là cây nhị phân tìm kiếm tự cân bằng.',
        rawContent: '# Cây AVL...',
        headings: ['Cây AVL'],
        chunkType: 'text',
        hasImage: false,
        hasTable: false,
        bboxes: null,
        assets: [],
        rrfScore: 0.03278,
        vectorRank: 1,
        keywordRank: 1,
      });
    });

    it('nên tự động nạp chunk_index ± 1 khi includeNeighbors = true', async () => {
      prismaMock.$queryRaw.mockResolvedValueOnce([
        {
          id: 'chunk-2',
          documentId: validDocId,
          fileName: 'Giao_trinh_CTDL.pdf',
          chunkIndex: 2,
          pageNumbers: [12],
          content: 'Nội dung chunk 2',
          rawContent: null,
          headings: [],
          chunkType: 'text',
          hasImage: false,
          hasTable: false,
          bboxes: null,
          assetsJson: [],
          rrfScore: 0.03,
          vectorRank: 1,
          keywordRank: 1,
        },
      ]);

      prismaMock.documentChunk.findMany.mockResolvedValueOnce([
        {
          id: 'chunk-1',
          document_id: validDocId,
          chunk_index: 1,
          content: 'Nội dung chunk 1 (tiền đề)',
          page_numbers: [11],
        },
        {
          id: 'chunk-3',
          document_id: validDocId,
          chunk_index: 3,
          content: 'Nội dung chunk 3 (kết luận)',
          page_numbers: [13],
        },
      ]);

      const results = await service.searchRelevantChunks({
        userId: validUserId,
        conversationId: validConversationId,
        semanticQuery: 'Tìm kiếm kèm hàng xóm',
        keywords: ['hàng xóm'],
        includeNeighbors: true,
      });

      expect(results[0].neighbors).toBeDefined();
      expect(results[0].neighbors?.prev?.content).toBe(
        'Nội dung chunk 1 (tiền đề)',
      );
      expect(results[0].neighbors?.next?.content).toBe(
        'Nội dung chunk 3 (kết luận)',
      );
    });

    it('nên ưu tiên tìm trong preferredDocumentIds trước, và nếu có kết quả thì trả về ngay', async () => {
      prismaMock.$queryRaw.mockResolvedValueOnce([
        {
          id: '55555555-5555-4555-8555-555555555555',
          documentId: validDocId,
          fileName: 'Slide_AVL.pdf',
          chunkIndex: 0,
          pageNumbers: [5],
          content: 'Định nghĩa phép xoay đơn và xoay kép.',
          rrfScore: 0.032,
          vectorRank: 1,
          keywordRank: 2,
        },
      ]);

      const results = await service.searchRelevantChunks({
        userId: validUserId,
        conversationId: validConversationId,
        semanticQuery: 'Các phép xoay trên cây AVL',
        keywords: ['xoay đơn', 'xoay kép'],
        preferredDocumentIds: [validDocId],
      });

      expect(embeddingMock.embedSingle).toHaveBeenCalledTimes(1);
      expect(prismaMock.$queryRaw).toHaveBeenCalledTimes(1);
      expect(results).toHaveLength(1);
      expect(results[0].fileName).toBe('Slide_AVL.pdf');
    });

    it('nên fallback sang tìm kiếm toàn cục trên conversationId nếu preferredDocumentIds trả về 0 kết quả', async () => {
      prismaMock.$queryRaw
        .mockResolvedValueOnce([]) // Lần 1: tìm trên preferredDocumentIds -> rỗng
        .mockResolvedValueOnce([
          // Lần 2: fallback toàn cục -> có kết quả
          {
            id: '66666666-6666-4666-8666-666666666666',
            documentId: '77777777-7777-4777-8777-777777777777',
            fileName: 'Tai_lieu_chung.pdf',
            chunkIndex: 4,
            pageNumbers: [20],
            content: 'Nội dung tìm thấy từ tài liệu chung trong cuộc trò chuyện.',
            rrfScore: 0.01639,
            vectorRank: 1,
            keywordRank: null,
          },
        ]);

      const results = await service.searchRelevantChunks({
        userId: validUserId,
        conversationId: validConversationId,
        semanticQuery: 'Câu hỏi nằm ở tài liệu khác',
        keywords: ['tài liệu khác'],
        preferredDocumentIds: [validDocId],
      });

      expect(embeddingMock.embedSingle).toHaveBeenCalledTimes(1);
      expect(prismaMock.$queryRaw).toHaveBeenCalledTimes(2);
      expect(results).toHaveLength(1);
      expect(results[0].fileName).toBe('Tai_lieu_chung.pdf');
      expect(results[0].keywordRank).toBeNull();
    });
  });

  describe('getDocumentSectionOrPages', () => {
    it('nên trả về toàn bộ chunks khi tài liệu ngắn (<= 15 trang)', async () => {
      prismaMock.document.findFirst.mockResolvedValueOnce({
        id: validDocId,
        file_name: 'Tai_lieu_ngan.pdf',
        page_count: 5,
      });

      prismaMock.documentChunk.findMany.mockResolvedValueOnce([
        {
          id: 'chunk-1',
          chunk_index: 0,
          page_numbers: [1, 2],
          headings: ['Mở đầu'],
          content: 'Nội dung trang 1 và 2',
          raw_content: '# Mở đầu\nNội dung trang 1 và 2',
          chunk_type: 'text',
          bboxes: null,
          assets: [],
        },
      ]);

      const output = await service.getDocumentSectionOrPages({
        userId: validUserId,
        conversationId: validConversationId,
        documentId: validDocId,
      });

      expect(output.isFullDocument).toBe(true);
      expect(output.totalChunks).toBe(1);
      expect(output.chunks[0].headings).toEqual(['Mở đầu']);
    });

    it('nên lọc theo pageNumbers khi được chỉ định', async () => {
      prismaMock.document.findFirst.mockResolvedValueOnce({
        id: validDocId,
        file_name: 'Tai_lieu_dai.pdf',
        page_count: 50,
      });

      prismaMock.documentChunk.findMany.mockResolvedValueOnce([
        {
          id: 'chunk-3',
          chunk_index: 2,
          page_numbers: [3],
          headings: ['Trang 3'],
          content: 'Nội dung trang 3',
          raw_content: 'Nội dung trang 3',
          chunk_type: 'text',
          bboxes: null,
          assets: [],
        },
      ]);

      const output = await service.getDocumentSectionOrPages({
        userId: validUserId,
        conversationId: validConversationId,
        documentId: validDocId,
        pageNumbers: [3],
      });

      expect(prismaMock.documentChunk.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            document_id: validDocId,
            page_numbers: { hasSome: [3] },
          }),
        }),
      );
      expect(output.chunks).toHaveLength(1);
      expect(output.chunks[0].pageNumbers).toEqual([3]);
    });
  });

  describe('Pipeline 5 bước: Query Decomposition + Multi-Query RRF + Cross-Encoder Rerank', () => {
    let aiServiceMock: {
      generateObjectForFeature: ReturnType<typeof vi.fn>;
      rerankDocuments: ReturnType<typeof vi.fn>;
    };
    let enhancedEmbeddingMock: {
      embedSingle: ReturnType<typeof vi.fn>;
      embedBatch: ReturnType<typeof vi.fn>;
    };
    let enhancedService: RetrievalService;

    beforeEach(() => {
      aiServiceMock = {
        generateObjectForFeature: vi.fn(),
        rerankDocuments: vi.fn(),
      };
      enhancedEmbeddingMock = {
        embedSingle: vi.fn().mockResolvedValue(dummyVector),
        embedBatch: vi.fn().mockResolvedValue([
          { index: 0, values: dummyVector },
          { index: 1, values: dummyVector },
        ]),
      };
      enhancedService = new RetrievalService(
        prismaMock as unknown as PrismaService,
        enhancedEmbeddingMock as unknown as EmbeddingService,
        aiServiceMock as unknown as AiService,
      );
    });

    it('nên bỏ qua Query Decomposition (Fast-path) với câu hỏi ngắn đơn giản và vẫn chạy Rerank Model đảo thứ hạng Top-K', async () => {
      prismaMock.$queryRaw.mockResolvedValueOnce([
        {
          id: 'chunk-rrf-1',
          documentId: validDocId,
          fileName: 'OS.pdf',
          chunkIndex: 1,
          pageNumbers: [10],
          content: 'Deadlock xuất hiện ở mục lục chương 4.',
          headings: ['Chương 4'],
          chunkType: 'text',
          hasImage: false,
          hasTable: false,
          bboxes: null,
          assetsJson: [],
          rrfScore: 0.032,
          vectorRank: 1,
          keywordRank: 1,
        },
        {
          id: 'chunk-rrf-2',
          documentId: validDocId,
          fileName: 'OS.pdf',
          chunkIndex: 5,
          pageNumbers: [15],
          content: 'Deadlock là trạng thái các tiến trình chờ đợi vòng tròn tài nguyên của nhau.',
          headings: ['4.1 Khái niệm Deadlock'],
          chunkType: 'text',
          hasImage: false,
          hasTable: false,
          bboxes: null,
          assetsJson: [],
          rrfScore: 0.015,
          vectorRank: 3,
          keywordRank: null,
        },
      ]);

      aiServiceMock.rerankDocuments.mockResolvedValueOnce({
        ranking: [
          { originalIndex: 1, score: -0.75, document: 'doc2' },
          { originalIndex: 0, score: -5.4, document: 'doc1' },
        ],
      });

      const results = await enhancedService.searchRelevantChunks({
        userId: validUserId,
        conversationId: validConversationId,
        semanticQuery: 'Deadlock là gì?',
        keywords: ['deadlock'],
        topK: 2,
      });

      expect(aiServiceMock.generateObjectForFeature).not.toHaveBeenCalled();
      expect(aiServiceMock.rerankDocuments).toHaveBeenCalledWith(
        expect.objectContaining({
          query: 'Deadlock là gì?',
          topN: 2,
          documents: [
            '[Mục: Chương 4]\nDeadlock xuất hiện ở mục lục chương 4.',
            '[Mục: 4.1 Khái niệm Deadlock]\nDeadlock là trạng thái các tiến trình chờ đợi vòng tròn tài nguyên của nhau.',
          ],
        }),
      );
      expect(results[0].id).toBe('chunk-rrf-2');
      expect(results[0].rerankScore).toBe(-0.75);
      expect(results[0].rrfRank).toBe(2);
      expect(results[1].id).toBe('chunk-rrf-1');
      expect(results[1].rerankScore).toBe(-5.4);
      expect(results[1].rrfRank).toBe(1);
    });

    it('nên tách câu hỏi so sánh thành 2 subQueries, hợp nhất Multi-Query RRF và lọc tinh qua Rerank Model', async () => {
      aiServiceMock.generateObjectForFeature.mockResolvedValueOnce({
        object: {
          isComplex: true,
          subQueries: [
            {
              semanticQuery: 'Thuật toán lập lịch CPU Round Robin và quantum time',
              keywords: ['Round Robin', 'CPU scheduling', 'time quantum'],
            },
            {
              semanticQuery: 'Thuật toán Banker tránh deadlock trong hệ điều hành',
              keywords: ['Banker', 'deadlock avoidance', 'safe state'],
            },
          ],
        },
      });

      prismaMock.$queryRaw
        .mockResolvedValueOnce([
          {
            id: 'chunk-rr',
            documentId: validDocId,
            fileName: 'OS.pdf',
            chunkIndex: 10,
            pageNumbers: [22],
            content: 'Round Robin chia sẻ CPU công bằng theo lát thời gian q.',
            headings: ['Chương 2: Round Robin'],
            chunkType: 'text',
            hasImage: false,
            hasTable: false,
            bboxes: null,
            assetsJson: [],
            rrfScore: 0.031,
            vectorRank: 1,
            keywordRank: 1,
          },
        ])
        .mockResolvedValueOnce([
          {
            id: 'chunk-banker',
            documentId: validDocId,
            fileName: 'OS.pdf',
            chunkIndex: 42,
            pageNumbers: [58],
            content: 'Thuật toán Banker kiểm tra trạng thái an toàn trước khi cấp phát tài nguyên.',
            headings: ['Chương 4: Banker'],
            chunkType: 'text',
            hasImage: false,
            hasTable: false,
            bboxes: null,
            assetsJson: [],
            rrfScore: 0.016,
            vectorRank: 1,
            keywordRank: null,
          },
        ]);

      aiServiceMock.rerankDocuments.mockResolvedValueOnce({
        ranking: [
          { originalIndex: 1, score: -0.92, document: 'banker' },
          { originalIndex: 0, score: -1.15, document: 'rr' },
        ],
      });

      const results = await enhancedService.searchRelevantChunks({
        userId: validUserId,
        conversationId: validConversationId,
        semanticQuery: 'So sánh ưu nhược điểm của thuật toán lập lịch CPU Round Robin ở Chương 2 và thuật toán Banker tránh deadlock ở Chương 4',
        keywords: ['Round Robin', 'Banker'],
        topK: 2,
      });

      expect(aiServiceMock.generateObjectForFeature).toHaveBeenCalledWith(
        'QUERY_DECOMPOSE',
        expect.objectContaining({
          keywords: ['Round Robin', 'Banker'],
        }),
        expect.any(Object),
      );
      expect(enhancedEmbeddingMock.embedBatch).toHaveBeenCalledWith([
        'Thuật toán lập lịch CPU Round Robin và quantum time',
        'Thuật toán Banker tránh deadlock trong hệ điều hành',
      ]);
      expect(prismaMock.$queryRaw).toHaveBeenCalledTimes(2);
      expect(results).toHaveLength(2);
      expect(results[0].id).toBe('chunk-banker');
      expect(results[0].rerankScore).toBe(-0.92);
      expect(results[0].subQueriesUsed).toEqual([
        'Thuật toán lập lịch CPU Round Robin và quantum time',
        'Thuật toán Banker tránh deadlock trong hệ điều hành',
      ]);
      expect(results[1].id).toBe('chunk-rr');
    });

    it('nên fallback an toàn khi Query Decomposition và Rerank Server gặp lỗi', async () => {
      aiServiceMock.generateObjectForFeature
        .mockRejectedValueOnce(new Error('FAST model timeout'))
        .mockRejectedValueOnce(new Error('STANDARD fallback error'));
      prismaMock.$queryRaw.mockResolvedValueOnce([
        {
          id: 'chunk-fallback-1',
          documentId: validDocId,
          fileName: 'CSDL.pdf',
          chunkIndex: 3,
          pageNumbers: [8],
          content: 'Hệ quản trị CSDL quan hệ (RDBMS) lưu dữ liệu dưới dạng bảng.',
          headings: ['Chương 1: RDBMS'],
          chunkType: 'text',
          hasImage: false,
          hasTable: false,
          bboxes: null,
          assetsJson: [],
          rrfScore: 0.029,
          vectorRank: 1,
          keywordRank: 2,
        },
      ]);
      aiServiceMock.rerankDocuments.mockRejectedValueOnce(
        new Error('ECONNREFUSED 127.0.0.1:8081'),
      );

      let capturedTelemetry: RetrievalTelemetryMetrics | undefined;
      const results = await enhancedService.searchRelevantChunks({
        userId: validUserId,
        conversationId: validConversationId,
        semanticQuery: 'So sánh ưu nhược điểm của CSDL quan hệ RDBMS và NoSQL trong tài liệu này',
        keywords: ['CSDL quan hệ', 'RDBMS'],
        topK: 5,
        onTelemetry: (m) => {
          capturedTelemetry = m;
        },
      });

      expect(aiServiceMock.generateObjectForFeature).toHaveBeenCalledTimes(2);
      expect(enhancedEmbeddingMock.embedSingle).toHaveBeenCalledTimes(1);
      expect(results).toHaveLength(1);
      expect(results[0].id).toBe('chunk-fallback-1');
      expect(results[0].rerankScore).toBeNull();
      expect(results[0].rrfRank).toBe(1);
      expect(capturedTelemetry?.decomposeTriggered).toBe(false);
      expect(capturedTelemetry?.subQueriesCount).toBe(1);
    });

    it('bỏ qua QUERY_DECOMPOSE khi enableQueryDecompose=false và không gọi rerankDocuments khi enableRerank=false', async () => {
      prismaMock.$queryRaw.mockResolvedValueOnce([
        {
          id: 'chunk-no-rerank-1',
          documentId: validDocId,
          fileName: 'OS.pdf',
          chunkIndex: 1,
          pageNumbers: [4],
          content: 'Round Robin sử dụng hàng đợi FIFO.',
          headings: ['2.1 Scheduling'],
          chunkType: 'text',
          hasImage: false,
          hasTable: false,
          bboxes: null,
          assetsJson: [],
          rrfScore: 0.03,
          vectorRank: 1,
          keywordRank: 2,
        },
        {
          id: 'chunk-no-rerank-2',
          documentId: validDocId,
          fileName: 'OS.pdf',
          chunkIndex: 2,
          pageNumbers: [5],
          content: 'Banker kiểm tra điều kiện an toàn.',
          headings: ['4.2 Deadlock'],
          chunkType: 'text',
          hasImage: false,
          hasTable: false,
          bboxes: null,
          assetsJson: [],
          rrfScore: 0.02,
          vectorRank: 2,
          keywordRank: null,
        },
      ]);

      const results = await enhancedService.searchRelevantChunks({
        userId: validUserId,
        conversationId: validConversationId,
        semanticQuery:
          'So sánh ưu nhược điểm của thuật toán lập lịch CPU Round Robin và thuật toán Banker',
        keywords: ['Round Robin', 'Banker'],
        topK: 2,
        enableQueryDecompose: false,
        enableRerank: false,
      });

      expect(aiServiceMock.generateObjectForFeature).not.toHaveBeenCalled();
      expect(aiServiceMock.rerankDocuments).not.toHaveBeenCalled();
      expect(results).toHaveLength(2);
      expect(results[0].rerankScore).toBeUndefined();
      expect(results.map((r) => r.id)).toEqual([
        'chunk-no-rerank-1',
        'chunk-no-rerank-2',
      ]);
    });

    it('nới effectiveRrfPoolSize >= topK * 3 (vd topK=12 -> M=36) và gộp bảo toàn từ khóa gốc khi subQuery có chuỗi rỗng', async () => {
      aiServiceMock.generateObjectForFeature.mockResolvedValueOnce({
        object: {
          isComplex: true,
          subQueries: [
            {
              semanticQuery: '  ',
              keywords: ['  ', 'indexing'],
            },
            {
              semanticQuery: 'B-Tree index structure in RDBMS',
              keywords: ['B-Tree', 'RDBMS'],
            },
          ],
        },
      });

      prismaMock.$queryRaw
        .mockResolvedValueOnce([
          {
            id: 'chk-pool-1',
            documentId: validDocId,
            fileName: 'DB.pdf',
            chunkIndex: 1,
            pageNumbers: [2],
            content: 'Index tối ưu hóa truy vấn SQL.',
            headings: ['Indexing'],
            chunkType: 'text',
            hasImage: false,
            hasTable: false,
            bboxes: null,
            assetsJson: [],
            rrfScore: 0.035,
            vectorRank: 1,
            keywordRank: 1,
          },
        ])
        .mockResolvedValueOnce([
          {
            id: 'chk-pool-2',
            documentId: validDocId,
            fileName: 'DB.pdf',
            chunkIndex: 5,
            pageNumbers: [12],
            content: 'B-Tree giữ dữ liệu sắp xếp cân bằng.',
            headings: ['B-Tree'],
            chunkType: 'text',
            hasImage: false,
            hasTable: false,
            bboxes: null,
            assetsJson: [],
            rrfScore: 0.015,
            vectorRank: 2,
            keywordRank: null,
          },
        ]);

      aiServiceMock.rerankDocuments.mockResolvedValueOnce({
        ranking: [
          { originalIndex: 1, score: -0.35, document: 'btree' },
          { originalIndex: 0, score: -1.1, document: 'idx' },
        ],
      });

      const results = await enhancedService.searchRelevantChunks({
        userId: validUserId,
        conversationId: validConversationId,
        semanticQuery:
          'So sánh cơ chế SQL Index và cấu trúc cây B-Tree trong cơ sở dữ liệu quan hệ',
        keywords: ['SQL Index'],
        topK: 12,
      });

      // SubQuery #1 phải fallback semanticQuery về câu gốc khi AI trả chuỗi trống
      expect(enhancedEmbeddingMock.embedBatch).toHaveBeenCalledWith([
        'So sánh cơ chế SQL Index và cấu trúc cây B-Tree trong cơ sở dữ liệu quan hệ',
        'B-Tree index structure in RDBMS',
      ]);

      // Kiểm tra LIMIT truyền vào SQL CTE phải là 36 (>= topK * 3)
      const firstSqlTemplate = prismaMock.$queryRaw.mock.calls[0][0] as {
        values?: unknown[];
      };
      expect(firstSqlTemplate.values).toContain(36);
      expect(results.map((r) => r.id)).toEqual(['chk-pool-2', 'chk-pool-1']);
    });

    it('nên bỏ qua embedSubQueries và tắt vector_search khi searchMode=keyword_only', async () => {
      prismaMock.$queryRaw.mockResolvedValueOnce([
        {
          id: 'chk-kw-only',
          documentId: validDocId,
          fileName: 'DB.pdf',
          chunkIndex: 1,
          pageNumbers: [10],
          content: 'PGroonga &@~ full-text search',
          headings: ['5.2 PGroonga'],
          chunkType: 'text',
          hasImage: false,
          hasTable: false,
          bboxes: null,
          assetsJson: [],
          rrfScore: 0.01639,
          vectorRank: null,
          keywordRank: 1,
        },
      ]);

      const results = await enhancedService.searchRelevantChunks({
        userId: validUserId,
        conversationId: validConversationId,
        semanticQuery: 'Tìm toán tử PGroonga',
        keywords: ['PGroonga', '&@~'],
        topK: 5,
        searchMode: 'keyword_only',
        enableQueryDecompose: false,
        enableRerank: false,
      });

      expect(enhancedEmbeddingMock.embedSingle).not.toHaveBeenCalled();
      expect(enhancedEmbeddingMock.embedBatch).not.toHaveBeenCalled();
      const sqlTemplate = prismaMock.$queryRaw.mock.calls[0][0] as {
        values?: unknown[];
      };
      expect(sqlTemplate.values?.[3]).toBe(false); // hasVector = false
      expect(results[0].id).toBe('chk-kw-only');
    });

    it('nên tắt keyword_search khi searchMode=vector_only nhưng vẫn chạy embedSingle', async () => {
      prismaMock.$queryRaw.mockResolvedValueOnce([
        {
          id: 'chk-vec-only',
          documentId: validDocId,
          fileName: 'OS.pdf',
          chunkIndex: 2,
          pageNumbers: [24],
          content: 'Deadlock occurs when four Coffman conditions hold.',
          headings: ['3.2 Deadlock'],
          chunkType: 'text',
          hasImage: false,
          hasTable: false,
          bboxes: null,
          assetsJson: [],
          rrfScore: 0.01639,
          vectorRank: 1,
          keywordRank: null,
        },
      ]);

      const results = await enhancedService.searchRelevantChunks({
        userId: validUserId,
        conversationId: validConversationId,
        semanticQuery: 'Deadlock là gì?',
        keywords: ['Deadlock'],
        topK: 5,
        searchMode: 'vector_only',
        enableQueryDecompose: false,
        enableRerank: false,
      });

      expect(enhancedEmbeddingMock.embedSingle).toHaveBeenCalledTimes(1);
      const sqlTemplate = prismaMock.$queryRaw.mock.calls[0][0] as {
        values?: unknown[];
      };
      expect(sqlTemplate.values?.[3]).toBe(true); // hasVector = true
      expect(sqlTemplate.values?.[6]).toBe(false); // hasKeywords = false
      expect(results[0].id).toBe('chk-vec-only');
    });

    it('gắn cờ isWebHtml/sourceUrl/sourceDomain cho trang web HTML nhưng không gắn cho direct_markdown (README.md) hay PDF tải từ link', async () => {
      prismaMock.$queryRaw.mockResolvedValueOnce([
        {
          id: 'chk-web-html',
          documentId: validDocId,
          fileName: 'Prompt Engineering Guide.md',
          mimeType: 'text/markdown',
          sourceType: 'web_url',
          sourceUrl: 'https://www.promptingguide.ai/techniques/rag',
          canonicalUrl: 'https://promptingguide.ai/techniques/rag',
          sourceMeta: {
            domain: 'promptingguide.ai',
            extractorUsed: 'fetch_docling_html',
          },
          chunkIndex: 0,
          pageNumbers: [1],
          content: 'RAG combines retrieval with generation.',
          headings: ['Overview'],
          chunkType: 'text',
          hasImage: false,
          hasTable: false,
          bboxes: null,
          assetsJson: [],
          rrfScore: 0.03,
          vectorRank: 1,
          keywordRank: 1,
        },
        {
          id: 'chk-direct-md',
          documentId: validDocId2,
          fileName: 'README.md',
          mimeType: 'text/markdown',
          sourceType: 'web_url',
          sourceUrl: 'https://raw.githubusercontent.com/org/repo/main/README.md',
          canonicalUrl: 'https://raw.githubusercontent.com/org/repo/main/README.md',
          sourceMeta: {
            domain: 'raw.githubusercontent.com',
            extractorUsed: 'direct_markdown',
          },
          chunkIndex: 0,
          pageNumbers: [1],
          content: 'Install dependencies with pnpm install.',
          headings: ['Installation'],
          chunkType: 'text',
          hasImage: false,
          hasTable: false,
          bboxes: null,
          assetsJson: [],
          rrfScore: 0.02,
          vectorRank: 2,
          keywordRank: null,
        },
      ]);

      const results = await service.searchRelevantChunks({
        userId: validUserId,
        conversationId: validConversationId,
        semanticQuery: 'RAG architecture',
        keywords: ['RAG'],
        topK: 5,
        enableQueryDecompose: false,
        enableRerank: false,
      });

      expect(results[0]).toMatchObject({
        id: 'chk-web-html',
        isWebHtml: true,
        sourceUrl: 'https://promptingguide.ai/techniques/rag',
        sourceDomain: 'promptingguide.ai',
      });
      expect(results[1].isWebHtml).toBeUndefined();
      expect(results[1].sourceUrl).toBeUndefined();
    });

    it('nên bỏ qua Query Decomposition cho câu hỏi 1-hop chứa từ "và" ngắn hơn 85 ký tự và mở rộng toàn phiên khi scoped rerankScore thấp', async () => {
      const aiMock = {
        generateObjectForFeature: vi.fn(),
        rerankDocuments: vi
          .fn()
          .mockResolvedValueOnce({
            ranking: [{ originalIndex: 0, score: -2.4, document: 'wrong' }],
          })
          .mockResolvedValueOnce({
            ranking: [
              { originalIndex: 1, score: 3.1, document: 'right' },
              { originalIndex: 0, score: -2.4, document: 'wrong' },
            ],
          }),
      };
      const scopedService = new RetrievalService(
        prismaMock as unknown as PrismaService,
        embeddingMock as unknown as EmbeddingService,
        aiMock as unknown as AiService,
      );

      prismaMock.$queryRaw
        .mockResolvedValueOnce([
          {
            id: 'wrong-chunk',
            documentId: validDocId,
            fileName: 'Wrong_Doc.md',
            chunkIndex: 0,
            pageNumbers: [1],
            content: 'Tài liệu đoán nhầm chủ đề tương tự.',
            headings: [],
            chunkType: 'text',
            hasImage: false,
            hasTable: false,
            bboxes: null,
            assetsJson: [],
            rrfScore: 0.02,
            vectorRank: 1,
            keywordRank: null,
          },
        ])
        .mockResolvedValueOnce([
          {
            id: 'right-chunk',
            documentId: validDocId2,
            fileName: 'Right_Doc.md',
            chunkIndex: 0,
            pageNumbers: [1],
            content: 'Chợ nổi tiếng về thịt hun khói và rượu táo.',
            headings: [],
            chunkType: 'text',
            hasImage: false,
            hasTable: false,
            bboxes: null,
            assetsJson: [],
            rrfScore: 0.032,
            vectorRank: 1,
            keywordRank: 1,
          },
        ]);

      const results = await scopedService.searchRelevantChunks({
        userId: validUserId,
        conversationId: validConversationId,
        semanticQuery: 'Chợ nào nổi tiếng về thịt hun khói và rượu táo?',
        keywords: ['thịt hun khói', 'rượu táo'],
        preferredDocumentIds: [validDocId],
        allowGlobalFallbackOnLowRerank: true,
        topK: 2,
      });

      expect(aiMock.generateObjectForFeature).not.toHaveBeenCalled();
      expect(prismaMock.$queryRaw).toHaveBeenCalledTimes(2);
      expect(aiMock.rerankDocuments).toHaveBeenCalledTimes(2);
      expect(results[0].id).toBe('right-chunk');
      expect(results[0].rerankScore).toBe(3.1);
    });

    it('bỏ qua QUERY_DECOMPOSE với câu hỏi dài nhưng chỉ hỏi 1 ý đơn (như tiền tố In the paper ...), đồng thời ghi đủ telemetry RAG', async () => {
      prismaMock.$queryRaw.mockResolvedValueOnce([
        {
          id: 'chk-qasper-single',
          documentId: validDocId,
          fileName: 'Paper.pdf',
          chunkIndex: 0,
          pageNumbers: [1],
          content: 'The model operates on morphological inflection in context.',
          headings: ['Abstract'],
          chunkType: 'text',
          hasImage: false,
          hasTable: false,
          bboxes: null,
          assetsJson: [],
          rrfScore: 0.031,
          vectorRank: 1,
          keywordRank: 1,
        },
      ]);
      aiServiceMock.rerankDocuments.mockResolvedValueOnce({
        ranking: [{ originalIndex: 0, score: 2.45, document: 'doc' }],
      });

      const longSingleIntentQuery =
        'In the paper "Copenhagen at CoNLL--SIGMORPHON 2018: Multilingual Inflection in Context with Explicit Morphosyntactic Decoding", what type of inflections are considered?';
      expect(shouldDecomposeQuery(longSingleIntentQuery)).toBe(false);

      let capturedTelemetry: RetrievalTelemetryMetrics | undefined;
      const results = await enhancedService.searchRelevantChunks({
        userId: validUserId,
        conversationId: validConversationId,
        semanticQuery: longSingleIntentQuery,
        keywords: ['morphological inflection'],
        topK: 4,
        onTelemetry: (metrics) => {
          capturedTelemetry = metrics;
        },
      });

      expect(aiServiceMock.generateObjectForFeature).not.toHaveBeenCalled();
      expect(aiServiceMock.rerankDocuments).toHaveBeenCalledTimes(1);
      expect(results).toHaveLength(1);
      expect(capturedTelemetry).toMatchObject({
        decomposeTriggered: false,
        decomposeSkippedByFlag: false,
        subQueriesCount: 1,
        rerankApplied: true,
        maxRerankScore: 2.45,
        scopedFallbackUsed: false,
        resultCount: 1,
      });
    });

    it('bỏ qua QUERY_DECOMPOSE khi skipDecompose=true ngay cả khi câu chứa từ khóa so sánh, vẫn giữ Rerank hoạt động', async () => {
      prismaMock.$queryRaw.mockResolvedValueOnce([
        {
          id: 'chk-skip-flag',
          documentId: validDocId,
          fileName: 'OS.pdf',
          chunkIndex: 1,
          pageNumbers: [2],
          content: 'So sánh nhanh.',
          headings: [],
          chunkType: 'text',
          hasImage: false,
          hasTable: false,
          bboxes: null,
          assetsJson: [],
          rrfScore: 0.02,
          vectorRank: 1,
          keywordRank: null,
        },
      ]);
      aiServiceMock.rerankDocuments.mockResolvedValueOnce({
        ranking: [{ originalIndex: 0, score: 1.2, document: 'doc' }],
      });

      let capturedTelemetry: RetrievalTelemetryMetrics | undefined;
      await enhancedService.searchRelevantChunks({
        userId: validUserId,
        conversationId: validConversationId,
        semanticQuery: 'So sánh ngắn gọn A và B trong bài học',
        keywords: ['A', 'B'],
        skipDecompose: true,
        onTelemetry: (m) => {
          capturedTelemetry = m;
        },
      });

      expect(aiServiceMock.generateObjectForFeature).not.toHaveBeenCalled();
      expect(aiServiceMock.rerankDocuments).toHaveBeenCalledTimes(1);
      expect(capturedTelemetry?.decomposeSkippedByFlag).toBe(true);
      expect(capturedTelemetry?.decomposeTriggered).toBe(false);
    });

    it('tự động fallback sang profile STANDARD khi QUERY_DECOMPOSE trên FAST lỗi JSON 400 và tách thành công >= 2 subQueries', async () => {
      aiServiceMock.generateObjectForFeature
        .mockRejectedValueOnce(new Error('[400]: Failed to validate JSON'))
        .mockResolvedValueOnce({
          object: {
            isComplex: true,
            subQueries: [
              {
                semanticQuery: 'Đặc điểm và độ phức tạp Danh sách liên kết đơn',
                keywords: ['danh sách liên kết đơn', 'Next'],
              },
              {
                semanticQuery: 'Đặc điểm và độ phức tạp Danh sách liên kết kép',
                keywords: ['danh sách liên kết kép', 'Prev'],
              },
            ],
          },
        });

      prismaMock.$queryRaw
        .mockResolvedValueOnce([
          {
            id: 'chk-sll',
            documentId: validDocId,
            fileName: 'SampleMarkdown.md',
            chunkIndex: 1,
            pageNumbers: [1],
            content: 'Danh sách liên kết đơn dùng 1 con trỏ Next.',
            headings: ['2. Danh sách liên kết đơn'],
            chunkType: 'text',
            hasImage: false,
            hasTable: false,
            bboxes: null,
            assetsJson: [],
            rrfScore: 0.03,
            vectorRank: 1,
            keywordRank: 1,
          },
        ])
        .mockResolvedValueOnce([
          {
            id: 'chk-dll',
            documentId: validDocId,
            fileName: 'SampleMarkdown.md',
            chunkIndex: 15,
            pageNumbers: [1],
            content: 'Danh sách liên kết kép dùng 2 con trỏ Prev và Next.',
            headings: ['3. Danh sách liên kết kép'],
            chunkType: 'text',
            hasImage: false,
            hasTable: false,
            bboxes: null,
            assetsJson: [],
            rrfScore: 0.03,
            vectorRank: 1,
            keywordRank: 1,
          },
        ]);

      aiServiceMock.rerankDocuments.mockResolvedValueOnce({
        ranking: [
          { originalIndex: 0, score: 4.1, document: 'sll' },
          { originalIndex: 1, score: 3.9, document: 'dll' },
        ],
      });

      let capturedTelemetry: RetrievalTelemetryMetrics | undefined;
      const results = await enhancedService.searchRelevantChunks({
        userId: validUserId,
        conversationId: validConversationId,
        semanticQuery:
          'So sánh sự khác nhau về bộ nhớ phụ và hướng duyệt giữa Danh sách liên kết đơn và Danh sách liên kết kép?',
        keywords: ['danh sách liên kết đơn', 'danh sách liên kết kép'],
        topK: 4,
        onTelemetry: (m) => {
          capturedTelemetry = m;
        },
      });

      expect(aiServiceMock.generateObjectForFeature).toHaveBeenCalledTimes(2);
      expect(aiServiceMock.generateObjectForFeature).toHaveBeenNthCalledWith(
        2,
        'QUERY_DECOMPOSE',
        expect.any(Object),
        expect.objectContaining({ profile: 'STANDARD' }),
      );
      expect(results).toHaveLength(2);
      expect(capturedTelemetry?.decomposeTriggered).toBe(true);
      expect(capturedTelemetry?.subQueriesCount).toBe(2);
    });

    it('kích hoạt shouldDecomposeQuery cho câu suy luận đa ràng buộc (multi-constraint) và giữ diversity Top-2 mỗi sub-query kèm topK=10 (6A)', async () => {
      expect(
        shouldDecomposeQuery(
          'Thuật toán sắp xếp nào vừa có độ phức tạp O(n log n) vừa cần thêm bộ nhớ phụ?',
        ),
      ).toBe(true);
      expect(
        shouldDecomposeQuery(
          'Which sorting method satisfies both stable ordering and O(n log n) worst-case complexity?',
        ),
      ).toBe(true);

      aiServiceMock.generateObjectForFeature.mockResolvedValue({
        object: {
          isComplex: true,
          subQueries: [
            {
              semanticQuery: 'Thuật toán sắp xếp có độ phức tạp O(n log n)',
              keywords: ['sắp xếp', 'O(n log n)'],
            },
            {
              semanticQuery: 'Thuật toán sắp xếp cần thêm bộ nhớ mảng phụ trợ',
              keywords: ['mảng phụ', 'bộ nhớ phụ'],
            },
          ],
        },
      });

      const makeChunk = (id: string, chunkIndex: number, rrfScore: number) => ({
        id,
        documentId: validDocId,
        fileName: 'SampleText.txt',
        chunkIndex,
        pageNumbers: [1],
        content: `Nội dung ${id}`,
        headings: ['Sắp xếp'],
        chunkType: 'text',
        hasImage: false,
        hasTable: false,
        bboxes: null,
        assetsJson: [],
        rrfScore,
        vectorRank: chunkIndex + 1,
        keywordRank: null,
      });

      const q0Chunks = Array.from({ length: 9 }, (_, i) =>
        makeChunk(`q0-${i}`, i, 0.04 - i * 0.001),
      );
      const q1Chunks = [
        makeChunk('q1-0', 20, 0.02),
        makeChunk('q1-1', 21, 0.019),
      ];

      // Rerank pool sẽ chứa cả 11 chunks; gán rerankScore cho q1-* luôn thấp hơn toàn bộ 9 chunk của q0-*
      prismaMock.$queryRaw
        .mockResolvedValueOnce(q0Chunks)
        .mockResolvedValueOnce(q1Chunks);

      const scoreByDoc = ({ documents }: { documents: string[] }) => ({
        ranking: documents.map((doc, idx) => {
          const isQ1 = doc.includes('q1-');
          return {
            originalIndex: idx,
            score: isQ1 ? 1.5 - idx * 0.01 : 5.0 - idx * 0.1,
            document: doc,
          };
        }),
      });

      aiServiceMock.rerankDocuments.mockImplementationOnce(scoreByDoc);

      const diverseResults = await enhancedService.searchRelevantChunks({
        userId: validUserId,
        conversationId: validConversationId,
        semanticQuery:
          'Thuật toán sắp xếp nào vừa có độ phức tạp O(n log n) vừa cần thêm bộ nhớ phụ?',
        keywords: ['sắp xếp', 'bộ nhớ phụ'],
        topK: 8,
      });

      // Phải mở rộng topK lên 10 và giữ lại Top-2 của nhánh q1 dù điểm tuyệt đối thấp hơn toàn bộ 9 chunk của q0
      expect(diverseResults).toHaveLength(10);
      expect(diverseResults.map((r) => r.id)).toContain('q1-0');
      expect(diverseResults.map((r) => r.id)).toContain('q1-1');

      // Kiểm chứng tắt diversity qua flag -> chỉ giữ 8 chunk q0-* cao điểm nhất, loại bỏ q1-*
      prismaMock.$queryRaw
        .mockResolvedValueOnce(q0Chunks)
        .mockResolvedValueOnce(q1Chunks);
      aiServiceMock.rerankDocuments.mockImplementationOnce(scoreByDoc);

      const plainResults = await enhancedService.searchRelevantChunks({
        userId: validUserId,
        conversationId: validConversationId,
        semanticQuery:
          'Thuật toán sắp xếp nào vừa có độ phức tạp O(n log n) vừa cần thêm bộ nhớ phụ?',
        keywords: ['sắp xếp', 'bộ nhớ phụ'],
        topK: 8,
        enableMultiQueryDiversity: false,
      });

      expect(plainResults).toHaveLength(8);
      expect(plainResults.map((r) => r.id)).not.toContain('q1-0');
    });

    it('giữ nguyên Rerank mặc định (cờ 3A tắt) và chỉ bypass khi bật cờ cho simple_qa tiếng Anh đồng thuận cao hoặc pool nhỏ (3A)', async () => {
      expect(containsVietnameseDiacritics('Binary search complexity')).toBe(
        false,
      );
      expect(
        containsVietnameseDiacritics('Độ phức tạp tìm kiếm nhị phân'),
      ).toBe(true);

      const makeRrfCandidate = (
        id: string,
        vectorRank: number | null,
        keywordRank: number | null,
      ) => ({
        id,
        documentId: validDocId,
        fileName: 'SamplePDF.pdf',
        chunkIndex: Number(id.replace(/\D/g, '')) || 1,
        pageNumbers: [1],
        content: `Binary search returns -1 in ${id}`,
        headings: ['Code Listing 1'],
        chunkType: 'text',
        hasImage: false,
        hasTable: false,
        bboxes: null,
        assetsJson: [],
        rrfScore: 0.032,
        vectorRank,
        keywordRank,
      });

      const consensusPool = [
        makeRrfCandidate('c1', 1, 1),
        makeRrfCandidate('c2', 2, 2),
        makeRrfCandidate('c3', 4, null),
        makeRrfCandidate('c4', 5, null),
        makeRrfCandidate('c5', 6, null),
        makeRrfCandidate('c6', 7, null),
      ];

      // 1. Mặc định (flag tắt): tiếng Anh simple_qa vẫn BẮT BUỘC gọi Rerank
      prismaMock.$queryRaw.mockResolvedValueOnce(consensusPool);
      aiServiceMock.rerankDocuments.mockResolvedValueOnce({
        ranking: [{ originalIndex: 0, score: 4.5, document: 'c1' }],
      });
      let telemetryDefault: RetrievalTelemetryMetrics | undefined;
      await enhancedService.searchRelevantChunks({
        userId: validUserId,
        conversationId: validConversationId,
        semanticQuery: 'What does Code Listing 1 return when missing?',
        keywords: ['Code Listing 1', 'return'],
        topK: 5,
        skipDecompose: true,
        onTelemetry: (m) => {
          telemetryDefault = m;
        },
      });
      expect(aiServiceMock.rerankDocuments).toHaveBeenCalledTimes(1);
      expect(telemetryDefault?.rerankApplied).toBe(true);
      expect(telemetryDefault?.rerankBypassReason).toBeNull();

      // 2. Bật cờ 3A + tiếng Anh + skipDecompose + high_consensus -> bypass Rerank (0ms)
      prismaMock.$queryRaw.mockResolvedValueOnce(consensusPool);
      let telemetryBypass: RetrievalTelemetryMetrics | undefined;
      const bypassedResults = await enhancedService.searchRelevantChunks({
        userId: validUserId,
        conversationId: validConversationId,
        semanticQuery: 'What does Code Listing 1 return when missing?',
        keywords: ['Code Listing 1', 'return'],
        topK: 5,
        skipDecompose: true,
        enableConditionalRerankBypass: true,
        onTelemetry: (m) => {
          telemetryBypass = m;
        },
      });
      expect(aiServiceMock.rerankDocuments).toHaveBeenCalledTimes(1); // Không gọi thêm lần nào
      expect(bypassedResults).toHaveLength(5);
      expect(telemetryBypass?.rerankApplied).toBe(false);
      expect(telemetryBypass?.rerankBypassReason).toBe('high_consensus');

      // 3. Bật cờ 3A nhưng câu tiếng Việt -> KHÔNG BAO GIỜ bypass Rerank
      prismaMock.$queryRaw.mockResolvedValueOnce(consensusPool);
      aiServiceMock.rerankDocuments.mockResolvedValueOnce({
        ranking: [{ originalIndex: 0, score: 3.9, document: 'c1' }],
      });
      let telemetryVi: RetrievalTelemetryMetrics | undefined;
      await enhancedService.searchRelevantChunks({
        userId: validUserId,
        conversationId: validConversationId,
        semanticQuery: 'Tìm kiếm nhị phân trả về giá trị gì khi không thấy?',
        keywords: ['tìm kiếm nhị phân'],
        topK: 5,
        skipDecompose: true,
        enableConditionalRerankBypass: true,
        onTelemetry: (m) => {
          telemetryVi = m;
        },
      });
      expect(aiServiceMock.rerankDocuments).toHaveBeenCalledTimes(2);
      expect(telemetryVi?.rerankApplied).toBe(true);
      expect(telemetryVi?.rerankBypassReason).toBeNull();

      // 4. Bật cờ 3A nhưng allowGlobalFallbackOnLowRerank=true -> KHÔNG bypass Rerank
      expect(
        evaluateConditionalRerankBypass({
          shouldRunRerank: true,
          bypassEnabled: true,
          skipDecompose: true,
          plannedQueriesCount: 1,
          allowGlobalFallbackOnLowRerank: true,
          queryText: 'Binary search complexity',
          rrfPool: consensusPool.slice(0, 3),
          effectiveTopK: 5,
        }),
      ).toEqual({ bypass: false, reason: null });
    });

    it('kích hoạt shouldDecomposeQuery cho câu hỏi đa vế đã được Agent viết lại (, và ... là gì) và giữ cân bằng đa tài liệu (max 3/doc) trong multi-query diversity', async () => {
      expect(
        shouldDecomposeQuery(
          'Trong tài liệu, thuật toán sắp xếp nào phân hoạch quanh Pivot, có độ phức tạp trung bình O(n log n), và độ phức tạp xấu nhất là gì?',
        ),
      ).toBe(true);
      expect(
        shouldDecomposeQuery(
          'In the Popular Search Algorithms technical reference guide, in Code Listing 1, what index is returned if the target value is not present in the input array?',
        ),
      ).toBe(false);

      const docPdfId = '44444444-4444-4444-8444-444444444444';
      const docDocxId = '55555555-5555-4555-8555-555555555555';
      const docTextId = '66666666-6666-4666-8666-666666666666';
      const docMdId = '77777777-7777-4777-8777-777777777777';

      aiServiceMock.generateObjectForFeature.mockResolvedValueOnce({
        object: {
          isComplex: true,
          subQueries: [
            {
              semanticQuery: 'Điều kiện và độ phức tạp Binary Search',
              keywords: ['Binary Search', 'O(log n)'],
            },
            {
              semanticQuery: 'Duyệt cây nhị phân theo mức Level Order dùng Queue',
              keywords: ['Level Order', 'Queue'],
            },
          ],
        },
      });

      const makeDocChunk = (
        id: string,
        documentId: string,
        fileName: string,
        chunkIndex: number,
        rrfScore: number,
      ) => ({
        id,
        documentId,
        fileName,
        chunkIndex,
        pageNumbers: [1],
        content: `Chunk ${id} from ${fileName}`,
        headings: [fileName],
        chunkType: 'text',
        hasImage: false,
        hasTable: false,
        bboxes: null,
        assetsJson: [],
        rrfScore,
        vectorRank: chunkIndex + 1,
        keywordRank: null,
      });

      const sq0 = [
        makeDocChunk('pdf-1', docPdfId, 'SamplePDF.pdf', 1, 0.045),
        makeDocChunk('pdf-2', docPdfId, 'SamplePDF.pdf', 2, 0.044),
        makeDocChunk('pdf-3', docPdfId, 'SamplePDF.pdf', 3, 0.043),
        makeDocChunk('pdf-4', docPdfId, 'SamplePDF.pdf', 4, 0.042),
        makeDocChunk('pdf-5', docPdfId, 'SamplePDF.pdf', 5, 0.041),
        makeDocChunk('docx-1', docDocxId, 'SampleDocx.docx', 1, 0.04),
        makeDocChunk('docx-2', docDocxId, 'SampleDocx.docx', 2, 0.039),
        makeDocChunk('docx-3', docDocxId, 'SampleDocx.docx', 3, 0.038),
        makeDocChunk('docx-4', docDocxId, 'SampleDocx.docx', 4, 0.037),
      ];
      const sq1 = [
        makeDocChunk('txt-1', docTextId, 'SampleText.txt', 6, 0.036),
        makeDocChunk('txt-2', docTextId, 'SampleText.txt', 7, 0.035),
        makeDocChunk('md-1', docMdId, 'SampleMarkdown.md', 33, 0.015),
        makeDocChunk('md-2', docMdId, 'SampleMarkdown.md', 34, 0.014),
      ];

      prismaMock.$queryRaw.mockResolvedValueOnce(sq0).mockResolvedValueOnce(sq1);
      aiServiceMock.rerankDocuments.mockImplementationOnce(
        ({ documents }: { documents: string[] }) => ({
          ranking: documents.map((doc, idx) => ({
            originalIndex: idx,
            score: doc.includes('SampleMarkdown.md')
              ? 1.1 - idx * 0.01
              : 5.0 - idx * 0.1,
            document: doc,
          })),
        }),
      );

      const results = await enhancedService.searchRelevantChunks({
        userId: validUserId,
        conversationId: validConversationId,
        semanticQuery:
          'So sánh Binary Search và phép duyệt Level Order trên cây nhị phân trong tài liệu?',
        keywords: ['Binary Search', 'Level Order'],
        topK: 8,
      });

      expect(results).toHaveLength(10);
      expect(results.some((r) => r.fileName === 'SampleMarkdown.md')).toBe(
        true,
      );
      expect(
        results.filter((r) => r.fileName === 'SamplePDF.pdf').length,
      ).toBeLessThanOrEqual(3);
      expect(
        results.filter((r) => r.fileName === 'SampleDocx.docx').length,
      ).toBeLessThanOrEqual(3);
    });
  });
});
