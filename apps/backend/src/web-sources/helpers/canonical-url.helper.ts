import { createHash } from 'node:crypto';

const TRACKING_QUERY_PARAMS = new Set([
  'fbclid',
  'gclid',
  'dclid',
  'gbraid',
  'wbraid',
  'mc_cid',
  'mc_eid',
  'ref',
  'ref_src',
  'source',
  'igshid',
  'si',
  'spm',
  'yclid',
  'msclkid',
  '_hsenc',
  '_hsmi',
  'oly_anon_id',
  'oly_enc_id',
  'vero_conv',
  'vero_id',
  '__hssc',
  '__hstc',
  '__hsfp',
]);

export interface ParsedWebUrlEntry {
  sourceUrl: string;
  canonicalUrl: string;
  domain: string;
  urlHash: string;
}

export interface InvalidWebUrlEntry {
  raw: string;
  reason: string;
}

export interface DuplicateInputUrlEntry {
  sourceUrl: string;
  canonicalUrl: string;
}

export interface ParsedRawUrlsResult {
  valid: ParsedWebUrlEntry[];
  invalid: InvalidWebUrlEntry[];
  duplicatesInInput: DuplicateInputUrlEntry[];
}

export function extractDomainFromUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.hostname.replace(/^www\./i, '').toLowerCase();
  } catch {
    return rawUrl.trim().toLowerCase();
  }
}

export function extractArxivId(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl.trim());
    const host = parsed.hostname.replace(/^www\./i, '').toLowerCase();
    if (host !== 'arxiv.org' && host !== 'export.arxiv.org') {
      return null;
    }
    const match = parsed.pathname.match(
      /^\/(?:abs|pdf|html)\/([a-zA-Z0-9._-]+?(?:\.\d+)?|\d{4}\.\d{4,5}(?:v\d+)?)(?:\.pdf)?\/?$/i,
    );
    return match?.[1] ?? null;
  } catch {
    return null;
  }
}

/**
 * Loại bỏ ký tự bọc ngoài URL (ngoặc nhọn, dấu nháy, dấu `;`, ngoặc đơn bao ngoài)
 * nhưng giữ nguyên dấu `)` ở cuối khi ngoặc đơn cân bằng (như URL Wikipedia `..._(deep_learning)`).
 */
