import { parseHTML } from 'linkedom';
import {
  hasHiddenInlineStyle,
  removeCommentNodesRecursively,
  type SanitizableDomNode,
} from './prompt-injection-sanitizer.helper.js';
import {
  type DnsLookupFn,
  safeFetchWithRedirectGuard,
  type SafeFetchResponse,
} from './ssrf-guard.helper.js';

export interface HtmlCompletenessReport {
  shouldUsePuppeteer: boolean;
  reason: string;
  visibleTextLength: number;
  isBotChallenge: boolean;
}

export interface PrepareHtmlOptions {
  html: string;
  pageUrl: string;
  suggestedTitle?: string;
  inlineImages?: boolean;
  maxInlinedImages?: number;
  maxImageBytes?: number;
  maxTotalImageBytes?: number;
  imageFetchTimeoutMs?: number;
  lookupFn?: DnsLookupFn;
  fetchFn?: typeof fetch;
}

export interface PreparedHtmlResult {
  cleanHtml: string;
  cleanHtmlBuffer: Buffer;
  title: string;
  favicon?: string;
  publishedDate?: string;
  visibleTextLength: number;
  meaningfulImageCount: number;
  inlinedImageCount: number;
  hasMeaningfulImages: boolean;
  strippedBoilerplateCount: number;
}

interface DomElementLike {
  tagName?: string;
  nodeType: number;
  textContent: string | null;
  innerHTML: string;
  outerHTML?: string;
  parentNode: DomElementLike | null;
  childNodes: ArrayLike<DomElementLike>;
  removeChild(child: DomElementLike): DomElementLike;
  hasAttribute(name: string): boolean;
  getAttribute(name: string): string | null;
  setAttribute(name: string, value: string): void;
  removeAttribute(name: string): void;
  closest?(selector: string): DomElementLike | null;
  querySelector?(selectors: string): DomElementLike | null;
  querySelectorAll(selectors: string): ArrayLike<DomElementLike>;
}

const DEFAULT_MAX_INLINED_IMAGES = 12;
const DEFAULT_MAX_IMAGE_BYTES = 1_500_000;
const DEFAULT_MAX_TOTAL_IMAGE_BYTES = 6_000_000;
const DEFAULT_IMAGE_FETCH_TIMEOUT_MS = 5_000;
const DEFAULT_IMAGE_FETCH_CONCURRENCY = 4;
const MIN_MEANINGFUL_IMAGE_PX = 120;

const BOT_CHALLENGE_PATTERNS = [
  /just a moment\.\.\./i,
  /checking your browser before accessing/i,
  /enable javascript and cookies to continue/i,
  /attention required!\s*\|\s*cloudflare/i,
  /verify you are human/i,
  /access denied\s*-\s*cloudflare/i,
  /cf-browser-verification/i,
  /datadome/i,
];

const NOSCRIPT_JS_PATTERNS = [
  /enable javascript/i,
  /javascript is required/i,
  /you need to enable javascript/i,
  /please turn javascript on/i,
  /cần bật javascript/i,
];

const ALWAYS_STRIP_SELECTOR =
  'script, style, noscript, template, iframe, object, embed, canvas, audio, video, source, track, dialog, [aria-modal="true"]';

const DECORATIVE_IMAGE_HINT_REGEX =
  /\b(favicon|icon|sprite|badge|avatar|emoji|logo|pixel|spacer|tracking|tracker|spinner|loader|button|btn|arrow)\b/i;

const MEANINGFUL_IMAGE_HINT_REGEX =
  /\b(diagram|chart|figure|graph|architecture|workflow|schema|plot|table|equation|sơ đồ|biểu đồ|hình|kiến trúc|mô hình)\b/i;

const BOILERPLATE_TOKEN_REGEX =
  /(?:^|[-_\s])(cookie|consent|gdpr|onetrust|cybot|newsletter|subscribe-box|social-share|share-buttons|advertisement|ad-slot|ad-banner|promo-banner|popup-modal|breadcrumb)(?:$|[-_\s])/i;

const INLINE_RASTER_IMAGE_MIME_REGEX =
  /^image\/(?:png|jpeg|jpg|webp|gif|bmp)$/i;

const PLACEHOLDER_DATA_URI_PREFIX = /^data:image\/(?:gif|svg\+xml);/i;

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function normalizeVisibleText(raw: string | null | undefined): string {
  if (!raw) return '';
  return raw.replace(/\s+/g, ' ').trim();
}

