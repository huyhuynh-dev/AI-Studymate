import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { DocumentAsset, Prisma } from '../../generated/prisma/client.js';

export interface CreateDocumentAssetInput {
  chunkId?: string | null;
  assetType: string;
  selfRef?: string | null;
  pageNo?: number | null;
  bbox?: Prisma.InputJsonValue | null;
  storageKey: string;
  caption?: string | null;
  vlmDescription?: string | null;
}

export interface DocumentAssetWithDocument extends DocumentAsset {
  document: {
    id: string;
    user_id: string;
    conversation_id: string;
    file_name: string;
    mime_type: string;
  };
}

@Injectable()
export class DocumentAssetsRepoService {
  constructor(private readonly prisma: PrismaService) {}

  async findAssetsByDocumentId(documentId: string): Promise<DocumentAsset[]> {
    return await this.prisma.documentAsset.findMany({
      where: { document_id: documentId },
      orderBy: { created_at: 'asc' },
    });
  }

  async findAssetWithDocumentById(
    assetId: string,
    userId: string,
  ): Promise<DocumentAssetWithDocument | null> {
    return await this.prisma.documentAsset.findFirst({
      where: {
        id: assetId,
        document: {
          user_id: userId,
        },
      },
      include: {
        document: {
          select: {
            id: true,
            user_id: true,
            conversation_id: true,
            file_name: true,
            mime_type: true,
          },
        },
      },
    });
  }

  async hasAssetsInConversation(
    conversationId: string,
    userId: string,
  ): Promise<boolean> {
    const first = await this.prisma.documentAsset.findFirst({
      where: {
        document: {
          conversation_id: conversationId,
          user_id: userId,
        },
      },
      select: { id: true },
    });
    return first !== null;
  }

  /**
   * Xóa toàn bộ assets cũ của document và lưu danh sách assets mới trong 1 transaction (idempotent).
   */
  async replaceDocumentAssets(
    documentId: string,
    assets: CreateDocumentAssetInput[],
  ): Promise<DocumentAsset[]> {
    return await this.prisma.$transaction(async (tx) => {
      await tx.documentAsset.deleteMany({
        where: { document_id: documentId },
      });

      const created: DocumentAsset[] = [];
      for (const item of assets) {
        const asset = await tx.documentAsset.create({
          data: {
            document_id: documentId,
            chunk_id: item.chunkId ?? null,
            asset_type: item.assetType.slice(0, 50),
            self_ref: item.selfRef ? item.selfRef.slice(0, 100) : null,
            page_no: item.pageNo ?? null,
            bbox: item.bbox ?? Prisma.DbNull,
            storage_key: item.storageKey,
            caption: item.caption ?? null,
            vlm_description: item.vlmDescription ?? null,
          },
        });
        created.push(asset);
      }
      return created;
    });
  }

  /**
   * Liên kết chunk_id cho các bản ghi document_assets dựa trên self_ref (ví dụ "#/pictures/0").
   */
  async linkAssetsToChunksBySelfRef(
    documentId: string,
    selfRefToChunkId: ReadonlyMap<string, string>,
  ): Promise<void> {
    if (selfRefToChunkId.size === 0) {
      return;
    }

    await this.prisma.$transaction(async (tx) => {
      for (const [selfRef, chunkId] of selfRefToChunkId.entries()) {
        await tx.documentAsset.updateMany({
          where: {
            document_id: documentId,
            self_ref: selfRef,
          },
          data: {
            chunk_id: chunkId,
          },
        });
      }
    });
  }

  /**
   * Liên kết chunk_id trực tiếp theo id của bản ghi document_assets (dùng cho kết nối đa tầng).
   */
  async linkAssetsToChunksById(
    documentId: string,
    assetIdToChunkId: ReadonlyMap<string, string>,
  ): Promise<void> {
    if (assetIdToChunkId.size === 0) {
      return;
    }

    await this.prisma.$transaction(async (tx) => {
      for (const [assetId, chunkId] of assetIdToChunkId.entries()) {
        await tx.documentAsset.updateMany({
          where: {
            id: assetId,
            document_id: documentId,
          },
          data: {
            chunk_id: chunkId,
          },
        });
      }
    });
  }
}