function stripOuterWrapperPunctuation(rawValue: string): string {
  let result = rawValue.trim().replace(/^[<("'`]+/, '').trim();
  if (!result) return '';

  let prev = '';
  while (result !== prev) {
    prev = result;
    result = result.replace(/[>"'`;]+$/, '').trim();
    while (result.endsWith(')')) {
      const openCount = (result.match(/\(/g) ?? []).length;
      const closeCount = (result.match(/\)/g) ?? []).length;
      if (closeCount <= openCount) break;
      result = result.slice(0, -1).trim();
    }
  }

  return result;
}

/**
 * Chuẩn hóa URL phục vụ khử trùng lặp và tra cứu Global Cache:
 * - Chỉ cho phép http/https và không chứa thông tin đăng nhập user:pass
 * - Lowercase scheme + host, bỏ tiền tố www. và cổng mặc định (:80/:443)
 * - Loại bỏ tracking params (utm_*, fbclid, gclid, si, ref, ...) và hash fragment
 * - Sắp xếp query params theo bảng chữ cái và bỏ trailing slash (trừ path gốc)
 */
export function canonicalizeUrl(rawUrl: string): string | null {
  if (typeof rawUrl !== 'string') {
    return null;
  }

  const trimmed = stripOuterWrapperPunctuation(rawUrl);

  if (!trimmed) {
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return null;
  }

  if (parsed.username || parsed.password) {
    return null;
  }

  const normalizedHost = parsed.hostname.toLowerCase().replace(/^www\./, '');
  if (!normalizedHost) {
    return null;
  }

  const normalizedPort =
    (parsed.protocol === 'http:' && parsed.port === '80') ||
    (parsed.protocol === 'https:' && parsed.port === '443')
      ? ''
      : parsed.port;

  let normalizedPath = parsed.pathname || '/';
  if (normalizedPath.length > 1) {
    normalizedPath = normalizedPath.replace(/\/+$/, '') || '/';
  }

  const filteredEntries: Array<[string, string]> = [];
  for (const [key, value] of parsed.searchParams.entries()) {
    const lowerKey = key.toLowerCase();
    if (
      lowerKey.startsWith('utm_') ||
      TRACKING_QUERY_PARAMS.has(lowerKey)
    ) {
      continue;
    }
    filteredEntries.push([key, value]);
  }

  filteredEntries.sort(([aKey, aVal], [bKey, bVal]) => {
    if (aKey !== bKey) return aKey.localeCompare(bKey);
    return aVal.localeCompare(bVal);
  });

  const normalizedSearch = new URLSearchParams(filteredEntries).toString();
  const portSegment = normalizedPort ? `:${normalizedPort}` : '';
  const querySegment = normalizedSearch ? `?${normalizedSearch}` : '';

  return `${parsed.protocol}//${normalizedHost}${portSegment}${normalizedPath}${querySegment}`;
}

export function hashCanonicalUrl(canonicalUrl: string): string {
  return createHash('sha256').update(canonicalUrl).digest('hex');
}

/**
 * Tách và phân tích danh sách nhiều URL nhập tự do (ngăn cách bởi xuống dòng, dấu phẩy hoặc khoảng trắng).
 */
export function parseRawUrlsInput(rawText: string): ParsedRawUrlsResult {
  if (typeof rawText !== 'string' || !rawText.trim()) {
    return { valid: [], invalid: [], duplicatesInInput: [] };
  }

  const tokens = rawText
    .split(/[\r\n,\s]+/)
    .map((item) => stripOuterWrapperPunctuation(item))
    .filter(Boolean);

  const valid: ParsedWebUrlEntry[] = [];
  const invalid: InvalidWebUrlEntry[] = [];
  const duplicatesInInput: DuplicateInputUrlEntry[] = [];
  const seenCanonical = new Set<string>();

  for (const token of tokens) {
    let parsedRaw: URL | null = null;
    try {
      parsedRaw = new URL(token);
    } catch {
      parsedRaw = null;
    }

    if (!parsedRaw) {
      invalid.push({
        raw: token,
        reason: 'Định dạng URL không hợp lệ (cần bắt đầu bằng http:// hoặc https://).',
      });
      continue;
    }

    if (parsedRaw.protocol !== 'http:' && parsedRaw.protocol !== 'https:') {
      invalid.push({
        raw: token,
        reason: 'Chỉ hỗ trợ giao thức http:// hoặc https://.',
      });
      continue;
    }

    if (parsedRaw.username || parsedRaw.password) {
      invalid.push({
        raw: token,
        reason: 'Không cho phép URL chứa thông tin đăng nhập (username/password).',
      });
      continue;
    }

    const canonicalUrl = canonicalizeUrl(token);
    if (!canonicalUrl) {
      invalid.push({
        raw: token,
        reason: 'Không thể chuẩn hóa URL.',
      });
      continue;
    }

    if (seenCanonical.has(canonicalUrl)) {
      duplicatesInInput.push({
        sourceUrl: token,
        canonicalUrl,
      });
      continue;
    }

    seenCanonical.add(canonicalUrl);
    valid.push({
      sourceUrl: token,
      canonicalUrl,
      domain: extractDomainFromUrl(canonicalUrl),
      urlHash: hashCanonicalUrl(canonicalUrl),
    });
  }

  return { valid, invalid, duplicatesInInput };
}

export function formatWebSourceFileName(
  title: string | null | undefined,
  domain: string,
  format: 'markdown' | 'pdf' | 'docx',
): string {
  const ext =
    format === 'pdf' ? '.pdf' : format === 'docx' ? '.docx' : '.md';
  const baseSource = (title ?? '').trim() || domain || 'web-source';
  const withoutExistingExt = baseSource.replace(/\.(md|markdown|pdf|docx|html?)$/i, '');
  const withoutControlChars = Array.from(withoutExistingExt)
    .map((ch) => (ch.charCodeAt(0) < 32 ? ' ' : ch))
    .join('');
  const sanitized = withoutControlChars
    .replace(/[<>:"/\\|?*]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const truncated = (sanitized || domain || 'web-source').slice(0, 150).trim();
  return `${truncated}${ext}`;
}
