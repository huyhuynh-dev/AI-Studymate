import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { Prisma, WebSourceCache } from '../../generated/prisma/client.js';

export type WebSourceCacheRecord = Omit<WebSourceCache, 'file_size'> & {
  file_size: number;
};

export function serializeWebSourceCache(
  cache: WebSourceCache,
): WebSourceCacheRecord {
  return {
    ...cache,
    file_size: Number(cache.file_size),
  };
}

export interface UpsertWebSourceCacheInput {
  urlHash: string;
  canonicalUrl: string;
  sourceUrl: string;
  domain: string;
  title: string;
  mimeType: string;
  contentFormat: string;
  storageKey: string;
  fileHash: string;
  fileSize: number | bigint;
  pageCount?: number | null;
  docMetadata?: Prisma.InputJsonValue;
  sourceMeta?: Prisma.InputJsonValue;
  referenceDocumentId?: string | null;
  fetchedAt?: Date;
  expiresAt: Date;
}

@Injectable()
export class WebSourceCachesRepoService {
  constructor(private readonly prisma: PrismaService) {}

  async findValidByUrlHash(
    urlHash: string,
    now = new Date(),
  ): Promise<WebSourceCacheRecord | null> {
    const found = await this.prisma.webSourceCache.findFirst({
      where: {
        url_hash: urlHash,
        expires_at: {
          gt: now,
        },
      },
    });
    return found ? serializeWebSourceCache(found) : null;
  }

  async findByUrlHash(urlHash: string): Promise<WebSourceCacheRecord | null> {
    const found = await this.prisma.webSourceCache.findUnique({
      where: { url_hash: urlHash },
    });
    return found ? serializeWebSourceCache(found) : null;
  }

  async upsertCache(
    input: UpsertWebSourceCacheInput,
  ): Promise<WebSourceCacheRecord> {
    const fetchedAt = input.fetchedAt ?? new Date();
    const record = await this.prisma.webSourceCache.upsert({
      where: { url_hash: input.urlHash },
      create: {
        url_hash: input.urlHash,
        canonical_url: input.canonicalUrl,
        source_url: input.sourceUrl,
        domain: input.domain,
        title: input.title,
        mime_type: input.mimeType,
        content_format: input.contentFormat,
        storage_key: input.storageKey,
        file_hash: input.fileHash,
        file_size: BigInt(input.fileSize),
        page_count: input.pageCount ?? null,
        doc_metadata: input.docMetadata,
        source_meta: input.sourceMeta,
        reference_document_id: input.referenceDocumentId ?? null,
        fetched_at: fetchedAt,
        expires_at: input.expiresAt,
        hit_count: 1,
      },
      update: {
        canonical_url: input.canonicalUrl,
        source_url: input.sourceUrl,
        domain: input.domain,
        title: input.title,
        mime_type: input.mimeType,
        content_format: input.contentFormat,
        storage_key: input.storageKey,
        file_hash: input.fileHash,
        file_size: BigInt(input.fileSize),
        page_count: input.pageCount ?? null,
        doc_metadata: input.docMetadata,
        source_meta: input.sourceMeta,
        ...(input.referenceDocumentId !== undefined
          ? { reference_document_id: input.referenceDocumentId }
          : {}),
        fetched_at: fetchedAt,
        expires_at: input.expiresAt,
      },
    });
    return serializeWebSourceCache(record);
  }

  async incrementHitCount(urlHash: string): Promise<void> {
    await this.prisma.webSourceCache.updateMany({
      where: { url_hash: urlHash },
      data: {
        hit_count: { increment: 1 },
      },
    });
  }

  async updateReferenceDocumentId(
    urlHash: string,
    referenceDocumentId: string | null,
    docMetadata?: Prisma.InputJsonValue,
    pageCount?: number | null,
  ): Promise<void> {
    await this.prisma.webSourceCache.updateMany({
      where: { url_hash: urlHash },
      data: {
        reference_document_id: referenceDocumentId,
        ...(docMetadata !== undefined ? { doc_metadata: docMetadata } : {}),
        ...(pageCount !== undefined ? { page_count: pageCount } : {}),
      },
    });
  }

  async deleteExpired(now = new Date()): Promise<number> {
    const result = await this.prisma.webSourceCache.deleteMany({
      where: {
        expires_at: { lte: now },
      },
    });
    return result.count;
  }
}
