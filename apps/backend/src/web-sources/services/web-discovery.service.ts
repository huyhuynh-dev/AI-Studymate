import { Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { AiService } from '../../ai/ai.service.js';
import type { WebSourceDiscoveryPlanOutput } from '../../ai/schemas/web-source-discovery.schema.js';
import { ConversationsRepoService } from '../../repo/conversations-repo/conversations-repo.service.js';
import { DocumentsRepoService } from '../../repo/documents-repo/documents-repo.service.js';
import { TavilyService } from '../../search/tavily.service.js';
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
  isBlacklistedDomain,
} from '../helpers/domain-credibility.helper.js';
import type {
  WebDiscoveryCandidate,
  WebDiscoverySseEvent,
  WebSearchLanguagePreference,
  WebSearchScope,
} from '../web-sources.types.js';
import {
  type AcademicSearchResult,
  AcademicSearchService,
} from './academic-search.service.js';

export interface DiscoverWebSourcesParams {
  userId: string;
  conversationId: string;
  query: string;
  scope?: WebSearchScope;
  language?: WebSearchLanguagePreference;
}

const PLAN_TIMEOUT_MS = 8_000;
const RERANK_TIMEOUT_MS = 8_000;
const MAX_RETURNED_CANDIDATES = 12;

const ACADEMIC_INTENT_REGEX =
  /\b(paper|papers|arxiv|journal|doi|survey|benchmark|theorem|proof|algorithm|architecture|transformer|neural|research|study|ieee|acm|springer|pubmed|clinical|nghiên cứu|bài báo|khoa học|thuật toán|học thuật|khảo sát|luận văn)\b/i;

function isLikelyPdfUrl(rawUrl: string): boolean {
  const clean = rawUrl.toLowerCase().split('?')[0].split('#')[0];
  return (
    clean.endsWith('.pdf') ||
    clean.includes('arxiv.org/pdf/') ||
    clean.includes('/pdf/')
  );
}

@Injectable()
export class WebDiscoveryService {
  private readonly logger = new Logger(WebDiscoveryService.name);

  constructor(
    private readonly conversationsRepo: ConversationsRepoService,
    private readonly documentsRepo: DocumentsRepoService,
    private readonly tavilyService: TavilyService,
    private readonly academicSearchService: AcademicSearchService,
    @Optional() private readonly aiService?: AiService,
  ) {}

