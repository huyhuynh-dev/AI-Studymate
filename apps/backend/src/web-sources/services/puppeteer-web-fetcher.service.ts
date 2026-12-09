import { existsSync } from 'node:fs';
import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import puppeteer, {
  type Browser,
  type HTTPRequest,
  type Page,
} from 'puppeteer-core';
import {
  assertPublicUrl,
  type DnsLookupFn,
  SsrfGuardError,
} from '../helpers/ssrf-guard.helper.js';

export interface PuppeteerRenderedPageResult {
  finalUrl: string;
  html: string;
  statusCode: number | null;
}

export class PuppeteerUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PuppeteerUnavailableError';
  }
}

const DEFAULT_MAX_CONCURRENT_PAGES = 2;
const DEFAULT_GOTO_TIMEOUT_MS = 22_000;
const DEFAULT_NETWORK_IDLE_SETTLE_MS = 4_500;
const DEFAULT_BROWSER_IDLE_TTL_MS = 180_000;
const DEFAULT_SCROLL_MAX_STEPS = 6;
const DEFAULT_SCROLL_STEP_DELAY_MS = 220;

const BLOCKED_RESOURCE_TYPES = new Set([
  'media',
  'font',
  'texttrack',
  'manifest',
  'eventsource',
  'websocket',
]);

const ALLOWED_NON_HTTP_PREFIXES = ['data:', 'blob:', 'about:blank'];

const TRACKER_HOSTNAME_PATTERNS = [
  /(^|\.)googletagmanager\.com$/i,
  /(^|\.)google-analytics\.com$/i,
  /(^|\.)doubleclick\.net$/i,
  /(^|\.)googlesyndication\.com$/i,
  /(^|\.)facebook\.net$/i,
  /(^|\.)hotjar\.com$/i,
  /(^|\.)segment\.io$/i,
  /(^|\.)mixpanel\.com$/i,
];

const CHROMIUM_CANDIDATE_PATHS = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  '/usr/bin/chromium-browser',
  '/usr/bin/chromium',
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
];

export type RequestInterceptDecision = 'allow' | 'abort_ssrf' | 'abort_noise';

/**
 * Quyết định cho phép hoặc chặn từng sub-request trong trình duyệt headless Puppeteer:
 * - Chặn triệt để `file://`, `ftp://`, loopback, cloud metadata `169.254.169.254`, IP nội bộ (SSRF).
 * - Chặn media/font/tracker để tăng tốc render trang web.
 */
export async function evaluateBrowserRequestPolicy(params: {
  url: string;
  resourceType: string;
  validatedPublicHosts: Map<string, boolean>;
  lookupFn?: DnsLookupFn;
}): Promise<RequestInterceptDecision> {
  const { url, resourceType, validatedPublicHosts, lookupFn } = params;
  const trimmedUrl = url.trim();

  if (
    ALLOWED_NON_HTTP_PREFIXES.some((prefix) => trimmedUrl.startsWith(prefix))
  ) {
    return 'allow';
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmedUrl);
  } catch {
    return 'abort_ssrf';
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return 'abort_ssrf';
  }

  const hostKey = parsed.hostname.toLowerCase();
  if (TRACKER_HOSTNAME_PATTERNS.some((pattern) => pattern.test(hostKey))) {
    return 'abort_noise';
  }

  if (BLOCKED_RESOURCE_TYPES.has(resourceType)) {
    return 'abort_noise';
  }

  const cachedDecision = validatedPublicHosts.get(hostKey);
  if (cachedDecision === true) {
    return 'allow';
  }
  if (cachedDecision === false) {
    return 'abort_ssrf';
  }

  try {
    await assertPublicUrl(trimmedUrl, lookupFn);
    validatedPublicHosts.set(hostKey, true);
    return 'allow';
  } catch {
    validatedPublicHosts.set(hostKey, false);
    return 'abort_ssrf';
  }
}

@Injectable()
export class PuppeteerWebFetcherService implements OnModuleDestroy {
  private readonly logger = new Logger(PuppeteerWebFetcherService.name);
  private browser: Browser | null = null;
  private launchPromise: Promise<Browser> | null = null;
  private resolvedExecutablePath: string | null = null;
  private idleCloseTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly idleBrowserTtlMs: number;
  private activePages = 0;
  private readonly waitQueue: Array<() => void> = [];

  constructor(private readonly configService?: ConfigService) {
    const rawIdleTtl = Number(
      this.configService?.get<string>('WEB_SOURCE_PUPPETEER_IDLE_TTL_MS') ??
        String(DEFAULT_BROWSER_IDLE_TTL_MS),
    );
    this.idleBrowserTtlMs =
      Number.isFinite(rawIdleTtl) && rawIdleTtl > 0
        ? rawIdleTtl
        : DEFAULT_BROWSER_IDLE_TTL_MS;
  }

  private clearIdleCloseTimer(): void {
    if (this.idleCloseTimer) {
      clearTimeout(this.idleCloseTimer);
      this.idleCloseTimer = null;
    }
  }

