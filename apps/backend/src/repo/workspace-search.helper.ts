const DEFAULT_MAX_SEARCH_TOKENS = 5;

/**
 * Tách chuỗi tìm kiếm thành danh sách các token duy nhất (không phân biệt hoa/thường),
 * giới hạn tối đa để tránh phình truy vấn Prisma OR/AND.
 */
export function tokenizeSearchKeywords(
  query?: string,
  maxTokens = DEFAULT_MAX_SEARCH_TOKENS,
): string[] {
  const normalized = query?.trim();
  if (!normalized) return [];

  const seen = new Set<string>();
  const tokens: string[] = [];
  for (const raw of normalized.split(/\s+/)) {
    const token = raw.trim();
    if (!token) continue;
    const lowered = token.toLowerCase();
    if (seen.has(lowered)) continue;
    seen.add(lowered);
    tokens.push(token);
    if (tokens.length >= maxTokens) break;
  }
  return tokens;
}

/**
 * Tạo điều kiện Prisma `AND` sao cho mọi token trong `query` đều xuất hiện
 * ở ít nhất một trường được `buildTokenCondition` định nghĩa.
 */
export function buildMultiTokenWhere<TWhere extends Record<string, unknown>>(
  query: string | undefined,
  buildTokenCondition: (token: string) => TWhere,
): { AND: TWhere[] } | undefined {
  const tokens = tokenizeSearchKeywords(query);
  if (tokens.length === 0) return undefined;
  return {
    AND: tokens.map((token) => buildTokenCondition(token)),
  };
}

/**
 * Trích xuất toàn bộ plain text từ BlockNote `content_json` để tìm kiếm an toàn.
 */
export function extractSummarySearchText(contentJson: unknown): string {
  if (!contentJson) return '';
  if (typeof contentJson === 'string') return contentJson;

  const chunks: string[] = [];
  const visit = (node: unknown, depth = 0): void => {
    if (!node || depth > 25) return;
    if (typeof node === 'string') {
      if (node.trim()) chunks.push(node.trim());
      return;
    }
    if (Array.isArray(node)) {
      for (const item of node) {
        visit(item, depth + 1);
      }
      return;
    }
    if (typeof node === 'object') {
      const record = node as Record<string, unknown>;
      if (typeof record.text === 'string' && record.text.trim()) {
        chunks.push(record.text.trim());
      }
      if (record.content !== undefined) {
        visit(record.content, depth + 1);
      }
      if (record.children !== undefined) {
        visit(record.children, depth + 1);
      }
    }
  };

  visit(contentJson);
  return chunks.join(' ');
}

export function matchesAllTokens(
  haystack: string,
  tokens: string[],
): boolean {
  if (tokens.length === 0) return true;
  const lowered = haystack.toLowerCase();
  return tokens.every((token) => lowered.includes(token.toLowerCase()));
}
