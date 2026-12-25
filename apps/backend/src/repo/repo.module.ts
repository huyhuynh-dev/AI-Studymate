import { Module } from '@nestjs/common';
import { UsersRepoService } from './users-repo/users-repo.service.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { SubjectsRepoService } from './subjects-repo/subjects-repo.service.js';
import { ConversationsRepoService } from './conversations-repo/conversations-repo.service.js';
import { DocumentsRepoService } from './documents-repo/documents-repo.service.js';
import { DocumentChunksRepoService } from './document-chunks-repo/document-chunks-repo.service.js';
import { DocumentAssetsRepoService } from './document-assets-repo/document-assets-repo.service.js';
import { SummariesRepoService } from './summaries-repo/summaries-repo.service.js';
import { ChatAgentRepoService } from './chat-agent-repo/chat-agent-repo.service.js';
import { DeckFlashcardRepoService } from './deck-flashcard-repo/deck-flashcard-repo.service.js';
import { QuizRepoService } from './quiz-repo/quiz-repo.service.js';
import { AnalyticsRepoService } from './analytics-repo/analytics-repo.service.js';
import { WebSourceCachesRepoService } from './web-source-caches-repo/web-source-caches-repo.service.js';
import { ChatMediaAssetsRepoService } from './chat-media-assets-repo/chat-media-assets-repo.service.js';

@Module({
  imports: [PrismaModule],
  providers: [
    UsersRepoService,
    SubjectsRepoService,
    ConversationsRepoService,
    DocumentsRepoService,
    DocumentChunksRepoService,
    DocumentAssetsRepoService,
    SummariesRepoService,
    ChatAgentRepoService,
    DeckFlashcardRepoService,
    QuizRepoService,
    AnalyticsRepoService,
    WebSourceCachesRepoService,
    ChatMediaAssetsRepoService,
  ],
  exports: [
    UsersRepoService,
    SubjectsRepoService,
    ConversationsRepoService,
    DocumentsRepoService,
    DocumentChunksRepoService,
    DocumentAssetsRepoService,
    SummariesRepoService,
    ChatAgentRepoService,
    DeckFlashcardRepoService,
    QuizRepoService,
    AnalyticsRepoService,
    WebSourceCachesRepoService,
    ChatMediaAssetsRepoService,
  ],
})
export class RepoModule { }
