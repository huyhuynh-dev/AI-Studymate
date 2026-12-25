import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { RepoModule } from '../repo/repo.module.js';
import { CanvasArtifactsController } from './canvas-artifacts.controller.js';
import { CanvasArtifactsService } from './canvas-artifacts.service.js';

@Module({
  imports: [PrismaModule, RepoModule, AiModule],
  controllers: [CanvasArtifactsController],
  providers: [CanvasArtifactsService],
  exports: [CanvasArtifactsService],
})
export class CanvasArtifactsModule {}
