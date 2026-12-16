import { describe, expect, it } from 'vitest';
import {
  canonicalizeUrl,
  extractArxivId,
  extractDomainFromUrl,
  formatWebSourceFileName,
  hashCanonicalUrl,
  parseRawUrlsInput,
} from './canonical-url.helper.js';

describe('canonical-url.helper', () => {
  it('chuẩn hóa URL: bỏ www, tracking params, fragment, trailing slash, default port và sắp xếp query', () => {
    const a = canonicalizeUrl(
      'https://WWW.Example.com:443/docs/intro/?utm_source=x&b=2&a=1&fbclid=abc#section',
    );
    const b = canonicalizeUrl('https://example.com/docs/intro?a=1&b=2');
    expect(a).toBe('https://example.com/docs/intro?a=1&b=2');
    expect(b).toBe(a);
    expect(hashCanonicalUrl(a!)).toBe(hashCanonicalUrl(b!));
  });

  it('từ chối giao thức không hợp lệ hoặc URL chứa user:pass', () => {
    expect(canonicalizeUrl('ftp://example.com/file.pdf')).toBeNull();
    expect(canonicalizeUrl('javascript:alert(1)')).toBeNull();
    expect(canonicalizeUrl('https://user:secret@example.com/page')).toBeNull();
    expect(canonicalizeUrl('not-a-url')).toBeNull();
  });

  it('bảo toàn ngoặc đơn cân bằng cuối URL (Wikipedia) nhưng vẫn cắt ngoặc bao ngoài thừa', () => {
    expect(
      canonicalizeUrl('https://en.wikipedia.org/wiki/Transformer_(deep_learning)'),
    ).toBe('https://en.wikipedia.org/wiki/Transformer_(deep_learning)');
    expect(
      canonicalizeUrl('(https://en.wikipedia.org/wiki/Transformer_(deep_learning));'),
    ).toBe('https://en.wikipedia.org/wiki/Transformer_(deep_learning)');
    expect(canonicalizeUrl('(https://example.com/docs)')).toBe(
      'https://example.com/docs',
    );
  });

  it('parseRawUrlsInput tách dấu phẩy và xuống dòng, phát hiện URL lỗi và trùng lặp nội bộ', () => {
    const input = `
      https://www.arxiv.org/abs/1706.03762?utm_medium=social,
      https://arxiv.org/abs/1706.03762/
      ftp://bad.org/a
      not_valid
      https://react.dev/learn
      https://en.wikipedia.org/wiki/Transformer_(deep_learning)
    `;

    const parsed = parseRawUrlsInput(input);
    expect(parsed.valid).toHaveLength(3);
    expect(parsed.valid[0].canonicalUrl).toBe('https://arxiv.org/abs/1706.03762');
    expect(parsed.valid[1].canonicalUrl).toBe('https://react.dev/learn');
    expect(parsed.valid[2].canonicalUrl).toBe(
      'https://en.wikipedia.org/wiki/Transformer_(deep_learning)',
    );
    expect(parsed.duplicatesInInput).toHaveLength(1);
    expect(parsed.invalid).toHaveLength(2);
  });

  it('trích xuất arXiv ID và tạo tên tệp hiển thị an toàn kèm đúng đuôi', () => {
    expect(extractArxivId('https://arxiv.org/abs/2404.16130v1')).toBe('2404.16130v1');
    expect(extractArxivId('https://arxiv.org/pdf/1706.03762.pdf')).toBe('1706.03762');
    expect(extractDomainFromUrl('https://www.Nature.com/articles/1')).toBe('nature.com');
    expect(formatWebSourceFileName('Attention: All/You?Need*', 'arxiv.org', 'pdf')).toBe(
      'Attention All You Need.pdf',
    );
    expect(formatWebSourceFileName('Bài viết hay.html', 'viblo.asia', 'markdown')).toBe(
      'Bài viết hay.md',
    );
  });
});
