import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response as ExpressResponse } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { ConversationsRepoService } from '../repo/conversations-repo/conversations-repo.service.js';
import { DocumentsRepoService } from '../repo/documents-repo/documents-repo.service.js';
import { CheckWebUrlsDto } from './dto/check-web-urls.dto.js';
import { DiscoverWebSourcesDto } from './dto/discover-web-sources.dto.js';
import { IngestWebSourcesDto } from './dto/ingest-web-sources.dto.js';
import { canonicalizeUrl } from './helpers/canonical-url.helper.js';
import { WebDiscoveryService } from './services/web-discovery.service.js';
import { WebIngestionEventsService } from './services/web-ingestion-events.service.js';
import { WebIngestionQueueService } from './services/web-ingestion-queue.service.js';
import type { WebIngestSseEvent } from './web-sources.types.js';

@Controller('web-sources')
@UseGuards(JwtAuthGuard)
export class WebSourcesController {
  constructor(
    private readonly webDiscoveryService: WebDiscoveryService,
    private readonly webIngestionQueueService: WebIngestionQueueService,
    private readonly webIngestionEventsService: WebIngestionEventsService,
    private readonly conversationsRepo: ConversationsRepoService,
    private readonly documentsRepo: DocumentsRepoService,
  ) {}

  private getUserId(req: Request): string {
    if (!req.user) {
      throw new UnauthorizedException('Người dùng chưa được xác thực');
    }
    return (req.user as { userId: string }).userId;
  }

  private setupSseHeaders(res: ExpressResponse): void {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();
  }

  private writeSsePayload(res: ExpressResponse, payload: unknown): boolean {
    const resState = res as ExpressResponse & { closed?: boolean };
    if (res.writableEnded || res.destroyed || resState.closed) {
      return false;
    }
    try {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
      return true;
    } catch {
      return false;
    }
  }

  @Get('config')
  getWebSourcesConfig() {
    return {
      maxBatchUrls: this.webIngestionQueueService.maxBatchUrls,
      maxPerConversation: this.webIngestionQueueService.maxPerConversation,
    };
  }

  @Post('discover/stream')
  async discoverSourcesStream(
    @Req() req: Request,
    @Res() res: ExpressResponse,
    @Body() dto: DiscoverWebSourcesDto,
  ): Promise<void> {
    const userId = this.getUserId(req);
    const conversation = await this.conversationsRepo.getConversationById(
      dto.conversationId,
      userId,
    );
    if (!conversation) {
      throw new NotFoundException(
        'Không tìm thấy cuộc trò chuyện hoặc bạn không có quyền truy cập.',
      );
    }

    const abortController = new AbortController();

    const handleDisconnect = () => {
      if (!res.writableEnded) {
        abortController.abort();
      }
    };
    req.on('close', handleDisconnect);
    res.on?.('close', handleDisconnect);

    this.setupSseHeaders(res);

    const writeSse = (payload: unknown) => {
      if (abortController.signal.aborted) return;
      this.writeSsePayload(res, payload);
    };

    try {
      await this.webDiscoveryService.discoverSources(
        {
          userId,
          conversationId: dto.conversationId,
          query: dto.query,
          scope: dto.scope,
          language: dto.language,
        },
        writeSse,
        abortController.signal,
      );
    } catch (error: unknown) {
      const message =
        error instanceof Error
          ? error.message
          : 'Tìm kiếm nguồn Internet gặp sự cố.';
      writeSse({ type: 'error', message });
      writeSse({ type: 'done' });
    } finally {
      if (!res.writableEnded) {
        res.end();
      }
    }
  }

  @Post('ingest')
  @HttpCode(HttpStatus.ACCEPTED)
  async ingestWebSources(
    @Req() req: Request,
    @Body() dto: IngestWebSourcesDto,
  ) {
    const userId = this.getUserId(req);
    return await this.webIngestionQueueService.enqueueBatch({
      userId,
      conversationId: dto.conversationId,
      items: dto.items,
    });
  }

  @Get('batches/:batchId')
  async getBatchSnapshot(
    @Req() req: Request,
    @Param('batchId', new ParseUUIDPipe()) batchId: string,
  ) {
    const userId = this.getUserId(req);
    return await this.webIngestionQueueService.getBatchForUser(userId, batchId);
  }

