import { createHash } from 'node:crypto';
import { Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { tavily } from '@tavily/core';
import { RedisService } from '../redis/redis.service.js';
import {
  type CredibilityTier,
  evaluateDomainCredibility,
  isBlacklistedDomain,
} from '../web-sources/helpers/domain-credibility.helper.js';

const SEARCH_CACHE_TTL_SECONDS = 30 * 60;
const FULL_EXTRACT_MAX_CHARS = 200_000;

function hasQuotedPhrase(query: string): boolean {
  return /"[^"]+"/.test(query);
}

function buildTavilySearchOptions(
  params: TavilySearchParams,
  maxResults: number,
  relaxed = false,
) {
  const includeDomains =
    !relaxed && params.includeDomains && params.includeDomains.length > 0
      ? params.includeDomains
      : undefined;
  const excludeDomains =
    params.excludeDomains && params.excludeDomains.length > 0
      ? params.excludeDomains
      : undefined;

  return {
    searchDepth: params.searchDepth || 'basic',
    topic: params.topic || 'general',
    language: relaxed ? undefined : params.language,
    timeRange: relaxed ? undefined : params.timeRange,
    includeDomains,
    excludeDomains,
    includeDomainsMode: includeDomains ? ('prefer' as const) : undefined,
    // Tavily API v2 trả HTTP 400 nếu exactMatch=true mà query không chứa cụm trích dẫn "..."
    exactMatch:
      !relaxed && Boolean(params.exactMatch) && hasQuotedPhrase(params.query),
    chunksPerSource: 3,
    maxResults,
    includePublishedDate: true,
    filterByPublishedDate: false,
    includeFavicon: true,
    safeSearch: true,
    includeAnswer: false,
    includeRawContent: false as const,
    includeImages: Boolean(params.includeImages),
    timeout: 15,
  };
}

function isTavilyValidationError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const errObj = error as {
    status?: unknown;
    message?: unknown;
    data?: unknown;
    response?: { status?: unknown; data?: unknown };
  };
  const status = errObj.response?.status ?? errObj.status;
  if (status === 400) return true;
  const serialized = `${String(errObj.message ?? '')} ${JSON.stringify(errObj.response?.data ?? errObj.data ?? '')}`;
  return /status code 400|exact_match|requires a quoted phrase|bad request/i.test(
    serialized,
  );
}

export interface TavilySearchParams {
  query: string;
  searchDepth?: 'basic' | 'advanced';
  topic?: 'general' | 'news' | 'finance';
  language?: string;
  timeRange?: 'day' | 'week' | 'month' | 'year';
  includeDomains?: string[];
  excludeDomains?: string[];
  exactMatch?: boolean;
  maxResults?: number;
  includeImages?: boolean;
  useCache?: boolean;
  applyDomainFilter?: boolean;
}

export interface TavilyImageResultItem {
  url: string;
  domain: string;
  description?: string;
}

export interface TavilySearchResultItem {
  title: string;
  url: string;
  domain: string;
  favicon?: string;
  publishedDate?: string;
  score?: number;
  credibilityTier?: CredibilityTier;
  credibilityScore?: number;
  contentSnippet: string;
  previewSnippet: string;
}

export interface TavilySearchToolOutput {
  query: string;
  totalResults: number;
  results: TavilySearchResultItem[];
  images?: TavilyImageResultItem[];
  message?: string;
  cached?: boolean;
  error?: boolean;
}

export interface TavilyExtractParams {
  urls: string[];
  query: string;
}

export interface TavilyExtractResultItem {
  title: string;
  url: string;
  domain: string;
  favicon?: string;
  extractedContent: string;
  previewSnippet: string;
}

export interface TavilyExtractFailedItem {
  url: string;
  error: string;
}

export interface TavilyExtractToolOutput {
  query: string;
  totalSuccess: number;
  totalFailed: number;
  results: TavilyExtractResultItem[];
  failedResults: TavilyExtractFailedItem[];
  message?: string;
}

/**
 * Trích xuất tên miền ngắn gọn từ URL (ví dụ: https://www.arxiv.org/abs/... -> arxiv.org)
 */
