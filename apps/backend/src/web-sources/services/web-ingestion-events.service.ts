import { EventEmitter } from 'node:events';
import { Injectable, Logger, Optional } from '@nestjs/common';
import { RedisService } from '../../redis/redis.service.js';
import type {
  WebIngestBatchItem,
  WebIngestBatchSnapshot,
  WebIngestSseEvent,
} from '../web-sources.types.js';

const BATCH_TTL_SECONDS = 24 * 60 * 60;
const TERMINAL_ITEM_STATUSES = new Set(['ready', 'duplicate', 'failed']);

@Injectable()
export class WebIngestionEventsService {
  private readonly logger = new Logger(WebIngestionEventsService.name);
  private readonly emitter = new EventEmitter();
  private readonly memoryFallback = new Map<string, WebIngestBatchSnapshot>();
  private readonly batchLocks = new Map<string, Promise<unknown>>();

  constructor(@Optional() private readonly redisService?: RedisService) {
    this.emitter.setMaxListeners(200);
  }

  private getRedisKey(batchId: string): string {
    return `web_ingest:batch:${batchId}`;
  }

  private async runSerialized<T>(
    batchId: string,
    task: () => Promise<T>,
  ): Promise<T> {
    const previous = this.batchLocks.get(batchId) ?? Promise.resolve();
    const current = previous.then(task, task);
    const tracked = current.finally(() => {
      if (this.batchLocks.get(batchId) === tracked) {
        this.batchLocks.delete(batchId);
      }
    });
    this.batchLocks.set(batchId, tracked);
    return current;
  }

  private async saveSnapshot(snapshot: WebIngestBatchSnapshot): Promise<void> {
    this.memoryFallback.set(snapshot.batchId, snapshot);
    if (this.redisService) {
      await this.redisService
        .set(
          this.getRedisKey(snapshot.batchId),
          JSON.stringify(snapshot),
          BATCH_TTL_SECONDS,
        )
        .catch((err: unknown) => {
          const reason = err instanceof Error ? err.message : String(err);
          this.logger.warn(
            `[WebIngestionEvents] Không thể ghi Redis batch [${snapshot.batchId}]: ${reason}`,
          );
        });
    }
  }

  async createBatch(snapshot: WebIngestBatchSnapshot): Promise<void> {
    await this.runSerialized(snapshot.batchId, async () => {
      await this.saveSnapshot(snapshot);
    });
  }

  async getBatch(batchId: string): Promise<WebIngestBatchSnapshot | null> {
    if (this.redisService) {
      try {
        const raw = await this.redisService.get(this.getRedisKey(batchId));
        if (raw) {
          const parsed = JSON.parse(raw) as WebIngestBatchSnapshot;
          this.memoryFallback.set(batchId, parsed);
          return parsed;
        }
      } catch (err: unknown) {
        const reason = err instanceof Error ? err.message : String(err);
        this.logger.warn(
          `[WebIngestionEvents] Lỗi đọc Redis batch [${batchId}]: ${reason}`,
        );
      }
    }
    return this.memoryFallback.get(batchId) ?? null;
  }

  async updateBatchItem(
    batchId: string,
    itemId: string,
    patch: Partial<WebIngestBatchItem>,
  ): Promise<WebIngestBatchSnapshot | null> {
    return await this.runSerialized(batchId, async () => {
      const current = await this.getBatch(batchId);
      if (!current) return null;

      const nowIso = new Date().toISOString();
      let updatedItem: WebIngestBatchItem | null = null;
      const nextItems = current.items.map((item) => {
        if (item.itemId !== itemId) return item;
        updatedItem = {
          ...item,
          ...patch,
          updatedAt: nowIso,
        };
        return updatedItem;
      });

      if (!updatedItem) {
        return current;
      }

      const allTerminal = nextItems.every((item) =>
        TERMINAL_ITEM_STATUSES.has(item.status),
      );
      const nextSnapshot: WebIngestBatchSnapshot = {
        ...current,
        updatedAt: nowIso,
        completedAt: allTerminal ? (current.completedAt ?? nowIso) : undefined,
        items: nextItems,
      };

      await this.saveSnapshot(nextSnapshot);

      this.emitter.emit(batchId, {
        type: 'item_updated',
        batchId,
        item: updatedItem,
      } satisfies WebIngestSseEvent);

      if (allTerminal) {
        this.emitter.emit(batchId, {
          type: 'batch_completed',
          batch: nextSnapshot,
        } satisfies WebIngestSseEvent);
      }

      return nextSnapshot;
    });
  }

  async removeBatchItem(
    batchId: string,
    itemId: string,
  ): Promise<WebIngestBatchSnapshot | null> {
    return await this.runSerialized(batchId, async () => {
      const current = await this.getBatch(batchId);
      if (!current) return null;

      const nowIso = new Date().toISOString();
      const nextItems = current.items.filter((item) => item.itemId !== itemId);
      const allTerminal = nextItems.every((item) =>
        TERMINAL_ITEM_STATUSES.has(item.status),
      );

      const nextSnapshot: WebIngestBatchSnapshot = {
        ...current,
        updatedAt: nowIso,
        completedAt: allTerminal ? (current.completedAt ?? nowIso) : undefined,
        items: nextItems,
      };

      await this.saveSnapshot(nextSnapshot);
      this.emitter.emit(batchId, {
        type: 'snapshot',
        batch: nextSnapshot,
      } satisfies WebIngestSseEvent);

      if (allTerminal) {
        this.emitter.emit(batchId, {
          type: 'batch_completed',
          batch: nextSnapshot,
        } satisfies WebIngestSseEvent);
      }

      return nextSnapshot;
    });
  }

  subscribe(
    batchId: string,
    listener: (event: WebIngestSseEvent) => void,
  ): () => void {
    this.emitter.on(batchId, listener);
    return () => {
      this.emitter.off(batchId, listener);
    };
  }
}