  @Get('batches/:batchId/stream')
  async streamBatchProgress(
    @Req() req: Request,
    @Res() res: ExpressResponse,
    @Param('batchId', new ParseUUIDPipe()) batchId: string,
  ): Promise<void> {
    const userId = this.getUserId(req);
    const initialBatch = await this.webIngestionQueueService.getBatchForUser(
      userId,
      batchId,
    );

    this.setupSseHeaders(res);

    if (initialBatch.completedAt) {
      this.writeSsePayload(res, { type: 'snapshot', batch: initialBatch });
      this.writeSsePayload(res, { type: 'batch_completed', batch: initialBatch });
      if (!res.writableEnded) {
        res.end();
      }
      return;
    }

    let closed = false;
    let readyToEmit = false;
    const bufferedEvents: WebIngestSseEvent[] = [];
    let unsubscribe = () => {};
    let heartbeatTimer: ReturnType<typeof setInterval> | null = null;

    const cleanup = () => {
      if (closed) return;
      closed = true;
      unsubscribe();
      if (heartbeatTimer) {
        clearInterval(heartbeatTimer);
        heartbeatTimer = null;
      }
    };

    const handleDisconnect = () => {
      if (!res.writableEnded) {
        // Chỉ đóng listener SSE phía Client, KHÔNG hủy job BullMQ chạy nền
        cleanup();
      }
    };
    req.on('close', handleDisconnect);
    res.on?.('close', handleDisconnect);

    // Đăng ký lắng nghe TRƯỚC khi đọc lại snapshot để không bỏ lỡ batch_completed trong khe await
    unsubscribe = this.webIngestionEventsService.subscribe(
      batchId,
      (event) => {
        if (closed) return;
        if (!readyToEmit) {
          bufferedEvents.push(event);
          return;
        }
        const ok = this.writeSsePayload(res, event);
        if (!ok) {
          cleanup();
          return;
        }
        if (event.type === 'batch_completed') {
          cleanup();
          if (!res.writableEnded) {
            res.end();
          }
        }
      },
    );

    const latestBatch =
      (await this.webIngestionQueueService.getBatchForUser(userId, batchId)) ??
      initialBatch;

    if (closed) {
      return;
    }

    if (!this.writeSsePayload(res, { type: 'snapshot', batch: latestBatch })) {
      cleanup();
      return;
    }

    if (latestBatch.completedAt) {
      this.writeSsePayload(res, { type: 'batch_completed', batch: latestBatch });
      cleanup();
      if (!res.writableEnded) {
        res.end();
      }
      return;
    }

    readyToEmit = true;
    for (const bufferedEvent of bufferedEvents) {
      if (!this.writeSsePayload(res, bufferedEvent)) {
        cleanup();
        return;
      }
      if (bufferedEvent.type === 'batch_completed') {
        cleanup();
        if (!res.writableEnded) {
          res.end();
        }
        return;
      }
    }

    heartbeatTimer = setInterval(() => {
      const resState = res as ExpressResponse & { closed?: boolean };
      if (closed || res.writableEnded || res.destroyed || resState.closed) {
        cleanup();
        return;
      }
      try {
        res.write(': ping\n\n');
      } catch {
        cleanup();
      }
    }, 20_000);
  }

  @Post('batches/:batchId/items/:itemId/retry')
  async retryBatchItem(
    @Req() req: Request,
    @Param('batchId', new ParseUUIDPipe()) batchId: string,
    @Param('itemId', new ParseUUIDPipe()) itemId: string,
  ) {
    const userId = this.getUserId(req);
    return await this.webIngestionQueueService.retryBatchItem(
      userId,
      batchId,
      itemId,
    );
  }

  @Delete('batches/:batchId/items/:itemId')
  async removeBatchItem(
    @Req() req: Request,
    @Param('batchId', new ParseUUIDPipe()) batchId: string,
    @Param('itemId', new ParseUUIDPipe()) itemId: string,
  ) {
    const userId = this.getUserId(req);
    return await this.webIngestionQueueService.removeBatchItem(
      userId,
      batchId,
      itemId,
    );
  }

  @Post('check-urls')
  @HttpCode(HttpStatus.OK)
  async checkUrlsInConversation(
    @Req() req: Request,
    @Body() dto: CheckWebUrlsDto,
  ) {
    const userId = this.getUserId(req);
    const conversation = await this.conversationsRepo.getConversationById(
      dto.conversationId,
      userId,
    );
    if (!conversation) {
      throw new NotFoundException(
        'Không tìm thấy cuộc trò chuyện hoặc bạn không có quyền truy cập.',
      );
    }

    const urlPairs = dto.urls.map((raw) => ({
      raw,
      canonical: canonicalizeUrl(raw),
    }));
    const validCanonicals = Array.from(
      new Set(
        urlPairs
          .map((p) => p.canonical)
          .filter((c): c is string => Boolean(c)),
      ),
    );

    const existingDocs =
      await this.documentsRepo.findByConversationAndCanonicalUrls(
        dto.conversationId,
        userId,
        validCanonicals,
      );
    const docByCanonical = new Map(
      existingDocs
        .filter((d) => d.canonical_url)
        .map((d) => [d.canonical_url!, d]),
    );

    const matches: Record<
      string,
      {
        exists: boolean;
        canonicalUrl?: string;
        documentId?: string;
        fileName?: string;
      }
    > = {};

    for (const pair of urlPairs) {
      if (!pair.canonical) {
        matches[pair.raw] = { exists: false };
        continue;
      }
      const doc = docByCanonical.get(pair.canonical);
      const entry = doc
        ? {
            exists: true,
            canonicalUrl: pair.canonical,
            documentId: doc.id,
            fileName: doc.file_name,
          }
        : {
            exists: false,
            canonicalUrl: pair.canonical,
          };
      matches[pair.raw] = entry;
      matches[pair.canonical] = entry;
    }

    return { matches };
  }
}
