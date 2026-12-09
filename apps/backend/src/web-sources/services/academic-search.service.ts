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
const S2_COOLDOWN_KEY = 's2:cooldown:v1';
const S2_COOLDOWN_TTL_SECONDS = 180;
const S2_DEFAULT_RETRY_DELAY_MS = 1_200;
const S2_MAX_RETRY_DELAY_MS = 2_500;
const S2_UNAUTH_MIN_INTERVAL_MS = 1_100;
const S2_AUTH_MIN_INTERVAL_MS = 200;
const OPENALEX_MAX_ABSTRACT_TOKENS = 200;

export interface AcademicSearchResult {
  candidates: WebDiscoveryCandidate[];
  warning?: string;
}

export interface SemanticScholarSearchOptions {
  fetchFn?: typeof fetch;
  retryDelayMs?: number;
  minIntervalMs?: number;
}

export interface OpenAlexWorkItem {
  id?: string;
  doi?: string | null;
  title?: string | null;
  publication_year?: number | null;
  cited_by_count?: number;
  abstract_inverted_index?: Record<string, number[]> | null;
  open_access?: {
    is_oa?: boolean;
    oa_url?: string | null;
  } | null;
  primary_location?: {
    pdf_url?: string | null;
    landing_page_url?: string | null;
  } | null;
  authorships?: Array<{
    author?: { display_name?: string | null } | null;
  }>;
  ids?: {
    openalex?: string;
    doi?: string;
    arxiv?: string;
  } | null;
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

function sleep(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseRetryAfterMs(headerVal: string | null, defaultDelayMs: number): number {
  if (!headerVal) return defaultDelayMs;
  const parsedSec = Number(headerVal.trim());
  if (Number.isFinite(parsedSec) && parsedSec > 0) {
    return Math.min(Math.round(parsedSec * 1000), S2_MAX_RETRY_DELAY_MS);
  }
  return defaultDelayMs;
}

/**
 * Tái tạo đoạn tóm tắt từ cấu trúc `abstract_inverted_index` của OpenAlex Works API.
 */
export function reconstructOpenAlexAbstract(
  invertedIndex?: Record<string, number[]> | null,
): string {
  if (!invertedIndex || typeof invertedIndex !== 'object') {
    return '';
  }

  const tokens: string[] = [];
  for (const [word, positions] of Object.entries(invertedIndex)) {
    if (!Array.isArray(positions) || !word) continue;
    for (const pos of positions) {
      if (
        Number.isInteger(pos) &&
        pos >= 0 &&
        pos < OPENALEX_MAX_ABSTRACT_TOKENS
      ) {
        tokens[pos] = word;
      }
    }
  }

  return tokens
    .filter((token): token is string => typeof token === 'string' && token.length > 0)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 320);
}

/**
 * Chuyển đổi danh sách bài báo từ OpenAlex Works API sang `WebDiscoveryCandidate` chuẩn học thuật.
 */
export function parseOpenAlexWorks(
  works: OpenAlexWorkItem[],
): WebDiscoveryCandidate[] {
  if (!Array.isArray(works) || works.length === 0) {
    return [];
  }

  const results: WebDiscoveryCandidate[] = [];

  for (const work of works) {
    const title = work.title?.trim();
    if (!title) continue;

    const rawPdfUrl = work.primary_location?.pdf_url?.trim();
    const oaUrl = work.open_access?.oa_url?.trim();
    const landingUrl = work.primary_location?.landing_page_url?.trim();
    const rawDoi = work.doi?.trim() || work.ids?.doi?.trim();
    const normalizedDoi = rawDoi
      ? rawDoi.replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '').trim()
      : undefined;

    const arxivFromIds = work.ids?.arxiv
      ? extractArxivId(work.ids.arxiv) ?? undefined
      : undefined;
    const arxivFromUrls =
      extractArxivId(rawPdfUrl || oaUrl || landingUrl || '') ?? undefined;
    const arxivId = arxivFromIds ?? arxivFromUrls;
    const fallbackArxivPdf = arxivId
      ? `https://arxiv.org/pdf/${arxivId}.pdf`
      : undefined;

    const chosenUrl =
      rawPdfUrl ||
      oaUrl ||
      fallbackArxivPdf ||
      landingUrl ||
      (normalizedDoi ? `https://doi.org/${normalizedDoi}` : work.id?.trim() || '');

    const canonicalUrl = canonicalizeUrl(chosenUrl);
    if (!canonicalUrl) continue;

    const domain = extractDomainFromUrl(canonicalUrl);
    const citationCount =
      typeof work.cited_by_count === 'number' ? work.cited_by_count : undefined;
    const credibility = evaluateDomainCredibility(domain, {
      isAcademicApi: true,
      citationCount,
    });
    const freshnessScore = computeFreshnessScore(
      work.publication_year ?? null,
      true,
    );
    const relevanceScore = 0.84;
    const isPdf =
      Boolean(rawPdfUrl || fallbackArxivPdf) ||
      canonicalUrl.toLowerCase().endsWith('.pdf') ||
      canonicalUrl.includes('/pdf/');

    const idSuffix =
      (work.id?.split('/').pop() || hashCanonicalUrl(canonicalUrl).slice(0, 12));

    results.push({
      id: `oa:${idSuffix}`,
      url: chosenUrl,
      canonicalUrl,
      urlHash: hashCanonicalUrl(canonicalUrl),
      domain,
      title,
      previewSnippet: reconstructOpenAlexAbstract(work.abstract_inverted_index),
      publishedDate: work.publication_year
        ? String(work.publication_year)
        : undefined,
      sourceProvider: 'openalex',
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
      authors: (work.authorships ?? [])
        .map((a) => a.author?.display_name?.trim() ?? '')
        .filter(Boolean)
        .slice(0, 4),
      arxivId,
      doi: normalizedDoi,
      alreadyInConversation: false,
    });
  }

