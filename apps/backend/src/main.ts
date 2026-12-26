import type { Server as HttpServer } from 'node:http';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule, ObserveInstrument } from './app.module.js';
import { ValidationPipe } from '@nestjs/common';
import { json, urlencoded } from 'express';
import { HttpLoggingFilter } from './common/filters/http-logging.filter.js';
import { SuperDocCollaborationService } from './documents/collaboration/superdoc-collaboration.service.js';

function buildCorsOrigin(
  rawOrigin?: string,
): boolean | string | (string | RegExp)[] {
  const value = rawOrigin?.trim();
  if (!value) {
    return 'http://localhost:3000';
  }
  const parts = value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  if (parts.length === 1 && !parts[0].includes('*')) {
    return parts[0];
  }
  return parts.map((pattern) => {
    if (!pattern.includes('*')) {
      return pattern;
    }
    const escaped = pattern
      .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
      .replace(/\*/g, '[a-z0-9-]+');
    return new RegExp(`^${escaped}$`, 'i');
  });
}

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    instrument: ObserveInstrument,
  });

  // Tin tưởng 1 hop reverse proxy (Cloudflare Tunnel / Next.js BFF) để Throttler đọc đúng IP thật
  app.set('trust proxy', 1);

  // Mở rộng giới hạn body parser lên 25mb để hỗ trợ đồng bộ bản nháp DOCX SuperDoc và dữ liệu RAG
  app.use(json({ limit: '25mb' }));
  app.use(urlencoded({ extended: true, limit: '25mb' }));

  app.enableCors({
    origin: buildCorsOrigin(process.env.CORS_ORIGIN),
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE',
    credentials: true,
  });

  app.useGlobalPipes(new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true, // CQ-10: Trả 400 nếu client gửi field không có trong DTO
    transform: true,
  }));
  app.useGlobalFilters(new HttpLoggingFilter());

  const port = Number(process.env.PORT ?? 3001);
  await app.listen(port);
  app
    .get(SuperDocCollaborationService)
    .attachHttpServer(app.getHttpServer() as HttpServer, port);
}
await bootstrap();