  private scheduleIdleBrowserClose(): void {
    this.clearIdleCloseTimer();
    if (this.activePages > 0 || !this.browser) {
      return;
    }
    this.idleCloseTimer = setTimeout(() => {
      this.idleCloseTimer = null;
      if (this.activePages === 0 && !this.launchPromise && this.browser) {
        const targetBrowser = this.browser;
        this.browser = null;
        this.logger.log(
          '[PuppeteerWebFetcher] Đóng Chromium headless do không có tác vụ mới trong thời gian chờ.',
        );
        void targetBrowser.close().catch(() => undefined);
      }
    }, this.idleBrowserTtlMs);
    this.idleCloseTimer.unref?.();
  }

  async onModuleDestroy(): Promise<void> {
    this.clearIdleCloseTimer();
    if (this.browser) {
      await this.browser.close().catch(() => undefined);
      this.browser = null;
    }
  }

  private async resolveExecutablePath(): Promise<string> {
    if (this.resolvedExecutablePath && existsSync(this.resolvedExecutablePath)) {
      return this.resolvedExecutablePath;
    }

    const envPath = this.configService?.get<string>('PUPPETEER_EXECUTABLE_PATH');
    if (envPath && existsSync(envPath)) {
      this.resolvedExecutablePath = envPath;
      return envPath;
    }

    for (const candidate of CHROMIUM_CANDIDATE_PATHS) {
      if (existsSync(candidate)) {
        this.resolvedExecutablePath = candidate;
        return candidate;
      }
    }

    // Fallback sang Chromium đi kèm gói `puppeteer` nếu có
    try {
      const fullPuppeteer = await import('puppeteer');
      const rawBundledPath = fullPuppeteer.default?.executablePath?.();
      const bundledPath = rawBundledPath
        ? await Promise.resolve(rawBundledPath)
        : undefined;
      if (bundledPath && existsSync(bundledPath)) {
        this.resolvedExecutablePath = bundledPath;
        return bundledPath;
      }
    } catch {
      // ignore if full puppeteer browser binary is not installed
    }

    throw new PuppeteerUnavailableError(
      'Không tìm thấy trình duyệt Chromium/Chrome/Edge khả dụng để render trang web động.',
    );
  }

  private async getOrLaunchBrowser(): Promise<Browser> {
    this.clearIdleCloseTimer();
    if (this.browser && this.browser.connected) {
      return this.browser;
    }

    if (this.launchPromise) {
      return this.launchPromise;
    }

    this.launchPromise = (async () => {
      const executablePath = await this.resolveExecutablePath();
      this.logger.log(
        `[PuppeteerWebFetcher] Khởi chạy Chromium headless (${executablePath})...`,
      );
      try {
        const browser = await puppeteer.launch({
          executablePath,
          headless: true,
          args: [
            '--no-sandbox',
            '--disable-setuid-sandbox',
            '--disable-dev-shm-usage',
            '--disable-gpu',
            '--disable-extensions',
            '--disable-background-networking',
            '--mute-audio',
          ],
        });

        browser.on('disconnected', () => {
          this.clearIdleCloseTimer();
          if (this.browser === browser) {
            this.browser = null;
          }
        });

        this.browser = browser;
        return browser;
      } catch (err) {
        this.resolvedExecutablePath = null;
        throw err;
      }
    })();

    try {
      return await this.launchPromise;
    } finally {
      this.launchPromise = null;
    }
  }

  private async acquirePageSlot(): Promise<void> {
    this.clearIdleCloseTimer();
    if (this.activePages < DEFAULT_MAX_CONCURRENT_PAGES) {
      this.activePages += 1;
      return;
    }
    await new Promise<void>((resolve) => {
      this.waitQueue.push(() => {
        this.activePages += 1;
        resolve();
      });
    });
  }

  private releasePageSlot(): void {
    this.activePages = Math.max(0, this.activePages - 1);
    const next = this.waitQueue.shift();
    if (next) {
      next();
    } else if (this.activePages === 0) {
      this.scheduleIdleBrowserClose();
    }
  }

  private async scrollToLoadLazyContent(page: Page): Promise<void> {
    try {
      const totalHeight = await page.evaluate(
        () => document.body?.scrollHeight || 0,
      );
      if (totalHeight <= 900) return;

      const stepPx = Math.max(
        700,
        Math.ceil(totalHeight / DEFAULT_SCROLL_MAX_STEPS),
      );
      for (let step = 1; step <= DEFAULT_SCROLL_MAX_STEPS; step += 1) {
        const y = Math.min(step * stepPx, totalHeight);
        await page.evaluate((scrollY) => window.scrollTo(0, scrollY), y);
        await new Promise((r) => setTimeout(r, DEFAULT_SCROLL_STEP_DELAY_MS));
        if (y >= totalHeight) break;
      }

      await page.evaluate(() => window.scrollTo(0, 0));
      await new Promise((r) => setTimeout(r, 250));
    } catch {
      // Không làm gián đoạn quá trình fetch nếu script trang không cho scroll
    }
  }