  async discoverSources(
    params: DiscoverWebSourcesParams,
    emit: (event: WebDiscoverySseEvent) => void,
    abortSignal?: AbortSignal,
  ): Promise<WebDiscoveryCandidate[]> {
    const scope: WebSearchScope = params.scope ?? 'auto';
    const language: WebSearchLanguagePreference = params.language ?? 'auto';
    const trimmedQuery = params.query.trim();

    const conversation = await this.conversationsRepo.getConversationById(
      params.conversationId,
      params.userId,
    );
    if (!conversation) {
      throw new NotFoundException(
        'Không tìm thấy cuộc trò chuyện hoặc bạn không có quyền truy cập.',
      );
    }

    const existingDocs =
      await this.documentsRepo.getAllDocumentsByConversationId(
        params.conversationId,
        params.userId,
      );
    const existingDomains = Array.from(
      new Set(
        existingDocs
          .map((d) =>
            d.source_url ? extractDomainFromUrl(d.source_url) : '',
          )
          .filter(Boolean),
      ),
    );

    if (abortSignal?.aborted) {
      return [];
    }

    // Bước 1: Planning với LLM FAST
    emit({
      type: 'stage',
      stage: 'planning',
      message: 'Đang phân tích mô tả và lập chiến lược tìm kiếm…',
    });

    const plan = await this.buildSearchPlan({
      userQuery: trimmedQuery,
      searchScope: scope,
      languagePreference: language,
      existingDomains,
      abortSignal,
    });

    emit({
      type: 'plan',
      useAcademicApis: plan.useAcademicApis,
      webQueries: plan.webQueries,
      academicQuery: plan.academicQuery || undefined,
      reasoningSummary: plan.reasoningSummary,
    });

    if (abortSignal?.aborted) {
      return [];
    }

    // Bước 2: Tìm kiếm song song (Tavily + arXiv + Semantic Scholar)
    emit({
      type: 'stage',
      stage: 'searching',
      message: plan.useAcademicApis
        ? 'Đang tìm kiếm song song trên Web, arXiv và thư viện học thuật…'
        : 'Đang tìm kiếm nguồn uy tín qua Tavily Search…',
    });

    const tavilyQueries = plan.webQueries.slice(0, 3);
    const searchDepth = scope === 'academic' ? 'advanced' : 'basic';
    const tavilyLang = language === 'auto' ? undefined : language;

    const tavilyPromises = tavilyQueries.map((q) =>
      this.tavilyService.search({
        query: q,
        searchDepth,
        language: tavilyLang,
        includeDomains:
          plan.preferredDomains.length > 0 ? plan.preferredDomains : undefined,
        maxResults: 8,
        applyDomainFilter: true,
      }),
    );

    const academicQuery = (plan.academicQuery || trimmedQuery).trim();
    const arxivPromise: Promise<AcademicSearchResult> = plan.useAcademicApis
      ? this.academicSearchService.searchArxiv(academicQuery, 6)
      : Promise.resolve({ candidates: [] });
    const s2Promise: Promise<AcademicSearchResult> = plan.useAcademicApis
      ? this.academicSearchService.searchSemanticScholar(academicQuery, 6)
      : Promise.resolve({ candidates: [] });

    const [tavilySettled, arxivSettled, s2Settled] = await Promise.all([
      Promise.allSettled(tavilyPromises),
      arxivPromise.catch((err: unknown) => ({
        candidates: [] as WebDiscoveryCandidate[],
        warning: err instanceof Error ? err.message : String(err),
      })),
      s2Promise.catch((err: unknown) => ({
        candidates: [] as WebDiscoveryCandidate[],
        warning: err instanceof Error ? err.message : String(err),
      })),
    ]);

    if (abortSignal?.aborted) {
      return [];
    }

    if (arxivSettled.warning) {
      emit({
        type: 'source_warning',
        provider: 'arxiv',
        message: arxivSettled.warning,
      });
    }
    if (s2Settled.warning) {
      emit({
        type: 'source_warning',
        provider: 'semantic_scholar',
        message: s2Settled.warning,
      });
    }

    const rawCandidates: WebDiscoveryCandidate[] = [
      ...arxivSettled.candidates,
      ...s2Settled.candidates,
    ];

    for (const outcome of tavilySettled) {
      if (outcome.status !== 'fulfilled') continue;
      for (const item of outcome.value.results) {
        const canonicalUrl = canonicalizeUrl(item.url);
        if (!canonicalUrl) continue;
        const domain = extractDomainFromUrl(canonicalUrl);
        if (isBlacklistedDomain(domain)) continue;

        const credibility = evaluateDomainCredibility(domain);
        const relevanceScore =
          typeof item.score === 'number'
            ? Math.max(0, Math.min(1, item.score))
            : 0.72;
        const freshnessScore = computeFreshnessScore(item.publishedDate, false);
        const isPdf = isLikelyPdfUrl(canonicalUrl);

        rawCandidates.push({
          id: `tavily:${hashCanonicalUrl(canonicalUrl).slice(0, 12)}`,
          url: item.url,
          canonicalUrl,
          urlHash: hashCanonicalUrl(canonicalUrl),
          domain,
          title: item.title || domain,
          previewSnippet: item.previewSnippet || item.contentSnippet || '',
          favicon: item.favicon,
          publishedDate: item.publishedDate,
          sourceProvider: 'tavily',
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
          arxivId: extractArxivId(canonicalUrl) ?? undefined,
          alreadyInConversation: false,
        });
      }
    }

    // Bước 3: Khử trùng lặp ứng viên, đối chiếu phiên học và Rerank
    emit({
      type: 'stage',
      stage: 'ranking',
      message: 'Đang khử trùng lặp và chấm điểm độ phù hợp…',
    });

    const deduped = this.deduplicateCandidates(rawCandidates);
    if (deduped.length === 0) {
      emit({ type: 'result', candidates: [], totalFound: 0 });
      emit({ type: 'done' });
      return [];
    }

    const existingMatches =
      await this.documentsRepo.findByConversationAndCanonicalUrls(
        params.conversationId,
        params.userId,
        deduped.map((c) => c.canonicalUrl),
      );
    const existingCanonicalSet = new Set(
      existingMatches
        .map((m) => m.canonical_url)
        .filter((u): u is string => Boolean(u)),
    );

    const reranked = await this.applyCrossEncoderRerank(
      trimmedQuery,
      deduped,
      emit,
      abortSignal,
    );

    const finalCandidates = reranked
      .map((candidate) => {
        const already = existingCanonicalSet.has(candidate.canonicalUrl);
        return {
          ...candidate,
          alreadyInConversation: already,
          compositeScore: computeCompositeDiscoveryScore({
            relevanceScore: candidate.relevanceScore,
            credibilityScore: candidate.credibilityScore,
            freshnessScore: candidate.freshnessScore,
          }),
        };
      })
      .sort((a, b) => b.compositeScore - a.compositeScore)
      .slice(0, MAX_RETURNED_CANDIDATES);

    emit({
      type: 'result',
      candidates: finalCandidates,
      totalFound: finalCandidates.length,
    });
    emit({ type: 'done' });

    return finalCandidates;
  }

