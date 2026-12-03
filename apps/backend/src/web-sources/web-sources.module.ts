import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module.js';
import { DocumentsModule } from '../documents/documents.module.js';
import { RedisModule } from '../redis/redis.module.js';
import { RepoModule } from '../repo/repo.module.js';
import { SearchModule } from '../search/search.module.js';
import { StorageModule } from '../storage/storage.module.js';
import { AcademicSearchService } from './services/academic-search.service.js';
import { PuppeteerWebFetcherService } from './services/puppeteer-web-fetcher.service.js';
import { WebContentExtractorService } from './services/web-content-extractor.service.js';
import { WebDiscoveryService } from './services/web-discovery.service.js';
import { WebIngestionEventsService } from './services/web-ingestion-events.service.js';
import { WebIngestionQueueService } from './services/web-ingestion-queue.service.js';
import { WebIngestionProcessor } from './services/web-ingestion.processor.js';
import { WebSourcesController } from './web-sources.controller.js';

@Module({
  imports: [
    RepoModule,
    RedisModule,
    StorageModule,
    SearchModule,
    AiModule,
    DocumentsModule,
  ],
  controllers: [WebSourcesController],
  providers: [
    PuppeteerWebFetcherService,
    WebContentExtractorService,
    AcademicSearchService,
    WebDiscoveryService,
    WebIngestionEventsService,
    WebIngestionQueueService,
    WebIngestionProcessor,
  ],
  exports: [
    PuppeteerWebFetcherService,
    WebContentExtractorService,
    AcademicSearchService,
    WebDiscoveryService,
    WebIngestionEventsService,
    WebIngestionQueueService,
  ],
})
export class WebSourcesModule {}