  return results;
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
    const pdfHref =
      entryXml.match(
        /<link[^>]+type=["']application\/pdf["'][^>]+href=["']([^"']+)["']/i,
      )?.[1] ??
      entryXml.match(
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
      contentFormat:
        canonicalUrl.endsWith('.pdf') || canonicalUrl.includes('/pdf/')
          ? 'pdf'
          : 'web',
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
  private s2LastRequestAt = 0;
  private s2QueueTail: Promise<void> = Promise.resolve();

  constructor(
    private readonly configService: ConfigService,
    @Optional() private readonly redisService?: RedisService,
  ) {}

  private buildCacheKey(
    prefix: 'arxiv' | 's2' | 'oa',
    query: string,
    limit: number,
  ): string {
    const hash = createHash('sha256')
      .update(`${prefix}:${query.trim().toLowerCase()}:${limit}`)
      .digest('hex');
    return `${prefix}:v1:${hash}`;
  }

  private async enqueueS2PacingSlot(minIntervalMs: number): Promise<void> {
    if (minIntervalMs <= 0) return;

    let release!: () => void;
    const nextGate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const prevGate = this.s2QueueTail;
    this.s2QueueTail = nextGate;

    await prevGate;
    try {
      const elapsed = Date.now() - this.s2LastRequestAt;
      if (this.s2LastRequestAt > 0 && elapsed < minIntervalMs) {
        await sleep(minIntervalMs - elapsed);
      }
      this.s2LastRequestAt = Date.now();
    } finally {
      release();
    }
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
          warning:
            'arXiv API tạm thời giới hạn tần suất (429), đã chuyển dùng kết quả Web.',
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
        warning:
          'Không thể kết nối arXiv (timeout/network), đã tiếp tục với nguồn Web.',
      };
    }
  }

  async searchOpenAlex(
    query: string,
    limit = 6,
    fetchFn: typeof fetch = fetch,
  ): Promise<AcademicSearchResult> {
    const trimmed = query.trim();
    if (!trimmed) {
      return { candidates: [] };
    }

    const cacheKey = this.buildCacheKey('oa', trimmed, limit);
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
      const perPage = Math.min(Math.max(limit, 1), 10);
      const apiUrl =
        `https://api.openalex.org/works?search=${encodeURIComponent(trimmed)}` +
        `&per-page=${perPage}&sort=relevance_score:desc` +
        `&select=id,doi,title,abstract_inverted_index,publication_year,cited_by_count,open_access,primary_location,authorships,ids`;

      const mailto =
        this.configService.get<string>('OPENALEX_CONTACT_EMAIL')?.trim() ||
        'support@studymate.local';
      const response = await fetchFn(apiUrl, {
        method: 'GET',
        signal: AbortSignal.timeout(ACADEMIC_FETCH_TIMEOUT_MS),
        headers: {
          Accept: 'application/json',
          'User-Agent': `AIStudyMate/1.0 (mailto:${mailto})`,
        },
      });

      if (!response.ok) {
        return {
          candidates: [],
          warning: `OpenAlex API phản hồi HTTP ${response.status}.`,
        };
      }

      const payload = (await response.json()) as {
        results?: OpenAlexWorkItem[];
      };
      const candidates = parseOpenAlexWorks(payload?.results ?? []);

      if (this.redisService && candidates.length > 0) {
        await this.redisService
          .set(cacheKey, JSON.stringify(candidates), ACADEMIC_CACHE_TTL_SECONDS)
          .catch(() => undefined);
      }

      return { candidates };
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.warn(`[AcademicSearch] Lỗi gọi OpenAlex API: ${reason}`);
      return {
        candidates: [],
        warning: `OpenAlex không phản hồi (${reason}).`,
      };
    }
  }

