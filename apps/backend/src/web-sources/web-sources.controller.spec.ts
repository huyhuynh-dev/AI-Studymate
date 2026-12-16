import { NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { Request, Response } from 'express';
import type { ConversationsRepoService } from '../repo/conversations-repo/conversations-repo.service.js';
import type { DocumentsRepoService } from '../repo/documents-repo/documents-repo.service.js';
import type { WebDiscoveryService } from './services/web-discovery.service.js';
import type { WebIngestionEventsService } from './services/web-ingestion-events.service.js';
import type { WebIngestionQueueService } from './services/web-ingestion-queue.service.js';
import { WebSourcesController } from './web-sources.controller.js';

describe('WebSourcesController', () => {
  const userReq = {
    user: { userId: 'user-1' },
    on: vi.fn(),
  } as unknown as Request;

  function createController() {
    const discovery = {
      discoverSources: vi.fn(),
    } as unknown as WebDiscoveryService;
    const queue = {
      maxBatchUrls: 20,
      maxPerConversation: 30,
      enqueueBatch: vi.fn(),
      getBatchForUser: vi.fn(),
      retryBatchItem: vi.fn(),
      removeBatchItem: vi.fn(),
    } as unknown as WebIngestionQueueService;
    const events = {
      subscribe: vi.fn().mockReturnValue(() => {}),
    } as unknown as WebIngestionEventsService;
    const convRepo = {
      getConversationById: vi.fn().mockResolvedValue({ id: 'conv-1', user_id: 'user-1' }),
    } as unknown as ConversationsRepoService;
    const docsRepo = {
      findByConversationAndCanonicalUrls: vi.fn().mockResolvedValue([
        {
          id: 'doc-1',
          file_name: 'React Docs.md',
          canonical_url: 'https://react.dev/learn',
        },
      ]),
    } as unknown as DocumentsRepoService;

    return {
      controller: new WebSourcesController(
        discovery,
        queue,
        events,
        convRepo,
        docsRepo,
      ),
      discovery,
      queue,
      events,
      convRepo,
    };
  }

  it('checkUrlsInConversation ánh xạ đúng URL gốc lẫn URL đã chuẩn hóa', async () => {
    const { controller } = createController();
    const res = await controller.checkUrlsInConversation(userReq, {
      conversationId: 'conv-1',
      urls: [
        'https://www.react.dev/learn?utm_source=chat',
        'https://vuejs.org/guide',
      ],
    });

    expect(
      res.matches['https://www.react.dev/learn?utm_source=chat']?.exists,
    ).toBe(true);
    expect(res.matches['https://react.dev/learn']?.documentId).toBe('doc-1');
    expect(res.matches['https://vuejs.org/guide']?.exists).toBe(false);
  });

  it('streamBatchProgress phát snapshot và đóng SSE ngay nếu batch đã hoàn tất', async () => {
    const { controller, queue } = createController();
    vi.mocked(queue.getBatchForUser).mockResolvedValueOnce({
      batchId: 'batch-1',
      conversationId: 'conv-1',
      userId: 'user-1',
      createdAt: '2026-12-03T00:00:00Z',
      updatedAt: '2026-12-03T00:01:00Z',
      completedAt: '2026-12-03T00:01:00Z',
      items: [],
    });

    const written: string[] = [];
    const mockRes = {
      writableEnded: false,
      setHeader: vi.fn(),
      flushHeaders: vi.fn(),
      write: vi.fn((chunk: string) => written.push(chunk)),
      end: vi.fn(),
    } as unknown as Response;

    await controller.streamBatchProgress(userReq, mockRes, 'batch-1');
    expect(written.some((w) => w.includes('"type":"snapshot"'))).toBe(true);
    expect(written.some((w) => w.includes('"type":"batch_completed"'))).toBe(true);
    expect(mockRes.end).toHaveBeenCalledTimes(1);
  });

  it('getWebSourcesConfig trả đúng giới hạn maxBatchUrls và maxPerConversation', () => {
    const { controller } = createController();
    expect(controller.getWebSourcesConfig()).toEqual({
      maxBatchUrls: 20,
      maxPerConversation: 30,
    });
  });

  it('discoverSourcesStream từ chối 404 trước khi ghi header SSE nếu conversation không tồn tại', async () => {
    const { controller, convRepo } = createController();
    vi.mocked(convRepo.getConversationById).mockResolvedValueOnce(null);

    const mockRes = {
      writableEnded: false,
      setHeader: vi.fn(),
      flushHeaders: vi.fn(),
      write: vi.fn(),
      end: vi.fn(),
      on: vi.fn(),
    } as unknown as Response;

    await expect(
      controller.discoverSourcesStream(userReq, mockRes, {
        conversationId: 'conv-missing',
        query: 'Transformer paper',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);

    expect(mockRes.setHeader).not.toHaveBeenCalled();
  });

  it('streamBatchProgress phát snapshot và đóng SSE nếu batch vừa hoàn tất trong lúc đọc snapshot sau subscribe', async () => {
    const { controller, queue, events } = createController();
    vi.mocked(queue.getBatchForUser)
      .mockResolvedValueOnce({
        batchId: 'batch-2',
        conversationId: 'conv-1',
        userId: 'user-1',
        createdAt: '2026-12-03T00:00:00Z',
        updatedAt: '2026-12-03T00:00:10Z',
        items: [],
      })
      .mockResolvedValueOnce({
        batchId: 'batch-2',
        conversationId: 'conv-1',
        userId: 'user-1',
        createdAt: '2026-12-03T00:00:00Z',
        updatedAt: '2026-12-03T00:01:00Z',
        completedAt: '2026-12-03T00:01:00Z',
        items: [],
      });

    const written: string[] = [];
    const mockRes = {
      writableEnded: false,
      setHeader: vi.fn(),
      flushHeaders: vi.fn(),
      write: vi.fn((chunk: string) => written.push(chunk)),
      end: vi.fn(),
      on: vi.fn(),
    } as unknown as Response;

    await controller.streamBatchProgress(userReq, mockRes, 'batch-2');
    expect(events.subscribe).toHaveBeenCalledTimes(1);
    expect(written.some((w) => w.includes('"type":"batch_completed"'))).toBe(true);
    expect(mockRes.end).toHaveBeenCalledTimes(1);
  });
});
