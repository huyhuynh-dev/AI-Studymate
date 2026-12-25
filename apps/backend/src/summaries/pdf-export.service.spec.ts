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

  it('xuất đúng divider, mathBlock, inline math và diagram (Mermaid) sang HTML PDF', () => {
    const html = service.convertBlockNoteToHtml('Tài liệu từ Canvas', [
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Độ phức tạp là ' },
          { type: 'math', content: 'O(\\log n)' },
        ],
      },
      {
        type: 'mathBlock',
        content: 'T(n) = T(n/2) + O(1)',
      },
      {
        type: 'divider',
      },
      {
        type: 'diagram',
        content: 'flowchart TD\n  A["Start"] --> B["End"]',
      },
    ]);

    expect(html).toContain('doc-inline-math');
    expect(html).toContain('doc-math-block');
    expect(html).toContain('T(n) = T(n/2) + O(1)');
    expect(html).toContain('<hr');
    expect(html).toContain('doc-diagram-block');
    expect(html).toContain('Sơ đồ Mermaid');
  });
});
