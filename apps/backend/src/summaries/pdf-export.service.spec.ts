import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { vi } from 'vitest';
import { PdfExportService } from './pdf-export.service.js';

describe('PdfExportService', () => {
  let service: PdfExportService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PdfExportService,
        {
          provide: ConfigService,
          useValue: { get: vi.fn() },
        },
      ],
    }).compile();

    service = module.get<PdfExportService>(PdfExportService);
  });

  it('gom các khối numberedListItem và bulletListItem liên tiếp vào cùng một thẻ <ol>/<ul> để không lặp số 1.', () => {
    const html = service.convertBlockNoteToHtml('Bản tóm tắt ôn thi chính thức', [
      {
        type: 'numberedListItem',
        content: [{ type: 'text', text: 'Bước đầu tiên' }],
        children: [
          {
            type: 'bulletListItem',
            content: [{ type: 'text', text: 'Ý phụ A' }],
          },
          {
            type: 'bulletListItem',
            content: [{ type: 'text', text: 'Ý phụ B' }],
          },
        ],
      },
      {
        type: 'numberedListItem',
        content: [{ type: 'text', text: 'Bước thứ hai' }],
      },
      {
        type: 'numberedListItem',
        content: [{ type: 'text', text: 'Bước thứ ba' }],
      },
    ]);

    expect(html).toContain(
      '<ol><li>Bước đầu tiên<ul><li>Ý phụ A</li><li>Ý phụ B</li></ul></li><li>Bước thứ hai</li><li>Bước thứ ba</li></ol>',
    );
    expect(html).not.toContain('position: fixed');
    expect(html).toContain('margin: 18mm 15mm 24mm 15mm');
  });
});
