import { describe, expect, it, vi } from 'vitest';
import { NotFoundException } from '@nestjs/common';
import { CanvasArtifactsService } from './canvas-artifacts.service.js';

function createMockPrisma() {
  const artifacts = new Map<string, any>();
  const versions = new Map<string, any>();
  const summaries = new Map<string, any>();
  let idSeq = 1;
  const nextId = (prefix: string) => `${prefix}-${idSeq++}`;

  const client: any = {
    canvasArtifact: {
      findUnique: vi.fn(async ({ where }: any) => artifacts.get(where.id) ?? null),
      findMany: vi.fn(async ({ where }: any) =>
        Array.from(artifacts.values()).filter(
          (a) =>
            a.conversation_id === where.conversation_id &&
            a.user_id === where.user_id &&
            (!where.chat_session_id || a.chat_session_id === where.chat_session_id),
        ),
      ),
      create: vi.fn(async ({ data }: any) => {
        const now = new Date();
        const row = {
          id: nextId('art'),
          ...data,
          linked_summary_id: null,
          created_at: now,
          updated_at: now,
        };
        artifacts.set(row.id, row);
        return row;
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const existing = artifacts.get(where.id);
        const next = { ...existing, ...data, updated_at: new Date() };
        artifacts.set(where.id, next);
        return next;
      }),
      delete: vi.fn(async ({ where }: any) => {
        const existing = artifacts.get(where.id);
        artifacts.delete(where.id);
        return existing;
      }),
    },
    canvasArtifactVersion: {
      findUnique: vi.fn(async ({ where }: any) => {
        const key = `${where.artifact_id_version_number.artifact_id}:${where.artifact_id_version_number.version_number}`;
        return versions.get(key) ?? null;
      }),
      findMany: vi.fn(async ({ where }: any) =>
        Array.from(versions.values())
          .filter((v) => v.artifact_id === where.artifact_id)
          .sort((a, b) => b.version_number - a.version_number),
      ),
      aggregate: vi.fn(async ({ where }: any) => {
        const nums = Array.from(versions.values())
          .filter((v) => v.artifact_id === where.artifact_id)
          .map((v) => v.version_number);
        return { _max: { version_number: nums.length > 0 ? Math.max(...nums) : null } };
      }),
      create: vi.fn(async ({ data }: any) => {
        const row = {
          id: nextId('ver'),
          ...data,
          content_json: data.content_json ?? null,
          content_markdown: data.content_markdown ?? null,
          change_summary: data.change_summary ?? null,
          created_at: new Date(),
        };
        versions.set(`${row.artifact_id}:${row.version_number}`, row);
        return row;
      }),
      update: vi.fn(async ({ where, data }: any) => {
        for (const [k, v] of versions.entries()) {
          if (v.id === where.id) {
            const next = { ...v, ...data };
            versions.set(k, next);
            return next;
          }
        }
        return null;
      }),
    },
    summary: {
      create: vi.fn(async ({ data }: any) => {
        const row = { id: nextId('sum'), ...data, created_at: new Date() };
        summaries.set(row.id, row);
        return row;
      }),
    },
    $transaction: vi.fn(async (fn: any) => fn(client)),
  };

  return { client, artifacts, versions, summaries };
}

