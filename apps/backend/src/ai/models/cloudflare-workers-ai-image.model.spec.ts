import { describe, expect, it, vi } from 'vitest';
import {
  CloudflareWorkersAiImageModel,
  DEFAULT_CLOUDFLARE_IMAGE_MODEL,
  detectImageMimeTypeFromBytes,
  extensionForImageMimeType,
  extractCloudflareAccountIdFromEndpoint,
} from './cloudflare-workers-ai-image.model.js';

describe('CloudflareWorkersAiImageModel', () => {
  it('tách đúng Account ID 32 hex từ CLOUDFLARE_R2_ENDPOINT', () => {
    expect(
      extractCloudflareAccountIdFromEndpoint(
        'https://a1b2c3d4e5f60718293a4b5c6d7e8f90.r2.cloudflarestorage.com',
      ),
    ).toBe('a1b2c3d4e5f60718293a4b5c6d7e8f90');
    expect(extractCloudflareAccountIdFromEndpoint('http://localhost:9000')).toBeUndefined();
  });

  it('nhận diện chính xác MIME type từ magic bytes PNG / WebP / JPEG', () => {
    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const webpBytes = new Uint8Array([
      0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
    ]);
    const jpgBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);

    expect(detectImageMimeTypeFromBytes(pngBytes)).toBe('image/png');
    expect(extensionForImageMimeType('image/png')).toBe('png');
    expect(detectImageMimeTypeFromBytes(webpBytes)).toBe('image/webp');
    expect(extensionForImageMimeType('image/webp')).toBe('webp');
    expect(detectImageMimeTypeFromBytes(jpgBytes)).toBe('image/jpeg');
    expect(extensionForImageMimeType('image/jpeg')).toBe('jpg');
  });

  it('gọi đúng endpoint Workers AI FLUX.1 schnell và trả ảnh base64 kèm warnings cho size/aspectRatio', async () => {
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          success: true,
          result: { image: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==' },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    );

    const model = new CloudflareWorkersAiImageModel(
      DEFAULT_CLOUDFLARE_IMAGE_MODEL,
      {
        accountId: 'a1b2c3d4e5f60718293a4b5c6d7e8f90',
        apiToken: 'cf-test-token',
        fetch: mockFetch as unknown as typeof fetch,
      },
    );

    const res = await model.doGenerate({
      prompt: 'Clean flat illustration of a neural network',
      n: 1,
      size: '1024x1024',
      aspectRatio: '16:9',
      seed: 42,
      files: undefined,
      mask: undefined,
      providerOptions: { cloudflare: { steps: 6 } },
    });

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe(
      'https://api.cloudflare.com/client/v4/accounts/a1b2c3d4e5f60718293a4b5c6d7e8f90/ai/run/@cf/black-forest-labs/flux-1-schnell',
    );
    expect((init.headers as Record<string, string>).Authorization).toBe(
      'Bearer cf-test-token',
    );
    expect(JSON.parse(init.body as string)).toEqual({
      prompt: 'Clean flat illustration of a neural network',
      steps: 6,
      seed: 42,
    });
    expect(res.images).toEqual(['/9j/4AAQSkZJRg==']);
    expect(res.warnings).toHaveLength(2);
  });

  it('ném lỗi rõ ràng khi HTTP 401 hoặc thiếu token', async () => {
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          success: false,
          errors: [{ message: 'Authentication error' }],
        }),
        { status: 401, headers: { 'content-type': 'application/json' } },
      ),
    );

    const model = new CloudflareWorkersAiImageModel(
      DEFAULT_CLOUDFLARE_IMAGE_MODEL,
      {
        accountId: 'acc-id',
        apiToken: 'bad-token',
        fetch: mockFetch as unknown as typeof fetch,
      },
    );

    await expect(
      model.doGenerate({
        prompt: 'test prompt',
        n: 1,
        size: undefined,
        aspectRatio: undefined,
        seed: undefined,
        files: undefined,
        mask: undefined,
        providerOptions: {},
      }),
    ).rejects.toThrow('Authentication error');
  });
});
