import { lookup } from 'node:dns/promises';
import type { LookupAddress } from 'node:dns';
import { isIP } from 'node:net';

export type SsrfErrorCode =
  | 'INVALID_URL'
  | 'UNSUPPORTED_PROTOCOL'
  | 'CREDENTIALS_NOT_ALLOWED'
  | 'SSRF_BLOCKED'
  | 'DNS_RESOLUTION_FAILED'
  | 'TOO_MANY_REDIRECTS'
  | 'TIMEOUT'
  | 'TOO_LARGE';

export class SsrfGuardError extends Error {
  constructor(
    public readonly code: SsrfErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'SsrfGuardError';
  }
}

export type DnsLookupFn = (
  hostname: string,
  options: { all: true },
) => Promise<LookupAddress[]>;

export interface SafeFetchOptions {
  maxRedirects?: number;
  timeoutMs?: number;
  maxHtmlBytes?: number;
  maxBinaryBytes?: number;
  headers?: Record<string, string>;
  fetchFn?: typeof fetch;
  lookupFn?: DnsLookupFn;
}

export interface SafeFetchResponse {
  finalUrl: string;
  status: number;
  headers: Headers;
  contentType: string;
  bodyBuffer: Buffer;
  redirectChain: string[];
}

const DEFAULT_MAX_REDIRECTS = 5;
const DEFAULT_TIMEOUT_MS = 20_000;
const DEFAULT_MAX_HTML_BYTES = 15 * 1024 * 1024;
const DEFAULT_MAX_BINARY_BYTES = 50 * 1024 * 1024;

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata.aws.internal',
]);

const BLOCKED_HOSTNAME_SUFFIXES = [
  '.localhost',
  '.local',
  '.internal',
  '.arpa',
];

function ipv4ToUint32(ipv4: string): number | null {
  const parts = ipv4.split('.');
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const octet = Number(part);
    if (!Number.isInteger(octet) || octet < 0 || octet > 255) return null;
    value = ((value << 8) | octet) >>> 0;
  }
  return value;
}

function isPrivateOrReservedIpv4(ipv4: string): boolean {
  const ip = ipv4ToUint32(ipv4);
  if (ip === null) return true;

  const first = (ip >>> 24) & 0xff;
  const second = (ip >>> 16) & 0xff;
  const third = (ip >>> 8) & 0xff;

  if (first === 0) return true; // 0.0.0.0/8 (This network)
  if (first === 10) return true; // 10.0.0.0/8 (Private)
  if (first === 100 && second >= 64 && second <= 127) return true; // 100.64.0.0/10 (CGNAT)
  if (first === 127) return true; // 127.0.0.0/8 (Loopback)
  if (first === 169 && second === 254) return true; // 169.254.0.0/16 (Link-local / cloud metadata)
  if (first === 172 && second >= 16 && second <= 31) return true; // 172.16.0.0/12 (Private)
  if (first === 192 && second === 0 && third === 0) return true; // 192.0.0.0/24
  if (first === 192 && second === 0 && third === 2) return true; // 192.0.2.0/24 (TEST-NET-1)
  if (first === 192 && second === 168) return true; // 192.168.0.0/16 (Private)
  if (first === 198 && (second === 18 || second === 19)) return true; // 198.18.0.0/15 (Benchmarking)
  if (first === 198 && second === 51 && third === 100) return true; // 198.51.100.0/24 (TEST-NET-2)
  if (first === 203 && second === 0 && third === 113) return true; // 203.0.113.0/24 (TEST-NET-3)
  if (first >= 224) return true; // Multicast (224.0.0.0/4) & Reserved/Broadcast (240.0.0.0/4)

  return false;
}

function expandIpv6Hextets(ipv6: string): number[] | null {
  const zoneStripped = ipv6.split('%')[0].toLowerCase();

  // Xử lý dạng nhúng IPv4 ở cuối (vd: ::ffff:127.0.0.1)
  const lastColonIdx = zoneStripped.lastIndexOf(':');
  let normalizedInput = zoneStripped;
  if (lastColonIdx !== -1 && zoneStripped.slice(lastColonIdx + 1).includes('.')) {
    const ipv4Tail = zoneStripped.slice(lastColonIdx + 1);
    const v4Int = ipv4ToUint32(ipv4Tail);
    if (v4Int === null) return null;
    const hi = ((v4Int >>> 16) & 0xffff).toString(16);
    const lo = (v4Int & 0xffff).toString(16);
    normalizedInput = `${zoneStripped.slice(0, lastColonIdx)}:${hi}:${lo}`;
  }

  const halves = normalizedInput.split('::');
  if (halves.length > 2) return null;

  const left = halves[0] ? halves[0].split(':').filter(Boolean) : [];
  const right = halves[1] ? halves[1].split(':').filter(Boolean) : [];
  const missing = 8 - (left.length + right.length);

  if (halves.length === 1 && left.length !== 8) return null;
  if (halves.length === 2 && missing < 0) return null;

  const tokens =
    halves.length === 2
      ? [...left, ...Array<string>(missing).fill('0'), ...right]
      : left;

  if (tokens.length !== 8) return null;

  const hextets: number[] = [];
  for (const token of tokens) {
    if (!/^[0-9a-f]{1,4}$/i.test(token)) return null;
    hextets.push(Number.parseInt(token, 16));
  }
  return hextets;
}

