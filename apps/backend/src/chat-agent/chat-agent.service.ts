import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { createIdGenerator, type UIMessage } from 'ai';
import { ChatAgentRepoService } from '../repo/chat-agent-repo/chat-agent-repo.service.js';
import { DocumentsRepoService } from '../repo/documents-repo/documents-repo.service.js';
import { DocumentAssetsRepoService } from '../repo/document-assets-repo/document-assets-repo.service.js';
import { ChatMediaAssetsRepoService } from '../repo/chat-media-assets-repo/chat-media-assets-repo.service.js';
import { StorageService } from '../storage/storage.service.js';
import { AiService } from '../ai/ai.service.js';
import { ChatAgentAiService } from '../ai/chat-agent-ai.service.js';
import { VisionService } from '../ai/vision.service.js';
import {
  detectImageMimeTypeFromBytes,
  extensionForImageMimeType,
} from '../ai/models/cloudflare-workers-ai-image.model.js';
import { DocumentsService } from '../documents/documents.service.js';
import { RetrievalService } from '../documents/services/retrieval.service.js';
import {
  SuperDocRuntimeService,
  asSuperDocReceipt,
  didSuperDocReceiptMutate,
  extractSuperDocSdkError,
  type SuperDocAgentChangeMode,
} from '../documents/services/superdoc-runtime.service.js';
import { createSuperDocRunProgress } from '../documents/services/superdoc-run-progress.helper.js';
import {
  commitServerTextStream,
  filterToolkitPerformActionTool,
  type ValidatedStreamTextArgs,
} from '../documents/services/superdoc-stream-text.helper.js';
import {
  createServerCollaborationTextStream,
  createStreamUpdateBuffer,
  partialTextArguments,
  type CollaborativeDocumentHandleLike,
  type ServerCollaborationTextStream,
  type ServerStreamUpdateBuffer,
} from '../documents/services/superdoc-server-text-stream.js';
import { SuperDocCollaborationService } from '../documents/collaboration/superdoc-collaboration.service.js';
import type {
  DocumentImageAssetItem,
  GenerateIllustrationImageToolInput,
  GenerateIllustrationImageToolOutput,
  InspectDocumentImageToolInput,
  InspectDocumentImageToolOutput,
  SuperDocStreamTextLiveHandlers,
} from '../ai/tools/types.js';
import { SummariesService } from '../summaries/summaries.service.js';
import { CanvasArtifactsService } from '../canvas-artifacts/canvas-artifacts.service.js';
import { serializeBlockNoteToMarkdown } from '../common/utils/blocknote-markdown.helper.js';
import { FlashcardAiManageService } from '../deck-flashcard/flashcard-ai-manage.service.js';
import { QuizService } from '../quiz/quiz.service.js';
import { QuestionTypeEnum } from '../generated/prisma/client.js';
import { TavilyService } from '../search/tavily.service.js';
import {
  SummaryLength,
  SummaryMode,
  SummaryScope,
} from '../summaries/dto/create-summary.dto.js';
import { CreateChatSessionDto } from './dto/create-chat-session.dto.js';
import { UpdateChatSessionDto } from './dto/update-chat-session.dto.js';
import { GenerateSuggestionsDto } from './dto/generate-suggestions.dto.js';
import type { WorkspaceUiContextDto } from './dto/ui-context.dto.js';
import { WorkspaceContextHydratorService } from './workspace-context-hydrator.service.js';
import {
  WorkspaceL2ReadService,
  type WorkspaceL2ReadContext,
} from './workspace-l2-read.service.js';
import {
  WorkspaceSyncChannel,
  pipeWorkspaceSyncIntoUIMessageStream,
} from './workspace-sync.channel.js';
import type { AgentStatusEvent } from './workspace-sync.types.js';
import { resolveArtifactSourceTarget } from '../ai/utils/clarification-policy.helper.js';
import { AgentActionAuditService } from './agent-action-audit.service.js';
import {
  WorkspaceMutationService,
  type WorkspaceMutationContext,
} from './workspace-mutation.service.js';
import {
  MAX_TRANSCRIPTION_AUDIO_BYTES,
  TranscriptionAiService,
} from '../ai/transcription-ai.service.js';
import type { TranscribeAudioDto } from './dto/transcribe-audio.dto.js';

export interface ResolvedChatConfig {
  modelName: string;
  temperature: number;
  maxOutputTokens: number;
  topK: number;
}

export function resolveChatConfig(
  modelId?: string,
  effort?: string,
): ResolvedChatConfig {
  const trimmedModelId = modelId?.trim();
  const isLow = effort === 'low';
  const isHigh = effort === 'high' || effort === 'extra' || effort === 'max';

  // Hỗ trợ truyền trực tiếp model alias dạng provider/model (vd: oc-colab/gpt-oss:120b cho benchmark)
  if (trimmedModelId && trimmedModelId.includes('/')) {
    return {
      modelName: trimmedModelId,
      temperature: 0.2,
      maxOutputTokens: isLow ? 1024 : isHigh ? 4096 : 3072,
      topK: isLow ? 5 : isHigh ? 12 : 8,
    };
  }

  // 1. Phân giải base model
  let baseModel = 'cx/gpt-6-luna'; // Default: StudyMate Standar
  if (trimmedModelId === 'studymate-flash') {
    baseModel = 'cx/gpt-5.6-luna';
  } else if (trimmedModelId === 'studymate-pro') {
    baseModel = 'cx/gpt-5.6-terra';
  }

  // 2. Phân giải effort & params
  let suffix = '-medium';
  let temperature = 0.2;
  let maxOutputTokens = 2048;
  let topK = 8;

  if (isLow) {
    suffix = '-low';
    temperature = 0.2;
    maxOutputTokens = 1024;
    topK = 5;
  } else if (isHigh) {
    suffix = '-high';
    temperature = 0.2;
    maxOutputTokens = 4096;
    topK = 12;
  }

  return {
    modelName: `${baseModel}${suffix}`,
    temperature,
    maxOutputTokens,
    topK,
  };
}

const MAX_INSPECT_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Injectable()
export class ChatAgentService {
  constructor(
    private readonly chatAgentRepo: ChatAgentRepoService,
    private readonly chatAgentAiService: ChatAgentAiService,
    private readonly retrievalService: RetrievalService,
    @Optional() private readonly summariesService?: SummariesService,
    @Optional() private readonly documentsRepo?: DocumentsRepoService,
    @Optional() private readonly tavilyService?: TavilyService,
    @Optional() private readonly flashcardAiManageService?: FlashcardAiManageService,
    @Optional() private readonly quizService?: QuizService,
    @Optional() private readonly superdocRuntimeService?: SuperDocRuntimeService,
    @Optional() private readonly superdocCollaborationService?: SuperDocCollaborationService,
    @Optional() private readonly workspaceContextHydrator?: WorkspaceContextHydratorService,
    @Optional() private readonly workspaceL2ReadService?: WorkspaceL2ReadService,
    @Optional() private readonly agentActionAuditService?: AgentActionAuditService,
    @Optional() private readonly workspaceMutationService?: WorkspaceMutationService,
    @Optional() private readonly transcriptionAiService?: TranscriptionAiService,
    @Optional() private readonly documentAssetsRepo?: DocumentAssetsRepoService,
    @Optional() private readonly documentsService?: DocumentsService,
    @Optional() private readonly visionService?: VisionService,
    @Optional() private readonly chatMediaAssetsRepo?: ChatMediaAssetsRepoService,
    @Optional() private readonly storageService?: StorageService,
    @Optional() private readonly aiService?: AiService,
    @Optional() private readonly canvasArtifactsService?: CanvasArtifactsService,
  ) {}

  async getChatMediaBinary(
    userId: string,
    mediaId: string,
  ): Promise<{ buffer: Buffer; contentType: string; etag: string }> {
    if (!this.chatMediaAssetsRepo || !this.storageService) {
      throw new ServiceUnavailableException(
        'Dịch vụ lưu trữ hình ảnh AI chưa sẵn sàng.',
      );
    }

    const media = await this.chatMediaAssetsRepo.findOwnedChatMediaById(
      mediaId,
      userId,
    );
    if (!media || !media.storage_key) {
      throw new NotFoundException(
        'Không tìm thấy hình ảnh AI hoặc bạn không có quyền truy cập.',
      );
    }

    const buffer = await this.storageService.getObjectBuffer(media.storage_key);
    const contentType = media.mime_type || detectImageMimeTypeFromBytes(buffer);
    const etag = `"${createHash('sha256').update(buffer).digest('hex').slice(0, 32)}"`;

    return { buffer, contentType, etag };
  }