describe('CanvasArtifactsService', () => {
  const userId = 'user-1';
  const conversationId = 'conv-1';

  it('creates a document artifact and parses Markdown to BlockNote JSON', async () => {
    const { client } = createMockPrisma();
    const convRepo = {
      getConversationById: vi.fn(async () => ({ id: conversationId })),
    };
    const service = new CanvasArtifactsService(client, convRepo as any);

    const result = await service.createArtifact(userId, conversationId, {
      title: 'Kế hoạch học tập',
      kind: 'document',
      author_type: 'ai',
      content_markdown: '# Chương 1\n\nNội dung **quan trọng**.',
    });

    expect(result.artifact.title).toBe('Kế hoạch học tập');
    expect(result.artifact.current_version_number).toBe(1);
    expect(result.artifact.versions).toHaveLength(1);
    expect(Array.isArray(result.artifact.active_version?.content_json)).toBe(true);
    expect(result.previewSnippet).toContain('Chương 1');
  });

  it('appends new version on saveNewVersion and restores previous version non-destructively', async () => {
    const { client } = createMockPrisma();
    const convRepo = {
      getConversationById: vi.fn(async () => ({ id: conversationId })),
    };
    const service = new CanvasArtifactsService(client, convRepo as any);

    const created = await service.createArtifact(userId, conversationId, {
      title: 'HTML Demo',
      kind: 'html',
      author_type: 'ai',
      content_markdown: '<h1>V1</h1>',
    });

    const v2 = await service.saveNewVersion(userId, created.artifact.id, {
      author_type: 'ai',
      content_markdown: '<h1>V2</h1>',
      change_summary: 'Cập nhật tiêu đề',
    });
    expect(v2.artifact.current_version_number).toBe(2);
    expect(v2.artifact.active_version?.content_markdown).toBe('<h1>V2</h1>');

    const restored = await service.restoreVersion(userId, created.artifact.id, 1);
    expect(restored.current_version_number).toBe(3);
    expect(restored.active_version?.content_markdown).toBe('<h1>V1</h1>');
    expect(restored.active_version?.change_summary).toContain('v1');
    expect(restored.versions).toHaveLength(3);
  });

  it('saves an artifact to a new manual Summary and links linked_summary_id', async () => {
    const { client, summaries } = createMockPrisma();
    const convRepo = {
      getConversationById: vi.fn(async () => ({ id: conversationId })),
    };
    const service = new CanvasArtifactsService(client, convRepo as any);

    const created = await service.createArtifact(userId, conversationId, {
      title: 'Sơ đồ kiến trúc',
      kind: 'mermaid',
      author_type: 'ai',
      content_markdown: 'flowchart LR\n  A --> B',
    });

    const saved = await service.saveToSummary(userId, created.artifact.id, {});
    expect(saved.summaryId).toBeTruthy();
    expect(saved.artifact.linked_summary_id).toBe(saved.summaryId);
    expect(summaries.get(saved.summaryId)?.source).toBe('manual');
    expect(Array.isArray(summaries.get(saved.summaryId)?.content_json)).toBe(true);
  });

  it('denies access when another user tries to read an artifact', async () => {
    const { client } = createMockPrisma();
    const convRepo = {
      getConversationById: vi.fn(async () => ({ id: conversationId })),
    };
    const service = new CanvasArtifactsService(client, convRepo as any);

    const created = await service.createArtifact(userId, conversationId, {
      title: 'Private Doc',
      kind: 'document',
      content_markdown: 'Secret',
    });

    await expect(
      service.getArtifactById('other-user', created.artifact.id),
    ).rejects.toThrow(NotFoundException);
  });

  it('sanitizes previewSnippet, strips raw [cN] citations, normalizes Mermaid labels, and downgrades custom blocks on saveToSummary', async () => {
    const { client, summaries } = createMockPrisma();
    const convRepo = {
      getConversationById: vi.fn(async () => ({ id: conversationId })),
    };
    const service = new CanvasArtifactsService(client, convRepo as any);

    const created = await service.createArtifact(userId, conversationId, {
      title: 'Canvas Đầy Đủ',
      kind: 'document',
      author_type: 'ai',
      content_markdown: [
        '# Tiêu đề chính',
        '',
        'Đoạn văn có trích dẫn. [c1] [c2]',
        '',
        '```mermaid',
        'flowchart TD',
        '  A[left = 0; right = len(arr) - 1] --> B{arr[mid] == target?}',
        '```',
        '',
        '```svg',
        '<svg viewBox="0 0 10 10"><circle cx="5" cy="5" r="4"/></svg>',
        '```',
      ].join('\n'),
    });

    expect(created.previewSnippet).not.toContain('#');
    expect(created.previewSnippet).not.toContain('[c1]');
    const blocks = created.artifact.active_version?.content_json as any[];
    expect(
      blocks.some(
        (b) =>
          b.type === 'diagram' &&
          typeof b.content === 'string' &&
          b.content.includes('A["left = 0; right = len(arr) - 1"]') &&
          b.content.includes('B{"arr[mid] == target?"}'),
      ),
    ).toBe(true);
    expect(blocks.some((b) => b.type === 'svgBlock')).toBe(true);

    const saved = await service.saveToSummary(userId, created.artifact.id, {});
    const summaryBlocks = summaries.get(saved.summaryId)?.content_json as any[];
    expect(summaryBlocks.some((b) => b.type === 'svgBlock')).toBe(false);
    expect(
      summaryBlocks.some(
        (b) => b.type === 'codeBlock' && b.props?.language === 'svg',
      ),
    ).toBe(true);
  });
});
