import { Test, TestingModule } from '@nestjs/testing';
import { vi } from 'vitest';
import type { Request } from 'express';
import { DocumentsController } from './documents.controller.js';
import { DocumentsService } from './documents.service.js';

describe('DocumentsController', () => {
  let controller: DocumentsController;
  let documentsService: {
    renameDocument: ReturnType<typeof vi.fn>;
    retryDocumentProcessing: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    documentsService = {
      renameDocument: vi.fn().mockResolvedValue({
        id: 'doc-1',
        file_name: 'Ten-moi.pdf',
      }),
      retryDocumentProcessing: vi.fn().mockResolvedValue({
        id: 'doc-1',
        ocr_status: 'pending',
        embed_status: 'pending',
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [DocumentsController],
      providers: [
        {
          provide: DocumentsService,
          useValue: documentsService,
        },
      ],
    }).compile();

    controller = module.get<DocumentsController>(DocumentsController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('renameDocument ủy quyền sang DocumentsService.renameDocument', async () => {
    const req = {
      user: { userId: 'user-1', email: 'test@example.com' },
    } as unknown as Request;

    const result = await controller.renameDocument(req, 'doc-1', {
      fileName: 'Ten-moi',
    });

    expect(documentsService.renameDocument).toHaveBeenCalledWith(
      'user-1',
      'doc-1',
      { fileName: 'Ten-moi' },
    );
    expect(result.file_name).toBe('Ten-moi.pdf');
  });

  it('retryProcessing ủy quyền sang DocumentsService.retryDocumentProcessing', async () => {
    const req = {
      user: { userId: 'user-1', email: 'test@example.com' },
    } as unknown as Request;

    const result = await controller.retryProcessing(req, 'doc-1');

    expect(documentsService.retryDocumentProcessing).toHaveBeenCalledWith(
      'user-1',
      'doc-1',
    );
    expect(result.ocr_status).toBe('pending');
  });
});