function isPrivateOrReservedIpv6(ipv6: string): boolean {
  const hextets = expandIpv6Hextets(ipv6);
  if (!hextets) return true;

  const allZeroExceptLast = hextets.slice(0, 7).every((h) => h === 0);
  // :: (unspecified) and ::1 (loopback)
  if (allZeroExceptLast && (hextets[7] === 0 || hextets[7] === 1)) {
    return true;
  }

  // IPv4-mapped IPv6 ::ffff:0:0/96 or IPv4-compatible ::/96
  const isIpv4Mapped =
    hextets.slice(0, 5).every((h) => h === 0) &&
    (hextets[5] === 0xffff || hextets[5] === 0);
  if (isIpv4Mapped) {
    const ipv4 = [
      (hextets[6] >>> 8) & 0xff,
      hextets[6] & 0xff,
      (hextets[7] >>> 8) & 0xff,
      hextets[7] & 0xff,
    ].join('.');
    return isPrivateOrReservedIpv4(ipv4);
  }

  const first = hextets[0];
  // Unique local addresses fc00::/7 (fc00..fdff)
  if ((first & 0xfe00) === 0xfc00) return true;
  // Link-local fe80::/10 (fe80..febf)
  if ((first & 0xffc0) === 0xfe80) return true;
  // Multicast ff00::/8
  if ((first & 0xff00) === 0xff00) return true;
  // Documentation 2001:db8::/32
  if (first === 0x2001 && hextets[1] === 0x0db8) return true;
  // Teredo 2001::/32
  if (first === 0x2001 && hextets[1] === 0x0000) return true;

  return false;
}

/**
 * Kiểm tra IP (v4 hoặc v6) có thuộc dải loopback, private, link-local, CGNAT hay reserved không.
 */
export function isPrivateOrReservedIp(ip: string): boolean {
  const cleaned = ip.trim().replace(/^\[|\]$/g, '');
  const version = isIP(cleaned.split('%')[0]);
  if (version === 4) {
    return isPrivateOrReservedIpv4(cleaned);
  }
  if (version === 6) {
    return isPrivateOrReservedIpv6(cleaned);
  }
  return true;
}

export async function assertPublicUrl(
  rawUrl: string,
  lookupFn: DnsLookupFn = (hostname, opts) => lookup(hostname, opts),
): Promise<{ parsedUrl: URL; resolvedAddresses: string[] }> {
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(rawUrl.trim());
  } catch {
    throw new SsrfGuardError('INVALID_URL', 'URL không đúng định dạng.');
  }

  if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
    throw new SsrfGuardError(
      'UNSUPPORTED_PROTOCOL',
      'Chỉ hỗ trợ liên kết HTTP hoặc HTTPS công khai.',
    );
  }

  if (parsedUrl.username || parsedUrl.password) {
    throw new SsrfGuardError(
      'CREDENTIALS_NOT_ALLOWED',
      'Không cho phép liên kết chứa thông tin xác thực.',
    );
  }

  const host = parsedUrl.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (
    !host ||
    BLOCKED_HOSTNAMES.has(host) ||
    BLOCKED_HOSTNAME_SUFFIXES.some((suffix) => host.endsWith(suffix))
  ) {
    throw new SsrfGuardError(
      'SSRF_BLOCKED',
      `Tên miền nội bộ không được phép truy cập: ${host || '(rỗng)'}`,
    );
  }

  const ipVersion = isIP(host.split('%')[0]);
  if (ipVersion !== 0) {
    if (isPrivateOrReservedIp(host)) {
      throw new SsrfGuardError(
        'SSRF_BLOCKED',
        `Địa chỉ IP nội bộ hoặc đặc biệt bị chặn vì lý do bảo mật (${host}).`,
      );
    }
    return { parsedUrl, resolvedAddresses: [host] };
  }

  let records: LookupAddress[];
  try {
    records = await lookupFn(host, { all: true });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    throw new SsrfGuardError(
      'DNS_RESOLUTION_FAILED',
      `Không thể phân giải tên miền ${host}: ${message}`,
    );
  }

  if (!Array.isArray(records) || records.length === 0) {
    throw new SsrfGuardError(
      'DNS_RESOLUTION_FAILED',
      `Tên miền ${host} không trả về địa chỉ IP hợp lệ.`,
    );
  }

  const resolvedAddresses: string[] = [];
  for (const record of records) {
    if (isPrivateOrReservedIp(record.address)) {
      throw new SsrfGuardError(
        'SSRF_BLOCKED',
        `Tên miền ${host} trỏ tới địa chỉ IP nội bộ bị chặn (${record.address}).`,
      );
    }
    resolvedAddresses.push(record.address);
  }

  return { parsedUrl, resolvedAddresses };
}

