import { NextRequest, NextResponse } from 'next/server';
import { applyAuthCookies, clearAuthCookies } from '@/lib/auth-cookies';
import { verifyCsrfRequest } from '@/lib/csrf-guard';
import { fetchBackendWithAuthRefresh } from '@/lib/proxy-auth';

const BACKEND_URL =
  process.env.BACKEND_URL ||
  process.env.NEXT_PUBLIC_BACKEND_URL ||
  'http://localhost:3001';

/**
 * Proxy Route tổng (API Gateway)
 * Bắt mọi request gửi tới `/api/proxy/...`
 * Tự động đọc access_token từ HttpOnly Cookie, làm mới token nếu hết hạn
 * và đính kèm vào Header để gọi Backend.
 */
async function handleProxy(
  req: NextRequest,
  { params }: { params: Promise<{ path: string[] }> }
) {
  const csrfError = verifyCsrfRequest(req);
  if (csrfError) return csrfError;

  try {
    const resolvedParams = await params;
    const pathArray = resolvedParams.path || [];
    const targetPath = pathArray.join('/');

    const headers: Record<string, string> = {
      'Content-Type': req.headers.get('Content-Type') || 'application/json',
    };
    const ifNoneMatch = req.headers.get('If-None-Match');
    if (ifNoneMatch) {
      headers['If-None-Match'] = ifNoneMatch;
    }
    for (const forwardedName of [
      'cf-connecting-ip',
      'x-forwarded-for',
      'x-real-ip',
      'x-forwarded-host',
      'x-forwarded-proto',
    ]) {
      const forwardedValue = req.headers.get(forwardedName);
      if (forwardedValue) {
        headers[forwardedName] = forwardedValue;
      }
    }

    const searchParams = req.nextUrl.searchParams.toString();
    const queryString = searchParams ? `?${searchParams}` : '';
    const url = `${BACKEND_URL}/${targetPath}${queryString}`;

    let bodyBuffer: ArrayBuffer | undefined;
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      try {
        const buf = await req.arrayBuffer();
        if (buf.byteLength > 0) {
          bodyBuffer = buf;
        }
      } catch {
        // Body có thể trống
      }
    }

    const { backendResponse, refreshedTokens, shouldClearCookies } =
      await fetchBackendWithAuthRefresh({
        url,
        method: req.method,
        headers,
        body: bodyBuffer,
        signal: req.signal,
      });

    const attachCookies = (res: NextResponse) => {
      if (refreshedTokens) {
        applyAuthCookies(res, refreshedTokens);
      } else if (shouldClearCookies) {
        clearAuthCookies(res);
      }
      return res;
    };

    // Nếu là endpoint chat stream hoặc SSE stream, chuyển tiếp trực tiếp stream real-time về Client
    const backendContentType = backendResponse.headers.get('content-type') || '';
    if (
      targetPath.endsWith('/chat') ||
      targetPath.endsWith('/stream') ||
      backendContentType.includes('text/event-stream')
    ) {
      const responseHeaders = new Headers();
      backendResponse.headers.forEach((val, key) => {
        if (key.toLowerCase() !== 'set-cookie') {
          responseHeaders.set(key, val);
        }
      });

      const streamRes = new NextResponse(backendResponse.body, {
        status: backendResponse.status,
        headers: responseHeaders,
      });
      return attachCookies(streamRes);
    }

    if (backendResponse.status === 204 || backendResponse.status === 304) {
      return attachCookies(
        new NextResponse(null, { status: backendResponse.status })
      );
    }

    const contentType = backendResponse.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const jsonData = await backendResponse.json().catch(() => null);
      return attachCookies(
        NextResponse.json(jsonData ?? {}, { status: backendResponse.status })
      );
    }

    const responseBytes = await backendResponse.arrayBuffer();
    const binaryHeaders: Record<string, string> = {
      'Content-Type': contentType || 'application/octet-stream',
    };
    const passthroughHeaders = [
      'cache-control',
      'etag',
      'content-disposition',
      'x-content-type-options',
    ];
    for (const headerName of passthroughHeaders) {
      const value = backendResponse.headers.get(headerName);
      if (value) {
        binaryHeaders[headerName] = value;
      }
    }
    return attachCookies(
      new NextResponse(responseBytes, {
        status: backendResponse.status,
        headers: binaryHeaders,
      })
    );
  } catch (error: unknown) {
    if (isClientAbortError(req, error)) {
      return new NextResponse(null, { status: 499 });
    }
    if (isUpstreamConnectionError(error)) {
      const reason =
        error instanceof Error ? error.message : String(error ?? 'Upstream disconnected');
      console.warn('[Proxy Upstream]:', reason);
      return NextResponse.json(
        { error: 'Máy chủ backend hiện không phản hồi hoặc đã ngắt kết nối.' },
        { status: 503 }
      );
    }
    console.error('[Proxy Error]:', error);
    return NextResponse.json(
      { error: 'Lỗi máy chủ proxy nội bộ (Internal Server Error)' },
      { status: 500 }
    );
  }
}

function getNestedErrorCode(error: unknown): string | undefined {
  if (!error || typeof error !== 'object') return undefined;
  const errObj = error as { code?: unknown; cause?: unknown };
  if (typeof errObj.code === 'string') return errObj.code;
  if (errObj.cause && typeof errObj.cause === 'object') {
    const causeCode = (errObj.cause as { code?: unknown }).code;
    if (typeof causeCode === 'string') return causeCode;
  }
  return undefined;
}

function isClientAbortError(req: NextRequest, error: unknown): boolean {
  if (req.signal.aborted) return true;
  if (error instanceof Error && error.name === 'AbortError') return true;
  const code = getNestedErrorCode(error);
  return code === 'ERR_CANCELED' || code === 'ABORT_ERR';
}

function isUpstreamConnectionError(error: unknown): boolean {
  const code = getNestedErrorCode(error);
  if (
    code === 'ECONNREFUSED' ||
    code === 'ECONNRESET' ||
    code === 'ETIMEDOUT' ||
    code === 'EPIPE' ||
    code === 'ENOTFOUND' ||
    code === 'UND_ERR_SOCKET' ||
    code === 'UND_ERR_CONNECT_TIMEOUT'
  ) {
    return true;
  }
  return (
    error instanceof TypeError &&
    /fetch failed/i.test(error.message)
  );
}

// Bắt tất cả các phương thức HTTP
export const GET = handleProxy;
export const POST = handleProxy;
export const PUT = handleProxy;
export const PATCH = handleProxy;
export const DELETE = handleProxy;
