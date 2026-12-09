import { createHash } from 'node:crypto';
import { Injectable, Logger, Optional } from '@nestjs/common';
import { parseHTML } from 'linkedom';
import { Readability } from '@mozilla/readability';
import TurndownService from 'turndown';
import {
  type DoclingConversionResult,
  DoclingService,
  type ExtractedDoclingPicture,
} from '../../documents/services/docling.service.js';
import { TavilyService } from '../../search/tavily.service.js';
import {
  canonicalizeUrl,
  extractDomainFromUrl,
} from '../helpers/canonical-url.helper.js';
import {
  inspectHtmlCompleteness,
  prepareSingleFileStyleHtml,
} from '../helpers/html-dom-cleaner.helper.js';
import {
  type DnsLookupFn,
  type SafeFetchResponse,
  safeFetchWithRedirectGuard,
  SsrfGuardError,
} from '../helpers/ssrf-guard.helper.js';
import {
  isBotChallengeText,
  isPureLoginWallContent,
  sanitizeExtractedMarkdown,
  sanitizeHtmlDomForReadability,
  type SanitizableDomDocument,
} from '../helpers/prompt-injection-sanitizer.helper.js';
import { PuppeteerWebFetcherService } from './puppeteer-web-fetcher.service.js';

export type WebExtractionErrorCode =
  | 'SSRF_BLOCKED'
  | 'PAYWALL_OR_BOT_BLOCKED'
  | 'TIMEOUT'
  | 'HTTP_ERROR'
  | 'UNSUPPORTED_CONTENT'
  | 'TOO_LARGE'
  | 'EMPTY_CONTENT';

export class WebExtractionError extends Error {
  constructor(
    public readonly code: WebExtractionErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'WebExtractionError';
  }
}

export type WebContentExtractorUsed =
  | 'puppeteer_docling_html'
  | 'fetch_docling_html'
  | 'puppeteer_turndown'
  | 'fetch_turndown'
  | 'readability_turndown'
  | 'tavily_extract'
  | 'direct_binary'
  | 'direct_markdown';

export interface ExtractedWebContentResult {
  kind: 'markdown' | 'binary';
  finalUrl: string;
  canonicalUrl: string;
  domain: string;
  title: string;
  mimeType: string;
  contentFormat: 'markdown' | 'pdf' | 'docx';
  buffer: Buffer;
  markdownText?: string;
  fileHash: string;
  fileSize: number;
  favicon?: string;
  publishedDate?: string;
  extractorUsed: WebContentExtractorUsed;
  isCacheablePublic: boolean;
  meaningfulImageCount?: number;
  docMetadata?: DoclingConversionResult['docMetadata'];
}