  private async handleGenerateIllustrationImage(
    userId: string,
    conversationId: string,
    input: GenerateIllustrationImageToolInput,
    abortSignal?: AbortSignal,
  ): Promise<GenerateIllustrationImageToolOutput> {
    if (
      !this.aiService ||
      !this.aiService.isImageGenerationEnabled() ||
      !this.storageService ||
      !this.chatMediaAssetsRepo
    ) {
      return {
        found: false,
        imageRef: '',
        prompt: input.prompt,
        alt: input.alt,
        message:
          'Tính năng tạo ảnh AI chưa được cấu hình token (CLOUDFLARE_AI_API_TOKEN). Bạn có thể minh họa bằng sơ đồ Mermaid hoặc SVG.',
      };
    }

    const timeoutController = new AbortController();
    const timeoutId = setTimeout(() => timeoutController.abort(), 45_000);
    const effectiveSignal = abortSignal
      ? AbortSignal.any([abortSignal, timeoutController.signal])
      : timeoutController.signal;

    try {
      const generated = await this.aiService.generateImageForFeature({
        prompt: input.prompt,
        steps: input.steps,
        seed: input.seed,
        abortSignal: effectiveSignal,
      });

      if (effectiveSignal.aborted) {
        return {
          found: false,
          imageRef: '',
          prompt: input.prompt,
          alt: input.alt,
          message: 'Yêu cầu tạo hình ảnh AI đã bị hủy hoặc quá thời gian chờ.',
        };
      }

      const buffer = Buffer.from(generated.image.uint8Array);
      if (buffer.byteLength === 0) {
        return {
          found: false,
          imageRef: '',
          prompt: input.prompt,
          alt: input.alt,
          message: 'Model tạo ảnh trả về dữ liệu trống.',
        };
      }

      const mimeType = detectImageMimeTypeFromBytes(buffer);
      const ext = extensionForImageMimeType(mimeType);
      const mediaId = randomUUID();
      const storageKey = `users/${userId}/conversations/${conversationId}/generated/${mediaId}.${ext}`;

      await this.storageService.uploadObjectBuffer(
        storageKey,
        buffer,
        mimeType,
      );

      await this.chatMediaAssetsRepo.createChatMediaAsset({
        id: mediaId,
        userId,
        conversationId,
        storageKey,
        mimeType,
        prompt: input.prompt.slice(0, 2000),
        modelName: generated.modelName,
      });

      return {
        found: true,
        imageRef: 'gen1',
        assetId: mediaId,
        prompt: input.prompt,
        alt: input.alt,
        modelName: generated.modelName,
        mimeType,
        previewUrl: `/api/proxy/chat-agent/media/${mediaId}`,
      };
    } catch (error: unknown) {
      const message =
        timeoutController.signal.aborted && !abortSignal?.aborted
          ? 'Quá thời gian tạo hình ảnh AI (45s).'
          : error instanceof Error
            ? error.message
            : String(error);
      console.warn(
        `[ChatAgentService] handleGenerateIllustrationImage failed: ${message}`,
      );
      return {
        found: false,
        imageRef: '',
        prompt: input.prompt,
        alt: input.alt,
        message: `Không thể tạo hình ảnh AI lúc này: ${message}`,
      };
    } finally {
      clearTimeout(timeoutId);
    }
  }

  private async handleInspectDocumentImage(
    userId: string,
    conversationId: string,
    input: InspectDocumentImageToolInput,
    resolvedAsset: DocumentImageAssetItem | undefined,
    abortSignal?: AbortSignal,
  ): Promise<InspectDocumentImageToolOutput> {
    if (
      !this.documentAssetsRepo ||
      !this.documentsService ||
      !this.visionService
    ) {
      return {
        found: false,
        imageRef: input.imageRef,
        question: input.question,
        message: 'Tính năng đọc trực tiếp hình ảnh chưa được kích hoạt.',
      };
    }

    const candidateAssetId =
      resolvedAsset?.assetId ||
      (UUID_REGEX.test(input.imageRef.trim()) ? input.imageRef.trim() : '');
    if (!candidateAssetId) {
      return {
        found: false,
        imageRef: input.imageRef,
        question: input.question,
        message: `Không tìm thấy mã hình ảnh "${input.imageRef}" trong ngữ cảnh lượt này. Hãy tra cứu tài liệu trước để lấy mã [imgX].`,
      };
    }

    const assetRecord = await this.documentAssetsRepo.findAssetWithDocumentById(
      candidateAssetId,
      userId,
    );
    if (
      !assetRecord ||
      assetRecord.document.conversation_id !== conversationId
    ) {
      return {
        found: false,
        imageRef: input.imageRef,
        question: input.question,
        message:
          'Không tìm thấy hình ảnh trong phiên học hiện tại hoặc bạn không có quyền truy cập.',
      };
    }

    const { buffer, contentType } =
      await this.documentsService.getDocumentAssetBinary(
        userId,
        assetRecord.id,
      );

    if (buffer.byteLength > MAX_INSPECT_IMAGE_BYTES) {
      return {
        found: false,
        imageRef: input.imageRef,
        assetId: assetRecord.id,
        question: input.question,
        message:
          'Hình ảnh vượt quá giới hạn 10 MB để đọc trực tiếp bằng Vision AI. Vui lòng dựa trên mô tả văn bản sẵn có.',
      };
    }

    if (!contentType.toLowerCase().startsWith('image/')) {
      return {
        found: false,
        imageRef: input.imageRef,
        assetId: assetRecord.id,
        question: input.question,
        message: `Định dạng tệp (${contentType}) không phải hình ảnh hợp lệ.`,
      };
    }

    const visionRes = await this.visionService.inspectImageForQuestion({
      imageBuffer: buffer,
      mimeType: contentType,
      question: input.question,
      caption: assetRecord.caption,
      existingDescription: assetRecord.vlm_description,
      fileName: assetRecord.document.file_name,
      pageNo: assetRecord.page_no,
      assetType: assetRecord.asset_type,
      abortSignal,
      timeoutMs: 25_000,
    });

    return {
      found: true,
      imageRef: resolvedAsset?.imageRef || input.imageRef,
      assetId: assetRecord.id,
      documentId: assetRecord.document_id,
      fileName: assetRecord.document.file_name,
      pageNo: assetRecord.page_no,
      assetType: assetRecord.asset_type,
      caption: assetRecord.caption,
      question: input.question,
      answer: visionRes.answer,
      previewUrl: `/api/proxy/documents/assets/${assetRecord.id}`,
    };
  }

  async transcribeAudio(
    _userId: string,
    dto: TranscribeAudioDto,
    abortSignal?: AbortSignal,
  ) {
    if (!this.transcriptionAiService) {
      throw new ServiceUnavailableException(
        'Dịch vụ chuyển đổi giọng nói chưa sẵn sàng.',
      );
    }

    const cleanBase64 = dto.audioBase64
      .replace(/^data:[^;]+;base64,/, '')
      .trim();
    if (!cleanBase64 || !/^[A-Za-z0-9+/=]+$/.test(cleanBase64)) {
      throw new BadRequestException('Dữ liệu âm thanh base64 không hợp lệ.');
    }

    const audioBuffer = Buffer.from(cleanBase64, 'base64');
    if (audioBuffer.byteLength === 0) {
      throw new BadRequestException('Dữ liệu âm thanh trống.');
    }
    if (audioBuffer.byteLength > MAX_TRANSCRIPTION_AUDIO_BYTES) {
      throw new BadRequestException(
        'Tệp âm thanh vượt quá giới hạn tối đa 10 MB.',
      );
    }

    return this.transcriptionAiService.transcribe({
      audioBuffer,
      mimeType: dto.mimeType,
      language: dto.language,
      abortSignal,
    });
  }

  async listConversationAgentActions(userId: string, conversationId: string) {
    if (!this.agentActionAuditService) {
      return [];
    }
    return this.agentActionAuditService.listRecentActions(
      userId,
      conversationId,
      20,
    );
  }

  async undoAgentAction(userId: string, actionLogId: string) {
    if (!this.agentActionAuditService) {
      throw new Error('AgentActionAuditService chưa được khởi tạo');
    }
    return this.agentActionAuditService.undoAction(userId, actionLogId);
  }

  async createChatSession(
    userId: string,
    conversationId: string,
    data: CreateChatSessionDto,
  ) {
    return this.chatAgentRepo.createChatSession(
      {
        conversation_id: conversationId,
        title: data.title,
      },
      userId,
    );
  }

  async getChatSessionsByConversationId(
    userId: string,
    conversationId: string,
  ) {
    return this.chatAgentRepo.getChatSessionsByConversationId(
      conversationId,
      userId,
    );
  }

  async getChatSessionById(userId: string, chatSessionId: string) {
    const chatSession = await this.chatAgentRepo.getChatSessionById(
      chatSessionId,
      userId,
    );
    if (!chatSession) {
      throw new NotFoundException(
        'Không tìm thấy phiên trò chuyện hoặc bạn không có quyền truy cập',
      );
    }
    return chatSession;
  }

  async updateChatSession(
    userId: string,
    chatSessionId: string,
    data: UpdateChatSessionDto,
  ) {
    return this.chatAgentRepo.updateChatSession(
      chatSessionId,
      data.title,
      userId,
    );
  }

  async deleteChatSession(userId: string, chatSessionId: string) {
    return this.chatAgentRepo.deleteChatSession(chatSessionId, userId);
  }

  async generateFollowUpSuggestions(
    userId: string,
    chatSessionId: string,
    data: GenerateSuggestionsDto,
  ): Promise<{ suggestions: string[] }> {
    await this.getChatSessionById(userId, chatSessionId);
    const suggestions =
      await this.chatAgentAiService.generateFollowUpSuggestions(
        data.lastAssistantResponse,
        data.lastUserQuestion,
      );
    return { suggestions };
  }

  async getMessagesBySessionId(
    userId: string,
    chatSessionId: string,
  ): Promise<UIMessage[]> {
    await this.getChatSessionById(userId, chatSessionId);
    const rawMessages = await this.chatAgentRepo.getMessagesBySessionId(
      chatSessionId,
      userId,
    );

    return rawMessages.map((msg) => {
      const msgJson = msg.message_json as unknown as UIMessage;
      return {
        ...msgJson,
        id: msgJson?.id || msg.id,
        role: (msgJson?.role || msg.role) as 'user' | 'assistant',
        parts: msgJson?.parts ?? [],
      };
    });
  }

  // ── 1. Lưu tin nhắn vào Database dưới dạng JsonB (UIMessage) ──
  async saveUIMessage(
    chatSessionId: string,
    message: UIMessage,
    sourceChunks?: string[],
  ) {
    console.log(
      `[ChatAgentService] saveUIMessage: sessionId=${chatSessionId}, id=${message.id}, role=${message.role}, sourceChunks=${sourceChunks?.length ?? 0}`,
    );
    if (typeof this.chatAgentRepo.upsertMessage === 'function') {
      return this.chatAgentRepo.upsertMessage({
        id: message.id,
        chat_session_id: chatSessionId,
        role: message.role,
        message_json: message as any,
        source_chunks: sourceChunks,
      });
    }
    return (this.chatAgentRepo as any).createMessage({
      id: message.id,
      chat_session_id: chatSessionId,
      role: message.role,
      message_json: message as any,
      source_chunks: sourceChunks,
    });
  }

