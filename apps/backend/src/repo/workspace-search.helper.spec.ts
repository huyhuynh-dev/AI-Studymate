import { describe, expect, it } from 'vitest';
import {
  buildMultiTokenWhere,
  extractSummarySearchText,
  matchesAllTokens,
  tokenizeSearchKeywords,
} from './workspace-search.helper.js';

describe('workspace-search.helper', () => {
  it('tách chuỗi nhiều từ thành tối đa 5 token duy nhất không phân biệt hoa thường', () => {
    expect(tokenizeSearchKeywords('  Node.js   Event Loop event 2026 extra token ')).toEqual([
      'Node.js',
      'Event',
      'Loop',
      '2026',
      'extra',
    ]);
    expect(tokenizeSearchKeywords('   ')).toEqual([]);
    expect(tokenizeSearchKeywords(undefined)).toEqual([]);
  });

  it('tạo mệnh đề Prisma AND yêu cầu khớp mọi token', () => {
    const where = buildMultiTokenWhere('React Hooks', (token) => ({
      title: { contains: token, mode: 'insensitive' },
    }));

    expect(where).toEqual({
      AND: [
        { title: { contains: 'React', mode: 'insensitive' } },
        { title: { contains: 'Hooks', mode: 'insensitive' } },
      ],
    });
    expect(buildMultiTokenWhere('', (token) => ({ token }))).toBeUndefined();
  });

  it('trích xuất plain text an toàn từ BlockNote content_json và kiểm tra khớp đủ token', () => {
    const blocks = [
      {
        type: 'heading',
        content: [{ type: 'text', text: 'Kiến trúc Event Loop' }],
      },
      {
        type: 'paragraph',
        content: [{ type: 'text', text: 'Libuv xử lý I/O bất đồng bộ trong Node.js' }],
        children: [{ content: [{ text: 'Microtask queue' }] }],
      },
    ];

    const extracted = extractSummarySearchText(blocks);
    expect(extracted).toContain('Kiến trúc Event Loop');
    expect(extracted).toContain('Libuv xử lý I/O');
    expect(extracted).toContain('Microtask queue');

    const tokens = tokenizeSearchKeywords('Libuv Microtask');
    expect(matchesAllTokens(extracted, tokens)).toBe(true);
    expect(matchesAllTokens(extracted, tokenizeSearchKeywords('Libuv GraphQL'))).toBe(
      false,
    );
  });
});
