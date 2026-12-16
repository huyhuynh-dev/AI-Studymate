import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { vi } from 'vitest';
import { StorageService } from './storage.service.js';
import {
  buildAttachmentContentDisposition,
  sanitizeAsciiFileName,
} from './content-disposition.helper.js';

describe('StorageService', () => {
  let service: StorageService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        StorageService,
        {
          provide: ConfigService,
          useValue: {
            getOrThrow: vi.fn((key: string) => {
              if (key === 'CLOUDFLARE_R2_ENDPOINT') return 'https://r2.example.com';
              return `mock-${key}`;
            }),
          },
        },
      ],
    }).compile();

    service = module.get<StorageService>(StorageService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('tạo header Content-Disposition chuẩn RFC 5987 giữ nguyên tiếng Việt có dấu và fallback ASCII dễ đọc', () => {
    expect(sanitizeAsciiFileName('Bản tóm tắt ôn thi chính thức.pdf')).toBe(
      'Ban_tom_tat_on_thi_chinh_thuc.pdf',
    );
    const header = buildAttachmentContentDisposition('Bản tóm tắt ôn thi chính thức.pdf');
    expect(header).toContain('filename="Ban_tom_tat_on_thi_chinh_thuc.pdf"');
    expect(header).toContain(
      "filename*=UTF-8''B%E1%BA%A3n%20t%C3%B3m%20t%E1%BA%AFt%20%C3%B4n%20thi%20ch%C3%ADnh%20th%E1%BB%A9c.pdf",
    );
  });
});
