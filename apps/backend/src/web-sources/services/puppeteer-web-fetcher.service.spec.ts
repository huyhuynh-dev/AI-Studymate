import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ConfigService } from '@nestjs/config';
import puppeteer from 'puppeteer-core';
import {
  evaluateBrowserRequestPolicy,
  PuppeteerWebFetcherService,
} from './puppeteer-web-fetcher.service.js';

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

  describe('PuppeteerWebFetcherService lifecycle & settle', () => {
    afterEach(() => {
      vi.useRealTimers();
      vi.restoreAllMocks();
    });

    it('dùng domcontentloaded + bounded networkidle và tự đóng Chromium sau thời gian nhàn rỗi', async () => {
      vi.useFakeTimers();

      const mockPage = {
        setViewport: vi.fn().mockResolvedValue(undefined),
        setUserAgent: vi.fn().mockResolvedValue(undefined),
        setExtraHTTPHeaders: vi.fn().mockResolvedValue(undefined),
        setRequestInterception: vi.fn().mockResolvedValue(undefined),
        on: vi.fn(),
        goto: vi.fn().mockResolvedValue({ status: () => 200 }),
        waitForNetworkIdle: vi.fn().mockResolvedValue(undefined),
        evaluate: vi.fn().mockResolvedValue(0),
        url: vi.fn().mockReturnValue('https://docs.example.edu/guide'),
        content: vi
          .fn()
          .mockResolvedValue('<html><body><main><p>Loaded</p></main></body></html>'),
        close: vi.fn().mockResolvedValue(undefined),
      };

      const mockBrowser = {
        connected: true,
        newPage: vi.fn().mockResolvedValue(mockPage),
        on: vi.fn(),
        close: vi.fn().mockResolvedValue(undefined),
      };

      vi.spyOn(puppeteer, 'launch').mockResolvedValue(
        mockBrowser as unknown as Awaited<ReturnType<typeof puppeteer.launch>>,
      );

      const mockConfig = {
        get: vi.fn((key: string) =>
          key === 'WEB_SOURCE_PUPPETEER_IDLE_TTL_MS' ? '2000' : undefined,
        ),
      } as unknown as ConfigService;

      const fetcher = new PuppeteerWebFetcherService(mockConfig);
      vi.spyOn(
        fetcher as unknown as { resolveExecutablePath: () => Promise<string> },
        'resolveExecutablePath',
      ).mockResolvedValue('/usr/bin/chromium');

      const renderPromise = fetcher.renderHtmlPage(
        'https://docs.example.edu/guide',
        { lookupFn: publicDns },
      );
      await vi.advanceTimersByTimeAsync(500);
      const rendered = await renderPromise;

      expect(mockPage.goto).toHaveBeenCalledWith(
        'https://docs.example.edu/guide',
        expect.objectContaining({ waitUntil: 'domcontentloaded' }),
      );
      expect(mockPage.waitForNetworkIdle).toHaveBeenCalledTimes(1);
      expect(rendered.statusCode).toBe(200);
      expect(mockBrowser.close).not.toHaveBeenCalled();

      // Sau khi hết TTL nhàn rỗi 2000ms mà không có tab nào hoạt động, browser phải tự đóng
      await vi.advanceTimersByTimeAsync(2_100);
      expect(mockBrowser.close).toHaveBeenCalledTimes(1);
    });
  });
});
