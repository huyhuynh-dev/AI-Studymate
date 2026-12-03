import { createHash } from 'node:crypto';
import { Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { RedisService } from '../../redis/redis.service.js';
import {
  canonicalizeUrl,
  extractArxivId,
  extractDomainFromUrl,
  hashCanonicalUrl,
} from '../helpers/canonical-url.helper.js';
import {
  computeCompositeDiscoveryScore,
  computeFreshnessScore,
  evaluateDomainCredibility,
} from '../helpers/domain-credibility.helper.js';
import type { WebDiscoveryCandidate } from '../web-sources.types.js';

const ACADEMIC_CACHE_TTL_SECONDS = 60 * 60;
const ACADEMIC_FETCH_TIMEOUT_MS = 8_000;

export interface AcademicSearchResult {
  candidates: WebDiscoveryCandidate[];
  warning?: string;
}

function decodeXmlEntities(value: string): string {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function stripXmlTags(value: string): string {
  return decodeXmlEntities(value.replace(/<[^>]+>/g, ' '));
}

export function parseArxivAtomXml(xml: string): WebDiscoveryCandidate[] {
  if (!xml || !xml.includes('<entry>')) {
    return [];
  }

  const entries = xml.match(/<entry>[\s\S]*?<\/entry>/g) ?? [];
  const results: WebDiscoveryCandidate[] = [];

  for (const entryXml of entries) {
    const rawIdUrl =
      entryXml.match(/<id>([\s\S]*?)<\/id>/i)?.[1]?.trim() ?? '';
    const title = stripXmlTags(
      entryXml.match(/<title>([\s\S]*?)<\/title>/i)?.[1] ?? '',
    );
    const summary = stripXmlTags(
      entryXml.match(/<summary>([\s\S]*?)<\/summary>/i)?.[1] ?? '',
    );
    const published =
      entryXml.match(/<published>([\s\S]*?)<\/published>/i)?.[1]?.trim() ??
      undefined;

    const authorMatches = Array.from(
      entryXml.matchAll(/<author>\s*<name>([\s\S]*?)<\/name>[\s\S]*?<\/author>/gi),
    );
    const authors = authorMatches
      .map((m) => stripXmlTags(m[1]))
      .filter(Boolean)
      .slice(0, 4);

    // Ưu tiên link PDF công khai từ arXiv để Docling bóc tách trọn bài báo
    const pdfHref = entryXml.match(
      /<link[^>]+type=["']application\/pdf["'][^>]+href=["']([^"']+)["']/i,
    )?.[1]
      ?? entryXml.match(
        /<link[^>]+href=["']([^"']+)["'][^>]+type=["']application\/pdf["']/i,
      )?.[1];

    const arxivId = extractArxivId(rawIdUrl) ?? undefined;
    const preferredUrl =
      pdfHref?.trim() ||
      (arxivId ? `https://arxiv.org/pdf/${arxivId}.pdf` : rawIdUrl);
    const canonicalUrl = canonicalizeUrl(preferredUrl);
    if (!canonicalUrl || !title) continue;

    const domain = extractDomainFromUrl(canonicalUrl);
    const credibility = evaluateDomainCredibility(domain, {
      isAcademicApi: true,
    });
    const freshnessScore = computeFreshnessScore(published, true);
    const relevanceScore = 0.85;

    results.push({
      id: `arxiv:${arxivId ?? hashCanonicalUrl(canonicalUrl).slice(0, 12)}`,
      url: preferredUrl,
      canonicalUrl,
      urlHash: hashCanonicalUrl(canonicalUrl),
      domain,
      title,
      previewSnippet: summary.slice(0, 320),
      publishedDate: published,
      sourceProvider: 'arxiv',
      contentFormat: canonicalUrl.endsWith('.pdf') || canonicalUrl.includes('/pdf/') ? 'pdf' : 'web',
      credibilityTier: credibility.tier,
      credibilityLabel: credibility.label,
      credibilityScore: credibility.score,
      relevanceScore,
      freshnessScore,
      compositeScore: computeCompositeDiscoveryScore({
        relevanceScore,
        credibilityScore: credibility.score,
        freshnessScore,
      }),
      authors,
      arxivId,
      alreadyInConversation: false,
    });
  }

  return results;
}

@Injectable()
export class AcademicSearchService {
  private readonly logger = new Logger(AcademicSearchService.name);

  constructor(
    private readonly configService: ConfigService,
    @Optional() private readonly redisService?: RedisService,
  ) {}

  private buildCacheKey(prefix: 'arxiv' | 's2', query: string, limit: number): string {
    const hash = createHash('sha256')
      .update(`${prefix}:${query.trim().toLowerCase()}:${limit}`)
      .digest('hex');
    return `${prefix}:v1:${hash}`;
  }

  async searchArxiv(
    query: string,
    limit = 6,
    fetchFn: typeof fetch = fetch,
  ): Promise<AcademicSearchResult> {
    const trimmed = query.trim();
    if (!trimmed) {
      return { candidates: [] };
    }

    const cacheKey = this.buildCacheKey('arxiv', trimmed, limit);
    if (this.redisService) {
      try {
        const cached = await this.redisService.get(cacheKey);
        if (cached) {
          return { candidates: JSON.parse(cached) as WebDiscoveryCandidate[] };
        }
      } catch {
        // ignore cache error
      }
    }

    try {
      const apiUrl = `https://export.arxiv.org/api/query?search_query=all:${encodeURIComponent(
        trimmed,
      )}&start=0&max_results=${Math.min(Math.max(limit, 1), 10)}&sortBy=relevance`;

      const response = await fetchFn(apiUrl, {
        method: 'GET',
        signal: AbortSignal.timeout(ACADEMIC_FETCH_TIMEOUT_MS),
        headers: {
          Accept: 'application/atom+xml, application/xml, text/xml',
          'User-Agent': 'AIStudyMate/1.0',
        },
      });

      if (response.status === 429) {
        return {
          candidates: [],
          warning: 'arXiv API tạm thời giới hạn tần suất (429), đã chuyển dùng kết quả Web.',
        };
      }

      if (!response.ok) {
        return {
          candidates: [],
          warning: `arXiv API phản hồi HTTP ${response.status}.`,
        };
      }

      const xmlText = await response.text();
      const candidates = parseArxivAtomXml(xmlText);

      if (this.redisService && candidates.length > 0) {
        await this.redisService
          .set(cacheKey, JSON.stringify(candidates), ACADEMIC_CACHE_TTL_SECONDS)
          .catch(() => undefined);
      }

      return { candidates };
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.warn(`[AcademicSearch] Lỗi gọi arXiv API: ${reason}`);
      return {
        candidates: [],
        warning: 'Không thể kết nối arXiv (timeout/network), đã tiếp tục với nguồn Web.',
      };
    }
  }

  async searchSemanticScholar(
    query: string,
    limit = 6,
    fetchFn: typeof fetch = fetch,
  ): Promise<AcademicSearchResult> {
    const trimmed = query.trim();
    if (!trimmed) {
      return { candidates: [] };
    }

    const cacheKey = this.buildCacheKey('s2', trimmed, limit);
    if (this.redisService) {
      try {
        const cached = await this.redisService.get(cacheKey);
        if (cached) {
          return { candidates: JSON.parse(cached) as WebDiscoveryCandidate[] };
        }
      } catch {
        // ignore cache error
      }
    }

    try {
      const apiUrl =
        `https://api.semanticscholar.org/graph/v1/paper/search?query=${encodeURIComponent(
          trimmed,
        )}&limit=${Math.min(Math.max(limit, 1), 10)}` +
        `&fields=title,abstract,url,year,citationCount,isOpenAccess,openAccessPdf,authors,externalIds`;

      const apiKey = this.configService.get<string>('SEMANTIC_SCHOLAR_API_KEY')?.trim();
      const headers: Record<string, string> = {
        Accept: 'application/json',
        'User-Agent': 'AIStudyMate/1.0',
      };
      if (apiKey) {
        headers['x-api-key'] = apiKey;
      }

      const response = await fetchFn(apiUrl, {
        method: 'GET',
        signal: AbortSignal.timeout(ACADEMIC_FETCH_TIMEOUT_MS),
        headers,
      });

      if (response.status === 429) {
        return {
          candidates: [],
          warning:
            'Semantic Scholar tạm thời giới hạn tần suất (429), đã tiếp tục với Tavily & arXiv.',
        };
      }

      if (!response.ok) {
        return {
          candidates: [],
          warning: `Semantic Scholar phản hồi HTTP ${response.status}.`,
        };
      }

      const payload = (await response.json()) as {
        data?: Array<{
          paperId?: string;
          title?: string;
          abstract?: string | null;
          url?: string;
          year?: number | null;
          citationCount?: number;
          isOpenAccess?: boolean;
          openAccessPdf?: { url?: string } | null;
          authors?: Array<{ name?: string }>;
          externalIds?: { DOI?: string; ArXiv?: string } | null;
        }>;
      };

      const rawPapers = Array.isArray(payload?.data) ? payload.data : [];
      const candidates: WebDiscoveryCandidate[] = [];

      for (const paper of rawPapers) {
        const arxivId = paper.externalIds?.ArXiv?.trim() || undefined;
        const openPdfUrl = paper.openAccessPdf?.url?.trim();
        const fallbackArxivPdf = arxivId
          ? `https://arxiv.org/pdf/${arxivId}.pdf`
          : undefined;
        const chosenUrl =
          openPdfUrl || fallbackArxivPdf || paper.url?.trim() || '';
        const canonicalUrl = canonicalizeUrl(chosenUrl);
        if (!canonicalUrl || !paper.title?.trim()) continue;

        const domain = extractDomainFromUrl(canonicalUrl);
        const citationCount =
          typeof paper.citationCount === 'number' ? paper.citationCount : undefined;
        const credibility = evaluateDomainCredibility(domain, {
          isAcademicApi: true,
          citationCount,
        });
        const freshnessScore = computeFreshnessScore(
          paper.year ?? null,
          true,
        );
        const relevanceScore = 0.85;
        const isPdf =
          Boolean(openPdfUrl || fallbackArxivPdf) ||
          canonicalUrl.toLowerCase().endsWith('.pdf');

        candidates.push({
          id: `s2:${paper.paperId ?? hashCanonicalUrl(canonicalUrl).slice(0, 12)}`,
          url: chosenUrl,
          canonicalUrl,
          urlHash: hashCanonicalUrl(canonicalUrl),
          domain,
          title: paper.title.trim(),
          previewSnippet: (paper.abstract ?? '').trim().slice(0, 320),
          publishedDate: paper.year ? String(paper.year) : undefined,
          sourceProvider: 'semantic_scholar',
          contentFormat: isPdf ? 'pdf' : 'web',
          credibilityTier: credibility.tier,
          credibilityLabel: credibility.label,
          credibilityScore: credibility.score,
          relevanceScore,
          freshnessScore,
          compositeScore: computeCompositeDiscoveryScore({
            relevanceScore,
            credibilityScore: credibility.score,
            freshnessScore,
          }),
          citationCount,
          authors: (paper.authors ?? [])
            .map((a) => a.name?.trim() ?? '')
            .filter(Boolean)
            .slice(0, 4),
          arxivId,
          doi: paper.externalIds?.DOI?.trim() || undefined,
          alreadyInConversation: false,
        });
      }

      if (this.redisService && candidates.length > 0) {
        await this.redisService
          .set(cacheKey, JSON.stringify(candidates), ACADEMIC_CACHE_TTL_SECONDS)
          .catch(() => undefined);
      }

      return { candidates };
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.warn(`[AcademicSearch] Lỗi gọi Semantic Scholar API: ${reason}`);
      return {
        candidates: [],
        warning: 'Không thể kết nối Semantic Scholar (timeout/network), đã tiếp tục với nguồn khác.',
      };
    }
  }
}
