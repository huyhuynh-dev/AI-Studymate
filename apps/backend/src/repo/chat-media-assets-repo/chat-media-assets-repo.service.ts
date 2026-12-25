import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { ChatMediaAsset } from '../../generated/prisma/client.js';

export interface CreateChatMediaAssetInput {
  id?: string;
  userId: string;
  conversationId: string;
  storageKey: string;
  mimeType: string;
  prompt: string;
  modelName: string;
}

@Injectable()
export class ChatMediaAssetsRepoService {
  constructor(private readonly prisma: PrismaService) {}

  async createChatMediaAsset(
    input: CreateChatMediaAssetInput,
  ): Promise<ChatMediaAsset> {
    return await this.prisma.chatMediaAsset.create({
      data: {
        ...(input.id ? { id: input.id } : {}),
        user_id: input.userId,
        conversation_id: input.conversationId,
        storage_key: input.storageKey,
        mime_type: input.mimeType,
        prompt: input.prompt,
        model_name: input.modelName,
      },
    });
  }

  async findOwnedChatMediaById(
    mediaId: string,
    userId: string,
  ): Promise<ChatMediaAsset | null> {
    return await this.prisma.chatMediaAsset.findFirst({
      where: {
        id: mediaId,
        user_id: userId,
      },
    });
  }
}