  private async annotateDomVisibilityAndImages(page: Page): Promise<void> {
    try {
      await page.evaluate(() => {
        const isMathContainer = (el: Element): boolean =>
          Boolean(el.closest('.katex, .MathJax, mjx-container, math'));

        // Đánh dấu phần tử bị CSS ẩn thực sự (modal, dropdown đóng, text ẩn prompt-injection)
        const allElements = document.body?.querySelectorAll('*') ?? [];
        for (const el of Array.from(allElements)) {
          if (isMathContainer(el)) continue;
          const style = window.getComputedStyle(el);
          if (
            style.display === 'none' ||
            style.visibility === 'hidden' ||
            style.opacity === '0'
          ) {
            el.setAttribute('data-sm-hidden', 'true');
          }
        }

        // Gắn kích thước thật của ảnh để cleaner phân biệt biểu đồ học thuật với icon/avatar nhỏ
        const images = document.querySelectorAll('img');
        for (const img of Array.from(images)) {
          const rect = img.getBoundingClientRect();
          const w = img.naturalWidth || Math.round(rect.width) || 0;
          const h = img.naturalHeight || Math.round(rect.height) || 0;
          if (w > 0) img.setAttribute('data-sm-img-w', String(w));
          if (h > 0) img.setAttribute('data-sm-img-h', String(h));
          if (img.currentSrc && img.currentSrc.startsWith('http')) {
            img.setAttribute('data-sm-src', img.currentSrc);
          }
        }
      });
    } catch {
      // ignore page evaluation errors on strict CSP/closed frames
    }
  }

  async renderHtmlPage(
    targetUrl: string,
    options?: {
      timeoutMs?: number;
      lookupFn?: DnsLookupFn;
    },
  ): Promise<PuppeteerRenderedPageResult> {
    // 1. Validate URL công khai trước khi mở tab trình duyệt
    await assertPublicUrl(targetUrl, options?.lookupFn);

    const browser = await this.getOrLaunchBrowser();
    await this.acquirePageSlot();

    let page: Page | null = null;
    const validatedPublicHosts = new Map<string, boolean>();

    try {
      page = await browser.newPage();
      await page.setViewport({ width: 1366, height: 900 });
      await page.setUserAgent(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      );
      await page.setExtraHTTPHeaders({
        'Accept-Language': 'vi-VN,vi;q=0.9,en-US;q=0.8,en;q=0.7',
      });

      await page.setRequestInterception(true);
      page.on('request', (request: HTTPRequest) => {
        void (async () => {
          try {
            if (request.isInterceptResolutionHandled()) return;
            const decision = await evaluateBrowserRequestPolicy({
              url: request.url(),
              resourceType: request.resourceType(),
              validatedPublicHosts,
              lookupFn: options?.lookupFn,
            });

            if (request.isInterceptResolutionHandled()) return;
            if (decision === 'allow') {
              await request.continue().catch(() => undefined);
            } else if (decision === 'abort_ssrf') {
              await request.abort('accessdenied').catch(() => undefined);
            } else {
              await request.abort('blockedbyclient').catch(() => undefined);
            }
          } catch {
            if (!request.isInterceptResolutionHandled()) {
              await request.abort('failed').catch(() => undefined);
            }
          }
        })();
      });

      const timeoutMs = options?.timeoutMs ?? DEFAULT_GOTO_TIMEOUT_MS;
      const settleTimeoutMs = Math.min(
        DEFAULT_NETWORK_IDLE_SETTLE_MS,
        Math.max(1200, Math.floor(timeoutMs * 0.25)),
      );
      let statusCode: number | null = null;

      try {
        const res = await page.goto(targetUrl, {
          waitUntil: 'domcontentloaded',
          timeout: timeoutMs,
        });
        statusCode = res ? res.status() : null;
        await Promise.race([
          page
            .waitForNetworkIdle({
              idleTime: 500,
              timeout: settleTimeoutMs,
            })
            .catch(() => undefined),
          new Promise<void>((r) => setTimeout(r, settleTimeoutMs)),
        ]);
      } catch (err: unknown) {
        // Giữ nội dung nếu DOM đã vào trạng thái interactive/complete trước khi timeout
        const readyState = await page
          .evaluate(() => document.readyState)
          .catch(() => 'loading');
        if (readyState !== 'interactive' && readyState !== 'complete') {
          throw err;
        }
      }

      // Chờ DOM ổn định thêm chút cho SPA/hydration rồi scroll tải lazy content
      await new Promise((r) => setTimeout(r, 400));
      await this.scrollToLoadLazyContent(page);
      await this.annotateDomVisibilityAndImages(page);

      const finalUrl = page.url() || targetUrl;
      await assertPublicUrl(finalUrl, options?.lookupFn);

      const html = await page.content();
      return {
        finalUrl,
        html,
        statusCode,
      };
    } catch (error: unknown) {
      if (error instanceof SsrfGuardError) {
        throw error;
      }
      const message = error instanceof Error ? error.message : String(error);
      if (
        message.includes('Could not find Chrome') ||
        message.includes('Failed to launch')
      ) {
        throw new PuppeteerUnavailableError(message);
      }
      throw error;
    } finally {
      if (page) {
        await page.close().catch(() => undefined);
      }
      this.releasePageSlot();
    }
  }
}
