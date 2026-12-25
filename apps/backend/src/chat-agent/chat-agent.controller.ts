import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response as ExpressResponse } from 'express';
import { pipeUIMessageStreamToResponse, TypeValidationError } from 'ai';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { CreateChatSessionDto } from './dto/create-chat-session.dto.js';
import { UpdateChatSessionDto } from './dto/update-chat-session.dto.js';
import { ChatStreamDto } from './dto/chat-stream.dto.js';
import { GenerateSuggestionsDto } from './dto/generate-suggestions.dto.js';
import { TranscribeAudioDto } from './dto/transcribe-audio.dto.js';
import { ChatAgentService } from './chat-agent.service.js';

@Controller('chat-agent')
@UseGuards(JwtAuthGuard)
export class ChatAgentController {
  constructor(private readonly chatAgentService: ChatAgentService) {}

  private getUserId(req: Request): string {
    if (!req.user) {
      throw new UnauthorizedException('Người dùng chưa được xác thực');
    }
    return (req.user as { userId: string }).userId;
  }

  @Post('conversations/:conversationId/sessions')
  async createChatSession(
    @Req() req: Request,
    @Param('conversationId', new ParseUUIDPipe()) conversationId: string,
    @Body() data: CreateChatSessionDto,
  ) {
    return this.chatAgentService.createChatSession(
      this.getUserId(req),
      conversationId,
      data,
    );
  }

  @Get('conversations/:conversationId/sessions')
  async getChatSessionsByConversationId(
    @Req() req: Request,
    @Param('conversationId', new ParseUUIDPipe()) conversationId: string,
  ) {
    return this.chatAgentService.getChatSessionsByConversationId(
      this.getUserId(req),
      conversationId,
    );
  }

  @Get('sessions/:id')
  async getChatSessionById(
    @Req() req: Request,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.chatAgentService.getChatSessionById(this.getUserId(req), id);
  }

  @Get('sessions/:id/messages')
  async getMessages(
    @Req() req: Request,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.chatAgentService.getMessagesBySessionId(
      this.getUserId(req),
      id,
    );
  }

  @Patch('sessions/:id')
  async updateChatSession(
    @Req() req: Request,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() data: UpdateChatSessionDto,
  ) {
    return this.chatAgentService.updateChatSession(
      this.getUserId(req),
      id,
      data,
    );
  }

  @Delete('sessions/:id')
  async deleteChatSession(
    @Req() req: Request,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.chatAgentService.deleteChatSession(this.getUserId(req), id);
  }

  @Post('sessions/:id/suggestions')
  async generateSuggestions(
    @Req() req: Request,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() data: GenerateSuggestionsDto,
  ) {
    return this.chatAgentService.generateFollowUpSuggestions(
      this.getUserId(req),
      id,
      data,
    );
  }

  @Get('conversations/:conversationId/actions')
  async listConversationAgentActions(
    @Req() req: Request,
    @Param('conversationId', new ParseUUIDPipe()) conversationId: string,
  ) {
    return this.chatAgentService.listConversationAgentActions(
      this.getUserId(req),
      conversationId,
    );
  }

  @Get('media/:mediaId')
  async getChatMediaAsset(
    @Req() req: Request,
    @Param('mediaId', new ParseUUIDPipe()) mediaId: string,
    @Res() res: ExpressResponse,
  ): Promise<void> {
    const { buffer, contentType, etag } =
      await this.chatAgentService.getChatMediaBinary(
        this.getUserId(req),
        mediaId,
      );

    res.setHeader('Cache-Control', 'private, max-age=86400, immutable');
    res.setHeader('ETag', etag);
    res.setHeader('X-Content-Type-Options', 'nosniff');

    const ifNoneMatch = req.headers['if-none-match'];
    if (typeof ifNoneMatch === 'string' && ifNoneMatch.trim() === etag) {
      res.status(304).end();
      return;
    }

    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Length', String(buffer.length));
    res.status(200).send(buffer);
  }

  @Post('actions/:actionLogId/undo')
  async undoAgentAction(
    @Req() req: Request,
    @Param('actionLogId', new ParseUUIDPipe()) actionLogId: string,
  ) {
    return this.chatAgentService.undoAgentAction(
      this.getUserId(req),
      actionLogId,
    );
  }

  @Post('transcribe')
  async transcribeAudio(
    @Req() req: Request,
    @Res({ passthrough: true }) response: ExpressResponse,
    @Body() data: TranscribeAudioDto,
  ) {
    const abortController = new AbortController();
    req.on('close', () => {
      if (!response.writableEnded) {
        abortController.abort();
      }
    });

    return this.chatAgentService.transcribeAudio(
      this.getUserId(req),
      data,
      abortController.signal,
    );
  }

  @Post('sessions/:id/chat')
  async streamChat(
    @Req() req: Request,
    @Res() response: ExpressResponse,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() data: ChatStreamDto,
  ) {
    const userId = this.getUserId(req);
    console.log(
      `[ChatAgentController] POST sessions/${id}/chat - User: ${userId}, Messages: ${data?.messages?.length}, Attached docs: ${data?.attachedDocumentIds?.length ?? 0}, ModelId: ${data?.modelId ?? 'default'}, Effort: ${data?.effort ?? 'default'}`,
    );

    const abortController = new AbortController();

    req.on('close', () => {
      // Chỉ abort khi client chủ động ngắt kết nối trước khi response hoàn tất
      if (!response.writableEnded) {
        console.log(
          `[ChatAgentController] Client prematurely closed connection for session ${id}`,
        );
        abortController.abort();
      }
    });

    try {
      const result = await this.chatAgentService.handleChatStream(
        userId,
        id,
        data.messages,
        abortController.signal,
        data.attachedDocumentIds,
        {
          modelId: data.modelId,
          effort: data.effort,
          activeWordContext: data.activeWordContext,
          uiContext: data.uiContext,
          uiContextDisabled: data.uiContextDisabled,
        },
      );

      const stream = this.chatAgentService.createChatUIMessageStream({
        streamResult: result,
        chatSessionId: id,
        originalMessages: data.messages,
      });

      await pipeUIMessageStreamToResponse({
        response,
        stream,
        headers: {
          'X-Accel-Buffering': 'no',
          'Cache-Control': 'no-cache, no-transform',
        },
      });
    } catch (error) {
      console.error(
        `[ChatAgentController] Error in streamChat for session ${id}:`,
        error,
      );
      if (!response.headersSent) {
        const isValidationErr =
          error instanceof TypeValidationError ||
          (error as any)?.name === 'TypeValidationError';
        const statusCode = isValidationErr ? 400 : 500;
        response.status(statusCode).json({ error: (error as Error).message });
      }
    }
  }
}