  /**
   * Tạo luồng UI Message Stream chuẩn hóa theo Vercel AI SDK v6 với đầy đủ tính năng:
   *  - Gán ID ổn định (đồng bộ giữa Client và Server) qua `createIdGenerator`
   *  - Bật chế độ persistence qua `originalMessages`
   *  - Lưu trữ tin nhắn AI (`UIMessage`) hoàn chỉnh vào Database qua callback `onFinish`
   */
  createChatUIMessageStream(params: {
    streamResult: any;
    chatSessionId: string;
    originalMessages: UIMessage[];
  }) {
    const { streamResult, chatSessionId, originalMessages } = params;

    const tracker = streamResult?.tracker;
    const getSourceChunkIds = (): string[] => {
      if (tracker && typeof tracker.getCollectedChunkIds === 'function') {
        return Array.from(tracker.getCollectedChunkIds());
      }
      return [];
    };

    const streamOnError = (error: unknown) => {
      console.error(
        `[ChatAgentService] Stream onError cho session ${chatSessionId}:`,
        error,
      );
      return 'AI chat stream encountered an error';
    };

    const innerStream = streamResult.toUIMessageStream({
      originalMessages,
      generateMessageId: createIdGenerator({
        prefix: 'msg-',
        size: 16,
      }),
      messageMetadata: ({ part }: { part: any }) => {
        if (part?.type === 'finish') {
          const citations =
            tracker && typeof tracker.getAllCitations === 'function'
              ? tracker.getAllCitations()
              : [];
          const assets =
            tracker && typeof tracker.getAllImageAssets === 'function'
              ? tracker.getAllImageAssets()
              : [];
          const rawUsage = part?.totalUsage ?? part?.usage;
          const promptTokens = Number(
            rawUsage?.inputTokens ?? rawUsage?.promptTokens ?? 0,
          );
          const completionTokens = Number(
            rawUsage?.outputTokens ?? rawUsage?.completionTokens ?? 0,
          );
          const usage =
            Number.isFinite(promptTokens) &&
            Number.isFinite(completionTokens) &&
            (promptTokens > 0 || completionTokens > 0)
              ? { promptTokens, completionTokens }
              : undefined;

          if (citations.length > 0 || assets.length > 0 || usage) {
            return {
              ...(citations.length > 0 ? { citations } : {}),
              ...(assets.length > 0 ? { assets } : {}),
              ...(usage ? { usage } : {}),
            };
          }
        }
        return undefined;
      },
      onFinish: async ({
        responseMessage,
        isAborted,
      }: {
        responseMessage?: UIMessage;
        isAborted?: boolean;
      }) => {
        if (isAborted) {
          console.log(
            `[ChatAgentService] Stream bị hủy cho session ${chatSessionId}`,
          );
          return;
        }

        if (
          responseMessage &&
          Array.isArray(responseMessage.parts) &&
          responseMessage.parts.length > 0
        ) {
          const sourceChunkIds = getSourceChunkIds();
          const citations =
            tracker && typeof tracker.getAllCitations === 'function'
              ? tracker.getAllCitations()
              : [];
          const assets =
            tracker && typeof tracker.getAllImageAssets === 'function'
              ? tracker.getAllImageAssets()
              : [];

          if (citations.length > 0 || assets.length > 0) {
            (responseMessage as any).metadata = {
              ...((responseMessage as any).metadata),
              ...(citations.length > 0 ? { citations } : {}),
              ...(assets.length > 0 ? { assets } : {}),
            };
          }

          console.log(
            `[ChatAgentService] toUIMessageStream onFinish -> Lưu tin nhắn AI: id=${responseMessage.id}, partsCount=${responseMessage.parts.length}, sourceChunks=${sourceChunkIds.length}, citations=${citations.length}, assets=${assets.length}`,
          );
          await this.saveUIMessage(
            chatSessionId,
            responseMessage,
            sourceChunkIds,
          );
        }
      },
      onError: streamOnError,
    });

    const syncChannel = streamResult?.workspaceSyncChannel as
      | WorkspaceSyncChannel
      | undefined;
    const agentContextMeta = streamResult?.agentContextMeta as
      | { compacted?: boolean; compactedTurns?: number }
      | undefined;
    const initialStatusEvents: AgentStatusEvent[] = agentContextMeta?.compacted
      ? [
          {
            phase: 'compacted',
            label: 'Đã tối ưu ngữ cảnh phiên trò chuyện dài',
          },
        ]
      : [];

    if (
      syncChannel &&
      innerStream &&
      typeof innerStream.getReader === 'function'
    ) {
      return pipeWorkspaceSyncIntoUIMessageStream(
        innerStream,
        syncChannel,
        streamOnError,
        {
          initialStatusEvents,
          emitStepStatus: true,
        },
      );
    }

    return innerStream;
  }