  async searchSemanticScholar(
    query: string,
    limit = 6,
    fetchOrOptions:
      | typeof fetch
      | SemanticScholarSearchOptions = fetch,
  ): Promise<AcademicSearchResult> {
    const trimmed = query.trim();
    if (!trimmed) {
      return { candidates: [] };
    }

    const fetchFn =
      typeof fetchOrOptions === 'function'
        ? fetchOrOptions
        : (fetchOrOptions.fetchFn ?? fetch);
    const apiKey = this.configService
      .get<string>('SEMANTIC_SCHOLAR_API_KEY')
      ?.trim();
    const isRealNetwork = fetchFn === fetch;
    const retryDelayMs =
      typeof fetchOrOptions === 'object' &&
      fetchOrOptions.retryDelayMs !== undefined
        ? fetchOrOptions.retryDelayMs
        : isRealNetwork
          ? S2_DEFAULT_RETRY_DELAY_MS
          : 0;
    const minIntervalMs =
      typeof fetchOrOptions === 'object' &&
      fetchOrOptions.minIntervalMs !== undefined
        ? fetchOrOptions.minIntervalMs
        : isRealNetwork
          ? apiKey
            ? S2_AUTH_MIN_INTERVAL_MS
            : S2_UNAUTH_MIN_INTERVAL_MS
          : 0;

    const cacheKey = this.buildCacheKey('s2', trimmed, limit);
    if (this.redisService) {
      try {
        const cached = await this.redisService.get(cacheKey);
        if (cached) {
          return { candidates: JSON.parse(cached) as WebDiscoveryCandidate[] };
        }

        // Nếu Semantic Scholar vừa chạm 429 gần đây, chuyển thẳng sang OpenAlex để nhanh và không spam 429
        const cooldown = await this.redisService.get(S2_COOLDOWN_KEY);
        if (cooldown) {
          const fallback = await this.searchOpenAlex(trimmed, limit, fetchFn);
          if (!fallback.warning) {
            return { candidates: fallback.candidates };
          }
          return {
            candidates: [],
            warning:
              'Semantic Scholar tạm thời giới hạn tần suất (429), đã tiếp tục với Tavily & arXiv.',
          };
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

      const headers: Record<string, string> = {
        Accept: 'application/json',
        'User-Agent': 'AIStudyMate/1.0',
      };
      if (apiKey) {
        headers['x-api-key'] = apiKey;
      }

      const callS2Once = async (): Promise<Response> => {
        await this.enqueueS2PacingSlot(minIntervalMs);
        return fetchFn(apiUrl, {
          method: 'GET',
          signal: AbortSignal.timeout(ACADEMIC_FETCH_TIMEOUT_MS),
          headers,
        });
      };

      let response = await callS2Once();

      if (response.status === 429) {
        const waitMs = parseRetryAfterMs(
          response.headers?.get?.('retry-after') ?? null,
          retryDelayMs,
        );
        await sleep(waitMs);
        response = await callS2Once();
      }

      if (response.status === 429) {
        if (this.redisService) {
          await this.redisService
            .set(S2_COOLDOWN_KEY, '1', S2_COOLDOWN_TTL_SECONDS)
            .catch(() => undefined);
        }

        this.logger.warn(
          '[AcademicSearch] Semantic Scholar giới hạn tần suất (429) sau retry — tự động chuyển sang OpenAlex Academic API.',
        );
        const openAlexFallback = await this.searchOpenAlex(
          trimmed,
          limit,
          fetchFn,
        );
        if (!openAlexFallback.warning) {
          return { candidates: openAlexFallback.candidates };
        }
        return {
          candidates: [],
          warning:
            'Semantic Scholar tạm thời giới hạn tần suất (429), đã tiếp tục với Tavily & arXiv.',
        };
      }

      if (!response.ok) {
        const openAlexFallback = await this.searchOpenAlex(
          trimmed,
          limit,
          fetchFn,
        );
        if (!openAlexFallback.warning && openAlexFallback.candidates.length > 0) {
          return { candidates: openAlexFallback.candidates };
        }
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
          typeof paper.citationCount === 'number'
            ? paper.citationCount
            : undefined;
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
      this.logger.warn(
        `[AcademicSearch] Lỗi gọi Semantic Scholar API: ${reason}`,
      );
      const openAlexFallback = await this.searchOpenAlex(
        trimmed,
        limit,
        fetchFn,
      );
      if (!openAlexFallback.warning && openAlexFallback.candidates.length > 0) {
        return { candidates: openAlexFallback.candidates };
      }
      return {
        candidates: [],
        warning:
          'Không thể kết nối Semantic Scholar (timeout/network), đã tiếp tục với nguồn khác.',
      };
    }
  }
}