export function extractDomain(url: string): string {
  try {
    const parsed = new URL(url);
    return parsed.hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

/**
 * Trích xuất tiêu đề từ dòng heading (# ...) đầu tiên trong nội dung Markdown
 */
export function extractTitleFromMarkdown(rawContent?: string | null): string | null {
  if (!rawContent) return null;
  const match = rawContent.match(/^#{1,3}\s+(.+)$/m);
  if (match && match[1]) {
    const heading = match[1].trim();
    if (heading.length > 0 && heading.length < 250) {
      return heading;
    }
  }
  return null;
}

/**
 * Cắt ngắn văn bản an toàn kèm dấu ba chấm nếu vượt ngưỡng
 */
export function truncateText(text?: string | null, maxLength = 4000): string {
  if (!text) return '';
  if (text.length <= maxLength) return text;
  return text.slice(0, maxLength) + '...';
}

@Injectable()
export class TavilyService {
  private readonly logger = new Logger(TavilyService.name);
  private readonly client?: ReturnType<typeof tavily>;

  constructor(
    private readonly configService: ConfigService,
    @Optional() private readonly redisService?: RedisService,
  ) {
    const apiKey = this.configService.get<string>('TAVILY_API_KEY');
    if (apiKey && apiKey.trim().length > 0) {
      this.client = tavily({ apiKey: apiKey.trim() });
      this.logger.log('[TavilyService] Đã khởi tạo TavilyClient thành công.');
    } else {
      this.logger.warn(
        '[TavilyService] Chưa cấu hình TAVILY_API_KEY trong môi trường (.env). Các tính năng tìm kiếm Internet sẽ hoạt động ở chế độ fallback.',
      );
    }
  }

  private buildSearchCacheKey(params: TavilySearchParams): string {
    const normalizedPayload = JSON.stringify({
      q: params.query.trim().toLowerCase(),
      d: params.searchDepth || 'basic',
      t: params.topic || 'general',
      l: params.language || null,
      r: params.timeRange || null,
      id: params.includeDomains ? [...params.includeDomains].sort() : null,
      ed: params.excludeDomains ? [...params.excludeDomains].sort() : null,
      ex: Boolean(params.exactMatch),
      mr: params.maxResults ?? 5,
      img: Boolean(params.includeImages),
      df: params.applyDomainFilter !== false,
    });
    const hash = createHash('sha256').update(normalizedPayload).digest('hex');
    return `web_search:v1:${hash}`;
  }

  /**
   * Tìm kiếm trên Internet bằng Tavily Search API (hỗ trợ Redis cache 30 phút và lọc domain blacklist)
   */
  async search(params: TavilySearchParams): Promise<TavilySearchToolOutput> {
    const startTime = Date.now();
    const maxResults = Math.min(Math.max(params.maxResults ?? 5, 1), 15);
    const shouldUseCache = params.useCache !== false && Boolean(this.redisService);
    const cacheKey = shouldUseCache ? this.buildSearchCacheKey(params) : null;

    if (cacheKey && this.redisService) {
      try {
        const cachedRaw = await this.redisService.get(cacheKey);
        if (cachedRaw) {
          const parsed = JSON.parse(cachedRaw) as TavilySearchToolOutput;
          this.logger.log(
            `[TavilyService] ⚡ CACHE HIT Redis cho query="${params.query}" (${parsed.totalResults} kết quả)`,
          );
          return { ...parsed, cached: true };
        }
      } catch (cacheError: unknown) {
        const reason =
          cacheError instanceof Error ? cacheError.message : String(cacheError);
        this.logger.warn(`[TavilyService] Đọc Redis search cache thất bại: ${reason}`);
      }
    }

    this.logger.log(
      `[TavilyService] 🌐 GỌI TAVILY SEARCH: query="${params.query}" | depth=${params.searchDepth || 'basic'} | topic=${params.topic || 'general'} | timeRange=${params.timeRange || 'none'} | domains=${params.includeDomains?.join(',') || 'all'}`,
    );

    if (!this.client) {
      this.logger.warn(
        `[TavilyService] ⚠️ Không thể tìm kiếm Internet cho truy vấn "${params.query}": Thiếu TAVILY_API_KEY trong .env.`,
      );
      return {
        query: params.query,
        totalResults: 0,
        results: [],
        message: 'Tìm kiếm Internet bị lỗi.',
        error: true,
      };
    }

    try {
      let response: Awaited<
        ReturnType<NonNullable<typeof this.client>['search']>
      >;
      try {
        response = await this.client.search(
          params.query,
          buildTavilySearchOptions(params, maxResults, false),
        );
      } catch (primaryError: unknown) {
        if (!isTavilyValidationError(primaryError)) {
          throw primaryError;
        }
        const reason =
          primaryError instanceof Error
            ? primaryError.message
            : String(primaryError);
        this.logger.warn(
          `[TavilyService] ⚠️ Tavily lỗi 400 với tham số nâng cao (${reason}). Thử lại không dùng filter hạn chế cho query="${params.query}".`,
        );
        response = await this.client.search(
          params.query,
          buildTavilySearchOptions(params, maxResults, true),
        );
      }

      const rawResults = Array.isArray(response?.results) ? response.results : [];
      const duration = Date.now() - startTime;

      if (rawResults.length === 0) {
        this.logger.warn(
          `[TavilyService] ⚠️ TAVILY SEARCH KHÔNG CÓ KẾ QUẢ (0 results sau ${duration}ms) cho query="${params.query}". Response object: ${JSON.stringify(response)}`,
        );
      } else {
        this.logger.log(
          `[TavilyService] ✅ TAVILY SEARCH THÀNH CÔNG (${duration}ms): Nhận được ${rawResults.length} kết quả cho query="${params.query}"`,
        );
      }

      const applyDomainFilter = params.applyDomainFilter !== false;
      const mappedItems: TavilySearchResultItem[] = [];

      for (let idx = 0; idx < rawResults.length; idx += 1) {
        const r = rawResults[idx];
        const domain = extractDomain(r.url);
        if (applyDomainFilter && isBlacklistedDomain(domain)) {
          this.logger.debug(
            `   [Lọc Blacklist] Bỏ qua tên miền không đáng tin cậy: ${domain}`,
          );
          continue;
        }

        const credibility = evaluateDomainCredibility(domain);
        const title = r.title?.trim() || domain;
        const contentSnippet = truncateText(r.content, 800);
        const previewSnippet = truncateText(r.content, 300);
        const rawScore = (r as { score?: unknown }).score;
        const score = typeof rawScore === 'number' ? rawScore : undefined;

        this.logger.log(
          `   [${idx + 1}] "${title}" | Domain: ${domain} (Tier ${credibility.tier}) | URL: ${r.url} | Ngày: ${r.publishedDate || 'N/A'} | Snippet: ${contentSnippet.slice(0, 120)}...`,
        );

        mappedItems.push({
          title,
          url: r.url,
          domain,
          favicon: r.favicon,
          publishedDate: r.publishedDate,
          ...(score !== undefined ? { score } : {}),
          credibilityTier: credibility.tier,
          credibilityScore: credibility.score,
          contentSnippet,
          previewSnippet,
        });
      }

      const mappedImages: TavilyImageResultItem[] = [];
      if (params.includeImages && Array.isArray(response?.images)) {
        const seenImageUrls = new Set<string>();
        for (const rawImg of response.images) {
          const entry: unknown = rawImg;
          const imgObj =
            entry && typeof entry === 'object'
              ? (entry as { url?: unknown; description?: unknown })
              : null;
          const imgUrl =
            typeof entry === 'string'
              ? entry.trim()
              : typeof imgObj?.url === 'string'
                ? imgObj.url.trim()
                : '';
          if (!imgUrl || !/^https:\/\//i.test(imgUrl) || seenImageUrls.has(imgUrl)) {
            continue;
          }
          const imgDomain = extractDomain(imgUrl);
          if (applyDomainFilter && isBlacklistedDomain(imgDomain)) {
            continue;
          }
          seenImageUrls.add(imgUrl);
          const rawDesc =
            typeof imgObj?.description === 'string'
              ? truncateText(imgObj.description.trim(), 200)
              : undefined;
          mappedImages.push({
            url: imgUrl,
            domain: imgDomain,
            ...(rawDesc ? { description: rawDesc } : {}),
          });
          if (mappedImages.length >= 6) {
            break;
          }
        }
      }

      const output: TavilySearchToolOutput = {
        query: params.query,
        totalResults: mappedItems.length,
        results: mappedItems,
        ...(mappedImages.length > 0 ? { images: mappedImages } : {}),
      };

      if (cacheKey && this.redisService && mappedItems.length > 0) {
        await this.redisService
          .set(cacheKey, JSON.stringify(output), SEARCH_CACHE_TTL_SECONDS)
          .catch((e: unknown) => {
            const reason = e instanceof Error ? e.message : String(e);
            this.logger.warn(`[TavilyService] Ghi Redis search cache thất bại: ${reason}`);
          });
      }

      return output;
    } catch (error: any) {
      const duration = Date.now() - startTime;
      const errorDetails = error?.response?.data || error?.data || error?.message || String(error);
      this.logger.error(
        `[TavilyService] ❌ LỖI TAVILY SEARCH (${duration}ms) cho query="${params.query}": ${error?.message || error}. Chi tiết lỗi từ Tavily: ${typeof errorDetails === 'object' ? JSON.stringify(errorDetails) : errorDetails}`,
        error?.stack,
      );
      return {
        query: params.query,
        totalResults: 0,
        results: [],
        message: 'Tìm kiếm Internet bị lỗi.',
        error: true,
      };
    }
  }

  private async runExtract(
    params: TavilyExtractParams,
    maxContentChars: number,
  ): Promise<TavilyExtractToolOutput> {
    const startTime = Date.now();
    this.logger.log(
      `[TavilyService] 📄 GỌI TAVILY EXTRACT: URLs=[${params.urls.join(', ')}] | query="${params.query}"`,
    );

    if (!this.client) {
      this.logger.warn(
        `[TavilyService] ⚠️ Không thể bóc tách nội dung Web cho URLs [${params.urls.join(', ')}]: Thiếu TAVILY_API_KEY trong .env.`,
      );
      return {
        query: params.query,
        totalSuccess: 0,
        totalFailed: params.urls.length,
        results: [],
        failedResults: params.urls.map((u) => ({
          url: u,
          error: 'Thiếu API Key',
        })),
        message: 'Tìm kiếm Internet bị lỗi.',
      };
    }

    try {
      const response = await this.client.extract(params.urls, {
        query: params.query,
        chunksPerSource: 5,
        extractDepth: 'advanced',
        format: 'markdown',
        includeFavicon: true,
        includeImages: false,
        timeout: 30,
      });

      const rawResults = Array.isArray(response?.results) ? response.results : [];
      const rawFailed = Array.isArray(response?.failedResults)
        ? response.failedResults
        : [];
      const duration = Date.now() - startTime;

      this.logger.log(
        `[TavilyService] ✅ TAVILY EXTRACT HOÀN TẤT (${duration}ms): Thành công ${rawResults.length} URLs, Thất bại ${rawFailed.length} URLs`,
      );

      const results: TavilyExtractResultItem[] = rawResults.map((r, idx) => {
        const domain = extractDomain(r.url);
        const extractedHeading = extractTitleFromMarkdown(r.rawContent);
        const title = (r as any).title?.trim() || extractedHeading || domain;
        const extractedContent = truncateText(r.rawContent, maxContentChars);
        const previewSnippet = truncateText(r.rawContent, 300);

        this.logger.log(
          `   [Trang ${idx + 1}] "${title}" (${domain}) | Độ dài nội dung: ${extractedContent.length} ký tự`,
        );

        return {
          title,
          url: r.url,
          domain,
          favicon: r.favicon,
          extractedContent,
          previewSnippet,
        };
      });

      const failedResults: TavilyExtractFailedItem[] = rawFailed.map((f) => {
        this.logger.warn(
          `   ⚠️ [Bóc tách thất bại] URL: ${f.url} | Lý do: ${f.error}`,
        );
        return {
          url: f.url,
          error: f.error || 'Không thể truy cập trang web',
        };
      });

      return {
        query: params.query,
        totalSuccess: results.length,
        totalFailed: failedResults.length,
        results,
        failedResults,
      };
    } catch (error: any) {
      const duration = Date.now() - startTime;
      const errorDetails = error?.response?.data || error?.data || error?.message || String(error);
      this.logger.error(
        `[TavilyService] ❌ LỖI TAVILY EXTRACT (${duration}ms) cho URLs [${params.urls.join(', ')}]: ${error?.message || error}. Chi tiết: ${typeof errorDetails === 'object' ? JSON.stringify(errorDetails) : errorDetails}`,
        error?.stack,
      );
      return {
        query: params.query,
        totalSuccess: 0,
        totalFailed: params.urls.length,
        results: [],
        failedResults: params.urls.map((u) => ({
          url: u,
          error: 'Lỗi kết nối',
        })),
        message: 'Tìm kiếm Internet bị lỗi.',
      };
    }
  }

  /**
   * Bóc tách nội dung chi tiết từ 1-3 URL bằng Tavily Extract API (cắt 4000 ký tự cho chat tool)
   */
  async extract(params: TavilyExtractParams): Promise<TavilyExtractToolOutput> {
    return this.runExtract(params, 4000);
  }

  /**
   * Bóc tách toàn bộ nội dung Markdown phục vụ pipeline nạp nguồn tri thức Web
   */
  async extractFullContent(
    urls: string[],
    query = 'Extract full article content',
  ): Promise<TavilyExtractToolOutput> {
    return this.runExtract({ urls, query }, FULL_EXTRACT_MAX_CHARS);
  }
}