  private async buildSearchPlan(params: {
    userQuery: string;
    searchScope: WebSearchScope;
    languagePreference: WebSearchLanguagePreference;
    existingDomains: string[];
    abortSignal?: AbortSignal;
  }): Promise<WebSourceDiscoveryPlanOutput> {
    const fallbackPlan = (): WebSourceDiscoveryPlanOutput => {
      const heuristicAcademic =
        params.searchScope === 'academic' ||
        (params.searchScope === 'auto' &&
          ACADEMIC_INTENT_REGEX.test(params.userQuery));
      return {
        useAcademicApis: heuristicAcademic,
        academicQuery: heuristicAcademic ? params.userQuery : '',
        webQueries: [params.userQuery],
        preferredDomains: [],
        reasoningSummary: heuristicAcademic
          ? 'Tìm kiếm kết hợp tài liệu Web và bài báo khoa học trên arXiv / Semantic Scholar.'
          : 'Tìm kiếm các tài liệu và trang tham khảo đáng tin cậy trên Internet.',
      };
    };

    if (!this.aiService) {
      return fallbackPlan();
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), PLAN_TIMEOUT_MS);
    const onParentAbort = () => controller.abort();
    params.abortSignal?.addEventListener('abort', onParentAbort, { once: true });

    try {
      const { object } = await this.aiService.generateObjectForFeature(
        'WEB_SOURCE_DISCOVERY_PLAN',
        {
          userQuery: params.userQuery,
          searchScope: params.searchScope,
          languagePreference: params.languagePreference,
          existingDomains: params.existingDomains,
        },
        { abortSignal: controller.signal },
      );

      const useAcademicApis =
        params.searchScope === 'academic'
          ? true
          : params.searchScope === 'web'
            ? false
            : object.useAcademicApis;

      const webQueries =
        Array.isArray(object.webQueries) && object.webQueries.length > 0
          ? object.webQueries.filter((q) => q.trim().length > 0).slice(0, 3)
          : [params.userQuery];

      return {
        useAcademicApis,
        academicQuery: useAcademicApis
          ? (object.academicQuery || params.userQuery).trim()
          : '',
        webQueries,
        preferredDomains: (object.preferredDomains ?? [])
          .map((d) => d.trim().toLowerCase())
          .filter(Boolean)
          .slice(0, 5),
        reasoningSummary:
          object.reasoningSummary?.trim() || fallbackPlan().reasoningSummary,
      };
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `[WebDiscoveryService] Query Planner fallback do lỗi LLM FAST: ${reason}`,
      );
      return fallbackPlan();
    } finally {
      clearTimeout(timer);
      params.abortSignal?.removeEventListener('abort', onParentAbort);
    }
  }

  private deduplicateCandidates(
    candidates: WebDiscoveryCandidate[],
  ): WebDiscoveryCandidate[] {
    const byCanonical = new Map<string, WebDiscoveryCandidate>();
    const arxivPreferredKey = new Map<string, string>();

    for (const candidate of candidates) {
      const existingByCanonical = byCanonical.get(candidate.canonicalUrl);
      if (existingByCanonical) {
        byCanonical.set(
          candidate.canonicalUrl,
          this.pickRicherCandidate(existingByCanonical, candidate),
        );
        continue;
      }

      if (candidate.arxivId) {
        const baseArxivId = candidate.arxivId.replace(/v\d+$/i, '');
        const priorKey = arxivPreferredKey.get(baseArxivId);
        if (priorKey) {
          const priorCandidate = byCanonical.get(priorKey)!;
          const winner = this.pickRicherCandidate(priorCandidate, candidate);
          if (winner.canonicalUrl !== priorKey) {
            byCanonical.delete(priorKey);
            byCanonical.set(winner.canonicalUrl, winner);
            arxivPreferredKey.set(baseArxivId, winner.canonicalUrl);
          } else {
            byCanonical.set(priorKey, winner);
          }
          continue;
        }
        arxivPreferredKey.set(baseArxivId, candidate.canonicalUrl);
      }

      byCanonical.set(candidate.canonicalUrl, candidate);
    }

    return Array.from(byCanonical.values());
  }

  private pickRicherCandidate(
    a: WebDiscoveryCandidate,
    b: WebDiscoveryCandidate,
  ): WebDiscoveryCandidate {
    const mergedCitations =
      Math.max(a.citationCount ?? 0, b.citationCount ?? 0) || undefined;
    const mergedAuthors =
      (a.authors?.length ?? 0) >= (b.authors?.length ?? 0)
        ? a.authors
        : b.authors;

    // Ưu tiên bản PDF (đọc trọn bài báo) hoặc kết quả có abstract/preview dài hơn
    const aScore =
      (a.contentFormat === 'pdf' ? 2 : 0) +
      (a.sourceProvider !== 'tavily' ? 1 : 0) +
      (a.previewSnippet.length > b.previewSnippet.length ? 0.5 : 0);
    const bScore =
      (b.contentFormat === 'pdf' ? 2 : 0) +
      (b.sourceProvider !== 'tavily' ? 1 : 0) +
      (b.previewSnippet.length > a.previewSnippet.length ? 0.5 : 0);

    const primary = bScore > aScore ? b : a;
    return {
      ...primary,
      citationCount: mergedCitations,
      authors: mergedAuthors,
      doi: primary.doi ?? a.doi ?? b.doi,
      arxivId: primary.arxivId ?? a.arxivId ?? b.arxivId,
      favicon: primary.favicon ?? a.favicon ?? b.favicon,
      previewSnippet:
        primary.previewSnippet.length >= 60
          ? primary.previewSnippet
          : a.previewSnippet.length >= b.previewSnippet.length
            ? a.previewSnippet
            : b.previewSnippet,
    };
  }

  private async applyCrossEncoderRerank(
    query: string,
    candidates: WebDiscoveryCandidate[],
    emit: (event: WebDiscoverySseEvent) => void,
    abortSignal?: AbortSignal,
  ): Promise<WebDiscoveryCandidate[]> {
    if (!this.aiService || candidates.length <= 1) {
      return candidates;
    }

    const pool = candidates.slice(0, 25);
    const docsForRerank = pool.map(
      (c) =>
        `Title: ${c.title}\nDomain: ${c.domain} (${c.credibilityLabel})\nSnippet: ${c.previewSnippet}`,
    );

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), RERANK_TIMEOUT_MS);
    const onParentAbort = () => controller.abort();
    abortSignal?.addEventListener('abort', onParentAbort, { once: true });

    try {
      const { ranking } = await this.aiService.rerankDocuments({
        query,
        documents: docsForRerank,
        topN: Math.min(15, pool.length),
        abortSignal: controller.signal,
      });

      const scoreByIdx = new Map<number, number>();
      for (const r of ranking) {
        if (
          Number.isInteger(r.originalIndex) &&
          r.originalIndex >= 0 &&
          r.originalIndex < pool.length
        ) {
          scoreByIdx.set(
            r.originalIndex,
            Math.max(0, Math.min(1, Number.isFinite(r.score) ? r.score : 0)),
          );
        }
      }

      return pool.map((candidate, idx) => ({
        ...candidate,
        relevanceScore: scoreByIdx.get(idx) ?? candidate.relevanceScore * 0.7,
      }));
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `[WebDiscoveryService] Cross-Encoder Rerank fallback do lỗi: ${reason}`,
      );
      emit({
        type: 'source_warning',
        provider: 'reranker',
        message: 'Máy chủ Rerank tạm bận, đang dùng điểm xếp hạng tìm kiếm gốc.',
      });
      return pool;
    } finally {
      clearTimeout(timer);
      abortSignal?.removeEventListener('abort', onParentAbort);
    }
  }
}
