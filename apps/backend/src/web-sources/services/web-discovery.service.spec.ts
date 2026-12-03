import { describe, expect, it, vi } from 'vitest';
import type { AiService } from '../../ai/ai.service.js';
import type { ConversationsRepoService } from '../../repo/conversations-repo/conversations-repo.service.js';
import type { DocumentsRepoService } from '../../repo/documents-repo/documents-repo.service.js';
import type { TavilyService } from '../../search/tavily.service.js';
import type { WebDiscoverySseEvent } from '../web-sources.types.js';
import type { AcademicSearchService } from './academic-search.service.js';
import { WebDiscoveryService } from './web-discovery.service.js';

describe('WebDiscoveryService', () => {
  const userId = 'user-1';
  const convId = 'conv-1';

  const mockConvRepo = {
    getConversationById: vi.fn().mockResolvedValue({ id: convId, user_id: userId }),
  } as unknown as ConversationsRepoService;

  const mockDocsRepo = {
    getAllDocumentsByConversationId: vi.fn().mockResolvedValue([]),
    findByConversationAndCanonicalUrls: vi.fn().mockResolvedValue([
      {
        id: 'doc-existing',
        file_name: 'Attention Paper.pdf',
        canonical_url: 'https://arxiv.org/pdf/1706.03762.pdf',
        source_url: 'https://arxiv.org/pdf/1706.03762.pdf',
        embed_status: 'done',
        ocr_status: 'done',
      },
    ]),
  } as unknown as DocumentsRepoService;

  it('kết hợp Tavily + arXiv + S2, khử trùng arXiv abs/pdf giữ PDF và gắn alreadyInConversation', async () => {
    const mockAi = {
      generateObjectForFeature: vi.fn().mockResolvedValueOnce({
        object: {
          useAcademicApis: true,
          academicQuery: 'attention mechanism transformer',
          webQueries: ['transformer attention architecture'],
          preferredDomains: ['arxiv.org'],
          reasoningSummary: 'Tìm bài báo và tài liệu kỹ thuật về Transformer.',
        },
      }),
      rerankDocuments: vi.fn().mockResolvedValueOnce({
        ranking: [
          { originalIndex: 0, score: 0.94 },
          { originalIndex: 1, score: 0.88 },
        ],
      }),
    } as unknown as AiService;

    const mockTavily = {
      search: vi.fn().mockResolvedValueOnce({
        query: 'transformer attention architecture',
        totalResults: 2,
        results: [
          {
            title: 'Attention Is All You Need (arXiv abs)',
            url: 'https://arxiv.org/abs/1706.03762',
            domain: 'arxiv.org',
            contentSnippet: 'Short snippet',
            previewSnippet: 'Short snippet',
            score: 0.8,
          },
          {
            title: 'The Illustrated Transformer',
            url: 'https://jalammar.github.io/illustrated-transformer/',
            domain: 'jalammar.github.io',
            contentSnippet: 'Visual guide to Transformers',
            previewSnippet: 'Visual guide to Transformers',
            score: 0.85,
          },
        ],
      }),
    } as unknown as TavilyService;

    const mockAcademic = {
      searchArxiv: vi.fn().mockResolvedValueOnce({
        candidates: [
          {
            id: 'arxiv:1706.03762',
            url: 'https://arxiv.org/pdf/1706.03762.pdf',
            canonicalUrl: 'https://arxiv.org/pdf/1706.03762.pdf',
            urlHash: 'h1',
            domain: 'arxiv.org',
            title: 'Attention Is All You Need',
            previewSnippet: 'Detailed paper abstract explaining self-attention in Transformer architectures.',
            sourceProvider: 'arxiv',
            contentFormat: 'pdf',
            credibilityTier: 1,
            credibilityLabel: 'Học thuật / Chính thống',
            credibilityScore: 0.95,
            relevanceScore: 0.85,
            freshnessScore: 0.65,
            compositeScore: 0.85,
            arxivId: '1706.03762',
            alreadyInConversation: false,
          },
        ],
      }),
      searchSemanticScholar: vi.fn().mockResolvedValueOnce({
        candidates: [],
        warning: 'Semantic Scholar tạm thời giới hạn tần suất (429).',
      }),
    } as unknown as AcademicSearchService;

    const service = new WebDiscoveryService(
      mockConvRepo,
      mockDocsRepo,
      mockTavily,
      mockAcademic,
      mockAi,
    );

    const events: WebDiscoverySseEvent[] = [];
    const results = await service.discoverSources(
      { userId, conversationId: convId, query: 'Transformer attention paper', scope: 'auto' },
      (e) => events.push(e),
    );

    // arXiv abs & pdf cùng arxivId 1706.03762 phải gộp thành 1 (ưu tiên PDF)
    expect(results).toHaveLength(2);
    const pdfCandidate = results.find((r) => r.arxivId === '1706.03762');
    expect(pdfCandidate?.contentFormat).toBe('pdf');
    expect(pdfCandidate?.alreadyInConversation).toBe(true);

    // Có cảnh báo non-fatal từ Semantic Scholar & đầy đủ sự kiện SSE
    expect(events.some((e) => e.type === 'source_warning' && e.provider === 'semantic_scholar')).toBe(true);
    expect(events.some((e) => e.type === 'done')).toBe(true);
  });

  it('vẫn hoạt động an toàn nếu LLM Planner và Reranker bị lỗi/offline', async () => {
    const mockAi = {
      generateObjectForFeature: vi.fn().mockRejectedValueOnce(new Error('LLM timeout')),
      rerankDocuments: vi.fn().mockRejectedValueOnce(new Error('Reranker offline')),
    } as unknown as AiService;

    const mockTavily = {
      search: vi.fn().mockResolvedValueOnce({
        query: 'React hooks',
        totalResults: 1,
        results: [
          {
            title: 'Built-in React Hooks',
            url: 'https://react.dev/reference/react/hooks',
            domain: 'react.dev',
            contentSnippet: 'Hooks let you use state...',
            previewSnippet: 'Hooks let you use state...',
            score: 0.9,
          },
        ],
      }),
    } as unknown as TavilyService;

    const mockAcademic = {
      searchArxiv: vi.fn().mockResolvedValue({ candidates: [] }),
      searchSemanticScholar: vi.fn().mockResolvedValue({ candidates: [] }),
    } as unknown as AcademicSearchService;

    const service = new WebDiscoveryService(
      mockConvRepo,
      mockDocsRepo,
      mockTavily,
      mockAcademic,
      mockAi,
    );

    const events: WebDiscoverySseEvent[] = [];
    const results = await service.discoverSources(
      { userId, conversationId: convId, query: 'React hooks', scope: 'web' },
      (e) => events.push(e),
    );

    expect(results).toHaveLength(1);
    expect(results[0].domain).toBe('react.dev');
    expect(results[0].credibilityTier).toBe(1);
  });
});
