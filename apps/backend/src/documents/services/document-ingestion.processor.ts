import {
  Injectable,
  Logger,
  OnApplicationShutdown,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'node:crypto';
import { Job, Worker } from 'bullmq';
import { Prisma } from '../../generated/prisma/client.js';
import { RequestContextStore } from '../../common/context/request-context.js';
import type { Document, DocumentAsset } from '../../generated/prisma/client.js';
import { StorageService } from '../../storage/storage.service.js';
import { DocumentsRepoService } from '../../repo/documents-repo/documents-repo.service.js';
import {
  DocumentChunksRepoService,
  type InsertedChunkRecord,
} from '../../repo/document-chunks-repo/document-chunks-repo.service.js';
import {
  DocumentAssetsRepoService,
  type CreateDocumentAssetInput,
} from '../../repo/document-assets-repo/document-assets-repo.service.js';
import { EmbeddingService } from '../../ai/embedding.service.js';
import { VisionService } from '../../ai/vision.service.js';
import {
  DoclingService,
  type DoclingChunkResult,
  type ExtractedDoclingPicture,
} from './docling.service.js';
import {
  DOCUMENT_QUEUE_NAME,
  type DocumentJobData,
  DocumentsQueueService,
} from './documents-queue.service.js';
import {
  isDirectTextIngestionDocument,
  isDocxDocument,
  prepareTextForHybridChunking,
} from '../constants/editable-document.constants.js';
import {
  computeChunkContentHash,
  computeIncrementalChunkPlan,
  type IncomingChunkForDiff,
} from '../helpers/chunk-diff.helper.js';
import { alignChunksToSourceText } from '../helpers/text-anchor.helper.js';

interface CachedAssetVlmEntry {
  vlmDescription: string;
  caption: string | null;
}

const MAX_ASSET_VLM_CACHE_ENTRIES = 50;
const DOCX_QUOTE_EXACT_MAX_CHARS = 600;
const PRESERVED_SOURCE_METADATA_KEYS = [
  'source_type',
  'source_url',
  'google_doc_id',
  'web_source_meta',
] as const;

@Injectable()
export class DocumentIngestionProcessor
  implements OnModuleInit, OnApplicationShutdown
{
  private readonly logger = new Logger(DocumentIngestionProcessor.name);
  private worker: Worker<DocumentJobData>;
  private readonly activeDocumentIds = new Set<string>();

  constructor(
    private readonly configService: ConfigService,
    private readonly storageService: StorageService,
    private readonly documentsRepo: DocumentsRepoService,
    private readonly documentChunksRepo: DocumentChunksRepoService,
    private readonly documentAssetsRepo: DocumentAssetsRepoService,
    private readonly embeddingService: EmbeddingService,
    private readonly visionService: VisionService,
    private readonly doclingService: DoclingService,
    private readonly documentsQueueService: DocumentsQueueService,
  ) {}

  onModuleInit() {
    const redisUrl =
      this.configService.get<string>('REDIS_URL') || 'redis://localhost:6379';
    const redisPassword =
      this.configService.get<string>('REDIS_PASSWORD') || undefined;

    this.worker = new Worker<DocumentJobData>(
      DOCUMENT_QUEUE_NAME,
      async (job: Job<DocumentJobData>) => {
        await this.processIngestionJob(job);
      },
      {
        connection: {
          url: redisUrl,
          password: redisPassword,
          maxRetriesPerRequest: null,
        },
        concurrency: 2,
        lockDuration: 600_000,
        stalledInterval: 120_000,
        maxStalledCount: 2,
      },
    );

    this.worker.on('completed', (job) => {
      this.logger.log(
        `Job xử lý tài liệu [${job.data.documentId}] hoàn tất thành công`,
      );
    });

    this.worker.on('failed', (job, err) => {
      this.logger.error(
        `Job xử lý tài liệu [${job?.data?.documentId}] thất bại: ${err.message}`,
      );
    });

    this.worker.on('error', (err) => {
      this.logger.warn(`BullMQ Ingestion Worker error: ${err.message}`);
    });

    this.logger.log(
      `BullMQ Ingestion Worker cho [${DOCUMENT_QUEUE_NAME}] đã sẵn sàng lắng nghe`,
    );

    void this.recoverIncompleteDocuments();
  }

  private async recoverIncompleteDocuments(): Promise<void> {
    try {
      const incompleteDocs = await this.documentsRepo.findIncompleteDocuments();
      if (incompleteDocs.length === 0) return;

      this.logger.log(
        `Phát hiện ${incompleteDocs.length} tài liệu chưa hoàn tất xử lý từ phiên trước, tiến hành đẩy lại vào hàng đợi...`,
      );

      for (const doc of incompleteDocs) {
        const isReindex = (doc as { ocr_status?: string }).ocr_status === 'done' ||
          ((doc as { content_version?: number }).content_version ?? 1) > 1;
        if (isReindex && typeof this.documentsQueueService.enqueueContentReindexJob === 'function') {
          await this.documentsQueueService.enqueueContentReindexJob(
            {
              documentId: doc.id,
              mimeType: doc.mime_type,
              storageKey: doc.storage_key,
              fileName: doc.file_name,
              targetVersion: (doc as { content_version?: number }).content_version,
              isReindex: true,
            },
            { delayMs: 0 },
          );
        } else {
          await this.documentsQueueService.addProcessingJob({
            documentId: doc.id,
            mimeType: doc.mime_type,
            storageKey: doc.storage_key,
            fileName: doc.file_name,
          });
        }
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.warn(
        `Không thể phục hồi các tài liệu đang chờ xử lý: ${message}`,
      );
    }
  }

  private async processIngestionJob(job: Job<DocumentJobData>): Promise<void> {
    const { documentId, mimeType, storageKey, fileName } = job.data;

    if (!documentId || !storageKey || !mimeType) {
      throw new Error(
        'Dữ liệu công việc không hợp lệ: thiếu documentId, storageKey hoặc mimeType',
      );
    }

    if (this.activeDocumentIds.has(documentId)) {
      this.logger.warn(
        `Tài liệu [${documentId}] đang được xử lý bởi một tiến trình khác, bỏ qua job trùng lặp [${job.id}]`,
      );
      return;
    }

    const doc = await this.documentsRepo.findRawDocumentById(documentId);
    if (!doc) {
      this.logger.warn(
        `Không tìm thấy tài liệu [${documentId}] trong CSDL (có thể đã bị xóa), bỏ qua xử lý`,
      );
      return;
    }

    const rawContentVersion = (doc as { content_version?: number }).content_version;
    const rawIndexedVersion = (doc as { indexed_version?: number }).indexed_version;
    const contentVersion = rawContentVersion ?? 1;
    const indexedVersion =
      rawIndexedVersion !== undefined
        ? rawIndexedVersion
        : doc.ocr_status === 'done' && doc.embed_status === 'done'
          ? contentVersion
          : 0;

    if (
      doc.ocr_status === 'done' &&
      doc.embed_status === 'done' &&
      indexedVersion >= contentVersion
    ) {
      this.logger.debug(
        `Tài liệu [${documentId}] đã hoàn tất đồng bộ tới version ${contentVersion}, bỏ qua job [${job.id}]`,
      );
      return;
    }

    this.activeDocumentIds.add(documentId);
    return RequestContextStore.runWithUserContext(doc.user_id, async () => {
      await this.executeIngestionPipeline(job, doc, contentVersion, fileName);
    });
  }

  private async isVersionStillCurrent(
    documentId: string,
    snapshotVersion: number,
  ): Promise<boolean> {
    const latest = await this.documentsRepo.findRawDocumentById(documentId);
    if (!latest) {
      return false;
    }
    const currentVersion =
      (latest as { content_version?: number }).content_version ?? 1;
    return currentVersion === snapshotVersion;
  }

  private async executeIngestionPipeline(
    job: Job<DocumentJobData>,
    doc: NonNullable<Awaited<ReturnType<DocumentsRepoService['findRawDocumentById']>>>,
    snapshotVersion: number,
    fileName?: string,
  ): Promise<void> {
    const { documentId, mimeType, storageKey } = job.data;
    const effectiveFileName = fileName || doc.file_name || 'document';
    const isReindex = doc.ocr_status === 'done';
    let failed = false;
    let committedVersion = 0;

    this.logger.log(
      `Bắt đầu pipeline xử lý tài liệu [${documentId}] (MIME: ${mimeType}, File: ${effectiveFileName}, v=${snapshotVersion}, reindex=${isReindex})`,
    );

    try {
      // 1. Đánh dấu bắt đầu xử lý (Zero-Downtime: nếu là re-index thì giữ nguyên ocr_status = 'done' để RAG Search không bị gián đoạn)
      if (isReindex) {
        await this.documentsRepo.updateDocumentById(documentId, {
          embed_status: 'processing',
          processing_error: null,
          sync_error: null,
        });
      } else {
        await this.documentsRepo.updateDocumentById(documentId, {
          ocr_status: 'processing',
          processing_error: null,
          sync_error: null,
        });
      }

      // 2. Tải buffer từ R2 đúng 1 lần duy nhất và tính SHA-256 file_hash
      const buffer = await this.storageService.getObjectBuffer(storageKey);
      const fileHash = createHash('sha256').update(buffer).digest('hex');

      // 3. Kiểm tra trùng lặp file_hash trong cùng conversation_id (chỉ áp dụng khi upload mới lần đầu)
      if (!isReindex) {
        const reused = await this.tryReuseDuplicateDocument(
          doc,
          fileHash,
          snapshotVersion,
        );
        if (reused) {
          committedVersion = snapshotVersion;
          this.logger.log(
            `Tái sử dụng thành công dữ liệu từ tài liệu trùng file_hash [${fileHash}] cho [${documentId}]`,
          );
          return;
        }
      }

      // 4. Phân nhánh xử lý theo loại tệp
      let didCommit = false;
      if (this.isImageDocument(mimeType, effectiveFileName)) {
        didCommit = await this.processImageDocument(
          doc,
          buffer,
          fileHash,
          mimeType,
          effectiveFileName,
          snapshotVersion,
        );
      } else if (isDirectTextIngestionDocument(mimeType, effectiveFileName)) {
        didCommit = await this.processPlainTextOrMarkdownDocument(
          doc,
          buffer,
          fileHash,
          mimeType,
          effectiveFileName,
          snapshotVersion,
        );
      } else {
        didCommit = await this.processStructuredDocument(
          doc,
          buffer,
          fileHash,
          effectiveFileName,
          snapshotVersion,
        );
      }

      if (didCommit) {
        committedVersion = snapshotVersion;
      }
    } catch (error: unknown) {
      failed = true;
      const message =
        error instanceof Error
          ? error.message
          : 'Lỗi không xác định trong quá trình xử lý tài liệu';
      const stack = error instanceof Error ? error.stack : undefined;

      this.logger.error(
        `Lỗi xử lý tài liệu [${documentId}]: ${message}`,
        stack,
      );

      if (isReindex) {
        await this.documentsRepo.updateDocumentById(documentId, {
          embed_status: 'failed',
          sync_error: message,
          processing_error: message,
        });
      } else {
        await this.documentsRepo.updateDocumentById(documentId, {
          ocr_status: 'failed',
          embed_status: 'failed',
          processing_error: message,
          sync_error: message,
        });
      }

      throw error;
    } finally {
      this.activeDocumentIds.delete(documentId);

      if (
        !failed &&
        typeof this.documentsQueueService.enqueueContentReindexJob === 'function'
      ) {
        try {
          const latestDoc = await this.documentsRepo.findRawDocumentById(documentId);
          const rawLatestVersion = (
            latestDoc as { content_version?: number } | null
          )?.content_version;

          if (latestDoc && rawLatestVersion !== undefined) {
            const rawLatestIndexed =
              (latestDoc as { indexed_version?: number }).indexed_version ?? 0;
            const effectiveIndexed = Math.max(rawLatestIndexed, committedVersion);

            if (
              rawLatestVersion > effectiveIndexed &&
              latestDoc.embed_status !== 'failed'
            ) {
              await Promise.resolve(
                this.documentsQueueService.enqueueContentReindexJob(
                  {
                    documentId: latestDoc.id,
                    mimeType: latestDoc.mime_type,
                    storageKey: latestDoc.storage_key,
                    fileName: latestDoc.file_name,
                    targetVersion: rawLatestVersion,
                    isReindex: latestDoc.ocr_status === 'done',
                  },
                  { delayMs: 500 },
                ),
              );
            }
          }
        } catch {
          // Bỏ qua lỗi đọc DB / Redis tạm thời khi kiểm tra follow-up version
        }
      }
    }
  }

  /**
   * Kiểm tra và tái sử dụng kết quả nếu trong cùng conversation đã có tài liệu trùng SHA-256
   * và dữ liệu chunks/assets của tài liệu nguồn đã đầy đủ 100%.
   */
  private async tryReuseDuplicateDocument(
    doc: Document,
    fileHash: string,
    snapshotVersion = 1,
  ): Promise<boolean> {
    const existingDoc = await this.documentsRepo.findCompletedDocumentByHash(
      doc.conversation_id,
      doc.user_id,
      fileHash,
      doc.id,
    );

    if (!existingDoc) {
      return false;
    }

    const existingAssets =
      await this.documentAssetsRepo.findAssetsByDocumentId(existingDoc.id);

    // Nếu tài liệu cũ có asset bị thiếu chunk_id hoặc thiếu vlm_description (từ bản chạy cũ chưa chuẩn),
    // không tái sử dụng mà chạy lại pipeline mới để làm giàu đủ 100% dữ liệu.
    if (existingAssets.some((a) => !a.chunk_id || !a.vlm_description)) {
      this.logger.log(
        `Tài liệu trùng file_hash [${existingDoc.id}] có asset chưa đủ chunk_id/vlm_description, tiến hành xử lý mới cho [${doc.id}]`,
      );
      return false;
    }

    const copiedChunks = await this.documentChunksRepo.cloneChunksFromDocument(
      existingDoc.id,
      doc.id,
    );

    let createdAssets: DocumentAsset[] = [];
    if (existingAssets.length > 0) {
      createdAssets = await this.documentAssetsRepo.replaceDocumentAssets(
        doc.id,
        existingAssets.map((a) => ({
          assetType: a.asset_type,
          selfRef: a.self_ref,
          pageNo: a.page_no,
          bbox: a.bbox as Prisma.InputJsonValue | null,
          storageKey: a.storage_key,
          caption: a.caption,
          vlmDescription: a.vlm_description,
        })),
      );
    }

    if (createdAssets.length > 0 && typeof this.documentChunksRepo.findChunkRecordsByDocumentId === 'function') {
      const clonedChunkRecords =
        await this.documentChunksRepo.findChunkRecordsByDocumentId(doc.id);
      await this.linkInsertedChunksToAssets(
        doc.id,
        clonedChunkRecords,
        createdAssets,
      );
    }

    await this.documentsRepo.updateDocumentById(doc.id, {
      file_hash: fileHash,
      raw_text: existingDoc.raw_text,
      page_count: existingDoc.page_count,
      docling_json_key: existingDoc.docling_json_key,
      doc_metadata:
        (existingDoc.doc_metadata as Prisma.InputJsonValue) ?? Prisma.DbNull,
      ocr_status: 'done',
      embed_status: 'done',
      indexed_version: snapshotVersion,
      processing_error: null,
      sync_error: null,
    });

    this.logger.log(
      `Đã sao chép ${copiedChunks} chunks và ${existingAssets.length} assets từ tài liệu [${existingDoc.id}] sang [${doc.id}]`,
    );
    return true;
  }

  /**
   * TRƯỜNG HỢP 2: Xử lý tệp Hình ảnh qua Vision LLM Single-Pass + Zod Schema
   */
  private async processImageDocument(
    doc: Document,
    buffer: Buffer,
    fileHash: string,
    mimeType: string,
    fileName: string,
    snapshotVersion = 1,
  ): Promise<boolean> {
    this.logger.log(
      `[Nhánh Ảnh] Gửi hình ảnh [${doc.id}] (${fileName}) tới Vision LLM (Single-Pass OCR + Mô tả + Chunking)...`,
    );

    const visionOutput = await this.visionService.analyzeAndChunkImage(
      buffer,
      mimeType,
      fileName,
    );
    const enrichedMarkdown =
      this.visionService.composeEnrichedMarkdown(visionOutput);

    const docMetadata: Record<string, unknown> = {
      image_category: visionOutput.image_category,
      title_or_topic: visionOutput.title_or_topic,
      contains_table: visionOutput.contains_table,
      contains_formula_or_code: visionOutput.contains_formula_or_code,
      toc: [
        {
          text: visionOutput.title_or_topic,
          level: 1,
          page_no: 1,
        },
      ],
      processing_time: 0,
      total_tables: visionOutput.contains_table ? 1 : 0,
      total_pictures: 1,
    };

    const chunks: DoclingChunkResult[] = visionOutput.chunks.map(
      (chunk, idx) => ({
        index: idx,
        pageNumbers: [1],
        content: chunk.content.trim(),
        rawContent: chunk.raw_content.trim(),
        tokenCount: Math.max(1, Math.ceil(chunk.content.length / 4)),
        headings: chunk.headings,
        bboxes: [
          {
            self_ref: '#/pictures/0',
            label: visionOutput.image_category,
            page_no: 1,
            bbox: null,
          },
        ],
        chunkType: chunk.chunk_type,
        hasTable: chunk.has_table,
        hasImage: chunk.has_image,
        metadata: {
          self_refs: ['#/pictures/0'],
          image_category: visionOutput.image_category,
        },
      }),
    );

    await this.documentsRepo.updateDocumentById(doc.id, {
      file_hash: fileHash,
      raw_text: enrichedMarkdown,
      page_count: 1,
      doc_metadata: docMetadata as Prisma.InputJsonValue,
      ocr_status: 'done',
      embed_status: chunks.length > 0 ? 'processing' : 'done',
      processing_error: null,
    });

    const { insertedChunks, abortedAsStale } =
      await this.embedAndSaveChunks(doc.id, chunks, snapshotVersion);
    if (abortedAsStale) {
      return false;
    }

    await this.documentAssetsRepo.replaceDocumentAssets(doc.id, [
      {
        chunkId: insertedChunks[0]?.id ?? null,
        assetType: visionOutput.image_category,
        selfRef: '#/pictures/0',
        pageNo: 1,
        bbox: null,
        storageKey: doc.storage_key,
        caption: visionOutput.title_or_topic,
        vlmDescription: visionOutput.visual_description.trim() || null,
      },
    ]);

    await this.documentsRepo.updateDocumentById(doc.id, {
      embed_status: 'done',
      indexed_version: snapshotVersion,
      processing_error: null,
      sync_error: null,
    });

    this.logger.log(
      `[Nhánh Ảnh] Hoàn tất xử lý ảnh [${doc.id}]: đã lưu ${insertedChunks.length} chunks và 1 asset`,
    );
    return true;
  }

  /**
   * TRƯỜNG HỢP 1A: Xử lý tệp văn bản thuần & đánh dấu (.md, .txt, .html, .json, .xml, .yaml, .csv, .toml, .log)
   * Đọc trực tiếp UTF-8 để chuẩn hóa raw_text (bỏ qua API Convert của Docling) và chỉ gọi API HybridChunker.
   */
  private async processPlainTextOrMarkdownDocument(
    doc: Document,
    buffer: Buffer,
    fileHash: string,
    mimeType: string,
    fileName: string,
    snapshotVersion = 1,
  ): Promise<boolean> {
    this.logger.log(
      `[Nhánh Text/Markup] Đọc trực tiếp UTF-8 cho [${doc.id}] (${fileName}, v=${snapshotVersion}) và băm qua Docling HybridChunker...`,
    );

    const utf8Text = buffer.toString('utf-8');
    const { chunkInputMarkdown, extractedRawText, isHtml } =
      prepareTextForHybridChunking(utf8Text, mimeType, fileName);

    if (!(await this.isVersionStillCurrent(doc.id, snapshotVersion))) {
      this.logger.debug(
        `[Nhánh Text/Markup] Phiên bản v=${snapshotVersion} của [${doc.id}] đã lỗi thời, dừng trước khi ghi DB`,
      );
      return false;
    }

    const toc = chunkInputMarkdown
      ? this.doclingService.extractTocFromMarkdown(chunkInputMarkdown)
      : [];

    const mergedDocMetadata = this.mergeDocumentMetadata(
      doc.doc_metadata,
      {
        toc,
        processing_time: 0,
        total_tables: 0,
        total_pictures: 0,
      },
      {},
    );

    await this.documentsRepo.updateDocumentById(doc.id, {
      file_hash: fileHash,
      raw_text: extractedRawText,
      page_count: 1,
      doc_metadata: mergedDocMetadata as Prisma.InputJsonValue,
      ocr_status: 'done',
      embed_status: chunkInputMarkdown.length > 0 ? 'processing' : 'done',
      processing_error: null,
      sync_error: null,
    });

    if (chunkInputMarkdown.length === 0) {
      const emptySync = await this.embedAndSaveChunks(
        doc.id,
        [],
        snapshotVersion,
      );
      if (emptySync.abortedAsStale) return false;

      await this.documentsRepo.updateDocumentById(doc.id, {
        embed_status: 'done',
        indexed_version: snapshotVersion,
        processing_error: null,
        sync_error: null,
      });
      return true;
    }

    const rawChunks = await this.doclingService.chunkMarkdownHybrid(
      chunkInputMarkdown,
      fileName,
    );
    const normalizedChunks = rawChunks.map((c) => ({
      ...c,
      pageNumbers: c.pageNumbers.length > 0 ? c.pageNumbers : [1],
    }));

    const rawSourceForAlignment = isHtml
      ? extractedRawText
      : utf8Text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

    const anchoredChunks = alignChunksToSourceText(
      rawSourceForAlignment,
      normalizedChunks,
      {
        fileName,
        mimeType,
        unwrapStructuredWrapper:
          !isHtml && chunkInputMarkdown !== extractedRawText,
      },
    );

    const { insertedChunks, abortedAsStale } =
      await this.embedAndSaveChunks(doc.id, anchoredChunks, snapshotVersion);
    if (abortedAsStale) {
      return false;
    }

    await this.documentsRepo.updateDocumentById(doc.id, {
      embed_status: 'done',
      indexed_version: snapshotVersion,
      processing_error: null,
      sync_error: null,
    });

    this.logger.log(
      `[Nhánh Text/Markup] Hoàn tất xử lý [${doc.id}] (v=${snapshotVersion}): tổng ${insertedChunks.length} chunks`,
    );
    return true;
  }

  /**
   * TRƯỜNG HỢP 1B (Cách 3A): Xử lý tệp tài liệu có cấu trúc (PDF, DOCX, PPTX, XLSX...)
   * Kết hợp Phương án 2 (Incremental Chunk Diffing) khi overwrite PDF để bảo toàn chunk_id và giảm chi phí Embedding.
   */
  private async processStructuredDocument(
    doc: Document,
    buffer: Buffer,
    fileHash: string,
    fileName: string,
    snapshotVersion = 1,
  ): Promise<boolean> {
    this.logger.log(
      `[Nhánh Tài liệu] Bước 1: Gửi [${doc.id}] (${fileName}) tới Docling Convert...`,
    );

    const conversion = await this.doclingService.convertDocument(
      buffer,
      fileName,
    );

    if (!(await this.isVersionStillCurrent(doc.id, snapshotVersion))) {
      this.logger.debug(
        `[Nhánh Tài liệu] Phiên bản v=${snapshotVersion} của [${doc.id}] đã lỗi thời sau bước Docling Convert, bỏ qua ghi đè`,
      );
      return false;
    }

    // Upload file .docling.json (đã làm nhẹ base64 bằng PNG 1x1) lên R2
    let doclingJsonKey: string | null = null;
    if (conversion.sanitizedJsonContent) {
      doclingJsonKey = `users/${doc.user_id}/conversations/${doc.conversation_id}/docling/${doc.id}.docling.json`;
      const jsonBuffer = Buffer.from(
        JSON.stringify(conversion.sanitizedJsonContent),
        'utf-8',
      );
      await this.storageService.uploadObjectBuffer(
        doclingJsonKey,
        jsonBuffer,
        'application/json',
      );
    }

    const previousAssets =
      typeof this.documentAssetsRepo.findAssetsByDocumentId === 'function'
        ? await this.documentAssetsRepo.findAssetsByDocumentId(doc.id)
        : [];
    const previousVlmCache = this.extractAssetVlmCache(doc.doc_metadata);

    // Upload các ảnh crop (pictures) lên R2 và lưu vào bảng document_assets
    let createdAssets: DocumentAsset[] = [];
    let nextVlmCache: Record<string, CachedAssetVlmEntry> = {};
    if (conversion.extractedPictures.length > 0) {
      const assetResult = await this.uploadAndSaveExtractedPictures(
        doc,
        conversion.extractedPictures,
        fileName,
        previousVlmCache,
      );
      createdAssets = assetResult.assets;
      nextVlmCache = assetResult.vlmCache;
    } else if (previousAssets.length > 0) {
      await this.documentAssetsRepo.replaceDocumentAssets(doc.id, []);
    }

    await this.cleanupOrphanedAssetObjects(
      doc.id,
      doc.storage_key,
      previousAssets,
      createdAssets,
    );

    const hasContentForChunking =
      conversion.mdContent.length > 0 ||
      Boolean(conversion.sanitizedJsonContent);

    const mergedDocMetadata = this.mergeDocumentMetadata(
      doc.doc_metadata,
      conversion.docMetadata,
      nextVlmCache,
    );

    await this.documentsRepo.updateDocumentById(doc.id, {
      file_hash: fileHash,
      raw_text: conversion.mdContent,
      page_count: conversion.pageCount,
      docling_json_key: doclingJsonKey,
      doc_metadata: mergedDocMetadata as Prisma.InputJsonValue,
      ocr_status: 'done',
      embed_status: hasContentForChunking ? 'processing' : 'done',
      indexed_version: hasContentForChunking ? doc.indexed_version : snapshotVersion,
      processing_error: null,
      sync_error: null,
    });

    if (!hasContentForChunking) {
      const emptySync = await this.embedAndSaveChunks(doc.id, [], snapshotVersion);
      if (emptySync.abortedAsStale) return false;
      this.logger.log(
        `[Nhánh Tài liệu] Tài liệu [${doc.id}] không có nội dung để chunk, hoàn tất.`,
      );
      return true;
    }

    // Bước 2: Chuyển tiếp json_docling sang HybridChunker (Cách 3A - Luồng chính bắt buộc)
    this.logger.log(
      `[Nhánh Tài liệu] Bước 2: Phân đoạn HybridChunker (Cách 3A - json_docling) cho [${doc.id}]...`,
    );

    let chunks: DoclingChunkResult[] = [];
    if (conversion.sanitizedJsonContent) {
      try {
        chunks = await this.doclingService.chunkFromDoclingJson(
          conversion.sanitizedJsonContent,
          fileName,
          conversion.extractedPictures,
        );
      } catch (err: unknown) {
        this.logger.warn(
          `[Nhánh Tài liệu] Lỗi khi chunk qua json_docling cho [${doc.id}], kích hoạt fallback sang Markdown: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }

    // Dự phòng an toàn (Fallback): Chỉ khi json_docling thất bại hoặc trả về 0 chunks
    if (chunks.length === 0 && conversion.mdContent.length > 0) {
      this.logger.log(
        `[Nhánh Tài liệu] Chạy fallback chunking qua Markdown kết hợp Post-Chunking Enrichment cho [${doc.id}]...`,
      );
      const rawMarkdownChunks = await this.doclingService.chunkMarkdownHybrid(
        conversion.mdContent,
        fileName,
      );
      chunks =
        typeof this.doclingService.enrichChunksWithDoclingJson === 'function'
          ? this.doclingService.enrichChunksWithDoclingJson(
              rawMarkdownChunks,
              conversion.sanitizedJsonContent,
              conversion.extractedPictures,
            )
          : rawMarkdownChunks;
    }

    chunks = this.attachDocxQuoteMetadataIfMissing(
      chunks,
      doc.mime_type,
      fileName,
    );

    // Bước 3: Tạo Embedding tăng dần (Phương án 2), lưu document_chunks và liên kết đa tầng chunk_id sang document_assets
    const { insertedChunks, abortedAsStale } =
      await this.embedAndSaveChunks(doc.id, chunks, snapshotVersion);
    if (abortedAsStale) {
      return false;
    }

    await this.linkInsertedChunksToAssets(
      doc.id,
      insertedChunks,
      createdAssets,
      conversion.extractedPictures,
    );

    await this.documentsRepo.updateDocumentById(doc.id, {
      embed_status: 'done',
      indexed_version: snapshotVersion,
      processing_error: null,
      sync_error: null,
    });

    this.logger.log(
      `[Nhánh Tài liệu] Hoàn tất toàn bộ pipeline cho [${doc.id}] (v=${snapshotVersion}): ${conversion.pageCount} trang, ${insertedChunks.length} chunks, ${conversion.extractedPictures.length} assets`,
    );
    return true;
  }

  private async uploadAndSaveExtractedPictures(
    doc: Document,
    pictures: ExtractedDoclingPicture[],
    fileName?: string,
    previousVlmCache: Record<string, CachedAssetVlmEntry> = {},
  ): Promise<{
    assets: DocumentAsset[];
    vlmCache: Record<string, CachedAssetVlmEntry>;
  }> {
    const assetInputs: CreateDocumentAssetInput[] = [];
    const nextVlmCache: Record<string, CachedAssetVlmEntry> = {};

    for (const pic of pictures) {
      const ext = this.extensionFromImageMime(pic.mimeType);
      const assetKey = `users/${doc.user_id}/conversations/${doc.conversation_id}/assets/${doc.id}/picture-${pic.index}.${ext}`;
      const picSha256 = createHash('sha256').update(pic.buffer).digest('hex');

      await this.storageService.uploadObjectBuffer(
        assetKey,
        pic.buffer,
        pic.mimeType,
      );

      if (!pic.vlmDescription?.trim()) {
        const cached = previousVlmCache[picSha256];
        if (cached?.vlmDescription) {
          pic.vlmDescription = cached.vlmDescription;
          if (!pic.caption && cached.caption) {
            pic.caption = cached.caption;
          }
        }
      }

      if (
        !pic.vlmDescription?.trim() &&
        typeof this.visionService?.analyzeAndChunkImage === 'function'
      ) {
        try {
          const visionOutput = await this.visionService.analyzeAndChunkImage(
            pic.buffer,
            pic.mimeType,
            `${fileName ?? doc.file_name}#picture-${pic.index}`,
          );
          const fallbackDesc =
            visionOutput.visual_description?.trim() ||
            visionOutput.extracted_markdown?.trim() ||
            null;
          if (fallbackDesc) {
            pic.vlmDescription = fallbackDesc;
          }
          if (!pic.caption && visionOutput.title_or_topic?.trim()) {
            pic.caption = visionOutput.title_or_topic.trim();
          }
        } catch (err: unknown) {
          this.logger.warn(
            `Không thể bổ sung mô tả VLM dự phòng cho ảnh [${pic.selfRef}] của [${doc.id}]: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }

      if (
        pic.vlmDescription?.trim() &&
        Object.keys(nextVlmCache).length < MAX_ASSET_VLM_CACHE_ENTRIES
      ) {
        nextVlmCache[picSha256] = {
          vlmDescription: pic.vlmDescription.trim(),
          caption: pic.caption ?? null,
        };
      }

      assetInputs.push({
        assetType: pic.assetType,
        selfRef: pic.selfRef,
        pageNo: pic.pageNo,
        bbox: (pic.bbox as Prisma.InputJsonValue) ?? null,
        storageKey: assetKey,
        caption: pic.caption,
        vlmDescription: pic.vlmDescription,
      });
    }

    const assets = await this.documentAssetsRepo.replaceDocumentAssets(
      doc.id,
      assetInputs,
    );
    return { assets, vlmCache: nextVlmCache };
  }

  private async cleanupOrphanedAssetObjects(
    documentId: string,
    documentStorageKey: string,
    previousAssets: DocumentAsset[],
    createdAssets: DocumentAsset[],
  ): Promise<void> {
    if (
      previousAssets.length === 0 ||
      typeof this.storageService.deleteObject !== 'function'
    ) {
      return;
    }

    const activeKeys = new Set(createdAssets.map((a) => a.storage_key));
    for (const prev of previousAssets) {
      if (
        !prev.storage_key ||
        prev.storage_key === documentStorageKey ||
        activeKeys.has(prev.storage_key)
      ) {
        continue;
      }
      await this.storageService.deleteObject(prev.storage_key).catch((err) => {
        this.logger.warn(
          `Không thể xóa asset cũ trên R2 (${prev.storage_key}) cho [${documentId}]: ${err instanceof Error ? err.message : String(err)}`,
        );
      });
    }
  }

  private extractAssetVlmCache(
    rawMeta: Prisma.JsonValue | null | undefined,
  ): Record<string, CachedAssetVlmEntry> {
    if (!rawMeta || typeof rawMeta !== 'object' || Array.isArray(rawMeta)) {
      return {};
    }
    const cacheRaw = (rawMeta as Record<string, unknown>).asset_vlm_cache;
    if (!cacheRaw || typeof cacheRaw !== 'object' || Array.isArray(cacheRaw)) {
      return {};
    }

    const result: Record<string, CachedAssetVlmEntry> = {};
    for (const [hash, value] of Object.entries(
      cacheRaw as Record<string, unknown>,
    )) {
      if (!value || typeof value !== 'object' || Array.isArray(value)) {
        continue;
      }
      const entry = value as Record<string, unknown>;
      if (typeof entry.vlmDescription === 'string' && entry.vlmDescription.trim()) {
        result[hash] = {
          vlmDescription: entry.vlmDescription,
          caption: typeof entry.caption === 'string' ? entry.caption : null,
        };
      }
    }
    return result;
  }

  private mergeDocumentMetadata(
    previousMeta: Prisma.JsonValue | null | undefined,
    incomingMeta: Record<string, unknown> | null | undefined,
    nextVlmCache: Record<string, CachedAssetVlmEntry>,
  ): Record<string, unknown> {
    const merged: Record<string, unknown> =
      incomingMeta && typeof incomingMeta === 'object' && !Array.isArray(incomingMeta)
        ? { ...incomingMeta }
        : {};

    if (
      previousMeta &&
      typeof previousMeta === 'object' &&
      !Array.isArray(previousMeta)
    ) {
      const prevRecord = previousMeta as Record<string, unknown>;
      for (const key of PRESERVED_SOURCE_METADATA_KEYS) {
        if (prevRecord[key] !== undefined && merged[key] === undefined) {
          merged[key] = prevRecord[key];
        }
      }
    }

    if (Object.keys(nextVlmCache).length > 0) {
      merged.asset_vlm_cache = nextVlmCache;
    } else {
      delete merged.asset_vlm_cache;
    }

    return merged;
  }

  private attachDocxQuoteMetadataIfMissing(
    chunks: DoclingChunkResult[],
    mimeType: string,
    fileName: string,
  ): DoclingChunkResult[] {
    if (!isDocxDocument(mimeType, fileName) || chunks.length === 0) {
      return chunks;
    }

    return chunks.map((chunk) => {
      if (chunk.bboxes && chunk.bboxes.length > 0) {
        return chunk;
      }
      const existingQuote = chunk.metadata?.quote_exact;
      if (typeof existingQuote === 'string' && existingQuote.trim().length > 0) {
        return chunk;
      }

      const rawSource = (chunk.rawContent || chunk.content || '').trim();
      if (!rawSource) {
        return chunk;
      }

      const cleanedQuote = rawSource
        .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
        .replace(/^#{1,6}\s+/gm, '')
        .replace(/[*_`~]/g, '')
        .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, DOCX_QUOTE_EXACT_MAX_CHARS);

      if (!cleanedQuote) {
        return chunk;
      }

      return {
        ...chunk,
        metadata: {
          ...(chunk.metadata ?? {}),
          quote_exact: cleanedQuote,
        },
      };
    });
  }

  private async embedAndSaveChunks(
    documentId: string,
    chunks: DoclingChunkResult[],
    snapshotVersion = 1,
  ): Promise<{ insertedChunks: InsertedChunkRecord[]; abortedAsStale: boolean }> {
    const canIncrementalDiff =
      typeof this.documentChunksRepo.findExistingChunksForDiff === 'function' &&
      typeof this.documentChunksRepo.applyIncrementalChunkPlanWithEmbeddings ===
        'function';

    if (canIncrementalDiff) {
      const existingChunks =
        await this.documentChunksRepo.findExistingChunksForDiff(documentId);

      // Nhánh Incremental (Phương án 2): chỉ chạy khi đã có chunk từ trước hoặc để xử lý xóa sạch chunk nếu tài liệu rỗng
      if (existingChunks.length > 0 || chunks.length === 0) {
        const incomingForDiff: IncomingChunkForDiff[] = chunks.map(
          (chunk, idx) => ({
            chunkIndex: idx,
            pageNumbers: chunk.pageNumbers,
            content: chunk.content,
            rawContent: chunk.rawContent,
            tokenCount: chunk.tokenCount,
            headings: chunk.headings,
            bboxes: chunk.bboxes,
            chunkType: chunk.chunkType,
            hasImage: chunk.hasImage,
            hasTable: chunk.hasTable,
            metadata: chunk.metadata,
          }),
        );

        const plan = computeIncrementalChunkPlan(
          existingChunks,
          incomingForDiff,
        );

        this.logger.log(
          `[Phương án 2 - Chunk Diff] Tài liệu [${documentId}] (v=${snapshotVersion}): giữ nguyên ${plan.stats.reusedCount}, nhúng mới ${plan.stats.insertedCount}, xóa ${plan.stats.deletedCount}`,
        );

        const toInsertEmbeddings =
          plan.toInsert.length > 0
            ? await this.embeddingService.embedBatch(
                plan.toInsert.map((item) => item.chunk.content),
              )
            : [];

        if (!(await this.isVersionStillCurrent(documentId, snapshotVersion))) {
          this.logger.debug(
            `[Phương án 2] Phiên bản v=${snapshotVersion} của [${documentId}] đã lỗi thời trước khi commit chunk, hủy commit bản cũ`,
          );
          return { insertedChunks: [], abortedAsStale: true };
        }

        const toInsertWithEmbeddings = plan.toInsert.map((item, idx) => ({
          ...item,
          embedding: toInsertEmbeddings[idx].values,
        }));

        const insertedChunks =
          await this.documentChunksRepo.applyIncrementalChunkPlanWithEmbeddings(
            documentId,
            {
              keptChunks: plan.keptChunks,
              toInsertWithEmbeddings,
              toDeleteIds: plan.toDeleteIds,
            },
          );

        return { insertedChunks, abortedAsStale: false };
      }
    }

    if (chunks.length === 0) {
      return { insertedChunks: [], abortedAsStale: false };
    }

    const chunkTexts = chunks.map((c) => c.content);
    const embeddings = await this.embeddingService.embedBatch(chunkTexts);

    if (!(await this.isVersionStillCurrent(documentId, snapshotVersion))) {
      this.logger.debug(
        `Phiên bản v=${snapshotVersion} của [${documentId}] đã lỗi thời trước khi lưu chunk lần đầu`,
      );
      return { insertedChunks: [], abortedAsStale: true };
    }

    const chunksWithEmbeddings = chunks.map((chunk, idx) => ({
      chunkIndex: chunk.index,
      pageNumbers: chunk.pageNumbers,
      content: chunk.content,
      contentHash: computeChunkContentHash({
        content: chunk.content,
        headings: chunk.headings,
      }),
      rawContent: chunk.rawContent,
      tokenCount: chunk.tokenCount,
      headings: chunk.headings,
      bboxes: chunk.bboxes,
      chunkType: chunk.chunkType,
      hasImage: chunk.hasImage,
      hasTable: chunk.hasTable,
      metadata: chunk.metadata,
      embedding: embeddings[idx].values,
    }));

    const insertedChunks =
      await this.documentChunksRepo.replaceChunksWithEmbeddings(
        documentId,
        chunksWithEmbeddings,
      );

    return { insertedChunks, abortedAsStale: false };
  }

  /**
   * Liên kết đa tầng 100% từ document_chunks sang document_assets.chunk_id:
   * - Tầng 1: Khớp chính xác qua self_ref (ví dụ "#/pictures/0") trong chunk.metadata.self_refs
   * - Tầng 2: Khớp chunk có cùng page_no và nội dung chứa asset.caption hoặc asset.vlm_description
   * - Tầng 3: Khớp chunk có cùng page_no (ưu tiên chunk có hasImage = true hoặc chunk đầu tiên trên trang đó)
   */
  private async linkInsertedChunksToAssets(
    documentId: string,
    insertedChunks: InsertedChunkRecord[],
    createdAssets?: DocumentAsset[],
    extractedPictures?: ExtractedDoclingPicture[],
  ): Promise<void> {
    if (insertedChunks.length === 0) {
      return;
    }

    const selfRefToChunkId = new Map<string, string>();
    for (const record of insertedChunks) {
      const refs = record.metadata?.self_refs;
      if (!Array.isArray(refs)) continue;

      for (const ref of refs) {
        if (
          typeof ref === 'string' &&
          ref.startsWith('#/pictures/') &&
          !selfRefToChunkId.has(ref)
        ) {
          selfRefToChunkId.set(ref, record.id);
        }
      }
    }

    // Bổ sung fallback qua danh sách extractedPictures nếu selfRefToChunkId còn thiếu
    if (extractedPictures && extractedPictures.length > 0) {
      for (const pic of extractedPictures) {
        if (selfRefToChunkId.has(pic.selfRef)) continue;
        const fallbackChunk = this.findFallbackChunkForAsset(insertedChunks, {
          pageNo: pic.pageNo,
          caption: pic.caption,
          vlmDescription: pic.vlmDescription,
        });
        if (fallbackChunk) {
          selfRefToChunkId.set(pic.selfRef, fallbackChunk.id);
        }
      }
    }

    if (selfRefToChunkId.size > 0) {
      await this.documentAssetsRepo.linkAssetsToChunksBySelfRef(
        documentId,
        selfRefToChunkId,
      );
    }

    // Kiểm tra trên danh sách bản ghi document_assets thực tế để đảm bảo 100% có chunk_id
    const assetsToVerify =
      createdAssets && createdAssets.length > 0
        ? createdAssets
        : await this.documentAssetsRepo.findAssetsByDocumentId(documentId);

    if (!assetsToVerify || assetsToVerify.length === 0) {
      return;
    }

    const assetIdToChunkId = new Map<string, string>();
    for (const asset of assetsToVerify) {
      if (asset.chunk_id) continue;

      const bySelfRef =
        asset.self_ref && selfRefToChunkId.has(asset.self_ref)
          ? selfRefToChunkId.get(asset.self_ref)
          : undefined;
      if (bySelfRef) {
        assetIdToChunkId.set(asset.id, bySelfRef);
        continue;
      }

      const fallbackChunk = this.findFallbackChunkForAsset(insertedChunks, {
        pageNo: asset.page_no,
        caption: asset.caption,
        vlmDescription: asset.vlm_description,
      });
      if (fallbackChunk) {
        assetIdToChunkId.set(asset.id, fallbackChunk.id);
      }
    }

    if (
      assetIdToChunkId.size > 0 &&
      typeof this.documentAssetsRepo.linkAssetsToChunksById === 'function'
    ) {
      await this.documentAssetsRepo.linkAssetsToChunksById(
        documentId,
        assetIdToChunkId,
      );
    }
  }

  private findFallbackChunkForAsset(
    insertedChunks: InsertedChunkRecord[],
    assetInfo: {
      pageNo: number | null;
      caption: string | null;
      vlmDescription: string | null;
    },
  ): InsertedChunkRecord | null {
    if (insertedChunks.length === 0) return null;

    const samePageChunks =
      assetInfo.pageNo !== null
        ? insertedChunks.filter(
            (c) =>
              Array.isArray(c.pageNumbers) &&
              c.pageNumbers.includes(assetInfo.pageNo!),
          )
        : [];
    const candidatePool =
      samePageChunks.length > 0 ? samePageChunks : insertedChunks;

    const captionProbe = this.buildNormalizedProbe(assetInfo.caption);
    const vlmProbe = this.buildNormalizedProbe(assetInfo.vlmDescription);

    if (captionProbe || vlmProbe) {
      for (const chunk of candidatePool) {
        const normContent = this.normalizeText(chunk.content ?? '');
        if (
          (captionProbe && normContent.includes(captionProbe)) ||
          (vlmProbe && normContent.includes(vlmProbe))
        ) {
          return chunk;
        }
      }

      if (candidatePool !== insertedChunks) {
        for (const chunk of insertedChunks) {
          const normContent = this.normalizeText(chunk.content ?? '');
          if (
            (captionProbe && normContent.includes(captionProbe)) ||
            (vlmProbe && normContent.includes(vlmProbe))
          ) {
            return chunk;
          }
        }
      }
    }

    if (samePageChunks.length > 0) {
      const imageChunk = samePageChunks.find((c) => c.hasImage === true);
      return imageChunk ?? samePageChunks[0];
    }

    return insertedChunks[0];
  }

  private normalizeText(text: string): string {
    if (!text) return '';
    return text
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  private buildNormalizedProbe(text: string | null | undefined): string | null {
    if (!text) return null;
    const norm = this.normalizeText(text);
    if (norm.length < 6) return null;
    return norm.length > 64 ? norm.slice(0, 64) : norm;
  }

  private isImageDocument(mimeType: string, fileName: string): boolean {
    const lowerMime = mimeType.toLowerCase();
    if (lowerMime.startsWith('image/')) return true;

    const lowerName = fileName.toLowerCase();
    return (
      lowerName.endsWith('.png') ||
      lowerName.endsWith('.jpg') ||
      lowerName.endsWith('.jpeg') ||
      lowerName.endsWith('.webp')
    );
  }

  private isPlainTextOrMarkdown(mimeType: string, fileName: string): boolean {
    return isDirectTextIngestionDocument(mimeType, fileName);
  }

  private extensionFromImageMime(mimeType: string): string {
    const lower = mimeType.toLowerCase();
    if (lower.includes('jpeg') || lower.includes('jpg')) return 'jpg';
    if (lower.includes('webp')) return 'webp';
    return 'png';
  }

  async onApplicationShutdown() {
    if (this.worker) {
      await this.worker.close().catch(() => {});
      this.logger.log(
        `BullMQ Ingestion Worker cho [${DOCUMENT_QUEUE_NAME}] đã đóng kết nối`,
      );
    }
  }
}
