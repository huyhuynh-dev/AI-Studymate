import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnApplicationShutdown,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Queue } from 'bullmq';
import { ConversationsRepoService } from '../../repo/conversations-repo/conversations-repo.service.js';
import { DocumentsRepoService } from '../../repo/documents-repo/documents-repo.service.js';
import {
  canonicalizeUrl,
  extractDomainFromUrl,
  hashCanonicalUrl,
} from '../helpers/canonical-url.helper.js';
import type { CredibilityTier } from '../helpers/domain-credibility.helper.js';
import {
  WEB_SOURCE_INGESTION_QUEUE,
  type WebIngestBatchItem,
  type WebIngestBatchSnapshot,
  type WebIngestJobPayload,
  type WebSourceProvider,
} from '../web-sources.types.js';
import { WebIngestionEventsService } from './web-ingestion-events.service.js';

export interface IngestUrlRequestItem {
  url: string;
  title?: string;
  favicon?: string;
  publishedDate?: string;
  credibilityTier?: CredibilityTier;
  credibilityScore?: number;
  sourceProvider?: WebSourceProvider;
  arxivId?: string;
  doi?: string;
}

@Injectable()
export class WebIngestionQueueService
  implements OnModuleInit, OnApplicationShutdown
{
  private readonly logger = new Logger(WebIngestionQueueService.name);
  private queue?: Queue<WebIngestJobPayload>;
  readonly maxBatchUrls: number;
  readonly maxPerConversation: number;

  constructor(
    private readonly configService: ConfigService,
    private readonly conversationsRepo: ConversationsRepoService,
    private readonly documentsRepo: DocumentsRepoService,
    private readonly eventsService: WebIngestionEventsService,
  ) {
    const rawBatchLimit = Number(
      this.configService.get<string>('WEB_SOURCE_MAX_BATCH_URLS') ?? '20',
    );
    this.maxBatchUrls = Number.isFinite(rawBatchLimit) && rawBatchLimit > 0
      ? Math.min(rawBatchLimit, 25)
      : 20;

    const rawConvLimit = Number(
      this.configService.get<string>('WEB_SOURCE_MAX_PER_CONVERSATION') ?? '30',
    );
    this.maxPerConversation = Number.isFinite(rawConvLimit) && rawConvLimit > 0
      ? rawConvLimit
      : 30;
  }

  onModuleInit() {
    const redisUrl =
      this.configService.get<string>('REDIS_URL') || 'redis://localhost:6379';
    const redisPassword =
      this.configService.get<string>('REDIS_PASSWORD') || undefined;

    this.queue = new Queue<WebIngestJobPayload>(WEB_SOURCE_INGESTION_QUEUE, {
      connection: {
        url: redisUrl,
        password: redisPassword,
        maxRetriesPerRequest: null,
      },
    });

    this.queue.on('error', (err) => {
      this.logger.warn(
        `BullMQ Queue [${WEB_SOURCE_INGESTION_QUEUE}] error: ${err.message}`,
      );
    });
  }

  async onApplicationShutdown() {
    if (this.queue) {
      await this.queue.close().catch(() => undefined);
    }
  }

  async enqueueBatch(params: {
    userId: string;
    conversationId: string;
    items: IngestUrlRequestItem[];
  }): Promise<{
    batchId: string;
    totalAccepted: number;
    duplicatesSkipped: number;
    snapshot: WebIngestBatchSnapshot;
  }> {
    const conversation = await this.conversationsRepo.getConversationById(
      params.conversationId,
      params.userId,
    );
    if (!conversation) {
      throw new NotFoundException(
        'Không tìm thấy cuộc trò chuyện hoặc bạn không có quyền truy cập.',
      );
    }

    if (!Array.isArray(params.items) || params.items.length === 0) {
      throw new BadRequestException('Vui lòng chọn ít nhất 1 liên kết để nạp.');
    }

    if (params.items.length > this.maxBatchUrls) {
      throw new BadRequestException(
        `Mỗi lượt chỉ có thể nạp tối đa ${this.maxBatchUrls} liên kết.`,
      );
    }

    const nowIso = new Date().toISOString();
    const batchId = randomUUID();
    const batchItems: WebIngestBatchItem[] = [];
    const jobsToEnqueue: WebIngestJobPayload[] = [];

    const validEntries: Array<{
      req: IngestUrlRequestItem;
      canonicalUrl: string;
      urlHash: string;
      domain: string;
    }> = [];
    const seenInBatch = new Set<string>();

    for (const req of params.items) {
      const canonical = canonicalizeUrl(req.url);
      if (!canonical) {
        batchItems.push({
          itemId: randomUUID(),
          sourceUrl: req.url,
          canonicalUrl: req.url,
          urlHash: hashCanonicalUrl(req.url),
          domain: extractDomainFromUrl(req.url),
          title: req.title?.trim() || req.url,
          status: 'failed',
          errorCode: 'INVALID_URL',
          errorMessage: 'Liên kết không hợp lệ (chỉ hỗ trợ HTTP/HTTPS công khai).',
          updatedAt: nowIso,
        });
        continue;
      }

      if (seenInBatch.has(canonical)) {
        batchItems.push({
          itemId: randomUUID(),
          sourceUrl: req.url,
          canonicalUrl: canonical,
          urlHash: hashCanonicalUrl(canonical),
          domain: extractDomainFromUrl(canonical),
          title: req.title?.trim() || extractDomainFromUrl(canonical),
          status: 'duplicate',
          errorMessage: 'Liên kết bị lặp lại trong cùng danh sách nạp.',
          updatedAt: nowIso,
        });
        continue;
      }

      seenInBatch.add(canonical);
      validEntries.push({
        req,
        canonicalUrl: canonical,
        urlHash: hashCanonicalUrl(canonical),
        domain: extractDomainFromUrl(canonical),
      });
    }

    const existingMatches =
      await this.documentsRepo.findByConversationAndCanonicalUrls(
        params.conversationId,
        params.userId,
        validEntries.map((v) => v.canonicalUrl),
      );
    const existingByCanonical = new Map(
      existingMatches
        .filter((m) => m.canonical_url)
        .map((m) => [m.canonical_url!, m]),
    );

    const pendingNewEntries = validEntries.filter(
      (v) => !existingByCanonical.has(v.canonicalUrl),
    );

    if (pendingNewEntries.length > 0) {
      const currentWebCount =
        await this.documentsRepo.countWebSourcesByConversation(
          params.conversationId,
          params.userId,
        );
      if (currentWebCount + pendingNewEntries.length > this.maxPerConversation) {
        const remaining = Math.max(0, this.maxPerConversation - currentWebCount);
        throw new BadRequestException(
          `Mỗi cuộc trò chuyện chỉ lưu tối đa ${this.maxPerConversation} nguồn Web (hiện đã có ${currentWebCount}, còn thêm được ${remaining} nguồn).`,
        );
      }
    }

    let duplicatesSkipped = batchItems.filter(
      (item) => item.status === 'duplicate',
    ).length;

    for (const entry of validEntries) {
      const existing = existingByCanonical.get(entry.canonicalUrl);
      if (existing) {
        duplicatesSkipped += 1;
        batchItems.push({
          itemId: randomUUID(),
          sourceUrl: entry.req.url,
          canonicalUrl: entry.canonicalUrl,
          urlHash: entry.urlHash,
          domain: entry.domain,
          title: entry.req.title?.trim() || existing.file_name,
          status: 'duplicate',
          documentId: existing.id,
          fileName: existing.file_name,
          errorMessage: 'Liên kết đã tồn tại trong phiên học — đã tự động bỏ qua.',
          updatedAt: nowIso,
        });
        continue;
      }

      const itemId = randomUUID();
      batchItems.push({
        itemId,
        sourceUrl: entry.req.url,
        canonicalUrl: entry.canonicalUrl,
        urlHash: entry.urlHash,
        domain: entry.domain,
        title: entry.req.title?.trim() || entry.domain,
        status: 'queued',
        updatedAt: nowIso,
      });

      jobsToEnqueue.push({
        batchId,
        itemId,
        conversationId: params.conversationId,
        userId: params.userId,
        sourceUrl: entry.req.url,
        canonicalUrl: entry.canonicalUrl,
        urlHash: entry.urlHash,
        domain: entry.domain,
        suggestedTitle: entry.req.title?.trim(),
        favicon: entry.req.favicon,
        publishedDate: entry.req.publishedDate,
        credibilityTier: entry.req.credibilityTier,
        credibilityScore: entry.req.credibilityScore,
        sourceProvider: entry.req.sourceProvider ?? 'direct',
        arxivId: entry.req.arxivId,
        doi: entry.req.doi,
      });
    }

    const allTerminalImmediately = jobsToEnqueue.length === 0;
    const snapshot: WebIngestBatchSnapshot = {
      batchId,
      conversationId: params.conversationId,
      userId: params.userId,
      createdAt: nowIso,
      updatedAt: nowIso,
      ...(allTerminalImmediately ? { completedAt: nowIso } : {}),
      items: batchItems,
    };

    await this.eventsService.createBatch(snapshot);

    if (this.queue && jobsToEnqueue.length > 0) {
      await Promise.all(
        jobsToEnqueue.map((payload) =>
          this.queue!.add('ingest-web-source', payload, {
            jobId: `web-${payload.batchId}-${payload.itemId}`,
            attempts: 1,
            removeOnComplete: { count: 100 },
            removeOnFail: { count: 100 },
          }),
        ),
      );
    }

    return {
      batchId,
      totalAccepted: jobsToEnqueue.length,
      duplicatesSkipped,
      snapshot,
    };
  }

  async getBatchForUser(
    userId: string,
    batchId: string,
  ): Promise<WebIngestBatchSnapshot> {
    const batch = await this.eventsService.getBatch(batchId);
    if (!batch) {
      throw new NotFoundException('Không tìm thấy phiên nạp nguồn Web.');
    }
    if (batch.userId !== userId) {
      throw new ForbiddenException('Bạn không có quyền truy cập phiên nạp này.');
    }
    return batch;
  }

  async retryBatchItem(
    userId: string,
    batchId: string,
    itemId: string,
  ): Promise<WebIngestBatchSnapshot> {
    const batch = await this.getBatchForUser(userId, batchId);
    const target = batch.items.find((i) => i.itemId === itemId);
    if (!target) {
      throw new NotFoundException('Không tìm thấy liên kết cần thử lại.');
    }
    if (target.status !== 'failed') {
      throw new BadRequestException(
        'Chỉ có thể thử lại các liên kết đang ở trạng thái lỗi.',
      );
    }

    const canonical = canonicalizeUrl(target.sourceUrl);
    if (!canonical) {
      throw new BadRequestException('Liên kết không hợp lệ.');
    }

    const currentWebCount =
      await this.documentsRepo.countWebSourcesByConversation(
        batch.conversationId,
        userId,
      );
    if (currentWebCount + 1 > this.maxPerConversation) {
      throw new BadRequestException(
        `Đã đạt giới hạn tối đa ${this.maxPerConversation} nguồn Web cho cuộc trò chuyện này.`,
      );
    }

    const updated = await this.eventsService.updateBatchItem(batchId, itemId, {
      status: 'queued',
      errorCode: undefined,
      errorMessage: undefined,
    });

    if (this.queue) {
      const payload: WebIngestJobPayload = {
        batchId,
        itemId,
        conversationId: batch.conversationId,
        userId,
        sourceUrl: target.sourceUrl,
        canonicalUrl: target.canonicalUrl,
        urlHash: target.urlHash,
        domain: target.domain,
        suggestedTitle: target.title,
        sourceProvider: 'direct',
      };
      await this.queue.add('ingest-web-source', payload, {
        jobId: `web-retry-${batchId}-${itemId}-${Date.now()}`,
        attempts: 1,
        removeOnComplete: { count: 100 },
        removeOnFail: { count: 100 },
      });
    }

    return updated ?? batch;
  }

  async removeBatchItem(
    userId: string,
    batchId: string,
    itemId: string,
  ): Promise<WebIngestBatchSnapshot> {
    await this.getBatchForUser(userId, batchId);
    const updated = await this.eventsService.removeBatchItem(batchId, itemId);
    if (!updated) {
      throw new NotFoundException('Không tìm thấy phiên nạp nguồn Web.');
    }
    return updated;
  }
}
