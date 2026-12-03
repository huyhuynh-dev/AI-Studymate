import { randomUUID } from 'node:crypto';
import {
  Injectable,
  Logger,
  OnApplicationShutdown,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Job, Worker } from 'bullmq';
import { Prisma } from '../../generated/prisma/client.js';
import { DocumentsQueueService } from '../../documents/services/documents-queue.service.js';
import { DocumentChunksRepoService } from '../../repo/document-chunks-repo/document-chunks-repo.service.js';
import {
  DocumentsRepoService,
  type DocumentResponse,
} from '../../repo/documents-repo/documents-repo.service.js';
import {
  type WebSourceCacheRecord,
  WebSourceCachesRepoService,
} from '../../repo/web-source-caches-repo/web-source-caches-repo.service.js';
import { StorageService } from '../../storage/storage.service.js';
import { formatWebSourceFileName } from '../helpers/canonical-url.helper.js';
import { evaluateDomainCredibility } from '../helpers/domain-credibility.helper.js';
import {
  WEB_SOURCE_INGESTION_QUEUE,
  type WebIngestJobPayload,
} from '../web-sources.types.js';
import {
  WebContentExtractorService,
  WebExtractionError,
} from './web-content-extractor.service.js';
import { WebIngestionEventsService } from './web-ingestion-events.service.js';

const DEFAULT_CACHE_TTL_DAYS = 7;
const DEFAULT_INDEX_POLL_INTERVAL_MS = 1000;
const DEFAULT_INDEX_MAX_WAIT_MS = 420_000;
const DEFAULT_WORKER_LOCK_DURATION_MS = 540_000;
const DEFAULT_WORKER_STALLED_INTERVAL_MS = 180_000;
const LOCK_HEARTBEAT_INTERVAL_MS = 60_000;