  // ── 2. Kích hoạt luồng Stream AI qua ChatAgentAiService ──
  async executeAiChatStream(
    chatSessionId: string,
    messages: UIMessage[],
    abortSignal?: AbortSignal,
    ragContext?: {
      userId: string;
      conversationId: string;
      attachedDocumentIds?: string[];
    },
    chatOptions?: {
      modelId?: string;
      effort?: string;
      activeWordContext?: {
        documentId: string;
        changeMode?: 'tracked' | 'direct';
        selectedText?: string;
      };
      uiContext?: WorkspaceUiContextDto;
      uiContextDisabled?: boolean;
    },
  ) {
    const config = resolveChatConfig(chatOptions?.modelId, chatOptions?.effort);
    console.log(
      `[ChatAgentService] executeAiChatStream: session=${chatSessionId}, model=${config.modelName}, temp=${config.temperature}, maxTokens=${config.maxOutputTokens}, topK=${config.topK}`,
    );

    const [availableDocuments, hasDocumentAssets] = ragContext
      ? await Promise.all([
          this.retrievalService.getAvailableDocumentsCatalog(
            ragContext.userId,
            ragContext.conversationId,
          ),
          this.documentAssetsRepo &&
          typeof this.documentAssetsRepo.hasAssetsInConversation === 'function'
            ? this.documentAssetsRepo
                .hasAssetsInConversation(
                  ragContext.conversationId,
                  ragContext.userId,
                )
                .catch(() => false)
            : Promise.resolve(false),
        ])
      : [undefined, false];

    const workspaceContext =
      ragContext && this.workspaceContextHydrator
        ? await this.workspaceContextHydrator
            .hydrate({
              userId: ragContext.userId,
              conversationId: ragContext.conversationId,
              uiContext: chatOptions?.uiContext,
              availableDocuments,
              attachedDocumentIds: ragContext.attachedDocumentIds,
              activeWordContext: chatOptions?.activeWordContext,
            })
            .catch((err) => {
              console.warn(
                `[ChatAgentService] WorkspaceContextHydrator warning: ${err?.message}`,
              );
              return undefined;
            })
        : undefined;

    const webCallbacks = {
      onSearchInternet: async (input: any) => {
        console.log(`[ChatAgentService] 🌐 LLM gọi callback onSearchInternet: query="${input.query}"`);
        if (!this.tavilyService) {
          console.warn(`[ChatAgentService] ⚠️ TavilyService chưa được inject vào ChatAgentService!`);
          return {
            query: input.query,
            totalResults: 0,
            results: [],
            message: 'Tìm kiếm Internet bị lỗi.',
          };
        }
        const res = await this.tavilyService.search(input);
        console.log(`[ChatAgentService] 🌐 onSearchInternet trả về cho LLM: ${res.totalResults} kết quả`);
        return res;
      },
      onExtractWebPage: async (input: any) => {
        console.log(`[ChatAgentService] 📄 LLM gọi callback onExtractWebPage: URLs=[${(input.urls || []).join(', ')}], query="${input.query}"`);
        if (!this.tavilyService) {
          console.warn(`[ChatAgentService] ⚠️ TavilyService chưa được inject vào ChatAgentService!`);
          return {
            query: input.query,
            totalSuccess: 0,
            totalFailed: input.urls?.length || 0,
            results: [],
            failedResults: (input.urls || []).map((u: string) => ({
              url: u,
              error: 'Dịch vụ chưa được cấu hình',
            })),
            message: 'Tìm kiếm Internet bị lỗi.',
          };
        }
        const res = await this.tavilyService.extract(input);
        console.log(`[ChatAgentService] 📄 onExtractWebPage trả về cho LLM: ${res.totalSuccess} thành công, ${res.totalFailed} thất bại`);
        return res;
      },
    };

    const workspaceSyncChannel = new WorkspaceSyncChannel();

    let releaseSuperdocTurnSession: (() => Promise<void>) | null = null;
    let superdocBindings: {
      activeWordDocument: {
        documentId: string;
        fileName: string;
        changeMode: SuperDocAgentChangeMode;
        selectedText?: string;
        superdocSystemPrompt?: string;
      };
      superdocToolkitMeta: {
        documentId: string;
        fileName: string;
        inspectDescription?: string;
        inspectInputSchema?: Record<string, unknown>;
        performActionDescription?: string;
        performActionInputSchema?: Record<string, unknown>;
        apiSearchDescription?: string;
        apiSearchInputSchema?: Record<string, unknown>;
        apiCallDescription?: string;
        apiCallInputSchema?: Record<string, unknown>;
      };
      onSuperDocInspect: (input: Record<string, unknown>) => Promise<unknown>;
      onSuperDocPerformAction: (
        input: { action: string; changeMode?: 'tracked' | 'direct' } & Record<
          string,
          unknown
        >,
      ) => Promise<unknown>;
      onSuperDocStreamText: (input: {
        mode:
          | 'replace'
          | 'before'
          | 'after'
          | 'append'
          | 'paragraphBefore'
          | 'paragraphAfter';
        anchor: string | null;
        text: string;
      }) => Promise<unknown>;
      superdocStreamTextLiveHandlers?: SuperDocStreamTextLiveHandlers;
      onSuperDocApiSearch: (input: Record<string, unknown>) => Promise<unknown>;
      onSuperDocApiCall: (input: Record<string, unknown>) => Promise<unknown>;
    } | null = null;

    if (
      ragContext &&
      chatOptions?.activeWordContext?.documentId &&
      this.superdocRuntimeService
    ) {
      const requestedWordDocId = chatOptions.activeWordContext.documentId;
      const changeMode: SuperDocAgentChangeMode =
        chatOptions.activeWordContext.changeMode === 'direct'
          ? 'direct'
          : 'tracked';
      const selectedText = chatOptions.activeWordContext.selectedText;

      try {
        const activeDocRecord =
          await this.superdocRuntimeService.assertOwnedDocxDocument(
            ragContext.userId,
            requestedWordDocId,
          );
        const toolkit = await this.superdocRuntimeService.getToolkit(changeMode);
        const runtimeTools = toolkit.tools as Array<{
          name?: string;
          description?: string;
          inputSchema?: Record<string, unknown>;
        }>;
        const inspectDef = runtimeTools.find(
          (t) => t.name === 'superdoc_inspect',
        );
        const rawPerformDef = runtimeTools.find(
          (t) => t.name === 'superdoc_perform_action',
        );
        const filteredPerformDef = rawPerformDef
          ? filterToolkitPerformActionTool(rawPerformDef)
          : undefined;
        const apiSearchDef = runtimeTools.find(
          (t) => t.name === 'superdoc_api_search',
        );
        const apiCallDef = runtimeTools.find(
          (t) => t.name === 'superdoc_api_call',
        );

        let mutationCount = 0;
        const runProgress = createSuperDocRunProgress();

        const recordAndGuardResult = (
          toolName: string,
          args: Record<string, unknown>,
          result: unknown,
        ) => {
          const check = runProgress.record({ tool: toolName, args, result });
          if (check.repeatedFailure && check.stopMessage) {
            return {
              status: 'failed',
              repeatedFailure: true,
              error: {
                code: 'REPEATED_FAILURE',
                message: check.stopMessage,
              },
              lastResult: result,
            };
          }
          return result;
        };

        const isCollabEnabled = Boolean(
          this.superdocCollaborationService?.isEnabled(),
        );

        interface LiveCollabStreamEntry {
          rawJson: string;
          latestParsed?: { mode: string; anchor: string | null; text: string };
          initPromise?: Promise<{
            writer: ServerCollaborationTextStream;
            buffer: ServerStreamUpdateBuffer;
            release: () => void;
          }>;
          resolved?: {
            writer: ServerCollaborationTextStream;
            buffer: ServerStreamUpdateBuffer;
            release: () => void;
          };
        }

        const liveStreamSessions = new Map<string, LiveCollabStreamEntry>();
        const cleanupAllLiveStreams = async () => {
          const entries = Array.from(liveStreamSessions.values());
          liveStreamSessions.clear();
          await Promise.allSettled(
            entries.map(async (entry) => {
              const resolved =
                entry.resolved ??
                (entry.initPromise
                  ? await entry.initPromise.catch(() => undefined)
                  : undefined);
              if (resolved) {
                await resolved.buffer.stop().catch(() => undefined);
                resolved.release();
              }
            }),
          );
        };

        if (isCollabEnabled) {
          releaseSuperdocTurnSession = cleanupAllLiveStreams;
          abortSignal?.addEventListener(
            'abort',
            () => {
              void cleanupAllLiveStreams();
            },
            { once: true },
          );
        } else if (
          typeof this.superdocRuntimeService.beginTurnSession === 'function'
        ) {
          releaseSuperdocTurnSession =
            this.superdocRuntimeService.beginTurnSession(
              ragContext.userId,
              activeDocRecord.id,
            );
          abortSignal?.addEventListener(
            'abort',
            () => {
              void releaseSuperdocTurnSession?.();
            },
            { once: true },
          );
        }

        const runFallbackServerStreamText = async (
          rawInput: Record<string, unknown>,
        ) => {
          const policy =
            this.superdocRuntimeService!.validateToolCallPolicy(
              'superdoc_stream_text',
              rawInput,
              changeMode,
            );
          if (!policy.allowed) {
            return recordAndGuardResult('superdoc_stream_text', rawInput, {
              status: 'failed',
              error: {
                code: policy.code,
                message: policy.message,
              },
            });
          }

          try {
            const streamArgs = policy.normalizedArgs as unknown as ValidatedStreamTextArgs;
            const sessionRes =
              await this.superdocRuntimeService!.runWithDocumentSession({
                userId: ragContext.userId,
                documentId: activeDocRecord.id,
                changeMode,
                fn: async ({ doc, markMutated }) => {
                  const streamReceipt = await commitServerTextStream(
                    doc,
                    streamArgs,
                    changeMode,
                  );
                  const postSnap = streamReceipt.postSnapshot as
                    | { revision?: string }
                    | undefined;
                  markMutated(postSnap?.revision);
                  return { payload: streamReceipt };
                },
              });

            if (sessionRes.mutated) {
              mutationCount += 1;
              workspaceSyncChannel.emit({
                resource: 'word-document',
                action: 'updated',
                conversationId: ragContext.conversationId,
                entityId: activeDocRecord.id,
                title: activeDocRecord.file_name,
                changeMode,
                count: mutationCount,
                requiresSnapshotReload: false,
                occurredAt: new Date().toISOString(),
              });
            }

            return recordAndGuardResult(
              'superdoc_stream_text',
              rawInput,
              sessionRes.payload,
            );
          } catch (error) {
            return recordAndGuardResult('superdoc_stream_text', rawInput, {
              status: 'failed',
              error: extractSuperDocSdkError(error),
            });
          }
        };

        const superdocStreamTextLiveHandlers:
          | SuperDocStreamTextLiveHandlers
          | undefined = isCollabEnabled
          ? {
              onInputStart: ({ toolCallId }) => {
                liveStreamSessions.set(toolCallId, { rawJson: '' });
              },
              onInputDelta: ({
                toolCallId,
                inputTextDelta,
                abortSignal: callSignal,
              }) => {
                const entry = liveStreamSessions.get(toolCallId) ?? {
                  rawJson: '',
                };
                if (!liveStreamSessions.has(toolCallId)) {
                  liveStreamSessions.set(toolCallId, entry);
                }
                entry.rawJson += inputTextDelta;

                const parsed = partialTextArguments(entry.rawJson);
                if (!parsed?.text) return;

                entry.latestParsed = parsed;
                if (entry.resolved) {
                  entry.resolved.buffer.push(parsed);
                  return;
                }

                if (!entry.initPromise) {
                  const combinedSignal = callSignal ?? abortSignal;
                  entry.initPromise = (async () => {
                    const lease =
                      await this.superdocCollaborationService!.acquireStreamLease(
                        ragContext.userId,
                        activeDocRecord.id,
                      );
                    const onAbortRelease = () => lease.release();
                    combinedSignal?.addEventListener('abort', onAbortRelease, {
                      once: true,
                    });
                    const writer = createServerCollaborationTextStream(
                      lease.handle as unknown as CollaborativeDocumentHandleLike,
                      { changeMode, signal: combinedSignal },
                    );
                    const buffer = createStreamUpdateBuffer(
                      writer,
                      combinedSignal,
                    );
                    const resolved = {
                      writer,
                      buffer,
                      release: () => {
                        combinedSignal?.removeEventListener(
                          'abort',
                          onAbortRelease,
                        );
                        lease.release();
                      },
                    };
                    entry.resolved = resolved;
                    return resolved;
                  })();

                  void entry.initPromise
                    .then((resolved) => {
                      if (entry.latestParsed) {
                        resolved.buffer.push(entry.latestParsed);
                      }
                    })
                    .catch((err) => {
                      console.warn(
                        `[ChatAgentService] Không thể mở stream Yjs cho toolCallId=${toolCallId}: ${err instanceof Error ? err.message : String(err)}`,
                      );
                    });
                }
              },
              commit: async ({ toolCallId, input, abortSignal: callSignal }) => {
                const rawInput = input as unknown as Record<string, unknown>;
                const entry = liveStreamSessions.get(toolCallId);
                liveStreamSessions.delete(toolCallId);

                if (!entry?.initPromise) {
                  return runFallbackServerStreamText(rawInput);
                }

                const policy =
                  this.superdocRuntimeService!.validateToolCallPolicy(
                    'superdoc_stream_text',
                    rawInput,
                    changeMode,
                  );
                let resolved:
                  | {
                      writer: ServerCollaborationTextStream;
                      buffer: ServerStreamUpdateBuffer;
                      release: () => void;
                    }
                  | undefined;
                try {
                  resolved = await entry.initPromise;
                  if (!policy.allowed) {
                    return recordAndGuardResult('superdoc_stream_text', rawInput, {
                      status: 'failed',
                      error: {
                        code: policy.code,
                        message: policy.message,
                      },
                    });
                  }

                  await resolved.buffer.drain();
                  const streamArgs =
                    policy.normalizedArgs as unknown as ValidatedStreamTextArgs;
                  const payload = await resolved.writer.commit(streamArgs);
                  mutationCount += 1;
                  workspaceSyncChannel.emit({
                    resource: 'word-document',
                    action: 'updated',
                    conversationId: ragContext.conversationId,
                    entityId: activeDocRecord.id,
                    title: activeDocRecord.file_name,
                    changeMode,
                    count: mutationCount,
                    requiresSnapshotReload: false,
                    occurredAt: new Date().toISOString(),
                  });
                  return recordAndGuardResult(
                    'superdoc_stream_text',
                    rawInput,
                    payload,
                  );
                } catch (error) {
                  if (callSignal?.aborted) {
                    await resolved?.buffer.stop().catch(() => undefined);
                  }
                  return recordAndGuardResult('superdoc_stream_text', rawInput, {
                    status: 'failed',
                    error: extractSuperDocSdkError(error),
                  });
                } finally {
                  await resolved?.buffer.stop().catch(() => undefined);
                  resolved?.release();
                }
              },
            }
          : undefined;

        superdocBindings = {
          activeWordDocument: {
            documentId: activeDocRecord.id,
            fileName: activeDocRecord.file_name,
            changeMode,
            selectedText,
            superdocSystemPrompt: toolkit.systemPrompt,
          },
          superdocToolkitMeta: {
            documentId: activeDocRecord.id,
            fileName: activeDocRecord.file_name,
            inspectDescription: inspectDef?.description,
            inspectInputSchema: inspectDef?.inputSchema,
            performActionDescription: filteredPerformDef?.description,
            performActionInputSchema: filteredPerformDef?.inputSchema,
            apiSearchDescription: apiSearchDef?.description,
            apiSearchInputSchema: apiSearchDef?.inputSchema,
            apiCallDescription: apiCallDef?.description,
            apiCallInputSchema: apiCallDef?.inputSchema,
          },
          onSuperDocInspect: async (input) => {
            try {
              const sessionRes =
                await this.superdocRuntimeService!.runWithDocumentSession({
                  userId: ragContext.userId,
                  documentId: activeDocRecord.id,
                  changeMode,
                  fn: async ({ doc, toolkit: sessionToolkit }) => {
                    const snapshot = await sessionToolkit.dispatch(
                      doc,
                      'superdoc_inspect',
                      input,
                    );
                    return { payload: snapshot };
                  },
                });
              return recordAndGuardResult(
                'superdoc_inspect',
                input,
                sessionRes.payload,
              );
            } catch (error) {
              return recordAndGuardResult('superdoc_inspect', input, {
                error: extractSuperDocSdkError(error),
              });
            }
          },
          onSuperDocStreamText: async (input) =>
            runFallbackServerStreamText(
              input as unknown as Record<string, unknown>,
            ),
          ...(superdocStreamTextLiveHandlers
            ? { superdocStreamTextLiveHandlers }
            : {}),
          onSuperDocPerformAction: async (input) => {
            const policy =
              this.superdocRuntimeService!.validateToolCallPolicy(
                'superdoc_perform_action',
                input,
                changeMode,
              );
            if (!policy.allowed) {
              return recordAndGuardResult('superdoc_perform_action', input, {
                status: 'failed',
                error: {
                  code: policy.code,
                  message: policy.message,
                },
              });
            }

            try {
              const sessionRes =
                await this.superdocRuntimeService!.runWithDocumentSession({
                  userId: ragContext.userId,
                  documentId: activeDocRecord.id,
                  changeMode,
                  fn: async ({
                    doc,
                    toolkit: sessionToolkit,
                    markMutated,
                  }) => {
                    const rawReceipt = await sessionToolkit.dispatch(
                      doc,
                      'superdoc_perform_action',
                      policy.normalizedArgs,
                    );
                    const receipt = asSuperDocReceipt(rawReceipt);
                    if (
                      didSuperDocReceiptMutate(receipt, policy.normalizedArgs)
                    ) {
                      markMutated(receipt.postSnapshot?.revision);
                    }
                    return { payload: rawReceipt };
                  },
                });

              if (sessionRes.mutated) {
                mutationCount += 1;
                workspaceSyncChannel.emit({
                  resource: 'word-document',
                  action: 'updated',
                  conversationId: ragContext.conversationId,
                  entityId: activeDocRecord.id,
                  title: activeDocRecord.file_name,
                  changeMode,
                  count: mutationCount,
                  requiresSnapshotReload: !isCollabEnabled,
                  occurredAt: new Date().toISOString(),
                });
              }

              return recordAndGuardResult(
                'superdoc_perform_action',
                input,
                sessionRes.payload,
              );
            } catch (error) {
              return recordAndGuardResult('superdoc_perform_action', input, {
                status: 'failed',
                error: extractSuperDocSdkError(error),
              });
            }
          },
          onSuperDocApiSearch: async (input) => {
            try {
              const sessionRes =
                await this.superdocRuntimeService!.runWithDocumentSession({
                  userId: ragContext.userId,
                  documentId: activeDocRecord.id,
                  changeMode,
                  fn: async ({ doc, toolkit: sessionToolkit }) => {
                    const res = await sessionToolkit.dispatch(
                      doc,
                      'superdoc_api_search',
                      input,
                    );
                    return { payload: res };
                  },
                });
              return recordAndGuardResult(
                'superdoc_api_search',
                input,
                sessionRes.payload,
              );
            } catch (error) {
              return recordAndGuardResult('superdoc_api_search', input, {
                error: extractSuperDocSdkError(error),
              });
            }
          },
          onSuperDocApiCall: async (input) => {
            const policy =
              this.superdocRuntimeService!.validateToolCallPolicy(
                'superdoc_api_call',
                input,
                changeMode,
              );
            if (!policy.allowed) {
              return recordAndGuardResult('superdoc_api_call', input, {
                status: 'failed',
                error: {
                  code: policy.code,
                  message: policy.message,
                },
              });
            }

            try {
              const sessionRes =
                await this.superdocRuntimeService!.runWithDocumentSession({
                  userId: ragContext.userId,
                  documentId: activeDocRecord.id,
                  changeMode,
                  fn: async ({
                    doc,
                    toolkit: sessionToolkit,
                    markMutated,
                  }) => {
                    const rawReceipt = await sessionToolkit.dispatch(
                      doc,
                      'superdoc_api_call',
                      policy.normalizedArgs,
                    );
                    const receipt = asSuperDocReceipt(rawReceipt);
                    if (
                      didSuperDocReceiptMutate(receipt, policy.normalizedArgs)
                    ) {
                      markMutated(receipt.postSnapshot?.revision);
                    }
                    return { payload: rawReceipt };
                  },
                });

              if (sessionRes.mutated) {
                mutationCount += 1;
                workspaceSyncChannel.emit({
                  resource: 'word-document',
                  action: 'updated',
                  conversationId: ragContext.conversationId,
                  entityId: activeDocRecord.id,
                  title: activeDocRecord.file_name,
                  changeMode,
                  count: mutationCount,
                  requiresSnapshotReload: !isCollabEnabled,
                  occurredAt: new Date().toISOString(),
                });
              }

              return recordAndGuardResult(
                'superdoc_api_call',
                input,
                sessionRes.payload,
              );
            } catch (error) {
              return recordAndGuardResult('superdoc_api_call', input, {
                status: 'failed',
                error: extractSuperDocSdkError(error),
              });
            }
          },
        };
      } catch (err) {
        console.warn(
          `[ChatAgentService] Không thể kích hoạt SuperDoc Agent cho documentId=${requestedWordDocId}: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }

    const sanitizedTurnMessages =
      typeof this.chatAgentAiService?.sanitizePendingToolCalls === 'function'
        ? this.chatAgentAiService.sanitizePendingToolCalls(messages)
        : messages;

    let streamResult;
    try {
      streamResult = await this.chatAgentAiService.executeChatStream(
        messages,
        async ({
          assistantUIMessage,
          sourceChunkIds,
          text,
        }) => {
          try {
            console.log(
              `[ChatAgentService] executeAiChatStream fallback onFinish: text length=${text?.length}, parts count=${assistantUIMessage?.parts?.length}, sourceChunkIds=${sourceChunkIds?.length ?? 0}`,
            );
          } finally {
            await releaseSuperdocTurnSession?.().catch(() => undefined);
          }
        },
      abortSignal,
      ragContext
        ? {
            chatSessionId,
            userId: ragContext.userId,
            conversationId: ragContext.conversationId,
            availableDocuments,
            attachedDocumentIds: ragContext.attachedDocumentIds,
            workspaceContext,
            uiContextDisabled: !workspaceContext && Boolean(chatOptions?.uiContextDisabled),
            chatConfig: config,
            ...webCallbacks,
            ...superdocBindings,
            onSearchDocumentChunks: async (input, runtimeContext) => {
              const catalogIds = new Set(
                (availableDocuments ?? []).map((d) => d.documentId),
              );
              const requestedDocIds = Array.isArray(input.documentIds)
                ? [
                    ...new Set(
                      input.documentIds.filter((id) => catalogIds.has(id)),
                    ),
                  ]
                : [];
              const preferredDocumentIds =
                requestedDocIds.length > 0
                  ? requestedDocIds
                  : ragContext.attachedDocumentIds;

              return this.retrievalService.searchRelevantChunks({
                userId: ragContext.userId,
                conversationId: ragContext.conversationId,
                semanticQuery: input.semanticQuery,
                keywords: input.keywords,
                preferredDocumentIds,
                pageNumbers: input.pageNumbers,
                pageRange: input.pageRange,
                includeNeighbors: input.includeNeighbors,
                topK: input.topK || config.topK,
                ...(requestedDocIds.length > 0
                  ? { allowGlobalFallbackOnLowRerank: true }
                  : {}),
                ...(runtimeContext?.skipDecompose
                  ? { skipDecompose: true }
                  : {}),
                ...(runtimeContext?.onTelemetry
                  ? { onTelemetry: runtimeContext.onTelemetry }
                  : {}),
              });
            },
            ...(this.workspaceL2ReadService
              ? (() => {
                  const l2ReadCtx: WorkspaceL2ReadContext = {
                    userId: ragContext.userId,
                    conversationId: ragContext.conversationId,
                    subjectId: workspaceContext?.location.subjectId,
                    workspaceContext,
                  };
                  return {
                    onGetNoteContent: (input: any) =>
                      this.workspaceL2ReadService!.readNoteContent(
                        l2ReadCtx,
                        input,
                      ),
                    onGetQuizContent: (input: any) =>
                      this.workspaceL2ReadService!.readQuizContent(
                        l2ReadCtx,
                        input,
                      ),
                    onGetDeckCards: (input: any) =>
                      this.workspaceL2ReadService!.readDeckCards(
                        l2ReadCtx,
                        input,
                      ),
                    onSearchWorkspaceResources: (input: any) =>
                      this.workspaceL2ReadService!.searchWorkspaceResources(
                        l2ReadCtx,
                        input,
                      ),
                  };
                })()
              : {}),
            onGetDocumentSectionOrPages: async (input) => {
              return this.retrievalService.getDocumentSectionOrPages({
                userId: ragContext.userId,
                conversationId: ragContext.conversationId,
                documentId: input.documentId,
                pageNumbers: input.pageNumbers,
                headingKeyword: input.headingKeyword,
              });
            },
            ...(hasDocumentAssets &&
            this.documentAssetsRepo &&
            this.documentsService &&
            this.visionService
              ? {
                  onInspectDocumentImage: (input, resolvedAsset, signal) =>
                    this.handleInspectDocumentImage(
                      ragContext.userId,
                      ragContext.conversationId,
                      input,
                      resolvedAsset,
                      signal,
                    ),
                }
              : {}),
            ...(this.aiService?.isImageGenerationEnabled?.() &&
            this.chatMediaAssetsRepo &&
            this.storageService
              ? {
                  onGenerateIllustrationImage: (input, signal) =>
                    this.handleGenerateIllustrationImage(
                      ragContext.userId,
                      ragContext.conversationId,
                      input,
                      signal,
                    ),
                }
              : {}),
            onGetDocumentsFullContent: async ({
              documentIds,
              fetchAllDocuments,
            }) => {
              return this.retrievalService.getDocumentsFullContent({
                userId: ragContext.userId,
                conversationId: ragContext.conversationId,
                documentIds,
                fetchAllDocuments,
                preferredDocumentIds: ragContext.attachedDocumentIds,
              });
            },
            onGetDocumentsMetadata: async () => {
              const attachedSet = new Set(ragContext.attachedDocumentIds ?? []);
              if (this.documentsRepo) {
                const docs =
                  await this.documentsRepo.getAllDocumentsByConversationId(
                    ragContext.conversationId,
                    ragContext.userId,
                  );
                const mapped = docs.map((doc) => {
                  const charCount = doc.raw_text
                    ? doc.raw_text.trim().length
                    : 0;
                  return {
                    documentId: doc.id,
                    fileName: doc.file_name,
                    mimeType: doc.mime_type,
                    fileSize: Number(doc.file_size || 0),
                    ocrStatus: doc.ocr_status,
                    characterCount: charCount,
                    estimatedPages:
                      charCount > 0
                        ? Math.max(1, Math.round(charCount / 1800))
                        : 0,
                    isAttached: attachedSet.has(doc.id),
                    uploadedAt:
                      doc.uploaded_at instanceof Date
                        ? doc.uploaded_at.toISOString()
                        : String(doc.uploaded_at),
                  };
                });
                return {
                  totalDocuments: mapped.length,
                  readyDocumentsCount: mapped.filter(
                    (d) => d.ocrStatus === 'done',
                  ).length,
                  attachedDocumentIds: ragContext.attachedDocumentIds ?? [],
                  documents: mapped,
                };
              }

              const fallbackDocs = (availableDocuments ?? []).map((doc) => ({
                documentId: doc.documentId,
                fileName: doc.fileName,
                mimeType: 'application/pdf',
                fileSize: 0,
                ocrStatus: 'done',
                characterCount: 0,
                estimatedPages: 1,
                isAttached: attachedSet.has(doc.documentId),
                uploadedAt:
                  doc.uploadedAt instanceof Date
                    ? doc.uploadedAt.toISOString()
                    : String(doc.uploadedAt),
              }));

              return {
                totalDocuments: fallbackDocs.length,
                readyDocumentsCount: fallbackDocs.length,
                attachedDocumentIds: ragContext.attachedDocumentIds ?? [],
                documents: fallbackDocs,
              };
            },
            onCreateDocumentSummary: async (input) => {
              if (!this.summariesService) {
                throw new Error('SummariesService chưa được khởi tạo');
              }

              const sourceResolution = resolveArtifactSourceTarget({
                toolKind: 'summary',
                explicitDocumentIds: input.documentIds,
                explicitConversationScope: input.scope === 'conversation',
                availableDocuments,
                attachedDocumentIds: ragContext.attachedDocumentIds,
                workspaceContext,
                messages: sanitizedTurnMessages,
              });

              const resolvedMode = input.mode ?? 'study_guide';
              const resolvedLength = input.length ?? 'standard';
              const resolvedInputScope = input.scope ?? 'document';

              if (sourceResolution.status !== 'resolved') {
                return {
                  summaryId: '',
                  title: '',
                  scope: resolvedInputScope,
                  mode: resolvedMode,
                  length: resolvedLength,
                  documentNames: [],
                  createdAt: '',
                  status: sourceResolution.status,
                  ...(sourceResolution.status === 'needs_clarification'
                    ? {
                        missingField: sourceResolution.missingField,
                        candidates: sourceResolution.candidates,
                      }
                    : {}),
                  message: sourceResolution.message,
                };
              }

              const appliedDefaults: string[] = [];
              if (!input.mode) {
                appliedDefaults.push('phong cách Hướng dẫn ôn tập (study_guide)');
              }
              if (!input.length) {
                appliedDefaults.push('độ dài Chuẩn (standard)');
              }
              if (sourceResolution.resolutionKind === 'anti_repeat_all') {
                appliedDefaults.push('toàn bộ tài liệu trong phiên');
              }

              const scopeEnum =
                sourceResolution.resolutionKind === 'explicit_conversation_all' ||
                sourceResolution.resolutionKind === 'anti_repeat_all'
                  ? SummaryScope.CONVERSATION
                  : input.scope === 'section' || input.fromPage || input.toPage
                    ? SummaryScope.SECTION
                    : input.scope === 'conversation' &&
                        sourceResolution.resolutionKind === 'single_doc'
                      ? SummaryScope.CONVERSATION
                      : SummaryScope.DOCUMENT;

              const requestedDocIds =
                scopeEnum === SummaryScope.CONVERSATION &&
                sourceResolution.resolutionKind !== 'single_doc'
                  ? []
                  : sourceResolution.documentIds;

              const outScope: 'conversation' | 'document' | 'section' =
                scopeEnum === SummaryScope.CONVERSATION
                  ? 'conversation'
                  : scopeEnum === SummaryScope.SECTION
                    ? 'section'
                    : 'document';

              const modeEnum =
                resolvedMode === 'key_takeaways'
                  ? SummaryMode.KEY_TAKEAWAYS
                  : resolvedMode === 'qa_style'
                    ? SummaryMode.QA_STYLE
                    : SummaryMode.STUDY_GUIDE;

              const lengthEnum =
                resolvedLength === 'short'
                  ? SummaryLength.SHORT
                  : resolvedLength === 'detailed'
                    ? SummaryLength.DETAILED
                    : SummaryLength.STANDARD;

              const created = await this.summariesService.createSummary(
                ragContext.userId,
                ragContext.conversationId,
                {
                  scope: scopeEnum,
                  documentId: requestedDocIds[0],
                  documentIds:
                    requestedDocIds.length > 0 ? requestedDocIds : undefined,
                  mode: modeEnum,
                  length: lengthEnum,
                  customInstruction: input.customInstruction,
                  sectionRange:
                    input.fromPage || input.toPage
                      ? {
                          fromPage: input.fromPage,
                          toPage: input.toPage,
                        }
                      : undefined,
                  modelName: config.modelName,
                },
              );

              const catalogMap = new Map(
                (availableDocuments ?? []).map((d) => [
                  d.documentId,
                  d.fileName,
                ]),
              );
              const documentNames =
                scopeEnum === SummaryScope.CONVERSATION
                  ? (availableDocuments ?? []).map((d) => d.fileName)
                  : requestedDocIds
                      .map((id) => catalogMap.get(id))
                      .filter((name): name is string => Boolean(name));

              const createdAt =
                created.created_at instanceof Date
                  ? created.created_at.toISOString()
                  : String(created.created_at);

              workspaceSyncChannel.emit({
                resource: 'summary',
                action: 'created',
                conversationId: ragContext.conversationId,
                entityId: created.id,
                title: created.title,
                occurredAt: createdAt,
              });

              return {
                summaryId: created.id,
                title: created.title,
                scope: outScope,
                mode: resolvedMode,
                length: resolvedLength,
                documentNames,
                createdAt,
                status: 'created',
                ...(appliedDefaults.length > 0 ? { appliedDefaults } : {}),
              };
            },
            onCreateFlashcards: async (input) => {
              if (!this.flashcardAiManageService) {
                throw new Error('FlashcardAiManageService chưa được khởi tạo');
              }

              const uuidRegex =
                /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
              const targetDeckId =
                typeof input.deckId === 'string' &&
                uuidRegex.test(input.deckId.trim())
                  ? input.deckId.trim()
                  : undefined;
              const target = targetDeckId
                ? ({ kind: 'deck', deckId: targetDeckId } as const)
                : ({ kind: 'new' } as const);

              const rawCount =
                typeof input.count === 'number' && Number.isFinite(input.count)
                  ? Math.round(input.count)
                  : 10;
              const count = Math.min(50, Math.max(1, rawCount));

              const allowedTypes = new Set<'basic' | 'cloze' | 'type_in'>([
                'basic',
                'cloze',
                'type_in',
              ]);
              const filteredTypes = Array.isArray(input.types)
                ? [...new Set(input.types.filter((t) => allowedTypes.has(t)))]
                : [];
              const types: Array<'basic' | 'cloze' | 'type_in'> =
                filteredTypes.length > 0 ? filteredTypes : ['basic', 'cloze'];

              const sourceResolution = resolveArtifactSourceTarget({
                toolKind: 'flashcards',
                explicitDocumentIds: input.documentIds,
                availableDocuments,
                attachedDocumentIds: ragContext.attachedDocumentIds,
                workspaceContext,
                messages: sanitizedTurnMessages,
              });

              if (sourceResolution.status !== 'resolved') {
                return {
                  deckId: '',
                  deckName: '',
                  targetKind: target.kind,
                  savedCount: 0,
                  requestedCount: count,
                  droppedCount: 0,
                  types,
                  documentNames: [],
                  createdAt: '',
                  status: sourceResolution.status,
                  ...(sourceResolution.status === 'needs_clarification'
                    ? {
                        missingField: sourceResolution.missingField,
                        candidates: sourceResolution.candidates,
                      }
                    : {}),
                  message: sourceResolution.message,
                };
              }

              const appliedDefaults: string[] = [];
              if (input.count === undefined) {
                appliedDefaults.push('10 thẻ');
              }
              if (filteredTypes.length === 0) {
                appliedDefaults.push('loại Cơ bản & Điền khuyết');
              }
              if (sourceResolution.resolutionKind === 'anti_repeat_all') {
                appliedDefaults.push('toàn bộ tài liệu trong phiên');
              }

              const catalogMap = new Map(
                (availableDocuments ?? []).map((d) => [
                  d.documentId,
                  d.fileName,
                ]),
              );
              const resolvedDocumentIds: string[] | 'all' =
                sourceResolution.resolutionKind === 'single_doc' ||
                sourceResolution.resolutionKind === 'anti_repeat_all'
                  ? 'all'
                  : sourceResolution.documentIds;

              const created = await this.flashcardAiManageService.generateWithAi(
                ragContext.userId,
                {
                  conversationId: ragContext.conversationId,
                  target,
                  documentIds: resolvedDocumentIds,
                  count,
                  types,
                  instructions: input.instructions?.trim() || '',
                  deckName: input.deckName?.trim() || undefined,
                },
              );

              const documentNames =
                resolvedDocumentIds === 'all'
                  ? (availableDocuments ?? []).map((d) => d.fileName)
                  : resolvedDocumentIds
                      .map((id) => catalogMap.get(id))
                      .filter((name): name is string => Boolean(name));

              const createdAt = new Date().toISOString();

              workspaceSyncChannel.emit({
                resource: 'flashcard',
                action: target.kind === 'deck' ? 'updated' : 'created',
                conversationId: ragContext.conversationId,
                entityId: created.deckId,
                targetKind: target.kind,
                title: created.deckName,
                count: created.stats.saved,
                occurredAt: createdAt,
              });

              return {
                deckId: created.deckId,
                deckName: created.deckName,
                deckDescription: created.deckDescription,
                targetKind: target.kind,
                savedCount: created.stats.saved,
                requestedCount: created.stats.requested,
                droppedCount: created.stats.dropped,
                types,
                documentNames,
                createdAt,
                status: 'created',
                ...(appliedDefaults.length > 0 ? { appliedDefaults } : {}),
              };
            },
            onCreateQuiz: async (input) => {
              if (!this.quizService) {
                throw new Error('QuizService chưa được khởi tạo');
              }

              const uuidRegex =
                /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

              const rawCount =
                typeof input.questionCount === 'number' &&
                Number.isFinite(input.questionCount)
                  ? Math.round(input.questionCount)
                  : 10;
              const questionCount = Math.min(30, Math.max(1, rawCount));

              const allowedDifficulties = new Set<
                'basic' | 'applied' | 'advanced'
              >(['basic', 'applied', 'advanced']);
              const difficulty: 'basic' | 'applied' | 'advanced' =
                input.difficulty && allowedDifficulties.has(input.difficulty)
                  ? input.difficulty
                  : 'applied';

              const allowedTypes = new Set<QuestionTypeEnum>([
                QuestionTypeEnum.single_choice,
                QuestionTypeEnum.multiple_choice,
                QuestionTypeEnum.true_false,
                QuestionTypeEnum.short_answer,
                QuestionTypeEnum.essay,
              ]);
              const filteredTypes = Array.isArray(input.types)
                ? [
                    ...new Set(
                      input.types.filter((t): t is QuestionTypeEnum =>
                        allowedTypes.has(t as QuestionTypeEnum),
                      ),
                    ),
                  ]
                : [];
              const types: QuestionTypeEnum[] =
                filteredTypes.length > 0
                  ? filteredTypes
                  : [QuestionTypeEnum.single_choice, QuestionTypeEnum.essay];

              const targetDeckId =
                typeof input.deckId === 'string' &&
                uuidRegex.test(input.deckId.trim())
                  ? input.deckId.trim()
                  : undefined;

              if (targetDeckId) {
                const deckAllowedTypes = types.filter(
                  (t) =>
                    t === QuestionTypeEnum.single_choice ||
                    t === QuestionTypeEnum.true_false ||
                    t === QuestionTypeEnum.short_answer,
                );
                const resolvedDeckTypes =
                  deckAllowedTypes.length > 0
                    ? deckAllowedTypes
                    : [
                        QuestionTypeEnum.single_choice,
                        QuestionTypeEnum.true_false,
                        QuestionTypeEnum.short_answer,
                      ];

                const deckDefaults: string[] = [];
                if (input.questionCount === undefined) {
                  deckDefaults.push('10 câu hỏi');
                }
                if (filteredTypes.length === 0) {
                  deckDefaults.push('dạng Trắc nghiệm, Đúng/Sai & Điền từ');
                }

                const createdFromDeck =
                  await this.quizService.generateFromDeck(
                    ragContext.userId,
                    ragContext.conversationId,
                    {
                      deckId: targetDeckId,
                      questionCount,
                      types: resolvedDeckTypes,
                    },
                  );

                const actualQuestionCount = Array.isArray(
                  createdFromDeck.questions,
                )
                  ? createdFromDeck.questions.length
                  : questionCount;
                const createdAt =
                  createdFromDeck.createdAt || new Date().toISOString();

                workspaceSyncChannel.emit({
                  resource: 'quiz',
                  action: 'created',
                  conversationId: ragContext.conversationId,
                  entityId: createdFromDeck.id,
                  title: createdFromDeck.title,
                  count: actualQuestionCount,
                  occurredAt: createdAt,
                });

                return {
                  quizId: createdFromDeck.id,
                  title: createdFromDeck.title,
                  description: createdFromDeck.description,
                  source: createdFromDeck.source,
                  questionCount: actualQuestionCount,
                  requestedCount: questionCount,
                  types: resolvedDeckTypes,
                  difficulty,
                  documentNames: createdFromDeck.sourceDeckName
                    ? [createdFromDeck.sourceDeckName]
                    : ['Bộ thẻ Flashcard'],
                  createdAt,
                  status: 'created',
                  ...(deckDefaults.length > 0
                    ? { appliedDefaults: deckDefaults }
                    : {}),
                };
              }

              const sourceResolution = resolveArtifactSourceTarget({
                toolKind: 'quiz',
                explicitDocumentIds: input.documentIds,
                availableDocuments,
                attachedDocumentIds: ragContext.attachedDocumentIds,
                workspaceContext,
                messages: sanitizedTurnMessages,
              });

              if (sourceResolution.status !== 'resolved') {
                return {
                  quizId: '',
                  title: '',
                  source: 'ai',
                  questionCount: 0,
                  requestedCount: questionCount,
                  types,
                  difficulty,
                  documentNames: [],
                  createdAt: '',
                  status: sourceResolution.status,
                  ...(sourceResolution.status === 'needs_clarification'
                    ? {
                        missingField: sourceResolution.missingField,
                        candidates: sourceResolution.candidates,
                      }
                    : {}),
                  message: sourceResolution.message,
                };
              }

              const appliedDefaults: string[] = [];
              if (input.questionCount === undefined) {
                appliedDefaults.push('10 câu hỏi');
              }
              if (filteredTypes.length === 0) {
                appliedDefaults.push('dạng Trắc nghiệm & Tự luận');
              }
              if (!input.difficulty) {
                appliedDefaults.push('độ khó Vận dụng');
              }
              if (sourceResolution.resolutionKind === 'anti_repeat_all') {
                appliedDefaults.push('toàn bộ tài liệu trong phiên');
              }

              const catalogMap = new Map(
                (availableDocuments ?? []).map((d) => [
                  d.documentId,
                  d.fileName,
                ]),
              );
              const resolvedDocumentIds: string[] | undefined =
                sourceResolution.resolutionKind === 'anti_repeat_all'
                  ? undefined
                  : sourceResolution.documentIds;

              const allowedBloomPresets = new Set<
                'familiarize' | 'balanced' | 'exam_prep'
              >(['familiarize', 'balanced', 'exam_prep']);
              const bloomPreset =
                input.bloomPreset && allowedBloomPresets.has(input.bloomPreset)
                  ? input.bloomPreset
                  : undefined;

              const created = await this.quizService.generateWithAI(
                ragContext.userId,
                ragContext.conversationId,
                {
                  documentIds: resolvedDocumentIds,
                  questionCount,
                  types,
                  difficulty,
                  ...(bloomPreset ? { bloomPreset } : {}),
                },
              );

              const documentNames = resolvedDocumentIds
                ? resolvedDocumentIds
                    .map((id) => catalogMap.get(id))
                    .filter((name): name is string => Boolean(name))
                : (availableDocuments ?? []).map((d) => d.fileName);

              const actualQuestionCount = Array.isArray(created.questions)
                ? created.questions.length
                : questionCount;
              const createdAt = created.createdAt || new Date().toISOString();

              workspaceSyncChannel.emit({
                resource: 'quiz',
                action: 'created',
                conversationId: ragContext.conversationId,
                entityId: created.id,
                title: created.title,
                count: actualQuestionCount,
                occurredAt: createdAt,
              });

              return {
                quizId: created.id,
                title: created.title,
                description: created.description,
                source: created.source,
                questionCount: actualQuestionCount,
                requestedCount: questionCount,
                types,
                difficulty,
                documentNames,
                createdAt,
                status: 'created',
                ...(appliedDefaults.length > 0 ? { appliedDefaults } : {}),
              };
            },
            ...(this.workspaceMutationService
              ? (() => {
                  const mutationCtx: WorkspaceMutationContext = {
                    userId: ragContext.userId,
                    conversationId: ragContext.conversationId,
                    chatSessionId,
                    subjectId: workspaceContext?.location.subjectId,
                    workspaceContext,
                    syncNotifier: workspaceSyncChannel,
                  };
                  return {
                    onManageNotes: (input: any, toolCallId?: string) =>
                      this.workspaceMutationService!.executeManageNotes(
                        mutationCtx,
                        input,
                        toolCallId,
                      ),
                    onManageFlashcards: (input: any, toolCallId?: string) =>
                      this.workspaceMutationService!.executeManageFlashcards(
                        mutationCtx,
                        input,
                        toolCallId,
                      ),
                    onManageQuiz: (input: any, toolCallId?: string) =>
                      this.workspaceMutationService!.executeManageQuiz(
                        mutationCtx,
                        input,
                        toolCallId,
                      ),
                    onManageEditableDocument: (
                      input: any,
                      toolCallId?: string,
                    ) =>
                      this.workspaceMutationService!.executeManageEditableDocument(
                        mutationCtx,
                        input,
                        toolCallId,
                      ),
                    onManageWorkspaceAndJobs: (
                      input: any,
                      toolCallId?: string,
                    ) =>
                      this.workspaceMutationService!.executeManageWorkspaceAndJobs(
                        mutationCtx,
                        input,
                        toolCallId,
                      ),
                  };
                })()
              : {}),
            ...(this.canvasArtifactsService
              ? {
                  onManageCanvas: async (input: {
                    action: 'create' | 'update' | 'get';
                    artifactId?: string;
                    title?: string;
                    kind?: 'document' | 'code' | 'html' | 'svg' | 'mermaid';
                    language?: string;
                    content?: string;
                    changeSummary?: string;
                    versionNumber?: number;
                  }) => {
                    const svc = this.canvasArtifactsService!;
                    const kind = input.kind ?? 'document';
                    try {
                      if (input.action === 'get') {
                        if (!input.artifactId || !UUID_REGEX.test(input.artifactId)) {
                          return {
                            ok: false,
                            action: 'get' as const,
                            message: 'Thiếu hoặc sai định dạng artifactId.',
                          };
                        }
                        const detail = await svc.getArtifactById(
                          ragContext.userId,
                          input.artifactId,
                        );
                        const version = input.versionNumber
                          ? await svc.getVersion(
                              ragContext.userId,
                              input.artifactId,
                              input.versionNumber,
                            )
                          : detail.active_version;
                        const content =
                          version?.content_markdown ??
                          (Array.isArray(version?.content_json)
                            ? serializeBlockNoteToMarkdown(version.content_json)
                                .markdown
                            : '');
                        return {
                          ok: true,
                          action: 'get' as const,
                          artifactId: detail.id,
                          title: detail.title,
                          kind: detail.kind as
                            | 'document'
                            | 'code'
                            | 'html'
                            | 'svg'
                            | 'mermaid',
                          language: detail.language,
                          versionNumber:
                            version?.version_number ??
                            detail.current_version_number,
                          changeSummary: version?.change_summary ?? null,
                          content,
                          message: `Đã đọc nội dung "${detail.title}" (v${version?.version_number ?? detail.current_version_number}).`,
                        };
                      }

                      if (input.action === 'create') {
                        if (!input.content || !input.content.trim()) {
                          return {
                            ok: false,
                            action: 'create' as const,
                            message: 'Thiếu nội dung để tạo Canvas artifact.',
                          };
                        }
                        const { artifact, previewSnippet } =
                          await svc.createArtifact(
                            ragContext.userId,
                            ragContext.conversationId,
                            {
                              title: input.title?.trim() || 'Canvas mới',
                              kind,
                              language: input.language,
                              chat_session_id: chatSessionId,
                              author_type: 'ai',
                              content_markdown: input.content,
                              change_summary:
                                input.changeSummary?.trim() ||
                                'Phiên bản đầu tiên từ AI',
                            },
                          );
                        return {
                          ok: true,
                          action: 'create' as const,
                          artifactId: artifact.id,
                          title: artifact.title,
                          kind: artifact.kind as
                            | 'document'
                            | 'code'
                            | 'html'
                            | 'svg'
                            | 'mermaid',
                          language: artifact.language,
                          versionNumber: artifact.current_version_number,
                          changeSummary:
                            artifact.active_version?.change_summary ?? null,
                          previewSnippet,
                          message: `Đã tạo Canvas "${artifact.title}" (v${artifact.current_version_number}).`,
                        };
                      }

                      // update
                      if (!input.artifactId || !UUID_REGEX.test(input.artifactId)) {
                        return {
                          ok: false,
                          action: 'update' as const,
                          message: 'Thiếu hoặc sai định dạng artifactId để cập nhật.',
                        };
                      }
                      if (!input.content || !input.content.trim()) {
                        return {
                          ok: false,
                          action: 'update' as const,
                          message: 'Thiếu nội dung cập nhật cho Canvas artifact.',
                        };
                      }
                      const { artifact, previewSnippet } =
                        await svc.saveNewVersion(
                          ragContext.userId,
                          input.artifactId,
                          {
                            title: input.title,
                            author_type: 'ai',
                            content_markdown: input.content,
                            change_summary:
                              input.changeSummary?.trim() ||
                              'Cập nhật nội dung từ AI',
                          },
                        );
                      return {
                        ok: true,
                        action: 'update' as const,
                        artifactId: artifact.id,
                        title: artifact.title,
                        kind: artifact.kind as
                          | 'document'
                          | 'code'
                          | 'html'
                          | 'svg'
                          | 'mermaid',
                        language: artifact.language,
                        versionNumber: artifact.current_version_number,
                        changeSummary:
                          artifact.active_version?.change_summary ?? null,
                        previewSnippet,
                        message: `Đã cập nhật Canvas "${artifact.title}" lên phiên bản v${artifact.current_version_number}.`,
                      };
                    } catch (err: unknown) {
                      const msg =
                        err instanceof Error
                          ? err.message
                          : 'Không thể thao tác với Canvas artifact.';
                      return {
                        ok: false,
                        action: input.action,
                        artifactId: input.artifactId,
                        message: msg,
                      };
                    }
                  },
                }
              : {}),
          }
        : { chatSessionId, chatConfig: config, ...webCallbacks },
      );
    } catch (error) {
      await releaseSuperdocTurnSession?.().catch(() => undefined);
      throw error;
    }

    if (streamResult && typeof streamResult === 'object') {
      Object.assign(streamResult, { workspaceSyncChannel });
    }

    return streamResult;
  }

  // ── 3. Function tổng hợp điều phối toàn bộ chu trình Chat ──
  async handleChatStream(
    userId: string,
    chatSessionId: string,
    messages: UIMessage[],
    abortSignal?: AbortSignal,
    attachedDocumentIds?: string[],
    chatOptions?: {
      modelId?: string;
      effort?: string;
      activeWordContext?: {
        documentId: string;
        changeMode?: 'tracked' | 'direct';
        selectedText?: string;
      };
      uiContext?: WorkspaceUiContextDto;
      uiContextDisabled?: boolean;
    },
  ) {
    console.log(
      `[ChatAgentService] handleChatStream: verifying session ${chatSessionId} for user ${userId}...`,
    );
    // a. Xác thực quyền truy cập phiên của người dùng và lấy conversation_id
    const chatSession = await this.getChatSessionById(userId, chatSessionId);

    // b. Xác thực toàn bộ mảng tin nhắn UIMessage[] theo schemas công cụ
    const validatedMessages =
      typeof this.chatAgentAiService?.validateIncomingMessages === 'function'
        ? await this.chatAgentAiService.validateIncomingMessages(messages)
        : messages;

    // c. Lưu tin nhắn vào Database dưới dạng JsonB:
    // - Nếu tin nhắn cuối là của user: lưu user message vào DB
    // - Nếu tin nhắn cuối là của assistant (Human-in-the-loop: user vừa gửi output cho client-side tool askUserQuestion):
    //   cập nhật lại tin nhắn assistant đó trong DB
    const lastMessage = validatedMessages[validatedMessages.length - 1];
    if (lastMessage) {
      if (lastMessage.role === 'user') {
        console.log(
          `[ChatAgentService] Saving user message for session ${chatSessionId}...`,
        );
        await this.saveUIMessage(chatSessionId, lastMessage);
      } else if (lastMessage.role === 'assistant') {
        console.log(
          `[ChatAgentService] Updating assistant message (tool output) for session ${chatSessionId}...`,
        );
        await this.saveUIMessage(chatSessionId, lastMessage);
      }
    }

    // d. Tự động sinh tiêu đề ngầm (Fire-and-forget Asynchronous Fast LLM)
    this.triggerAutoHeaderAsync(userId, chatSessionId, validatedMessages);

    // e. Khởi tạo luồng sinh văn bản từ AI kèm ngữ cảnh RAG & Summary Tools
    return this.executeAiChatStream(
      chatSessionId,
      validatedMessages,
      abortSignal,
      {
        userId,
        conversationId: chatSession.conversation_id,
        attachedDocumentIds,
      },
      chatOptions,
    );
  }

  private triggerAutoHeaderAsync(
    userId: string,
    chatSessionId: string,
    messages: UIMessage[],
  ) {
    const userMessages = messages.filter((m) => m.role === 'user');
    // Chỉ kích hoạt tự động đặt tiêu đề cho 1-2 tin nhắn đầu tiên của cuộc trò chuyện
    if (userMessages.length > 2) return;

    setImmediate(async () => {
      try {
        const title =
          await this.chatAgentAiService.generateSessionTitle(userMessages);
        if (title && title.length >= 2) {
          await this.chatAgentRepo.updateChatSession(
            chatSessionId,
            title,
            userId,
          );
          console.log(
            `[ChatAgentService] Auto-header updated: session=${chatSessionId}, title="${title}"`,
          );
        }
      } catch (err: any) {
        console.warn(
          `[ChatAgentService] Auto-header error for session ${chatSessionId}: ${err?.message}`,
        );
      }
    });
  }
}
