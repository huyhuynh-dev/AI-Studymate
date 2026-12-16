export interface SanitizableDomNode {
  nodeType: number;
  parentNode: SanitizableDomNode | null;
  childNodes: ArrayLike<SanitizableDomNode>;
  removeChild(child: SanitizableDomNode): SanitizableDomNode;
}

export interface SanitizableDomElement extends SanitizableDomNode {
  hasAttribute(name: string): boolean;
  getAttribute(name: string): string | null;
}

export interface SanitizableDomDocument {
  documentElement?: SanitizableDomNode | null;
  querySelectorAll(selectors: string): ArrayLike<SanitizableDomElement>;
}

const STRIP_TAG_SELECTOR =
  'script, style, noscript, template, iframe, object, embed';

const HIDDEN_STYLE_PATTERNS = [
  /display\s*:\s*none/i,
  /visibility\s*:\s*hidden/i,
  /opacity\s*:\s*0(?:\.0+)?(?:\s*;|\s*$)/i,
  /font-size\s*:\s*0(?:px|em|rem|pt|%|\s*;|\s*$)/i,
];

export function hasHiddenInlineStyle(styleAttr: string | null): boolean {
  if (!styleAttr) return false;
  return HIDDEN_STYLE_PATTERNS.some((pattern) => pattern.test(styleAttr));
}

export function removeCommentNodesRecursively(node: SanitizableDomNode): void {
  const children = Array.from(node.childNodes ?? []);
  for (const child of children) {
    if (child.nodeType === 8) {
      child.parentNode?.removeChild(child);
    } else if (child.childNodes && child.childNodes.length > 0) {
      removeCommentNodesRecursively(child);
    }
  }
}

/**
 * Làm sạch DOM HTML trước khi đưa qua @mozilla/readability nhằm loại bỏ các phần tử ẩn
 * và vector Prompt Injection ẩn trong comment/CSS.
 */
export function sanitizeHtmlDomForReadability(
  doc: SanitizableDomDocument,
): void {
  if (!doc || typeof doc.querySelectorAll !== 'function') {
    return;
  }

  for (const el of Array.from(doc.querySelectorAll(STRIP_TAG_SELECTOR))) {
    el.parentNode?.removeChild(el);
  }

  for (const el of Array.from(doc.querySelectorAll('[hidden], [style]'))) {
    const isHiddenAttr = el.hasAttribute('hidden');
    const styleValue = el.getAttribute('style');
    if (isHiddenAttr || hasHiddenInlineStyle(styleValue)) {
      el.parentNode?.removeChild(el);
    }
  }

  if (doc.documentElement) {
    removeCommentNodesRecursively(doc.documentElement);
  }
}

