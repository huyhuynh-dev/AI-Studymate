import { describe, expect, it, vi } from 'vitest';
import { evaluateBrowserRequestPolicy } from './puppeteer-web-fetcher.service.js';

describe('puppeteer-web-fetcher.service SSRF & Resource Policy', () => {
  const publicDns = vi
    .fn()
    .mockResolvedValue([{ address: '93.184.216.34', family: 4 }]);
  const privateDns = vi
    .fn()
    .mockResolvedValue([{ address: '169.254.169.254', family: 4 }]);

  it('chặn giao thức nguy hiểm và SSRF private IP / DNS nội bộ trong Puppeteer request interception', async () => {
    const cache = new Map<string, boolean>();

    expect(
      await evaluateBrowserRequestPolicy({
        url: 'file:///etc/passwd',
        resourceType: 'document',
        validatedPublicHosts: cache,
        lookupFn: publicDns,
      }),
    ).toBe('abort_ssrf');

    expect(
      await evaluateBrowserRequestPolicy({
        url: 'http://127.0.0.1:8080/internal',
        resourceType: 'xhr',
        validatedPublicHosts: cache,
        lookupFn: publicDns,
      }),
    ).toBe('abort_ssrf');

    expect(
      await evaluateBrowserRequestPolicy({
        url: 'https://rebind.evil.test/latest/meta-data/',
        resourceType: 'fetch',
        validatedPublicHosts: cache,
        lookupFn: privateDns,
      }),
    ).toBe('abort_ssrf');
  });

  it('chặn tracker/media/font nặng nhưng cho phép tài nguyên HTTP công khai hợp lệ (kèm host cache)', async () => {
    const cache = new Map<string, boolean>();

    expect(
      await evaluateBrowserRequestPolicy({
        url: 'https://www.googletagmanager.com/gtm.js',
        resourceType: 'script',
        validatedPublicHosts: cache,
        lookupFn: publicDns,
      }),
    ).toBe('abort_noise');

    expect(
      await evaluateBrowserRequestPolicy({
        url: 'https://cdn.example.edu/video.mp4',
        resourceType: 'media',
        validatedPublicHosts: cache,
        lookupFn: publicDns,
      }),
    ).toBe('abort_noise');

    expect(
      await evaluateBrowserRequestPolicy({
        url: 'https://docs.example.edu/guide',
        resourceType: 'document',
        validatedPublicHosts: cache,
        lookupFn: publicDns,
      }),
    ).toBe('allow');

    expect(
      await evaluateBrowserRequestPolicy({
        url: 'https://docs.example.edu/chunk.js',
        resourceType: 'script',
        validatedPublicHosts: cache,
        lookupFn: publicDns,
      }),
    ).toBe('allow');

    expect(publicDns).toHaveBeenCalledTimes(1);
  });
});
