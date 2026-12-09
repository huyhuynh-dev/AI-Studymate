import { describe, expect, it, vi } from 'vitest';
import type { ConfigService } from '@nestjs/config';
import type { RedisService } from '../../redis/redis.service.js';
import {
  AcademicSearchService,
  parseArxivAtomXml,
  parseOpenAlexWorks,
  reconstructOpenAlexAbstract,
} from './academic-search.service.js';

describe('AcademicSearchService', () => {
  const mockConfig = {
    get: vi.fn().mockReturnValue(undefined),
  } as unknown as ConfigService;

  it('parseArxivAtomXml trích xuất bài báo và ưu tiên link PDF arXiv', () => {
    const sampleXml = `
      <feed xmlns="http://www.w3.org/2005/Atom">
        <entry>
          <id>http://arxiv.org/abs/1706.03762v7</id>
          <published>2017-06-12T17:57:34Z</published>
          <title>Attention Is All You Need</title>
          <summary>The dominant sequence transduction models are based on complex recurrent or convolutional neural networks.</summary>
          <author><name>Ashish Vaswani</name></author>
          <link title="pdf" href="http://arxiv.org/pdf/1706.03762v7" rel="related" type="application/pdf"/>
        </entry>
      </feed>
    `;

    const parsed = parseArxivAtomXml(sampleXml);
    expect(parsed).toHaveLength(1);
    expect(parsed[0].title).toBe('Attention Is All You Need');
    expect(parsed[0].contentFormat).toBe('pdf');
    expect(parsed[0].sourceProvider).toBe('arxiv');
    expect(parsed[0].credibilityTier).toBe(1);
    expect(parsed[0].authors).toEqual(['Ashish Vaswani']);
  });

  it('tự động retry khi Semantic Scholar gặp 429 lần đầu và trả kết quả nếu lần sau thành công', async () => {
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: 'Too Many Requests' }), {
          status: 429,
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: [
              {
                paperId: 'p-retry',
                title: 'GraphRAG Survey',
                abstract: 'Graph-based RAG survey paper.',
                url: 'https://www.semanticscholar.org/paper/p-retry',
                year: 2024,
                citationCount: 150,
                openAccessPdf: { url: 'https://arxiv.org/pdf/2404.16130.pdf' },
                authors: [{ name: 'Darren Edge' }],
                externalIds: { ArXiv: '2404.16130' },
              },
            ],
          }),
          { status: 200 },
        ),
      );

    const service = new AcademicSearchService(mockConfig);
    const res = await service.searchSemanticScholar('graphrag', 5, {
      fetchFn: mockFetch as unknown as typeof fetch,
      retryDelayMs: 0,
      minIntervalMs: 0,
    });

    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(res.warning).toBeUndefined();
    expect(res.candidates).toHaveLength(1);
    expect(res.candidates[0].sourceProvider).toBe('semantic_scholar');
  });

  it('tự động chuyển sang OpenAlex và ẩn cảnh báo 429 khi Semantic Scholar hết hạn mức', async () => {
    const mockRedis = {
      get: vi.fn().mockResolvedValue(null),
      set: vi.fn().mockResolvedValue(undefined),
    } as unknown as RedisService;

    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce(new Response('Too Many Requests', { status: 429 }))
      .mockResolvedValueOnce(new Response('Too Many Requests', { status: 429 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            results: [
              {
                id: 'https://openalex.org/W123456',
                doi: 'https://doi.org/10.5555/openalex-rag',
                title: 'Hybrid Retrieval for Long Academic Contexts',
                publication_year: 2025,
                cited_by_count: 85,
                abstract_inverted_index: {
                  Hybrid: [0],
                  retrieval: [1],
                  improves: [2],
                  recall: [3],
                },
                open_access: {
                  is_oa: true,
                  oa_url: 'https://arxiv.org/pdf/2501.00001.pdf',
                },
                primary_location: {
                  pdf_url: 'https://arxiv.org/pdf/2501.00001.pdf',
                },
                authorships: [{ author: { display_name: 'Alice Nguyen' } }],
              },
            ],
          }),
          { status: 200 },
        ),
      );

    const service = new AcademicSearchService(mockConfig, mockRedis);
    const res = await service.searchSemanticScholar('hybrid retrieval', 5, {
      fetchFn: mockFetch as unknown as typeof fetch,
      retryDelayMs: 0,
      minIntervalMs: 0,
    });

    expect(mockFetch).toHaveBeenCalledTimes(3);
    expect(res.warning).toBeUndefined();
    expect(res.candidates).toHaveLength(1);
    expect(res.candidates[0].sourceProvider).toBe('openalex');
    expect(res.candidates[0].contentFormat).toBe('pdf');
    expect(res.candidates[0].previewSnippet).toBe(
      'Hybrid retrieval improves recall',
    );
    expect(mockRedis.set).toHaveBeenCalledWith(
      's2:cooldown:v1',
      '1',
      expect.any(Number),
    );
  });

  it('graceful fallback kèm warning khi cả Semantic Scholar 429 và OpenAlex fallback đều lỗi', async () => {
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce(new Response('429', { status: 429 }))
      .mockResolvedValueOnce(new Response('429', { status: 429 }))
      .mockResolvedValueOnce(new Response('Service Unavailable', { status: 503 }));

    const service = new AcademicSearchService(mockConfig);
    const res = await service.searchSemanticScholar('rag', 5, {
      fetchFn: mockFetch as unknown as typeof fetch,
      retryDelayMs: 0,
      minIntervalMs: 0,
    });

    expect(res.candidates).toEqual([]);
    expect(res.warning).toContain('429');
  });

  it('reconstructOpenAlexAbstract và parseOpenAlexWorks tái tạo chuẩn abstract & PDF URL', () => {
    expect(
      reconstructOpenAlexAbstract({
        Transformer: [0],
        models: [1],
        scale: [2],
      }),
    ).toBe('Transformer models scale');

    const works = parseOpenAlexWorks([
      {
        id: 'https://openalex.org/W999',
        doi: 'https://doi.org/10.1145/1234',
        title: 'Neural Information Retrieval',
        publication_year: 2024,
        cited_by_count: 40,
        open_access: { is_oa: true, oa_url: 'https://aclanthology.org/2024.acl.pdf' },
        primary_location: { pdf_url: 'https://aclanthology.org/2024.acl.pdf' },
      },
    ]);
    expect(works).toHaveLength(1);
    expect(works[0].doi).toBe('10.1145/1234');
    expect(works[0].contentFormat).toBe('pdf');
  });

  it('searchSemanticScholar ưu tiên openAccessPdf và gắn citationCount', async () => {
    const mockFetch = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: [
            {
              paperId: 'p-1',
              title: 'Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks',
              abstract: 'Large pre-trained language models...',
              url: 'https://www.semanticscholar.org/paper/p-1',
              year: 2020,
              citationCount: 4200,
              openAccessPdf: { url: 'https://arxiv.org/pdf/2005.11401.pdf' },
              authors: [{ name: 'Patrick Lewis' }],
              externalIds: { ArXiv: '2005.11401', DOI: '10.5555/rag' },
            },
          ],
        }),
        { status: 200 },
      ),
    );

    const service = new AcademicSearchService(mockConfig);
    const res = await service.searchSemanticScholar(
      'rag',
      5,
      mockFetch as unknown as typeof fetch,
    );

    expect(res.candidates).toHaveLength(1);
    expect(res.candidates[0].url).toBe('https://arxiv.org/pdf/2005.11401.pdf');
    expect(res.candidates[0].contentFormat).toBe('pdf');
    expect(res.candidates[0].citationCount).toBe(4200);
    expect(res.candidates[0].doi).toBe('10.5555/rag');
  });
});