function isProtectedMathNode(el: DomElementLike): boolean {
  try {
    if (el.closest?.('.katex, .MathJax, mjx-container, math')) {
      return true;
    }
    const tag = (el.tagName || '').toLowerCase();
    if (tag === 'math' || tag === 'mjx-container') {
      return true;
    }
    if (el.querySelector?.('math, .katex, mjx-container')) {
      return true;
    }
  } catch {
    // ignore selector edge cases
  }
  return false;
}

function removeNodeSafely(el: DomElementLike): boolean {
  if (!el.parentNode) return false;
  el.parentNode.removeChild(el);
  return true;
}

function resolveHttpUrl(raw: string | null, baseUrl: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('javascript:')) {
    return null;
  }
  if (trimmed.startsWith('data:')) {
    return trimmed;
  }
  try {
    const resolved = new URL(trimmed, baseUrl);
    if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') {
      return null;
    }
    return resolved.toString();
  } catch {
    return null;
  }
}

function pickBestImageSrc(
  img: DomElementLike,
  pageUrl: string,
): string | null {
  const candidates = [
    img.getAttribute('data-sm-src'),
    img.getAttribute('data-src'),
    img.getAttribute('data-lazy-src'),
    img.getAttribute('data-original'),
    img.getAttribute('src'),
  ];

  for (const raw of candidates) {
    if (!raw) continue;
    const trimmed = raw.trim();
    if (!trimmed || PLACEHOLDER_DATA_URI_PREFIX.test(trimmed)) {
      continue;
    }
    const resolved = resolveHttpUrl(trimmed, pageUrl);
    if (resolved) return resolved;
  }

  const srcset =
    img.getAttribute('data-srcset') || img.getAttribute('srcset') || '';
  if (srcset.trim()) {
    const firstCandidate = srcset
      .split(',')
      .map((entry) => entry.trim().split(/\s+/)[0])
      .find(Boolean);
    if (firstCandidate) {
      return resolveHttpUrl(firstCandidate, pageUrl);
    }
  }

  return null;
}

