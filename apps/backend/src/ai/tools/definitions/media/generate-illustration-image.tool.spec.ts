import { describe, expect, it, vi } from 'vitest';
import { ChatSessionToolTracker } from '../../tool-registry.service.js';
import {
  createGenerateIllustrationImageTool,
  MAX_IMAGE_GENERATIONS_PER_TURN,
} from './generate-illustration-image.tool.js';
import type { GenerateIllustrationImageToolOutput } from '../../types.js';

describe('generateIllustrationImage tool', () => {
  it('cấp phát mã gen1, lưu lightweightOutput và hướng dẫn chèn studymate-asset:gen1', async () => {
    const tracker = new ChatSessionToolTracker();
    const callback = vi.fn().mockResolvedValue({
      found: true,
      imageRef: 'gen1',
      assetId: 'media-uuid-1',
      prompt: 'Minimalist solar system educational illustration',
      alt: 'Hệ mặt trời',
      modelName: '@cf/black-forest-labs/flux-1-schnell',
      mimeType: 'image/jpeg',
      previewUrl: '/api/proxy/chat-agent/media/media-uuid-1',
    } satisfies GenerateIllustrationImageToolOutput);

    const genTool = createGenerateIllustrationImageTool(callback, tracker);
    const out = (await genTool.execute!(
      {
        prompt: 'Minimalist solar system educational illustration',
        alt: 'Hệ mặt trời',
      },
      { toolCallId: 'tc-gen-1', messages: [] },
    )) as GenerateIllustrationImageToolOutput;

    expect(out.found).toBe(true);
    expect(out.imageRef).toBe('gen1');
    expect(tracker.getAllImageAssets()).toHaveLength(1);
    expect(tracker.getImageAsset('gen1')?.sourceKind).toBe('generated');

    const modelOut = genTool.toModelOutput!({
      toolCallId: 'tc-gen-1',
      input: { prompt: 'Minimalist solar system educational illustration' },
      output: out,
    }) as { type: 'text'; value: string };
    expect(modelOut.value).toContain('studymate-asset:gen1');
  });

  it(`chặn vượt quá ${MAX_IMAGE_GENERATIONS_PER_TURN} ảnh AI tạo mới trong cùng lượt`, async () => {
    const tracker = new ChatSessionToolTracker();
    const callback = vi.fn().mockResolvedValue({
      found: true,
      imageRef: 'gen',
      assetId: 'm-1',
      prompt: 'test',
      previewUrl: '/api/proxy/chat-agent/media/m-1',
    });

    const genTool = createGenerateIllustrationImageTool(callback, tracker);
    for (let i = 1; i <= MAX_IMAGE_GENERATIONS_PER_TURN; i += 1) {
      const res = (await genTool.execute!(
        { prompt: `Valid image prompt number ${i}` },
        { toolCallId: `tc-${i}`, messages: [] },
      )) as GenerateIllustrationImageToolOutput;
      expect(res.found).toBe(true);
    }

    const blocked = (await genTool.execute!(
      { prompt: 'Third image prompt should be blocked' },
      { toolCallId: 'tc-3', messages: [] },
    )) as GenerateIllustrationImageToolOutput;

    expect(blocked.found).toBe(false);
    expect(blocked.limitReached).toBe(true);
    expect(callback).toHaveBeenCalledTimes(MAX_IMAGE_GENERATIONS_PER_TURN);
  });
});
