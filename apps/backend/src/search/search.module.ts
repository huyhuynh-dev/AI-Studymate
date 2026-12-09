import { Module } from '@nestjs/common';
import { RedisModule } from '../redis/redis.module.js';
import { TavilyService } from './tavily.service.js';

@Module({
  imports: [RedisModule],
  providers: [TavilyService],
  exports: [TavilyService],
})
export class SearchModule {}