function parsePixelHint(value: string | null): number | null {
  if (!value) return null;
  const parsed = Number.parseFloat(value.replace(/px$/i, '').trim());
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function isMeaningfulContentImage(
  img: DomElementLike,
  resolvedSrc: string,
): boolean {
  const alt = (img.getAttribute('alt') || '').trim();
  const title = (img.getAttribute('title') || '').trim();
  const className = (img.getAttribute('class') || '').trim();
  const ariaHidden = (img.getAttribute('aria-hidden') || '').trim();
  const role = (img.getAttribute('role') || '').trim().toLowerCase();

  if (ariaHidden === 'true' || role === 'presentation' || role === 'none') {
    return false;
  }

  const measuredW = parsePixelHint(img.getAttribute('data-sm-img-w'));
  const measuredH = parsePixelHint(img.getAttribute('data-sm-img-h'));
  const attrW = parsePixelHint(img.getAttribute('width'));
  const attrH = parsePixelHint(img.getAttribute('height'));

  const effectiveW = measuredW ?? attrW;
  const effectiveH = measuredH ?? attrH;

  if (
    (effectiveW !== null && effectiveW < MIN_MEANINGFUL_IMAGE_PX) ||
    (effectiveH !== null && effectiveH < MIN_MEANINGFUL_IMAGE_PX)
  ) {
    return false;
  }

  const lowerSrc = resolvedSrc.toLowerCase().split('?')[0];
  if (lowerSrc.endsWith('.svg') || lowerSrc.endsWith('.ico')) {
    return MEANINGFUL_IMAGE_HINT_REGEX.test(`${alt} ${title}`);
  }

  if (
    DECORATIVE_IMAGE_HINT_REGEX.test(`${className} ${lowerSrc}`) &&
    !MEANINGFUL_IMAGE_HINT_REGEX.test(`${alt} ${title}`)
  ) {
    if (
      effectiveW !== null &&
      effectiveH !== null &&
      effectiveW >= 240 &&
      effectiveH >= 180
    ) {
      return true;
    }
    return false;
  }

  return true;
}

function parseAllowedInlineDataUri(uri: string, maxBytes: number): boolean {
  const match =
    /^data:(image\/[a-z0-9.+-]+);base64,([a-z0-9+/=\s]+)$/i.exec(uri.trim());
  if (!match) return false;
  if (!INLINE_RASTER_IMAGE_MIME_REGEX.test(match[1])) {
    return false;
  }
  const approxBytes = Math.floor((match[2].replace(/\s+/g, '').length * 3) / 4);
  return approxBytes > 0 && approxBytes <= maxBytes;
}

/**
 * Đánh giá nhanh HTML thu về từ HTTP `fetch` tĩnh đã đủ nội dung chưa hay cần nâng cấp lên Puppeteer
 * (trang SPA, JS-rendered, anti-bot challenge hoặc nội dung chính quá mỏng).
 */
export function inspectHtmlCompleteness(html: string): HtmlCompletenessReport {
  if (!html || !html.trim()) {
    return {
      shouldUsePuppeteer: true,
      reason: 'empty_html',
      visibleTextLength: 0,
      isBotChallenge: false,
    };
  }

  try {
    const { document } = parseHTML(html);
    const doc = document as unknown as DomElementLike & {
      title?: string;
      body?: DomElementLike | null;
    };

    const rawBodyText = normalizeVisibleText(
      `${doc.title || ''} ${doc.body?.textContent || ''}`,
    );
    if (
      BOT_CHALLENGE_PATTERNS.some((pattern) =>
        pattern.test(rawBodyText.slice(0, 2000)),
      )
    ) {
      return {
        shouldUsePuppeteer: true,
        reason: 'bot_challenge_detected',
        visibleTextLength: rawBodyText.length,
        isBotChallenge: true,
      };
    }

    const noscriptNodes = Array.from(doc.querySelectorAll('noscript'));
    const hasNoscriptJsWarning = noscriptNodes.some((node) =>
      NOSCRIPT_JS_PATTERNS.some((p) => p.test(node.textContent || '')),
    );

    const scriptCount = doc.querySelectorAll('script').length;
    const hasSpaShellMarker = Boolean(
      doc.querySelector?.(
        '#root, #app, #__next, #__nuxt, app-root, [data-reactroot], [ng-version]',
      ),
    );

    // Gỡ thẻ kỹ thuật & nav/footer khỏi bản sao trong bộ nhớ để đo lượng chữ nội dung thực sự
    for (const el of Array.from(
      doc.querySelectorAll(
        'script, style, noscript, template, svg, nav, footer, [role="navigation"]',
      ),
    )) {
      removeNodeSafely(el);
    }

    const bodyText = normalizeVisibleText(doc.body?.textContent);
    const visibleTextLength = bodyText.length;
    const paragraphCount = doc.querySelectorAll('p, article, li, pre, table').length;

    if (visibleTextLength < 450) {
      return {
        shouldUsePuppeteer: true,
        reason: 'thin_visible_content',
        visibleTextLength,
        isBotChallenge: false,
      };
    }

    if (hasNoscriptJsWarning && visibleTextLength < 2500) {
      return {
        shouldUsePuppeteer: true,
        reason: 'noscript_js_required',
        visibleTextLength,
        isBotChallenge: false,
      };
    }

    if (hasSpaShellMarker && visibleTextLength < 1200 && paragraphCount < 5) {
      return {
        shouldUsePuppeteer: true,
        reason: 'spa_shell_minimal_text',
        visibleTextLength,
        isBotChallenge: false,
      };
    }

    if (scriptCount >= 5 && paragraphCount < 2 && visibleTextLength < 900) {
      return {
        shouldUsePuppeteer: true,
        reason: 'script_heavy_low_paragraphs',
        visibleTextLength,
        isBotChallenge: false,
      };
    }

    return {
      shouldUsePuppeteer: false,
      reason: 'ssr_content_sufficient',
      visibleTextLength,
      isBotChallenge: false,
    };
  } catch {
    return {
      shouldUsePuppeteer: true,
      reason: 'dom_parse_error',
      visibleTextLength: 0,
      isBotChallenge: false,
    };
  }
}

function replaceImageWithAltCaptionOrRemove(
  doc: { createElement?(tagName: string): DomElementLike },
  img: DomElementLike,
  alt: string,
): void {
  const parentWithReplace = img.parentNode as
    | (DomElementLike & {
        replaceChild?: (
          newChild: DomElementLike,
          oldChild: DomElementLike,
        ) => void;
      })
    | null;
  if (alt && doc.createElement && parentWithReplace?.replaceChild) {
    const captionNode = doc.createElement('p');
    captionNode.textContent = `[Hình ảnh: ${alt}]`;
    parentWithReplace.replaceChild(captionNode, img);
  } else {
    removeNodeSafely(img);
  }
}

/**
 * Chuẩn hóa DOM HTML toàn trang theo phong cách SingleFile chọn lọc:
 * - Gỡ bỏ script/style/ẩn (chống prompt injection), thanh điều hướng, cookie banner, footer, quảng cáo.
 * - KHÔNG dùng heuristic cắt bớt đoạn văn như @mozilla/readability — bảo toàn 100% nội dung bài/section/bảng/code/công thức.
 * - Phát hiện ảnh học thuật có kích thước ý nghĩa (>= 120px) để tải & inline base64 an toàn qua SSRF Guard,
 *   làm căn cứ bật/tắt OCR + VLM trên Docling Server.
 */
export async function prepareSingleFileStyleHtml(
  options: PrepareHtmlOptions,
): Promise<PreparedHtmlResult> {
  const {
    html,
    pageUrl,
    suggestedTitle,
    inlineImages = true,
    maxInlinedImages = DEFAULT_MAX_INLINED_IMAGES,
    maxImageBytes = DEFAULT_MAX_IMAGE_BYTES,
    maxTotalImageBytes = DEFAULT_MAX_TOTAL_IMAGE_BYTES,
    imageFetchTimeoutMs = DEFAULT_IMAGE_FETCH_TIMEOUT_MS,
    lookupFn,
    fetchFn,
  } = options;

  let domain = '';
  try {
    domain = new URL(pageUrl).hostname.replace(/^www\./, '');
  } catch {
    domain = 'web-source';
  }

  const { document } = parseHTML(html);
  const doc = document as unknown as DomElementLike & {
    title?: string;
    body?: DomElementLike | null;
    documentElement?: DomElementLike | null;
    createElement?(tagName: string): DomElementLike;
  };

  // 1. Trích xuất metadata trước khi gỡ thẻ head/meta
  const metaTitle = normalizeVisibleText(
    doc
      .querySelector?.('meta[property="og:title"], meta[name="twitter:title"]')
      ?.getAttribute('content'),
  );
  const rawDocTitle = normalizeVisibleText(doc.title);
  const firstH1 = normalizeVisibleText(
    doc.querySelector?.('main h1, article h1, h1')?.textContent,
  );
  const title =
    metaTitle || firstH1 || rawDocTitle || suggestedTitle?.trim() || domain;

  const publishedDate =
    doc
      .querySelector?.(
        'meta[property="article:published_time"], meta[name="citation_publication_date"], meta[name="date"]',
      )
      ?.getAttribute('content')
      ?.trim() || undefined;

  const rawFavicon = doc
    .querySelector?.('link[rel="icon"], link[rel="shortcut icon"]')
    ?.getAttribute('href')
    ?.trim();
  const favicon =
    rawFavicon && rawFavicon.startsWith('http')
      ? rawFavicon
      : resolveHttpUrl(rawFavicon || null, pageUrl) ?? undefined;
  const safeFavicon = favicon?.startsWith('http') ? favicon : undefined;

  let strippedBoilerplateCount = 0;

  // 2. Gỡ thẻ kỹ thuật (giữ nguyên cấu trúc văn bản)
  for (const el of Array.from(doc.querySelectorAll(ALWAYS_STRIP_SELECTOR))) {
    if (removeNodeSafely(el)) strippedBoilerplateCount += 1;
  }

  // Gỡ SVG trang trí nhưng bảo toàn SVG công thức toán học nếu có
  for (const svg of Array.from(doc.querySelectorAll('svg'))) {
    if (isProtectedMathNode(svg)) continue;
    if (removeNodeSafely(svg)) strippedBoilerplateCount += 1;
  }

  // 3. Gỡ phần tử ẩn chống Prompt Injection (trừ node KaTeX/MathML hợp lệ)
  for (const el of Array.from(
    doc.querySelectorAll(
      '[hidden], [aria-hidden="true"], [style], [data-sm-hidden="true"]',
    ),
  )) {
    if (isProtectedMathNode(el)) continue;

    const isExplicitHidden =
      el.hasAttribute('hidden') ||
      el.getAttribute('aria-hidden') === 'true' ||
      el.getAttribute('data-sm-hidden') === 'true';
    const styleVal = el.getAttribute('style');
    const hasHiddenStyle = hasHiddenInlineStyle(styleVal);

    if (isExplicitHidden || hasHiddenStyle) {
      if (removeNodeSafely(el)) strippedBoilerplateCount += 1;
    }
  }

  // 4. Gỡ Chrome / điều hướng / footer / cookie modal mà không cắt nội dung chính
  for (const el of Array.from(
    doc.querySelectorAll(
      'nav, footer, [role="navigation"], [role="contentinfo"]',
    ),
  )) {
    if (el.querySelector?.('main, article, h1')) continue;
    if (removeNodeSafely(el)) strippedBoilerplateCount += 1;
  }

  for (const el of Array.from(
    doc.querySelectorAll('header, [role="banner"]'),
  )) {
    if (el.closest?.('article')) continue;
    if (el.querySelector?.('h1, article, main')) continue;
    if (removeNodeSafely(el)) strippedBoilerplateCount += 1;
  }

  for (const el of Array.from(doc.querySelectorAll('aside'))) {
    if (el.closest?.('article, main')) continue;
    if (el.querySelector?.('h1, article, main')) continue;
    const asideLen = normalizeVisibleText(el.textContent).length;
    if (asideLen < 2500 && removeNodeSafely(el)) {
      strippedBoilerplateCount += 1;
    }
  }

  for (const el of Array.from(
    doc.querySelectorAll('[id], [class], [role="alertdialog"]'),
  )) {
    if (!el.parentNode) continue;
    const tag = (el.tagName || '').toLowerCase();
    if (tag === 'body' || tag === 'html' || tag === 'main' || tag === 'article') {
      continue;
    }
    if (el.querySelector?.('main, article, h1')) continue;
    const marker = `${el.getAttribute('id') || ''} ${el.getAttribute('class') || ''}`;
    if (
      BOILERPLATE_TOKEN_REGEX.test(marker) &&
      normalizeVisibleText(el.textContent).length < 4000
    ) {
      if (removeNodeSafely(el)) strippedBoilerplateCount += 1;
    }
  }

  if (doc.documentElement) {
    removeCommentNodesRecursively(doc.documentElement as unknown as SanitizableDomNode);
  }

  // 5. Chọn root nội dung an toàn: chỉ thu hẹp vào <main> nếu <main> đã chiếm >= 85% lượng chữ toàn body
  const bodyNode = doc.body;
  if (!bodyNode) {
    const emptyHtml = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title></head><body></body></html>`;
    return {
      cleanHtml: emptyHtml,
      cleanHtmlBuffer: Buffer.from(emptyHtml, 'utf-8'),
      title,
      favicon: safeFavicon,
      publishedDate,
      visibleTextLength: 0,
      meaningfulImageCount: 0,
      inlinedImageCount: 0,
      hasMeaningfulImages: false,
      strippedBoilerplateCount,
    };
  }

  let contentRoot: DomElementLike = bodyNode;
  const fullBodyTextLen = normalizeVisibleText(bodyNode.textContent).length;
  const mainNode = bodyNode.querySelector?.('main, [role="main"]');
  if (mainNode) {
    const mainTextLen = normalizeVisibleText(mainNode.textContent).length;
    if (
      mainTextLen >= 300 &&
      fullBodyTextLen > 0 &&
      mainTextLen / fullBodyTextLen >= 0.85
    ) {
      contentRoot = mainNode;
    }
  }

  // Chuẩn hóa link tương đối -> tuyệt đối
  for (const anchor of Array.from(contentRoot.querySelectorAll('a[href]'))) {
    const absHref = resolveHttpUrl(anchor.getAttribute('href'), pageUrl);
    if (absHref) {
      anchor.setAttribute('href', absHref);
    }
  }

  // 6. Đánh giá và inline chọn lọc các ảnh học thuật/nội dung ý nghĩa (SingleFile-style, tải song song giới hạn wave)
  let meaningfulImageCount = 0;
  let inlinedImageCount = 0;
  let totalInlinedBytes = 0;

  interface ExternalImageCandidate {
    img: DomElementLike;
    bestSrc: string;
    alt: string;
  }

  const externalCandidates: ExternalImageCandidate[] = [];

  for (const img of Array.from(contentRoot.querySelectorAll('img'))) {
    const bestSrc = pickBestImageSrc(img, pageUrl);
    if (!bestSrc || !isMeaningfulContentImage(img, bestSrc)) {
      removeNodeSafely(img);
      continue;
    }

    const alt = (img.getAttribute('alt') || '').trim();
    img.removeAttribute('srcset');
    img.removeAttribute('data-srcset');
    img.removeAttribute('data-src');
    img.removeAttribute('data-lazy-src');
    img.removeAttribute('data-original');
    img.removeAttribute('data-sm-img-w');
    img.removeAttribute('data-sm-img-h');
    img.removeAttribute('data-sm-src');
    img.removeAttribute('loading');

    if (bestSrc.startsWith('data:')) {
      if (parseAllowedInlineDataUri(bestSrc, maxImageBytes)) {
        img.setAttribute('src', bestSrc);
        meaningfulImageCount += 1;
        inlinedImageCount += 1;
      } else {
        replaceImageWithAltCaptionOrRemove(doc, img, alt);
      }
      continue;
    }

    externalCandidates.push({ img, bestSrc, alt });
  }

  let cursor = 0;
  while (cursor < externalCandidates.length) {
    const remainingSlots = Math.max(0, maxInlinedImages - meaningfulImageCount);
    if (
      !inlineImages ||
      remainingSlots === 0 ||
      totalInlinedBytes >= maxTotalImageBytes
    ) {
      for (; cursor < externalCandidates.length; cursor += 1) {
        const candidate = externalCandidates[cursor];
        replaceImageWithAltCaptionOrRemove(doc, candidate.img, candidate.alt);
      }
      break;
    }

    const waveSize = Math.min(
      DEFAULT_IMAGE_FETCH_CONCURRENCY,
      remainingSlots,
      externalCandidates.length - cursor,
    );
    const wave = externalCandidates.slice(cursor, cursor + waveSize);
    cursor += waveSize;

    const settled = await Promise.allSettled(
      wave.map(
        (candidate): Promise<SafeFetchResponse> =>
          safeFetchWithRedirectGuard(candidate.bestSrc, {
            maxRedirects: 3,
            timeoutMs: imageFetchTimeoutMs,
            maxBinaryBytes: maxImageBytes,
            headers: {
              Accept: 'image/png,image/jpeg,image/webp,image/gif,*/*;q=0.8',
            },
            lookupFn,
            fetchFn,
          }),
      ),
    );

    for (let idx = 0; idx < wave.length; idx += 1) {
      const { img, alt } = wave[idx];
      if (
        meaningfulImageCount >= maxInlinedImages ||
        totalInlinedBytes >= maxTotalImageBytes
      ) {
        replaceImageWithAltCaptionOrRemove(doc, img, alt);
        continue;
      }

      const outcome = settled[idx];
      if (outcome.status !== 'fulfilled') {
        replaceImageWithAltCaptionOrRemove(doc, img, alt);
        continue;
      }

      const imgRes = outcome.value;
      const mime = imgRes.contentType.split(';')[0].trim().toLowerCase();
      if (
        imgRes.status >= 200 &&
        imgRes.status < 300 &&
        INLINE_RASTER_IMAGE_MIME_REGEX.test(mime) &&
        imgRes.bodyBuffer.length > 0 &&
        imgRes.bodyBuffer.length <= maxImageBytes &&
        totalInlinedBytes + imgRes.bodyBuffer.length <= maxTotalImageBytes
      ) {
        const dataUri = `data:${mime};base64,${imgRes.bodyBuffer.toString('base64')}`;
        img.setAttribute('src', dataUri);
        totalInlinedBytes += imgRes.bodyBuffer.length;
        meaningfulImageCount += 1;
        inlinedImageCount += 1;
      } else {
        replaceImageWithAltCaptionOrRemove(doc, img, alt);
      }
    }
  }

  // Dọn các thuộc tính data-sm-* còn sót lại
  for (const marked of Array.from(
    contentRoot.querySelectorAll('[data-sm-hidden]'),
  )) {
    marked.removeAttribute('data-sm-hidden');
  }

  const visibleTextLength = normalizeVisibleText(contentRoot.textContent).length;
  const bodyHtml =
    contentRoot === bodyNode
      ? bodyNode.innerHTML
      : contentRoot.outerHTML || contentRoot.innerHTML;

  const cleanHtml = [
    '<!DOCTYPE html>',
    '<html>',
    '<head>',
    '<meta charset="utf-8" />',
    `<title>${escapeHtml(title)}</title>`,
    '</head>',
    '<body>',
    bodyHtml,
    '</body>',
    '</html>',
  ].join('\n');

  const cleanHtmlBuffer = Buffer.from(cleanHtml, 'utf-8');

  return {
    cleanHtml,
    cleanHtmlBuffer,
    title,
    favicon: safeFavicon,
    publishedDate,
    visibleTextLength,
    meaningfulImageCount,
    inlinedImageCount,
    hasMeaningfulImages: inlinedImageCount > 0,
    strippedBoilerplateCount,
  };
}
