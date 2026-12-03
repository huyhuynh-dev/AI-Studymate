import { describe, expect, it, vi } from 'vitest';
import {
  assertPublicUrl,
  isPrivateOrReservedIp,
  safeFetchWithRedirectGuard,
  SsrfGuardError,
} from './ssrf-guard.helper.js';

describe('ssrf-guard.helper', () => {
  it('nhận diện chính xác các dải IPv4 và IPv6 private/loopback/link-local/mapped', () => {
    expect(isPrivateOrReservedIp('127.0.0.1')).toBe(true);
    expect(isPrivateOrReservedIp('10.0.0.5')).toBe(true);
    expect(isPrivateOrReservedIp('172.16.4.1')).toBe(true);
    expect(isPrivateOrReservedIp('192.168.1.10')).toBe(true);
    expect(isPrivateOrReservedIp('169.254.169.254')).toBe(true);
    expect(isPrivateOrReservedIp('100.64.0.1')).toBe(true);
    expect(isPrivateOrReservedIp('::1')).toBe(true);
    expect(isPrivateOrReservedIp('fe80::1')).toBe(true);
    expect(isPrivateOrReservedIp('fc00::1')).toBe(true);
    expect(isPrivateOrReservedIp('::ffff:127.0.0.1')).toBe(true);

    expect(isPrivateOrReservedIp('8.8.8.8')).toBe(false);
    expect(isPrivateOrReservedIp('172.32.0.1')).toBe(false);
    expect(isPrivateOrReservedIp('2606:4700:4700::1111')).toBe(false);
  });

  it('assertPublicUrl chặn localhost, metadata nội bộ và tên miền phân giải ra IP nội bộ', async () => {
    await expect(assertPublicUrl('http://localhost:3000/api')).rejects.toMatchObject({
      code: 'SSRF_BLOCKED',
    });

    await expect(assertPublicUrl('http://169.254.169.254/latest/meta-data')).rejects.toMatchObject({
      code: 'SSRF_BLOCKED',
    });

    const evilDns = vi.fn().mockResolvedValue([
      { address: '93.184.216.34', family: 4 },
      { address: '10.0.0.2', family: 4 },
    ]);
    await expect(
      assertPublicUrl('https://rebind.attacker.test/doc', evilDns),
    ).rejects.toBeInstanceOf(SsrfGuardError);
  });

  it('safeFetchWithRedirectGuard kiểm tra từng hop redirect và chặn redirect vào IP nội bộ', async () => {
    const publicDns = vi.fn().mockResolvedValue([{ address: '93.184.216.34', family: 4 }]);
    const mockFetch = vi.fn().mockResolvedValueOnce(
      new Response(null, {
        status: 302,
        headers: { location: 'http://127.0.0.1:8080/admin' },
      }),
    );

    await expect(
      safeFetchWithRedirectGuard('https://public.example.com/go', {
        lookupFn: publicDns,
        fetchFn: mockFetch as unknown as typeof fetch,
      }),
    ).rejects.toMatchObject({
      code: 'SSRF_BLOCKED',
    });
  });

  it('safeFetchWithRedirectGuard chặn phản hồi vượt giới hạn maxHtmlBytes', async () => {
    const publicDns = vi.fn().mockResolvedValue([{ address: '93.184.216.34', family: 4 }]);
    const mockFetch = vi.fn().mockResolvedValueOnce(
      new Response('x'.repeat(2048), {
        status: 200,
        headers: { 'content-type': 'text/html' },
      }),
    );

    await expect(
      safeFetchWithRedirectGuard('https://public.example.com/huge', {
        lookupFn: publicDns,
        fetchFn: mockFetch as unknown as typeof fetch,
        maxHtmlBytes: 1024,
      }),
    ).rejects.toMatchObject({
      code: 'TOO_LARGE',
    });
  });
});
