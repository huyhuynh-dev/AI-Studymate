import { describe, expect, it, vi } from 'vitest';
import type { ConfigService } from '@nestjs/config';
import type { DocumentsQueueService } from '../../documents/services/documents-queue.service.js';
import type { DocumentChunksRepoService } from '../../repo/document-chunks-repo/document-chunks-repo.service.js';
import type { DocumentsRepoService } from '../../repo/documents-repo/documents-repo.service.js';
import type { WebSourceCachesRepoService } from '../../repo/web-source-caches-repo/web-source-caches-repo.service.js';
import type { StorageService } from '../../storage/storage.service.js';
import type { WebIngestJobPayload } from '../web-sources.types.js';
import {
  type WebContentExtractorService,
  WebExtractionError,
} from './web-content-extractor.service.js';
import { WebIngestionEventsService } from './web-ingestion-events.service.js';
import { WebIngestionProcessor } from './web-ingestion.processor.js';

describe('WebIngestionProcessor', () => {
  const basePayload: WebIngestJobPayload = {
    batchId: 'batch-1',
    itemId: 'item-1',
    conversationId: 'conv-1',
    userId: 'user-1',
    sourceUrl: 'https://arxiv.org/abs/1706.03762',
    canonicalUrl: 'https://arxiv.org/abs/1706.03762',
    urlHash: 'hash-1',
    domain: 'arxiv.org',
    sourceProvider: 'arxiv',
  };

  function setupProcessor() {
    const configService = {
      get: vi.fn().mockReturnValue(undefined),
    } as unknown as ConfigService;

    const storageService = {
      headObject: vi.fn(),
      getObjectBuffer: vi.fn(),
      uploadObjectBuffer: vi.fn().mockResolvedValue(undefined),
      deleteObject: vi.fn().mockResolvedValue(undefined),
    } as unknown as StorageService;

    const documentsRepo = {
      findByConversationAndCanonicalUrl: vi.fn().mockResolvedValue(null),
      findRawDocumentById: vi.fn(),
      createDocument: vi.fn(),
      updateDocumentById: vi.fn().mockResolvedValue({}),
      deleteDocument: vi.fn().mockResolvedValue({}),
    } as unknown as DocumentsRepoService;

    const chunksRepo = {
      cloneChunksFromDocument: vi.fn(),
    } as unknown as DocumentChunksRepoService;

    const cachesRepo = {
      findValidByUrlHash: vi.fn().mockResolvedValue(null),
      upsertCache: vi.fn().mockResolvedValue({}),
      incrementHitCount: vi.fn().mockResolvedValue(undefined),
      updateReferenceDocumentId: vi.fn().mockResolvedValue(undefined),
    } as unknown as WebSourceCachesRepoService;

    const docsQueue = {
      addProcessingJob: vi.fn().mockResolvedValue(undefined),
    } as unknown as DocumentsQueueService;

    const extractor = {
      extractFromUrl: vi.fn(),
    } as unknown as WebContentExtractorService;

    const eventsService = new WebIngestionEventsService();

    const processor = new WebIngestionProcessor(
      configService,
      storageService,
      documentsRepo,
      chunksRepo,
      cachesRepo,
      docsQueue,
      extractor,
      eventsService,
    );

    return {
      processor,
      storageService,
      documentsRepo,
      chunksRepo,
      cachesRepo,
      docsQueue,
      extractor,
      eventsService,
    };
  }

  it('không tạo bản ghi Document rác khi trích xuất URL thất bại', async () => {
    const ctx = setupProcessor();
    await ctx.eventsService.createBatch({
      batchId: 'batch-1',
      conversationId: 'conv-1',
      userId: 'user-1',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      items: [
        {
          itemId: 'item-1',
          sourceUrl: basePayload.sourceUrl,
          canonicalUrl: basePayload.canonicalUrl,
          urlHash: basePayload.urlHash,
          domain: basePayload.domain,
          title: 'arxiv.org',
          status: 'queued',
          updatedAt: new Date().toISOString(),
        },
      ],
    });

    vi.mocked(ctx.extractor.extractFromUrl).mockRejectedValueOnce(
      new WebExtractionError('PAYWALL_OR_BOT_BLOCKED', 'Trang chặn bot.'),
    );

    await ctx.processor.processIngestJob(basePayload, {
      pollIntervalMs: 1,
      maxWaitMs: 50,
    });

    expect(ctx.documentsRepo.createDocument).not.toHaveBeenCalled();
    expect(ctx.storageService.uploadObjectBuffer).not.toHaveBeenCalled();
    const batch = await ctx.eventsService.getBatch('batch-1');
    expect(batch?.items[0].status).toBe('failed');
    expect(batch?.items[0].errorCode).toBe('PAYWALL_OR_BOT_BLOCKED');
  });

  it('Global Cache Hit: sao chép object R2 cô lập cho Document mới và fast-clone chunks từ tài liệu tham chiếu', async () => {
    const ctx = setupProcessor();
    await ctx.eventsService.createBatch({
      batchId: 'batch-1',
      conversationId: 'conv-1',
      userId: 'user-1',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      items: [
        {
          itemId: 'item-1',
          sourceUrl: basePayload.sourceUrl,
          canonicalUrl: basePayload.canonicalUrl,
          urlHash: basePayload.urlHash,
          domain: basePayload.domain,
          title: 'arxiv.org',
          status: 'queued',
          updatedAt: new Date().toISOString(),
        },
      ],
    });

    const cachedBuf = Buffer.from('# Attention\nClean markdown content');
    vi.mocked(ctx.cachesRepo.findValidByUrlHash).mockResolvedValueOnce({
      id: 'cache-1',
      url_hash: 'hash-1',
      canonical_url: basePayload.canonicalUrl,
      source_url: basePayload.sourceUrl,
      domain: 'arxiv.org',
      title: 'Attention Paper',
      mime_type: 'text/markdown',
      content_format: 'markdown',
      storage_key: 'web-cache/hash-1.md',
      file_hash: 'file-hash-abc',
      file_size: cachedBuf.length,
      page_count: 1,
      doc_metadata: { toc: [] },
      source_meta: null,
      reference_document_id: 'ref-doc-1',
      fetched_at: new Date(),
      expires_at: new Date(Date.now() + 86_400_000),
      hit_count: 1,
      created_at: new Date(),
      updated_at: new Date(),
    });

    vi.mocked(ctx.storageService.headObject).mockResolvedValueOnce({
      exists: true,
    });
    vi.mocked(ctx.storageService.getObjectBuffer).mockResolvedValueOnce(
      cachedBuf,
    );

    vi.mocked(ctx.documentsRepo.createDocument).mockImplementationOnce(
      async (input) =>
        ({
          ...input,
          file_size: Number(input.file_size),
        }) as unknown as Awaited<ReturnType<DocumentsRepoService['createDocument']>>,
    );

    vi.mocked(ctx.documentsRepo.findRawDocumentById).mockResolvedValueOnce({
      id: 'ref-doc-1',
      ocr_status: 'done',
      embed_status: 'done',
      file_hash: 'file-hash-abc',
      raw_text: '# Attention\nClean markdown content',
      page_count: 1,
    } as never);

    vi.mocked(ctx.chunksRepo.cloneChunksFromDocument).mockResolvedValueOnce(4);

    await ctx.processor.processIngestJob(basePayload, {
      pollIntervalMs: 1,
      maxWaitMs: 50,
    });

    // R2 key mới phải nằm trong users/user-1/conversations/conv-1/, tách biệt hoàn toàn khỏi web-cache/hash-1.md
    const uploadedKey = vi.mocked(ctx.storageService.uploadObjectBuffer).mock
      .calls[0][0];
    expect(uploadedKey).toMatch(/^users\/user-1\/conversations\/conv-1\//);
    expect(uploadedKey).not.toBe('web-cache/hash-1.md');

    expect(ctx.chunksRepo.cloneChunksFromDocument).toHaveBeenCalledWith(
      'ref-doc-1',
      expect.any(String),
    );
    expect(ctx.docsQueue.addProcessingJob).not.toHaveBeenCalled();

    const batch = await ctx.eventsService.getBatch('batch-1');
    expect(batch?.items[0].status).toBe('ready');
    expect(batch?.items[0].cachedFromGlobal).toBe(true);
  });

  it('thực hiện Soft Handoff (giữ Document & phát ready + backgroundIndexing) khi quá hạn chờ index mà RAG vẫn đang xử lý', async () => {
    const ctx = setupProcessor();
    await ctx.eventsService.createBatch({
      batchId: 'batch-1',
      conversationId: 'conv-1',
      userId: 'user-1',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      items: [
        {
          itemId: 'item-1',
          sourceUrl: basePayload.sourceUrl,
          canonicalUrl: basePayload.canonicalUrl,
          urlHash: basePayload.urlHash,
          domain: basePayload.domain,
          title: 'arxiv.org',
          status: 'queued',
          updatedAt: new Date().toISOString(),
        },
      ],
    });

    const mdBuf = Buffer.from('# Attention Paper\nLong extracted markdown body.');
    vi.mocked(ctx.extractor.extractFromUrl).mockResolvedValueOnce({
      kind: 'markdown',
      finalUrl: basePayload.sourceUrl,
      canonicalUrl: basePayload.canonicalUrl,
      domain: 'arxiv.org',
      title: 'Attention Paper',
      mimeType: 'text/markdown',
      contentFormat: 'markdown',
      buffer: mdBuf,
      markdownText: mdBuf.toString('utf-8'),
      fileHash: 'hash-md-1',
      fileSize: mdBuf.length,
      extractorUsed: 'fetch_docling_html',
      isCacheablePublic: true,
    });

    vi.mocked(ctx.documentsRepo.createDocument).mockImplementationOnce(
      async (input) =>
        ({
          ...input,
          file_size: Number(input.file_size),
        }) as unknown as Awaited<ReturnType<DocumentsRepoService['createDocument']>>,
    );

    vi.mocked(ctx.documentsRepo.findRawDocumentById).mockResolvedValue({
      id: 'doc-timeout',
      ocr_status: 'processing',
      embed_status: 'pending',
      processing_error: null,
      sync_error: null,
    } as never);

    await ctx.processor.processIngestJob(basePayload, {
      pollIntervalMs: 1,
      maxWaitMs: 5,
    });

    expect(ctx.documentsRepo.deleteDocument).not.toHaveBeenCalled();
    expect(ctx.storageService.deleteObject).not.toHaveBeenCalled();
    expect(ctx.cachesRepo.upsertCache).not.toHaveBeenCalled();

    const batch = await ctx.eventsService.getBatch('batch-1');
    expect(batch?.items[0].status).toBe('ready');
    expect(batch?.items[0].backgroundIndexing).toBe(true);
    expect(batch?.items[0].documentId).toBeDefined();
  });

  it('vẫn dọn Document và báo INDEXING_FAILED khi DocumentIngestionProcessor kết thúc với trạng thái failed', async () => {
    const ctx = setupProcessor();
    await ctx.eventsService.createBatch({
      batchId: 'batch-1',
      conversationId: 'conv-1',
      userId: 'user-1',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      items: [
        {
          itemId: 'item-1',
          sourceUrl: basePayload.sourceUrl,
          canonicalUrl: basePayload.canonicalUrl,
          urlHash: basePayload.urlHash,
          domain: basePayload.domain,
          title: 'arxiv.org',
          status: 'queued',
          updatedAt: new Date().toISOString(),
        },
      ],
    });

    const mdBuf = Buffer.from('# Broken PDF\nShort');
    vi.mocked(ctx.extractor.extractFromUrl).mockResolvedValueOnce({
      kind: 'markdown',
      finalUrl: basePayload.sourceUrl,
      canonicalUrl: basePayload.canonicalUrl,
      domain: 'arxiv.org',
      title: 'Broken PDF',
      mimeType: 'text/markdown',
      contentFormat: 'markdown',
      buffer: mdBuf,
      markdownText: mdBuf.toString('utf-8'),
      fileHash: 'hash-md-err',
      fileSize: mdBuf.length,
      extractorUsed: 'fetch_docling_html',
      isCacheablePublic: false,
    });

    vi.mocked(ctx.documentsRepo.createDocument).mockImplementationOnce(
      async (input) =>
        ({
          ...input,
          file_size: Number(input.file_size),
        }) as unknown as Awaited<ReturnType<DocumentsRepoService['createDocument']>>,
    );

    vi.mocked(ctx.documentsRepo.findRawDocumentById).mockResolvedValue({
      id: 'doc-failed',
      ocr_status: 'failed',
      embed_status: 'pending',
      processing_error: 'PDF corrupted',
      sync_error: null,
    } as never);

    await ctx.processor.processIngestJob(basePayload, {
      pollIntervalMs: 1,
      maxWaitMs: 5,
    });

    expect(ctx.documentsRepo.deleteDocument).toHaveBeenCalledTimes(1);
    expect(ctx.storageService.deleteObject).toHaveBeenCalledTimes(1);
    const batch = await ctx.eventsService.getBatch('batch-1');
    expect(batch?.items[0].status).toBe('failed');
    expect(batch?.items[0].errorCode).toBe('INDEXING_FAILED');
  });

  it('Cache Miss hoàn tất: chỉ upload & lưu WebSourceCache SAU KHI RAG index đạt done', async () => {
    const ctx = setupProcessor();
    await ctx.eventsService.createBatch({
      batchId: 'batch-1',
      conversationId: 'conv-1',
      userId: 'user-1',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      items: [
        {
          itemId: 'item-1',
          sourceUrl: basePayload.sourceUrl,
          canonicalUrl: basePayload.canonicalUrl,
          urlHash: basePayload.urlHash,
          domain: basePayload.domain,
          title: 'arxiv.org',
          status: 'queued',
          updatedAt: new Date().toISOString(),
        },
      ],
    });

    const mdBuf = Buffer.from('# Attention Paper\nLong extracted markdown body.');
    vi.mocked(ctx.extractor.extractFromUrl).mockResolvedValueOnce({
      kind: 'markdown',
      finalUrl: basePayload.sourceUrl,
      canonicalUrl: basePayload.canonicalUrl,
      domain: 'arxiv.org',
      title: 'Attention Paper',
      mimeType: 'text/markdown',
      contentFormat: 'markdown',
      buffer: mdBuf,
      markdownText: mdBuf.toString('utf-8'),
      fileHash: 'hash-md-1',
      fileSize: mdBuf.length,
      extractorUsed: 'fetch_docling_html',
      isCacheablePublic: true,
    });

    vi.mocked(ctx.documentsRepo.createDocument).mockImplementationOnce(
      async (input) =>
        ({
          ...input,
          file_size: Number(input.file_size),
        }) as unknown as Awaited<ReturnType<DocumentsRepoService['createDocument']>>,
    );

    vi.mocked(ctx.documentsRepo.findRawDocumentById).mockResolvedValueOnce({
      id: 'doc-ready',
      ocr_status: 'done',
      embed_status: 'done',
      page_count: 2,
      doc_metadata: { toc: [] },
      processing_error: null,
      sync_error: null,
    } as never);

    await ctx.processor.processIngestJob(basePayload, {
      pollIntervalMs: 1,
      maxWaitMs: 50,
    });

    expect(ctx.cachesRepo.upsertCache).toHaveBeenCalledWith(
      expect.objectContaining({
        urlHash: basePayload.urlHash,
        referenceDocumentId: expect.any(String),
        pageCount: 2,
      }),
    );

    const batch = await ctx.eventsService.getBatch('batch-1');
    expect(batch?.items[0].status).toBe('ready');
  });
});
