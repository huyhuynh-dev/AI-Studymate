import { describe, expect, it, vi } from 'vitest';
import type { ConfigService } from '@nestjs/config';
import {
  AcademicSearchService,
  parseArxivAtomXml,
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

  it('searchSemanticScholar graceful fallback khi bị rate-limit 429', async () => {
    const mockFetch = vi.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ error: 'Too Many Requests' }), {
        status: 429,
      }),
    );

    const service = new AcademicSearchService(mockConfig);
    const res = await service.searchSemanticScholar(
      'retrieval augmented generation',
      5,
      mockFetch as unknown as typeof fetch,
    );

    expect(res.candidates).toEqual([]);
    expect(res.warning).toContain('429');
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
