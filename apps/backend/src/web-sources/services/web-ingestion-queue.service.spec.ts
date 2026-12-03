import { BadRequestException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { ConfigService } from '@nestjs/config';
import type { ConversationsRepoService } from '../../repo/conversations-repo/conversations-repo.service.js';
import type { DocumentsRepoService } from '../../repo/documents-repo/documents-repo.service.js';
import { WebIngestionEventsService } from './web-ingestion-events.service.js';
import { WebIngestionQueueService } from './web-ingestion-queue.service.js';

describe('WebIngestionQueueService', () => {
  const userId = 'user-1';
  const conversationId = 'conv-1';

  function createService(overrides?: {
    existingWebCount?: number;
    existingDocs?: Array<{ id: string; file_name: string; canonical_url: string }>;
    maxBatchEnv?: string;
  }) {
    const configService = {
      get: vi.fn((key: string) => {
        if (key === 'WEB_SOURCE_MAX_BATCH_URLS') return overrides?.maxBatchEnv;
        if (key === 'WEB_SOURCE_MAX_PER_CONVERSATION') return '30';
        return undefined;
      }),
    } as unknown as ConfigService;

    const convRepo = {
      getConversationById: vi.fn().mockResolvedValue({
        id: conversationId,
        user_id: userId,
      }),
    } as unknown as ConversationsRepoService;

    const docsRepo = {
      countWebSourcesByConversation: vi
        .fn()
        .mockResolvedValue(overrides?.existingWebCount ?? 0),
      findByConversationAndCanonicalUrls: vi
        .fn()
        .mockResolvedValue(overrides?.existingDocs ?? []),
    } as unknown as DocumentsRepoService;

    const eventsService = new WebIngestionEventsService();
    return {
      service: new WebIngestionQueueService(
        configService,
        convRepo,
        docsRepo,
        eventsService,
      ),
      eventsService,
    };
  }

  it('mặc định cho phép nạp tới 20 URL/lượt (bao gồm chọn tất cả 12 kết quả) và tôn trọng giới hạn cấu hình qua env', async () => {
    const { service: defaultService } = createService();
    const twelveItems = Array.from({ length: 12 }, (_, idx) => ({
      url: `https://example.com/doc-${idx}`,
    }));
    const batchRes = await defaultService.enqueueBatch({
      userId,
      conversationId,
      items: twelveItems,
    });
    expect(batchRes.totalAccepted).toBe(12);

    const twentyOneItems = Array.from({ length: 21 }, (_, idx) => ({
      url: `https://example.com/over-${idx}`,
    }));
    await expect(
      defaultService.enqueueBatch({ userId, conversationId, items: twentyOneItems }),
    ).rejects.toBeInstanceOf(BadRequestException);

    const { service: cappedService } = createService({ maxBatchEnv: '10' });
    await expect(
      cappedService.enqueueBatch({ userId, conversationId, items: twelveItems }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('từ chối khi tổng số nguồn Web vượt quá giới hạn 30 nguồn/cuộc trò chuyện', async () => {
    const { service } = createService({ existingWebCount: 29 });

    await expect(
      service.enqueueBatch({
        userId,
        conversationId,
        items: [
          { url: 'https://example.com/a' },
          { url: 'https://example.com/b' },
        ],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('khử trùng lặp URL đã tồn tại trong cuộc trò chuyện và đánh dấu status duplicate', async () => {
    const { service } = createService({
      existingDocs: [
        {
          id: 'doc-99',
          file_name: 'React Docs.md',
          canonical_url: 'https://react.dev/learn',
        },
      ],
    });

    const res = await service.enqueueBatch({
      userId,
      conversationId,
      items: [
        { url: 'https://www.react.dev/learn/?utm_source=test' },
        { url: 'https://nextjs.org/docs' },
      ],
    });

    expect(res.duplicatesSkipped).toBe(1);
    expect(res.totalAccepted).toBe(1);
    expect(res.snapshot.items.find((i) => i.status === 'duplicate')?.documentId).toBe(
      'doc-99',
    );
    expect(res.snapshot.items.filter((i) => i.status === 'queued')).toHaveLength(1);
  });
});