function isBinaryContentType(contentType: string): boolean {
  const lower = contentType.toLowerCase();
  return (
    lower.includes('application/pdf') ||
    lower.includes(
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ) ||
    lower.includes('application/octet-stream')
  );
}

async function readBoundedResponseBody(
  response: Response,
  maxBytes: number,
): Promise<Buffer> {
  const contentLengthHeader = response.headers.get('content-length');
  if (contentLengthHeader) {
    const declaredLength = Number.parseInt(contentLengthHeader, 10);
    if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
      throw new SsrfGuardError(
        'TOO_LARGE',
        `Kích thước phản hồi (${declaredLength} bytes) vượt giới hạn cho phép.`,
      );
    }
  }

  if (!response.body || typeof response.body.getReader !== 'function') {
    const ab = await response.arrayBuffer();
    if (ab.byteLength > maxBytes) {
      throw new SsrfGuardError(
        'TOO_LARGE',
        `Kích thước phản hồi (${ab.byteLength} bytes) vượt giới hạn cho phép.`,
      );
    }
    return Buffer.from(ab);
  }

  const reader = response.body.getReader();
  const chunks: Buffer[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;

      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw new SsrfGuardError(
          'TOO_LARGE',
          `Nội dung trang web vượt quá giới hạn dung lượng (${Math.round(maxBytes / (1024 * 1024))}MB).`,
        );
      }
      chunks.push(Buffer.from(value));
    }
  } finally {
    reader.releaseLock();
  }

  return Buffer.concat(chunks, totalBytes);
}

const REDIRECT_STATUS_CODES = new Set([301, 302, 303, 307, 308]);

export async function safeFetchWithRedirectGuard(
  url: string,
  options: SafeFetchOptions = {},
): Promise<SafeFetchResponse> {
  const maxRedirects = options.maxRedirects ?? DEFAULT_MAX_REDIRECTS;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxHtmlBytes = options.maxHtmlBytes ?? DEFAULT_MAX_HTML_BYTES;
  const maxBinaryBytes = options.maxBinaryBytes ?? DEFAULT_MAX_BINARY_BYTES;
  const fetchFn = options.fetchFn ?? fetch;
  const lookupFn = options.lookupFn;

  const redirectChain: string[] = [];
  let currentUrl = url;

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    await assertPublicUrl(currentUrl, lookupFn);

    let response: Response;
    try {
      response = await fetchFn(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(timeoutMs),
        headers: {
          'User-Agent':
            'Mozilla/5.0 (compatible; AIStudyMateBot/1.0; +https://studymate.ai)',
          Accept:
            'text/html,application/xhtml+xml,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/markdown,text/plain;q=0.9,*/*;q=0.8',
          ...options.headers,
        },
      });
    } catch (error: unknown) {
      if (
        error instanceof Error &&
        (error.name === 'TimeoutError' || error.name === 'AbortError')
      ) {
        throw new SsrfGuardError(
          'TIMEOUT',
          'Hết thời gian kết nối khi tải tài nguyên web.',
        );
      }
      throw error;
    }

    if (REDIRECT_STATUS_CODES.has(response.status)) {
      const location = response.headers.get('location');
      if (!location) {
        return {
          finalUrl: currentUrl,
          status: response.status,
          headers: response.headers,
          contentType: response.headers.get('content-type') || '',
          bodyBuffer: Buffer.alloc(0),
          redirectChain,
        };
      }

      if (hop >= maxRedirects) {
        throw new SsrfGuardError(
          'TOO_MANY_REDIRECTS',
          `Vượt quá số lần chuyển hướng tối đa (${maxRedirects}).`,
        );
      }

      const nextUrl = new URL(location, currentUrl).toString();
      redirectChain.push(currentUrl);
      currentUrl = nextUrl;
      continue;
    }

    const contentType = response.headers.get('content-type') || '';
    const byteLimit = isBinaryContentType(contentType)
      ? maxBinaryBytes
      : maxHtmlBytes;
    const bodyBuffer = await readBoundedResponseBody(response, byteLimit);

    return {
      finalUrl: currentUrl,
      status: response.status,
      headers: response.headers,
      contentType,
      bodyBuffer,
      redirectChain,
    };
  }

  throw new SsrfGuardError(
    'TOO_MANY_REDIRECTS',
    `Vượt quá số lần chuyển hướng tối đa (${maxRedirects}).`,
  );
}