@Injectable()
export class WebIngestionProcessor
  implements OnModuleInit, OnApplicationShutdown
{
  private readonly logger = new Logger(WebIngestionProcessor.name);
  private worker?: Worker<WebIngestJobPayload>;
  private readonly cacheTtlDays: number;
  private readonly indexMaxWaitMs: number;

  constructor(
    private readonly configService: ConfigService,
    private readonly storageService: StorageService,
    private readonly documentsRepo: DocumentsRepoService,
    private readonly documentChunksRepo: DocumentChunksRepoService,
    private readonly webSourceCachesRepo: WebSourceCachesRepoService,
    private readonly documentsQueueService: DocumentsQueueService,
    private readonly webContentExtractor: WebContentExtractorService,
    private readonly eventsService: WebIngestionEventsService,
  ) {
    const rawTtl = Number(
      this.configService.get<string>('WEB_SOURCE_CACHE_TTL_DAYS') ??
        String(DEFAULT_CACHE_TTL_DAYS),
    );
    this.cacheTtlDays =
      Number.isFinite(rawTtl) && rawTtl > 0 ? rawTtl : DEFAULT_CACHE_TTL_DAYS;

    const rawIndexMaxWait = Number(
      this.configService.get<string>('WEB_SOURCE_INDEX_MAX_WAIT_MS') ??
        String(DEFAULT_INDEX_MAX_WAIT_MS),
    );
    this.indexMaxWaitMs =
      Number.isFinite(rawIndexMaxWait) && rawIndexMaxWait > 0
        ? rawIndexMaxWait
        : DEFAULT_INDEX_MAX_WAIT_MS;
  }

  onModuleInit() {
    const redisUrl =
      this.configService.get<string>('REDIS_URL') || 'redis://localhost:6379';
    const redisPassword =
      this.configService.get<string>('REDIS_PASSWORD') || undefined;

    this.worker = new Worker<WebIngestJobPayload>(
      WEB_SOURCE_INGESTION_QUEUE,
      async (job: Job<WebIngestJobPayload>) => {
        await this.processIngestJob(job.data, {
          onHeartbeat: () => {
            if (job.token && typeof job.extendLock === 'function') {
              return job
                .extendLock(job.token, DEFAULT_WORKER_LOCK_DURATION_MS)
                .then(() => undefined)
                .catch((err: unknown) => {
                  const msg = err instanceof Error ? err.message : String(err);
                  this.logger.debug(
                    `[WebIngestionProcessor] Không thể gia hạn lock cho job [${job.id}]: ${msg}`,
                  );
                });
            }
            return Promise.resolve();
          },
        });
      },
      {
        connection: {
          url: redisUrl,
          password: redisPassword,
          maxRetriesPerRequest: null,
        },
        concurrency: 3,
        lockDuration: DEFAULT_WORKER_LOCK_DURATION_MS,
        stalledInterval: DEFAULT_WORKER_STALLED_INTERVAL_MS,
      },
    );

    this.worker.on('error', (err) => {
      this.logger.warn(
        `BullMQ Worker [${WEB_SOURCE_INGESTION_QUEUE}] error: ${err.message}`,
      );
    });
  }

  async onApplicationShutdown() {
    if (this.worker) {
      await this.worker.close().catch(() => undefined);
    }
  }

  private sanitizeObjectKeyPart(fileName: string): string {
    return fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
  }

  private isPrismaUniqueViolation(error: unknown): boolean {
    return (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    );
  }

  private buildWebSourceMeta(
    payload: WebIngestJobPayload,
    extra: {
      domain: string;
      title: string;
      favicon?: string;
      publishedDate?: string;
      extractorUsed: string;
      cachedFromGlobal: boolean;
      meaningfulImageCount?: number;
      totalTables?: number;
      totalPictures?: number;
    },
  ): Record<string, unknown> {
    const fallbackCred = evaluateDomainCredibility(extra.domain, {
      isAcademicApi:
        payload.sourceProvider === 'arxiv' ||
        payload.sourceProvider === 'semantic_scholar' ||
        payload.sourceProvider === 'openalex',
    });

    return {
      domain: extra.domain,
      title: extra.title,
      favicon: extra.favicon ?? payload.favicon ?? null,
      publishedDate: extra.publishedDate ?? payload.publishedDate ?? null,
      credibilityTier: payload.credibilityTier ?? fallbackCred.tier,
      credibilityScore: payload.credibilityScore ?? fallbackCred.score,
      extractorUsed: extra.extractorUsed,
      sourceProvider: payload.sourceProvider ?? 'direct',
      arxivId: payload.arxivId ?? null,
      doi: payload.doi ?? null,
      cachedFromGlobal: extra.cachedFromGlobal,
      meaningfulImageCount: extra.meaningfulImageCount ?? null,
      totalTables: extra.totalTables ?? null,
      totalPictures: extra.totalPictures ?? null,
    };
  }

  async processIngestJob(
    payload: WebIngestJobPayload,
    options?: {
      pollIntervalMs?: number;
      maxWaitMs?: number;
      onHeartbeat?: () => Promise<void>;
    },
  ): Promise<void> {
    const { batchId, itemId, conversationId, userId, canonicalUrl, urlHash } =
      payload;

    await this.eventsService.updateBatchItem(batchId, itemId, {
      status: 'fetching',
    });

    try {
      // 1. Khử trùng lặp theo (conversation_id, canonical_url)
      const existing = await this.documentsRepo.findByConversationAndCanonicalUrl(
        conversationId,
        userId,
        canonicalUrl,
      );
      if (existing) {
        await this.eventsService.updateBatchItem(batchId, itemId, {
          status: 'duplicate',
          documentId: existing.id,
          fileName: existing.file_name,
          title: existing.file_name,
          errorMessage: 'Liên kết đã có trong phiên học — đã tự động bỏ qua.',
        });
        return;
      }

      // 2. Thử Global Cache (TTL 7 ngày) với R2 object cô lập riêng cho Document
      const validCache =
        await this.webSourceCachesRepo.findValidByUrlHash(urlHash);
      if (validCache) {
        const handledFromCache = await this.tryProcessFromGlobalCache(
          payload,
          validCache,
          options,
        );
        if (handledFromCache) {
          return;
        }
      }

      // 3. Cache Miss: Fetch SSRF Guard + Layered Extractor TRƯỚC khi tạo Document
      const extracted = await this.webContentExtractor.extractFromUrl(
        payload.sourceUrl,
        { suggestedTitle: payload.suggestedTitle },
      );

      await this.eventsService.updateBatchItem(batchId, itemId, {
        status: 'extracting',
        title: extracted.title,
        extractorUsed: extracted.extractorUsed,
      });

      const fileName = formatWebSourceFileName(
        extracted.title,
        extracted.domain,
        extracted.contentFormat,
      );
      const documentId = randomUUID();
      const docStorageKey = `users/${userId}/conversations/${conversationId}/${documentId}-${this.sanitizeObjectKeyPart(fileName)}`;

      // Upload bản R2 cô lập cho Document
      await this.storageService.uploadObjectBuffer(
        docStorageKey,
        extracted.buffer,
        extracted.mimeType,
      );

      const sourceMeta = this.buildWebSourceMeta(payload, {
        domain: extracted.domain,
        title: extracted.title,
        favicon: extracted.favicon,
        publishedDate: extracted.publishedDate,
        extractorUsed: extracted.extractorUsed,
        cachedFromGlobal: false,
        meaningfulImageCount: extracted.meaningfulImageCount,
        totalTables: extracted.docMetadata?.total_tables,
        totalPictures: extracted.docMetadata?.total_pictures,
      });

      const createdDoc = await this.createWebDocumentSafe(
        {
          id: documentId,
          conversation_id: conversationId,
          user_id: userId,
          file_name: fileName,
          mime_type: extracted.mimeType,
          file_size: BigInt(extracted.fileSize),
          file_hash: extracted.fileHash,
          storage_key: docStorageKey,
          ocr_status: 'pending',
          embed_status: 'pending',
          content_version: 1,
          indexed_version: 0,
          source_type: 'web_url',
          source_url: payload.sourceUrl,
          canonical_url: canonicalUrl,
          source_meta: sourceMeta as Prisma.InputJsonValue,
          doc_metadata: {
            source_type: 'web_url',
            source_url: payload.sourceUrl,
            web_source_meta: sourceMeta,
          } as Prisma.InputJsonValue,
          uploaded_at: new Date(),
        },
        docStorageKey,
      );

      if (!createdDoc) {
        const dup = await this.documentsRepo.findByConversationAndCanonicalUrl(
          conversationId,
          userId,
          canonicalUrl,
        );
        await this.eventsService.updateBatchItem(batchId, itemId, {
          status: 'duplicate',
          documentId: dup?.id,
          fileName: dup?.file_name ?? fileName,
          title: extracted.title,
          errorMessage: 'Liên kết đã có trong phiên học — đã tự động bỏ qua.',
        });
        return;
      }

      await this.eventsService.updateBatchItem(batchId, itemId, {
        status: 'embedding',
        documentId: createdDoc.id,
        fileName: createdDoc.file_name,
        mimeType: createdDoc.mime_type,
      });

      await this.documentsQueueService.addProcessingJob({
        documentId: createdDoc.id,
        mimeType: createdDoc.mime_type,
        storageKey: createdDoc.storage_key,
        fileName: createdDoc.file_name,
      });

      const indexResult = await this.finalizeIndexedWebDocument({
        batchId,
        itemId,
        userId,
        documentId: createdDoc.id,
        docStorageKey,
        failureMessage:
          'Không thể bóc tách hoặc tạo vector nhúng cho tài liệu web này.',
        options,
      });
      if (!indexResult) {
        return;
      }
      const { doc: finishedDoc, backgroundIndexing } = indexResult;

      if (!backgroundIndexing && extracted.isCacheablePublic) {
        const cacheExt =
          extracted.contentFormat === 'pdf'
            ? 'pdf'
            : extracted.contentFormat === 'docx'
              ? 'docx'
              : 'md';
        const cacheStorageKey = `web-cache/${urlHash}.${cacheExt}`;
        const expiresAt = new Date(
          Date.now() + this.cacheTtlDays * 24 * 60 * 60 * 1000,
        );

        try {
          await this.storageService.uploadObjectBuffer(
            cacheStorageKey,
            extracted.buffer,
            extracted.mimeType,
          );
          await this.webSourceCachesRepo.upsertCache({
            urlHash,
            canonicalUrl: extracted.canonicalUrl,
            sourceUrl: payload.sourceUrl,
            domain: extracted.domain,
            title: extracted.title,
            mimeType: extracted.mimeType,
            contentFormat: extracted.contentFormat,
            storageKey: cacheStorageKey,
            fileHash: extracted.fileHash,
            fileSize: extracted.fileSize,
            pageCount: finishedDoc.page_count,
            docMetadata: finishedDoc.doc_metadata as Prisma.InputJsonValue,
            sourceMeta: sourceMeta as Prisma.InputJsonValue,
            referenceDocumentId: createdDoc.id,
            expiresAt,
          });
        } catch (cacheErr: unknown) {
          const reason =
            cacheErr instanceof Error ? cacheErr.message : String(cacheErr);
          this.logger.warn(
            `[WebIngestionProcessor] Không thể lưu Global Cache cho [${urlHash}]: ${reason}`,
          );
        }
      }

      await this.eventsService.updateBatchItem(batchId, itemId, {
        status: 'ready',
        documentId: createdDoc.id,
        fileName: createdDoc.file_name,
        mimeType: createdDoc.mime_type,
        cachedFromGlobal: false,
        extractorUsed: extracted.extractorUsed,
        ...(backgroundIndexing ? { backgroundIndexing: true } : {}),
      });
    } catch (error: unknown) {
      const errorCode =
        error instanceof WebExtractionError ? error.code : 'EXTRACTION_FAILED';
      const errorMessage =
        error instanceof Error
          ? error.message
          : 'Không thể trích xuất nội dung từ đường dẫn này.';

      this.logger.warn(
        `[WebIngestionProcessor] Lỗi xử lý URL [${payload.sourceUrl}]: ${errorCode} - ${errorMessage}`,
      );

      await this.eventsService.updateBatchItem(batchId, itemId, {
        status: 'failed',
        errorCode,
        errorMessage,
      });
    }
  }

  private async tryProcessFromGlobalCache(
    payload: WebIngestJobPayload,
    cache: WebSourceCacheRecord,
    options?: {
      pollIntervalMs?: number;
      maxWaitMs?: number;
      onHeartbeat?: () => Promise<void>;
    },
  ): Promise<boolean> {
    let cachedBuffer: Buffer;
    try {
      const meta = await this.storageService.headObject(cache.storage_key);
      if (!meta.exists) {
        return false;
      }
      cachedBuffer = await this.storageService.getObjectBuffer(
        cache.storage_key,
      );
    } catch {
      return false;
    }

    const format =
      cache.content_format === 'pdf'
        ? 'pdf'
        : cache.content_format === 'docx'
          ? 'docx'
          : 'markdown';
    const fileName = formatWebSourceFileName(
      payload.suggestedTitle || cache.title,
      cache.domain,
      format,
    );
    const documentId = randomUUID();
    const docStorageKey = `users/${payload.userId}/conversations/${payload.conversationId}/${documentId}-${this.sanitizeObjectKeyPart(fileName)}`;

    // Luôn tạo bản R2 độc lập cho Document (tuyệt đối không dùng chung key với WebSourceCache)
    await this.storageService.uploadObjectBuffer(
      docStorageKey,
      cachedBuffer,
      cache.mime_type,
    );

    const sourceMeta = this.buildWebSourceMeta(payload, {
      domain: cache.domain,
      title: cache.title,
      extractorUsed: 'global_cache',
      cachedFromGlobal: true,
    });

    await this.eventsService.updateBatchItem(payload.batchId, payload.itemId, {
      status: 'embedding',
      title: cache.title,
      cachedFromGlobal: true,
      extractorUsed: 'global_cache',
    });

    const createdDoc = await this.createWebDocumentSafe(
      {
        id: documentId,
        conversation_id: payload.conversationId,
        user_id: payload.userId,
        file_name: fileName,
        mime_type: cache.mime_type,
        file_size: BigInt(cachedBuffer.length),
        file_hash: cache.file_hash,
        storage_key: docStorageKey,
        ocr_status: 'pending',
        embed_status: 'pending',
        content_version: 1,
        indexed_version: 0,
        source_type: 'web_url',
        source_url: payload.sourceUrl,
        canonical_url: payload.canonicalUrl,
        source_meta: sourceMeta as Prisma.InputJsonValue,
        doc_metadata: ((cache.doc_metadata as Record<string, unknown>) ?? {
          source_type: 'web_url',
          source_url: payload.sourceUrl,
          web_source_meta: sourceMeta,
        }) as Prisma.InputJsonValue,
        page_count: cache.page_count,
        uploaded_at: new Date(),
      },
      docStorageKey,
    );

    if (!createdDoc) {
      const dup = await this.documentsRepo.findByConversationAndCanonicalUrl(
        payload.conversationId,
        payload.userId,
        payload.canonicalUrl,
      );
      await this.eventsService.updateBatchItem(payload.batchId, payload.itemId, {
        status: 'duplicate',
        documentId: dup?.id,
        fileName: dup?.file_name ?? fileName,
        title: cache.title,
        errorMessage: 'Liên kết đã có trong phiên học — đã tự động bỏ qua.',
      });
      return true;
    }

    await this.webSourceCachesRepo
      .incrementHitCount(payload.urlHash)
      .catch(() => undefined);

    // Thử Fast-Clone vector chunks nếu reference_document_id còn tồn tại và khớp hash
    if (cache.reference_document_id) {
      const refDoc = await this.documentsRepo.findRawDocumentById(
        cache.reference_document_id,
      );
      if (
        refDoc &&
        refDoc.ocr_status === 'done' &&
        refDoc.embed_status === 'done' &&
        refDoc.file_hash === cache.file_hash
      ) {
        const cloned = await this.documentChunksRepo.cloneChunksFromDocument(
          refDoc.id,
          createdDoc.id,
        );
        if (cloned > 0) {
          await this.documentsRepo.updateDocumentById(createdDoc.id, {
            raw_text: refDoc.raw_text,
            page_count: refDoc.page_count,
            ocr_status: 'done',
            embed_status: 'done',
            indexed_version: 1,
            processing_error: null,
            sync_error: null,
          });

          await this.eventsService.updateBatchItem(
            payload.batchId,
            payload.itemId,
            {
              status: 'ready',
              documentId: createdDoc.id,
              fileName: createdDoc.file_name,
              mimeType: createdDoc.mime_type,
              cachedFromGlobal: true,
              extractorUsed: 'global_cache',
            },
          );
          return true;
        }
      }
    }

    // Fallback từ R2 bản cache: tự băm/nhúng lại qua DocumentIngestionProcessor
    await this.documentsQueueService.addProcessingJob({
      documentId: createdDoc.id,
      mimeType: createdDoc.mime_type,
      storageKey: createdDoc.storage_key,
      fileName: createdDoc.file_name,
    });

    const indexResult = await this.finalizeIndexedWebDocument({
      batchId: payload.batchId,
      itemId: payload.itemId,
      userId: payload.userId,
      documentId: createdDoc.id,
      docStorageKey,
      failureMessage: 'Không thể tạo chỉ mục RAG từ bản lưu cache.',
      options,
    });
    if (!indexResult) {
      return true;
    }
    const { doc: finishedDoc, backgroundIndexing } = indexResult;

    if (!backgroundIndexing) {
      await this.webSourceCachesRepo
        .updateReferenceDocumentId(
          payload.urlHash,
          createdDoc.id,
          finishedDoc.doc_metadata as Prisma.InputJsonValue,
          finishedDoc.page_count,
        )
        .catch(() => undefined);
    }

    await this.eventsService.updateBatchItem(payload.batchId, payload.itemId, {
      status: 'ready',
      documentId: createdDoc.id,
      fileName: createdDoc.file_name,
      mimeType: createdDoc.mime_type,
      cachedFromGlobal: true,
      extractorUsed: 'global_cache',
      ...(backgroundIndexing ? { backgroundIndexing: true } : {}),
    });

    return true;
  }

  private async finalizeIndexedWebDocument(params: {
    batchId: string;
    itemId: string;
    userId: string;
    documentId: string;
    docStorageKey: string;
    failureMessage: string;
    options?: {
      pollIntervalMs?: number;
      maxWaitMs?: number;
      onHeartbeat?: () => Promise<void>;
    };
  }) {
    const finishedDoc = await this.waitForDocumentIndexed(
      params.documentId,
      params.options,
    );

    if (
      finishedDoc.ocr_status === 'failed' ||
      finishedDoc.embed_status === 'failed'
    ) {
      await this.cleanupFailedDocument(
        params.userId,
        params.documentId,
        params.docStorageKey,
      );
      await this.eventsService.updateBatchItem(params.batchId, params.itemId, {
        status: 'failed',
        documentId: undefined,
        errorCode: 'INDEXING_FAILED',
        errorMessage:
          finishedDoc.processing_error ||
          finishedDoc.sync_error ||
          params.failureMessage,
      });
      return null;
    }

    // Soft Handoff: nếu vượt ngưỡng chờ đồng bộ (420s) nhưng DocumentIngestionProcessor vẫn đang xử lý,
    // giữ nguyên Document trong DB để hoàn tất lập chỉ mục nền và báo trạng thái ready + backgroundIndexing.
    if (
      finishedDoc.ocr_status !== 'done' ||
      finishedDoc.embed_status !== 'done'
    ) {
      this.logger.warn(
        `[WebIngestionProcessor] Soft handoff tài liệu [${params.documentId}] sang lập chỉ mục nền (ocr=${finishedDoc.ocr_status}, embed=${finishedDoc.embed_status}).`,
      );
      return { doc: finishedDoc, backgroundIndexing: true };
    }

    return { doc: finishedDoc, backgroundIndexing: false };
  }

  private async createWebDocumentSafe(
    data: Prisma.DocumentUncheckedCreateInput,
    docStorageKey: string,
  ): Promise<DocumentResponse | null> {
    try {
      return await this.documentsRepo.createDocument(data);
    } catch (error: unknown) {
      await this.storageService
        .deleteObject(docStorageKey)
        .catch(() => undefined);
      if (this.isPrismaUniqueViolation(error)) {
        return null;
      }
      throw error;
    }
  }

  private async cleanupFailedDocument(
    userId: string,
    documentId: string,
    docStorageKey: string,
  ): Promise<void> {
    await this.documentsRepo
      .deleteDocument(documentId, userId)
      .catch(() => undefined);
    await this.storageService
      .deleteObject(docStorageKey)
      .catch(() => undefined);
  }

  private async waitForDocumentIndexed(
    documentId: string,
    options?: {
      pollIntervalMs?: number;
      maxWaitMs?: number;
      onHeartbeat?: () => Promise<void>;
    },
  ) {
    const pollIntervalMs =
      options?.pollIntervalMs ?? DEFAULT_INDEX_POLL_INTERVAL_MS;
    const maxWaitMs = options?.maxWaitMs ?? this.indexMaxWaitMs;
    const deadline = Date.now() + maxWaitMs;
    let lastHeartbeatAt = Date.now();

    while (true) {
      if (
        options?.onHeartbeat &&
        Date.now() - lastHeartbeatAt >= LOCK_HEARTBEAT_INTERVAL_MS
      ) {
        lastHeartbeatAt = Date.now();
        await options.onHeartbeat();
      }
      const doc = await this.documentsRepo.findRawDocumentById(documentId);
      if (!doc) {
        throw new Error(`Document [${documentId}] không còn tồn tại.`);
      }
      if (
        doc.ocr_status === 'failed' ||
        doc.embed_status === 'failed' ||
        (doc.ocr_status === 'done' && doc.embed_status === 'done')
      ) {
        return doc;
      }
      if (Date.now() >= deadline) {
        return doc;
      }
      await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
    }
  }
}