const DOCX_MIME_TYPE =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const MIN_HTML_TEXT_QUALITY_CHARS = 220;
const MIN_PLAIN_TEXT_CHARS = 80;
const PICTURE_REF_MARKDOWN_REGEX = /!\[([^\]]*)\]\((#\/pictures\/\d+)\)/g;

function createTurndownInstance(): TurndownService {
  const maybeDefault = (
    TurndownService as unknown as { default?: typeof TurndownService }
  ).default;
  const Ctor =
    typeof maybeDefault === 'function' ? maybeDefault : TurndownService;
  const instance = new Ctor({
    headingStyle: 'atx',
    codeBlockStyle: 'fenced',
    bulletListMarker: '-',
    emDelimiter: '_',
  });
  instance.addRule('stripBase64Images', {
    filter: (node) => {
      if (node.nodeName !== 'IMG') return false;
      const src = (
        (node as unknown as { getAttribute?: (name: string) => string | null })
          .getAttribute?.('src') || ''
      ).trim();
      return /^data:image\//i.test(src);
    },
    replacement: (_content, node) => {
      const alt = (
        (node as unknown as { getAttribute?: (name: string) => string | null })
          .getAttribute?.('alt') || ''
      ).trim();
      if (alt && !/^image$/i.test(alt) && !/^figure$/i.test(alt)) {
        return `\n\n> *[Hình ảnh: ${alt}]*\n\n`;
      }
      return '';
    },
  });
  return instance;
}

function sha256Hex(buffer: Buffer): string {
  return createHash('sha256').update(buffer).digest('hex');
}

function isPdfBuffer(buf: Buffer): boolean {
  return buf.length >= 5 && buf.subarray(0, 5).toString('ascii') === '%PDF-';
}

function isZipOrDocxBuffer(buf: Buffer): boolean {
  return buf.length >= 4 && buf.subarray(0, 4).toString('hex') === '504b0304';
}

function isBlockedOrLoginWall(
  text: string,
  measuredLength?: number,
): boolean {
  return (
    isBotChallengeText(text) || isPureLoginWallContent(text, measuredLength)
  );
}

function isLikelyAuthOrLoginUrl(url: string): boolean {
  return /(?:^|\/)(?:login|signin|sign-in|auth|oauth|sso|session-expired)(?:\/|\?|$)/i.test(
    url,
  );
}

function isValidPuppeteerRender(rendered: {
  finalUrl: string;
  html: string;
  statusCode: number | null;
}): boolean {
  if (rendered.statusCode !== null && rendered.statusCode >= 400) {
    return false;
  }
  if (!rendered.html || rendered.html.trim().length === 0) {
    return false;
  }
  return !isBotChallengeText(rendered.html);
}

function checkIsCacheablePublic(status: number, headers: Headers): boolean {
  if (status !== 200) return false;
  const cacheControl = (headers.get('cache-control') || '').toLowerCase();
  if (
    cacheControl.includes('private') ||
    cacheControl.includes('no-store')
  ) {
    return false;
  }
  const setCookie = (headers.get('set-cookie') || '').toLowerCase();
  if (
    setCookie.includes('session') ||
    setCookie.includes('auth') ||
    setCookie.includes('token=')
  ) {
    return false;
  }
  return true;
}

function extractTitleFromPdfUrl(url: string, fallbackDomain: string): string {
  try {
    const parsed = new URL(url);
    const lastSeg = parsed.pathname.split('/').filter(Boolean).pop();
    if (lastSeg) {
      const cleaned = decodeURIComponent(lastSeg)
        .replace(/\.(pdf|docx?)$/i, '')
        .replace(/[_-]+/g, ' ')
        .trim();
      if (cleaned.length >= 3) {
        return cleaned;
      }
    }
  } catch {
    // ignore
  }
  return fallbackDomain;
}

/**
 * Thay thế tham chiếu `#/pictures/N` trong Markdown từ Docling Convert HTML bằng mô tả VLM/OCR
 * hoặc chú thích ảnh học thuật rõ ràng để hiển thị sạch trong Markdown editor và RAG index.
 */
export function reconcileDoclingPicturesInMarkdown(
  mdContent: string,
  extractedPictures: ExtractedDoclingPicture[],
): string {
  if (!mdContent) return '';
  const byRef = new Map<string, ExtractedDoclingPicture>();
  for (const pic of extractedPictures) {
    byRef.set(pic.selfRef, pic);
  }

  return mdContent.replace(
    PICTURE_REF_MARKDOWN_REGEX,
    (_full, rawAlt: string, selfRef: string) => {
      const pic = byRef.get(selfRef);
      const alt = rawAlt?.trim() || '';
      const caption = pic?.caption?.trim() || '';
      const rawVlm = pic?.vlmDescription?.trim() || '';

      const meaningfulLabel =
        caption ||
        (alt &&
        alt.toLowerCase() !== 'image' &&
        alt.toLowerCase() !== 'figure'
          ? alt
          : 'Hình minh họa');

      const alreadyContainsVlm =
        rawVlm.length > 0 && mdContent.includes(rawVlm.slice(0, 60));

      if (rawVlm && !alreadyContainsVlm) {
        return `\n> **[${meaningfulLabel}]:** ${rawVlm}\n`;
      }
      if (
        caption ||
        (alt &&
          alt.toLowerCase() !== 'image' &&
          alt.toLowerCase() !== 'figure')
      ) {
        return `\n> *[${meaningfulLabel}]*\n`;
      }
      return '';
    },
  );
}

@Injectable()
export class WebContentExtractorService {
  private readonly logger = new Logger(WebContentExtractorService.name);

  constructor(
    @Optional() private readonly tavilyService?: TavilyService,
    @Optional() private readonly doclingService?: DoclingService,
    @Optional() private readonly puppeteerFetcher?: PuppeteerWebFetcherService,
  ) {}

  async extractFromUrl(
    sourceUrl: string,
    options?: {
      suggestedTitle?: string;
      inlineImages?: boolean;
      lookupFn?: DnsLookupFn;
      fetchFn?: typeof fetch;
    },
  ): Promise<ExtractedWebContentResult> {
    let response: SafeFetchResponse;
    try {
      response = await safeFetchWithRedirectGuard(sourceUrl, {
        lookupFn: options?.lookupFn,
        fetchFn: options?.fetchFn,
      });
    } catch (error: unknown) {
      if (error instanceof SsrfGuardError) {
        if (error.code === 'TIMEOUT') {
          throw new WebExtractionError('TIMEOUT', error.message);
        }
        if (error.code === 'TOO_LARGE') {
          throw new WebExtractionError('TOO_LARGE', error.message);
        }
        throw new WebExtractionError('SSRF_BLOCKED', error.message);
      }
      const message = error instanceof Error ? error.message : String(error);
      throw new WebExtractionError(
        'HTTP_ERROR',
        `Không thể kết nối tới liên kết (${message}).`,
      );
    }

    const finalUrl = response.finalUrl;
    const canonicalUrl =
      canonicalizeUrl(finalUrl) ?? canonicalizeUrl(sourceUrl) ?? finalUrl;
    const domain = extractDomainFromUrl(finalUrl);
    const lowerMime = response.contentType.split(';')[0].trim().toLowerCase();
    const isCacheablePublic = checkIsCacheablePublic(
      response.status,
      response.headers,
    );

    // Nếu HTTP tĩnh bị chặn bot (401/403/429/503), thử render bằng Puppeteer trước khi fallback Tavily Extract
    if (
      response.status === 401 ||
      response.status === 403 ||
      response.status === 429 ||
      response.status === 503
    ) {
      if (this.puppeteerFetcher) {
        try {
          const rendered = await this.puppeteerFetcher.renderHtmlPage(
            finalUrl,
            { lookupFn: options?.lookupFn },
          );
          if (isValidPuppeteerRender(rendered)) {
            return await this.extractRenderedHtmlPipeline({
              html: rendered.html,
              finalUrl: rendered.finalUrl,
              fetchSource: 'puppeteer',
              isCacheablePublic: false,
              options,
            });
          }
        } catch (err: unknown) {
          if (err instanceof SsrfGuardError) {
            throw new WebExtractionError('SSRF_BLOCKED', err.message);
          }
          const msg = err instanceof Error ? err.message : String(err);
          this.logger.warn(
            `[WebContentExtractor] Puppeteer thử vượt HTTP ${response.status} không thành công cho [${finalUrl}]: ${msg}`,
          );
        }
      }

      const bodyPreview = response.bodyBuffer.toString('utf8', 0, 8192);
      const isHttpBlocked =
        response.status === 401 ||
        response.status === 403 ||
        isBotChallengeText(bodyPreview);

      return await this.tryTavilyFallback({
        url: finalUrl,
        canonicalUrl,
        domain,
        suggestedTitle: options?.suggestedTitle,
        isCacheablePublic: false,
        fallbackErrorCode: isHttpBlocked ? 'PAYWALL_OR_BOT_BLOCKED' : 'HTTP_ERROR',
        fallbackReason: isHttpBlocked
          ? `Trang bị chặn bot hoặc yêu cầu quyền truy cập (HTTP ${response.status}).`
          : `Trang trả về HTTP ${response.status} khi truy cập trực tiếp.`,
      });
    }

    if (response.status < 200 || response.status >= 400) {
      throw new WebExtractionError(
        'HTTP_ERROR',
        `Trang web trả về mã lỗi HTTP ${response.status}.`,
      );
    }

    // 1. Nhánh tệp tài liệu thật (PDF / DOCX) -> giữ nguyên tải trực tiếp để Docling Server xử lý chuẩn
    if (
      lowerMime === 'application/pdf' ||
      isPdfBuffer(response.bodyBuffer)
    ) {
      const title =
        options?.suggestedTitle?.trim() ||
        extractTitleFromPdfUrl(finalUrl, domain);
      return {
        kind: 'binary',
        finalUrl,
        canonicalUrl,
        domain,
        title,
        mimeType: 'application/pdf',
        contentFormat: 'pdf',
        buffer: response.bodyBuffer,
        fileHash: sha256Hex(response.bodyBuffer),
        fileSize: response.bodyBuffer.length,
        extractorUsed: 'direct_binary',
        isCacheablePublic,
      };
    }

    const looksLikeDocx =
      lowerMime === DOCX_MIME_TYPE ||
      (isZipOrDocxBuffer(response.bodyBuffer) &&
        finalUrl.toLowerCase().split('?')[0].endsWith('.docx'));
    if (looksLikeDocx) {
      const title =
        options?.suggestedTitle?.trim() ||
        extractTitleFromPdfUrl(finalUrl, domain);
      return {
        kind: 'binary',
        finalUrl,
        canonicalUrl,
        domain,
        title,
        mimeType: DOCX_MIME_TYPE,
        contentFormat: 'docx',
        buffer: response.bodyBuffer,
        fileHash: sha256Hex(response.bodyBuffer),
        fileSize: response.bodyBuffer.length,
        extractorUsed: 'direct_binary',
        isCacheablePublic,
      };
    }

    if (
      lowerMime &&
      !lowerMime.startsWith('text/') &&
      !lowerMime.includes('html') &&
      !lowerMime.includes('xml') &&
      !lowerMime.includes('json')
    ) {
      throw new WebExtractionError(
        'UNSUPPORTED_CONTENT',
        `Định dạng nội dung chưa được hỗ trợ (${lowerMime}).`,
      );
    }

    const decodedText = response.bodyBuffer.toString('utf-8');

    // 2. Nhánh Markdown / Plain text trực tiếp (ví dụ raw.githubusercontent.com .md)
    if (
      lowerMime === 'text/markdown' ||
      lowerMime === 'text/x-markdown' ||
      (lowerMime === 'text/plain' &&
        !decodedText.trimStart().toLowerCase().startsWith('<'))
    ) {
      const cleanMarkdown = sanitizeExtractedMarkdown(decodedText);
      if (cleanMarkdown.length < MIN_PLAIN_TEXT_CHARS) {
        throw new WebExtractionError(
          'EMPTY_CONTENT',
          'Nội dung văn bản quá ngắn hoặc rỗng.',
        );
      }
      const title =
        options?.suggestedTitle?.trim() ||
        extractTitleFromPdfUrl(finalUrl, domain);
      const buffer = Buffer.from(cleanMarkdown, 'utf-8');
      return {
        kind: 'markdown',
        finalUrl,
        canonicalUrl,
        domain,
        title,
        mimeType: 'text/markdown',
        contentFormat: 'markdown',
        buffer,
        markdownText: cleanMarkdown,
        fileHash: sha256Hex(buffer),
        fileSize: buffer.length,
        extractorUsed: 'direct_markdown',
        isCacheablePublic,
      };
    }

    // 3. Nhánh HTML: Smart Hybrid (SSR Fetch <-> Puppeteer) -> SingleFile Clean -> Docling HTML Convert
    return await this.extractRenderedHtmlPipeline({
      html: decodedText,
      finalUrl,
      fetchSource: 'fetch',
      isCacheablePublic,
      options,
    });
  }

  private async extractRenderedHtmlPipeline(params: {
    html: string;
    finalUrl: string;
    fetchSource: 'fetch' | 'puppeteer';
    isCacheablePublic: boolean;
    options?: {
      suggestedTitle?: string;
      inlineImages?: boolean;
      lookupFn?: DnsLookupFn;
      fetchFn?: typeof fetch;
    };
  }): Promise<ExtractedWebContentResult> {
    let workingHtml = params.html;
    let workingUrl = params.finalUrl;
    let fetchSource: 'fetch' | 'puppeteer' = params.fetchSource;
    let isCacheablePublic =
      params.isCacheablePublic && !isLikelyAuthOrLoginUrl(workingUrl);

    if (fetchSource === 'fetch') {
      const completeness = inspectHtmlCompleteness(workingHtml);
      if (completeness.shouldUsePuppeteer && this.puppeteerFetcher) {
        this.logger.log(
          `[WebContentExtractor] Nâng cấp lên Puppeteer (${completeness.reason}, visible=${completeness.visibleTextLength}) cho [${workingUrl}]`,
        );
        try {
          const rendered = await this.puppeteerFetcher.renderHtmlPage(
            workingUrl,
            { lookupFn: params.options?.lookupFn },
          );
          if (isValidPuppeteerRender(rendered)) {
            workingHtml = rendered.html;
            workingUrl = rendered.finalUrl;
            fetchSource = 'puppeteer';
            if (isLikelyAuthOrLoginUrl(workingUrl)) {
              isCacheablePublic = false;
            }
          }
        } catch (err: unknown) {
          if (err instanceof SsrfGuardError) {
            throw new WebExtractionError('SSRF_BLOCKED', err.message);
          }
          const msg = err instanceof Error ? err.message : String(err);
          this.logger.warn(
            `[WebContentExtractor] Puppeteer fallback về HTML tĩnh/Tavily cho [${workingUrl}]: ${msg}`,
          );
        }
      }
    }

    let canonicalUrl = canonicalizeUrl(workingUrl) ?? workingUrl;
    let domain = extractDomainFromUrl(workingUrl);

    // Làm sạch DOM toàn trang kiểu SingleFile chọn lọc + inline ảnh ý nghĩa
    let prepared = await prepareSingleFileStyleHtml({
      html: workingHtml,
      pageUrl: workingUrl,
      suggestedTitle: params.options?.suggestedTitle,
      inlineImages: params.options?.inlineImages ?? true,
      lookupFn: params.options?.lookupFn,
      fetchFn: params.options?.fetchFn,
    });

    // Chốt chặn bổ sung: nếu SSR fetch ban đầu tưởng đủ nhưng sau khi bóc nav/script mới lộ trang mỏng,
    // hoặc dính bot challenge / tường đăng nhập thuần túy, thử render lại bằng Puppeteer.
    if (
      fetchSource === 'fetch' &&
      (prepared.visibleTextLength < MIN_HTML_TEXT_QUALITY_CHARS ||
        isBlockedOrLoginWall(prepared.cleanHtml, prepared.visibleTextLength)) &&
      this.puppeteerFetcher
    ) {
      try {
        const rendered = await this.puppeteerFetcher.renderHtmlPage(workingUrl, {
          lookupFn: params.options?.lookupFn,
        });
        if (isValidPuppeteerRender(rendered)) {
          workingHtml = rendered.html;
          workingUrl = rendered.finalUrl;
          canonicalUrl = canonicalizeUrl(workingUrl) ?? workingUrl;
          domain = extractDomainFromUrl(workingUrl);
          fetchSource = 'puppeteer';
          if (isLikelyAuthOrLoginUrl(workingUrl)) {
            isCacheablePublic = false;
          }
          prepared = await prepareSingleFileStyleHtml({
            html: workingHtml,
            pageUrl: workingUrl,
            suggestedTitle: params.options?.suggestedTitle,
            inlineImages: params.options?.inlineImages ?? true,
            lookupFn: params.options?.lookupFn,
            fetchFn: params.options?.fetchFn,
          });
        }
      } catch (err: unknown) {
        if (err instanceof SsrfGuardError) {
          throw new WebExtractionError('SSRF_BLOCKED', err.message);
        }
      }
    }

    let detectedBotOrLoginBlock =
      isBotChallengeText(workingHtml) ||
      isBlockedOrLoginWall(prepared.cleanHtml, prepared.visibleTextLength);

    const hasUsableBody =
      prepared.visibleTextLength >= MIN_HTML_TEXT_QUALITY_CHARS &&
      !detectedBotOrLoginBlock;

    if (hasUsableBody) {
      // 3A. Đường ưu tiên cao nhất: Gửi toàn bộ HTML sạch sang Docling Server convert -> Markdown
      if (this.doclingService) {
        try {
          const conversion = await this.doclingService.convertDocument(
            prepared.cleanHtmlBuffer,
            'webpage.html',
            {
              doOcr: prepared.hasMeaningfulImages,
              doPictureDescription: prepared.hasMeaningfulImages,
              doPictureClassification: prepared.hasMeaningfulImages,
              includeImages: prepared.hasMeaningfulImages,
              doChartExtraction: prepared.hasMeaningfulImages,
            },
          );

          const reconciled = reconcileDoclingPicturesInMarkdown(
            conversion.mdContent,
            conversion.extractedPictures,
          );
          const cleanDoclingMd = sanitizeExtractedMarkdown(reconciled);
          if (isBlockedOrLoginWall(cleanDoclingMd)) {
            detectedBotOrLoginBlock = true;
          } else if (cleanDoclingMd.length >= MIN_HTML_TEXT_QUALITY_CHARS) {
            const withHeading = cleanDoclingMd.startsWith('#')
              ? cleanDoclingMd
              : `# ${prepared.title}\n\n${cleanDoclingMd}`;
            const buffer = Buffer.from(withHeading, 'utf-8');
            return {
              kind: 'markdown',
              finalUrl: workingUrl,
              canonicalUrl,
              domain,
              title: prepared.title,
              mimeType: 'text/markdown',
              contentFormat: 'markdown',
              buffer,
              markdownText: withHeading,
              fileHash: sha256Hex(buffer),
              fileSize: buffer.length,
              favicon: prepared.favicon,
              publishedDate: prepared.publishedDate,
              extractorUsed:
                fetchSource === 'puppeteer'
                  ? 'puppeteer_docling_html'
                  : 'fetch_docling_html',
              isCacheablePublic,
              meaningfulImageCount: prepared.inlinedImageCount,
              docMetadata: conversion.docMetadata,
            };
          }
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : String(err);
          this.logger.warn(
            `[WebContentExtractor] Docling Convert HTML thất bại cho [${workingUrl}], fallback sang Full-Page Turndown: ${msg}`,
          );
        }
      }

      // 3B. Fallback khi Docling Server bận/offline: Turndown toàn bộ HTML đã làm sạch (không bị Readability cắt)
      const fullPageTurndown = this.extractMarkdownWithFullPageTurndown(
        prepared.cleanHtml,
      );
      if (fullPageTurndown && isBlockedOrLoginWall(fullPageTurndown)) {
        detectedBotOrLoginBlock = true;
      } else if (
        fullPageTurndown &&
        fullPageTurndown.length >= MIN_HTML_TEXT_QUALITY_CHARS
      ) {
        const withHeading = fullPageTurndown.startsWith('#')
          ? fullPageTurndown
          : `# ${prepared.title}\n\n${fullPageTurndown}`;
        const buffer = Buffer.from(withHeading, 'utf-8');
        return {
          kind: 'markdown',
          finalUrl: workingUrl,
          canonicalUrl,
          domain,
          title: prepared.title,
          mimeType: 'text/markdown',
          contentFormat: 'markdown',
          buffer,
          markdownText: withHeading,
          fileHash: sha256Hex(buffer),
          fileSize: buffer.length,
          favicon: prepared.favicon,
          publishedDate: prepared.publishedDate,
          extractorUsed:
            fetchSource === 'puppeteer'
              ? 'puppeteer_turndown'
              : 'fetch_turndown',
          isCacheablePublic,
          meaningfulImageCount: prepared.inlinedImageCount,
        };
      }
    }

    // 4. Fallback Tavily Extract (khi anti-bot / Cloudflare / login wall chặn cả Puppeteer hoặc trang không có nội dung)
    const fallbackErrorCode: WebExtractionErrorCode = detectedBotOrLoginBlock
      ? 'PAYWALL_OR_BOT_BLOCKED'
      : 'EMPTY_CONTENT';
    const fallbackReason = detectedBotOrLoginBlock
      ? 'Trang web bị chặn bởi xác minh chống bot (CAPTCHA/Cloudflare) hoặc yêu cầu đăng nhập để xem nội dung.'
      : 'Trang web không đủ nội dung văn bản có nghĩa (có thể yêu cầu JavaScript hoặc đăng nhập).';

    try {
      return await this.tryTavilyFallback({
        url: workingUrl,
        canonicalUrl,
        domain,
        suggestedTitle: prepared.title ?? params.options?.suggestedTitle,
        favicon: prepared.favicon,
        publishedDate: prepared.publishedDate,
        isCacheablePublic: params.isCacheablePublic,
        fallbackErrorCode,
        fallbackReason,
      });
    } catch (tavilyError) {
      // 5. Fallback Readability chỉ dùng cuối cùng khi không phải trang chặn bot/login và Tavily lỗi hoặc không cấu hình
      if (!detectedBotOrLoginBlock) {
        const readabilityParsed = this.extractHtmlWithReadability(
          workingHtml,
          workingUrl,
          domain,
          params.options?.suggestedTitle,
        );
        if (
          readabilityParsed &&
          readabilityParsed.markdownText.length >=
            MIN_HTML_TEXT_QUALITY_CHARS &&
          !isBlockedOrLoginWall(readabilityParsed.markdownText)
        ) {
          const withHeading = readabilityParsed.markdownText.startsWith('#')
            ? readabilityParsed.markdownText
            : `# ${readabilityParsed.title}\n\n${readabilityParsed.markdownText}`;
          const buffer = Buffer.from(withHeading, 'utf-8');
          return {
            kind: 'markdown',
            finalUrl: workingUrl,
            canonicalUrl,
            domain,
            title: readabilityParsed.title,
            mimeType: 'text/markdown',
            contentFormat: 'markdown',
            buffer,
            markdownText: withHeading,
            fileHash: sha256Hex(buffer),
            fileSize: buffer.length,
            favicon: readabilityParsed.favicon,
            publishedDate: readabilityParsed.publishedDate,
            extractorUsed: 'readability_turndown',
            isCacheablePublic: params.isCacheablePublic,
          };
        }
      }
      throw tavilyError;
    }
  }

  private extractMarkdownWithFullPageTurndown(cleanHtml: string): string | null {
    try {
      const { document } = parseHTML(cleanHtml);
      const bodyHtml = document.body?.innerHTML;
      if (!bodyHtml) return null;
      const turndown = createTurndownInstance();
      const rawMarkdown = turndown.turndown(bodyHtml);
      return sanitizeExtractedMarkdown(rawMarkdown);
    } catch {
      return null;
    }
  }

  private extractHtmlWithReadability(
    html: string,
    finalUrl: string,
    domain: string,
    suggestedTitle?: string,
  ): {
    title: string;
    markdownText: string;
    favicon?: string;
    publishedDate?: string;
  } | null {
    try {
      const { document } = parseHTML(html);
      const doc = document as unknown as SanitizableDomDocument & {
        title?: string;
        querySelector?(
          selector: string,
        ): { getAttribute(n: string): string | null } | null;
      };

      const metaTitle = doc
        .querySelector?.('meta[property="og:title"], meta[name="twitter:title"]')
        ?.getAttribute('content')
        ?.trim();
      const rawDocTitle = doc.title?.trim();
      const publishedDate = doc
        .querySelector?.(
          'meta[property="article:published_time"], meta[name="citation_publication_date"], meta[name="date"]',
        )
        ?.getAttribute('content')
        ?.trim();
      const rawFavicon = doc
        .querySelector?.('link[rel="icon"], link[rel="shortcut icon"]')
        ?.getAttribute('href')
        ?.trim();
      let favicon: string | undefined;
      if (rawFavicon) {
        try {
          favicon = new URL(rawFavicon, finalUrl).toString();
        } catch {
          favicon = undefined;
        }
      }

      sanitizeHtmlDomForReadability(doc);

      const reader = new Readability(document as unknown as never);
      const article = reader.parse();
      if (!article?.content) {
        return null;
      }

      const turndown = createTurndownInstance();
      const rawMarkdown = turndown.turndown(article.content);
      const cleanMarkdown = sanitizeExtractedMarkdown(rawMarkdown);
      const title =
        article.title?.trim() ||
        metaTitle ||
        rawDocTitle ||
        suggestedTitle?.trim() ||
        domain;

      return {
        title,
        markdownText: cleanMarkdown,
        favicon,
        publishedDate,
      };
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `[WebContentExtractor] Lỗi bóc tách Readability/Turndown cho [${finalUrl}]: ${reason}`,
      );
      return null;
    }
  }

  private async tryTavilyFallback(params: {
    url: string;
    canonicalUrl: string;
    domain: string;
    suggestedTitle?: string;
    favicon?: string;
    publishedDate?: string;
    isCacheablePublic: boolean;
    fallbackErrorCode: WebExtractionErrorCode;
    fallbackReason: string;
  }): Promise<ExtractedWebContentResult> {
    if (!this.tavilyService) {
      throw new WebExtractionError(
        params.fallbackErrorCode,
        params.fallbackReason,
      );
    }

    const extractRes = await this.tavilyService.extractFullContent([params.url]);
    const item = extractRes.results?.[0];
    if (!item || !item.extractedContent) {
      const remoteErr = extractRes.failedResults?.[0]?.error;
      throw new WebExtractionError(
        params.fallbackErrorCode,
        remoteErr
          ? `${params.fallbackReason} (${remoteErr})`
          : params.fallbackReason,
      );
    }

    const cleanMarkdown = sanitizeExtractedMarkdown(item.extractedContent);
    if (isBlockedOrLoginWall(cleanMarkdown)) {
      throw new WebExtractionError(
        'PAYWALL_OR_BOT_BLOCKED',
        'Trang web bị chặn bởi xác minh chống bot (CAPTCHA/Cloudflare) hoặc yêu cầu đăng nhập để xem nội dung.',
      );
    }
    if (cleanMarkdown.length < MIN_PLAIN_TEXT_CHARS) {
      throw new WebExtractionError(
        params.fallbackErrorCode,
        params.fallbackReason,
      );
    }

    const title =
      item.title?.trim() || params.suggestedTitle?.trim() || params.domain;
    const withHeading = cleanMarkdown.startsWith('#')
      ? cleanMarkdown
      : `# ${title}\n\n${cleanMarkdown}`;
    const buffer = Buffer.from(withHeading, 'utf-8');

    return {
      kind: 'markdown',
      finalUrl: params.url,
      canonicalUrl: params.canonicalUrl,
      domain: params.domain,
      title,
      mimeType: 'text/markdown',
      contentFormat: 'markdown',
      buffer,
      markdownText: withHeading,
      fileHash: sha256Hex(buffer),
      fileSize: buffer.length,
      favicon: item.favicon ?? params.favicon,
      publishedDate: params.publishedDate,
      extractorUsed: 'tavily_extract',
      isCacheablePublic: params.isCacheablePublic,
    };
  }
}
