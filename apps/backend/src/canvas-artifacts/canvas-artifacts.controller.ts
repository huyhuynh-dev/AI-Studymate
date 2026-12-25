import {
  Body,
  Controller,
  Delete,
  Get,
  Logger,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { pipeUIMessageStreamToResponse } from 'ai';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { BlocknoteService } from '../ai/blocknote.service.js';
import { BlocknoteAiDto } from '../ai/dto/blocknote-ai.dto.js';
import { CanvasArtifactsService } from './canvas-artifacts.service.js';
import {
  CreateCanvasArtifactDto,
  SaveCanvasToSummaryDto,
  SaveCanvasVersionDto,
  UpdateCanvasArtifactDto,
} from './dto/canvas-artifact.dto.js';

@Controller()
@UseGuards(JwtAuthGuard)
export class CanvasArtifactsController {
  private readonly logger = new Logger(CanvasArtifactsController.name);

  constructor(
    private readonly canvasArtifactsService: CanvasArtifactsService,
    private readonly blocknoteService: BlocknoteService,
  ) {}

  private getUserId(req: Request): string {
    if (!req.user) {
      throw new UnauthorizedException('Người dùng chưa được xác thực');
    }
    return (req.user as { userId: string; email: string }).userId;
  }

  @Get('conversations/:conversationId/canvas-artifacts')
  async listByConversation(
    @Req() req: Request,
    @Param('conversationId', new ParseUUIDPipe()) conversationId: string,
    @Query('chatSessionId') chatSessionId?: string,
  ) {
    return this.canvasArtifactsService.listByConversation(
      this.getUserId(req),
      conversationId,
      chatSessionId,
    );
  }

  @Post('conversations/:conversationId/canvas-artifacts')
  async createArtifact(
    @Req() req: Request,
    @Param('conversationId', new ParseUUIDPipe()) conversationId: string,
    @Body() dto: CreateCanvasArtifactDto,
  ) {
    const result = await this.canvasArtifactsService.createArtifact(
      this.getUserId(req),
      conversationId,
      dto,
    );
    return result.artifact;
  }

  @Get('canvas-artifacts/:id')
  async getArtifactById(
    @Req() req: Request,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.canvasArtifactsService.getArtifactById(this.getUserId(req), id);
  }

  @Get('canvas-artifacts/:id/versions/:versionNumber')
  async getVersion(
    @Req() req: Request,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('versionNumber', ParseIntPipe) versionNumber: number,
  ) {
    return this.canvasArtifactsService.getVersion(
      this.getUserId(req),
      id,
      versionNumber,
    );
  }

  @Patch('canvas-artifacts/:id')
  async updateArtifact(
    @Req() req: Request,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateCanvasArtifactDto,
  ) {
    return this.canvasArtifactsService.updateArtifact(
      this.getUserId(req),
      id,
      dto,
    );
  }

  @Post('canvas-artifacts/:id/versions')
  async saveNewVersion(
    @Req() req: Request,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: SaveCanvasVersionDto,
  ) {
    const result = await this.canvasArtifactsService.saveNewVersion(
      this.getUserId(req),
      id,
      dto,
    );
    return result.artifact;
  }

  @Post('canvas-artifacts/:id/versions/:versionNumber/restore')
  async restoreVersion(
    @Req() req: Request,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('versionNumber', ParseIntPipe) versionNumber: number,
  ) {
    return this.canvasArtifactsService.restoreVersion(
      this.getUserId(req),
      id,
      versionNumber,
    );
  }

  @Post('canvas-artifacts/:id/save-to-summary')
  async saveToSummary(
    @Req() req: Request,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: SaveCanvasToSummaryDto,
  ) {
    return this.canvasArtifactsService.saveToSummary(
      this.getUserId(req),
      id,
      dto,
    );
  }

  /**
   * Stream BlockNote AI inline actions riêng cho Document Canvas (`@blocknote/xl-ai`).
   */
  @Throttle({ default: { limit: 15, ttl: 60000 } })
  @Post('canvas-artifacts/:id/ai-actions')
  async executeCanvasAiActions(
    @Req() req: Request,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: BlocknoteAiDto,
    @Res() response: Response,
  ): Promise<void> {
    const abortController = new AbortController();
    req.on('close', () => {
      if (!response.writableEnded) {
        abortController.abort();
      }
    });

    try {
      await this.canvasArtifactsService.getArtifactById(this.getUserId(req), id);

      const result = await this.blocknoteService.executeAiActions(
        dto.messages,
        dto.toolDefinitions,
        abortController.signal,
      );

      await pipeUIMessageStreamToResponse({
        response,
        stream: result.toUIMessageStream({
          onError: (error) => {
            this.logger.error(
              `Canvas BlockNote AI stream error (${id}): ${String(error)}`,
            );
            return 'AI stream failed';
          },
        }),
      });
    } catch (error) {
      this.logger.error(
        `Canvas BlockNote AI request failed (${id}): ${
          error instanceof Error ? (error.stack ?? error.message) : String(error)
        }`,
      );
      throw error;
    }
  }

  @Delete('canvas-artifacts/:id')
  async deleteArtifact(
    @Req() req: Request,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.canvasArtifactsService.deleteArtifact(this.getUserId(req), id);
  }
}