const STRONG_BOT_CHALLENGE_PATTERNS = [
  /just a moment\.\.\./i,
  /checking your browser before accessing/i,
  /enable javascript and cookies to continue/i,
  /attention required!\s*\|\s*cloudflare/i,
  /access denied\s*-\s*cloudflare/i,
  /please show you(?:'|’)?re not a robot/i,
  /our systems have detected unusual traffic/i,
  /cf-browser-verification/i,
  /px-captcha/i,
  /why did this happen\?\s*this page checks to see if/i,
];

const CONTEXTUAL_BOT_CHALLENGE_PATTERNS = [
  /verify you are human/i,
  /checking if the site connection is secure/i,
  /please stand by,?\s*while we are checking your browser/i,
  /sorry,\s*you have been blocked/i,
  /ddos protection by cloudflare/i,
  /\bdatadome\b/i,
  /g-recaptcha/i,
  /h-captcha|hcaptcha/i,
  /cf-turnstile/i,
  /vui lòng xác minh bạn không phải robot/i,
  /xác minh bạn là con người/i,
];

const LOGIN_OR_PAYWALL_GATE_PATTERNS = [
  /(?:sign\s*in|log\s*in)\s+to\s+(?:continue|view|read|access|unlock)/i,
  /please\s+(?:sign\s*in|log\s*in)\b/i,
  /you\s+must\s+(?:be\s+)?(?:logged|signed)\s+in/i,
  /(?:create\s+an?\s+account|sign\s+up)\s+to\s+(?:continue|view|read|unlock)/i,
  /(?:don'?t|do\s+not)\s+have\s+an?\s+account/i,
  /\bforgot\s+(?:your\s+)?password\b/i,
  /log\s+in\s+or\s+sign\s+up\s+to\s+view/i,
  /already\s+a\s+(?:member|subscriber)\??\s*(?:sign|log)\s*in/i,
  /member[- ]only\s+story/i,
  /subscribe\s+to\s+(?:continue|read|unlock)/i,
  /đăng\s*nhập\s+để\s+(?:tiếp\s*tục|xem|đọc|truy\s*cập)/i,
  /bạn\s+(?:cần|phải)\s+đăng\s*nhập/i,
  /tạo\s+tài\s+khoản\s+để\s+(?:tiếp\s*tục|xem)/i,
  /quên\s+mật\s+khẩu/i,
];

const LOGIN_WALL_MAX_CONTENT_CHARS = 900;
const BOT_CHALLENGE_CONTEXTUAL_MAX_CHARS = 3000;

function stripMarkupForGateInspection(input: string): string {
  return input
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Loại bỏ các ảnh base64 nội tuyến (`data:image/...;base64,...`) khỏi Markdown trích xuất
 * để tránh nhồi hàng trăm KB chuỗi base64 vào chunk RAG và ngữ cảnh LLM.
 */
export function stripInlineBase64ImagesFromMarkdown(markdown: string): string {
  if (!markdown) return '';
  return markdown
    .replace(
      /!\[[^\]]*\]\(\s*<?data:image\/[^)\n]+(?:\s+"[^"\n]*")?\s*\)/gi,
      '',
    )
    .replace(
      /^[ \t]*\[[^\]]+\]:[ \t]*<?data:image\/[^\s>]+>?.*$/gim,
      '',
    )
    .replace(/<img\b[^>]*\bsrc=["']\s*data:image\/[^"']+["'][^>]*>/gi, '')
    .replace(/\bdata:image\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=_-]{16,}/gi, '');
}

/**
 * Phát hiện trang chặn bot / CAPTCHA (Cloudflare, Google Scholar, DataDome, PerimeterX...).
 */
export function isBotChallengeText(input: string): boolean {
  if (!input) return false;
  const rawSample = input.slice(0, 4000);
  const plain = stripMarkupForGateInspection(input);
  const plainSample = plain.slice(0, 4000);

  if (
    STRONG_BOT_CHALLENGE_PATTERNS.some(
      (pattern) => pattern.test(rawSample) || pattern.test(plainSample),
    )
  ) {
    return true;
  }

  if (plain.length < BOT_CHALLENGE_CONTEXTUAL_MAX_CHARS) {
    return CONTEXTUAL_BOT_CHALLENGE_PATTERNS.some(
      (pattern) => pattern.test(rawSample) || pattern.test(plainSample),
    );
  }

  return false;
}

/**
 * Phát hiện tường đăng nhập / paywall thuần túy có nội dung ngắn dưới 900 ký tự,
 * đồng thời giữ lại bài viết thực tế đủ dài (Studocu, Reddit, Facebook công khai...).
 */
export function isPureLoginWallContent(
  input: string,
  measuredLength?: number,
): boolean {
  if (!input) return false;
  const plain = stripMarkupForGateInspection(input);
  const effectiveLength = measuredLength ?? plain.length;
  if (effectiveLength >= LOGIN_WALL_MAX_CONTENT_CHARS) {
    return false;
  }
  return LOGIN_OR_PAYWALL_GATE_PATTERNS.some((pattern) => pattern.test(plain));
}

/**
 * Làm sạch Markdown trích xuất: xóa ảnh base64 inline, ký tự zero-width / bidi override,
 * comment HTML còn sót và bình thường hóa khoảng trắng dư thừa.
 */
export function sanitizeExtractedMarkdown(markdown: string): string {
  if (!markdown) return '';
  return stripInlineBase64ImagesFromMarkdown(markdown)
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/[\u200B-\u200F\u202A-\u202E\uFEFF]/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
