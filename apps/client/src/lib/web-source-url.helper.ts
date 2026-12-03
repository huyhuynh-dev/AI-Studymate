import type { DocumentItem } from "@/types/document";

export type DocumentTabFilterType = "all" | "pdf" | "image" | "web";

export interface DocumentFilterCounts {
  totalCount: number;
  pdfCount: number;
  imageCount: number;
  webCount: number;
}

const TRACKING_QUERY_PARAMS = new Set([
  "fbclid",
  "gclid",
  "dclid",
  "gbraid",
  "wbraid",
  "mc_cid",
  "mc_eid",
  "ref",
  "ref_src",
  "source",
  "igshid",
  "si",
  "spm",
  "yclid",
  "msclkid",
  "oly_anon_id",
  "oly_enc_id",
  "vero_conv",
  "vero_id",
  "__hssc",
  "__hstc",
  "__hsfp",
]);

export function canonicalizeWebUrl(rawUrl: string): string | null {
  if (typeof rawUrl !== "string") return null;
  const trimmed = rawUrl
    .trim()
    .replace(/^[<("'`]+|[>)"'`;]+$/g, "")
    .trim();
  if (!trimmed) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return null;
  }
  if (parsed.username || parsed.password) {
    return null;
  }

  const normalizedHost = parsed.hostname.toLowerCase().replace(/^www\./, "");
  if (!normalizedHost) return null;

  const normalizedPort =
    (parsed.protocol === "http:" && parsed.port === "80") ||
    (parsed.protocol === "https:" && parsed.port === "443")
      ? ""
      : parsed.port;

  let normalizedPath = parsed.pathname || "/";
  if (normalizedPath.length > 1) {
    normalizedPath = normalizedPath.replace(/\/+$/, "") || "/";
  }

  const entries: Array<[string, string]> = [];
  for (const [key, val] of parsed.searchParams.entries()) {
    const lower = key.toLowerCase();
    if (lower.startsWith("utm_") || TRACKING_QUERY_PARAMS.has(lower)) {
      continue;
    }
    entries.push([key, val]);
  }
  entries.sort(([aKey, aVal], [bKey, bVal]) =>
    aKey !== bKey ? aKey.localeCompare(bKey) : aVal.localeCompare(bVal),
  );

  const searchStr = new URLSearchParams(entries).toString();
  const portPart = normalizedPort ? `:${normalizedPort}` : "";
  const queryPart = searchStr ? `?${searchStr}` : "";

  return `${parsed.protocol}//${normalizedHost}${portPart}${normalizedPath}${queryPart}`;
}

export function extractWebDomain(rawUrl: string): string {
  try {
    return new URL(rawUrl.trim()).hostname.replace(/^www\./i, "").toLowerCase();
  } catch {
    return rawUrl.trim().toLowerCase();
  }
}

export interface ClientParsedUrlEntry {
  url: string;
  canonicalUrl: string;
  domain: string;
}

export interface ClientMultiUrlParseResult {
  valid: ClientParsedUrlEntry[];
  invalid: string[];
  duplicatesInInput: ClientParsedUrlEntry[];
}

export function parseMultiUrlInput(rawText: string): ClientMultiUrlParseResult {
  if (!rawText || !rawText.trim()) {
    return { valid: [], invalid: [], duplicatesInInput: [] };
  }

  const tokens = rawText
    .split(/[\r\n,\s]+/)
    .map((t) => t.trim().replace(/^[<("'`]+|[>)"'`;]+$/g, "").trim())
    .filter(Boolean);

  const valid: ClientParsedUrlEntry[] = [];
  const invalid: string[] = [];
  const duplicatesInInput: ClientParsedUrlEntry[] = [];
  const seen = new Set<string>();

  for (const token of tokens) {
    const canonicalUrl = canonicalizeWebUrl(token);
    if (!canonicalUrl) {
      invalid.push(token);
      continue;
    }
    const entry: ClientParsedUrlEntry = {
      url: token,
      canonicalUrl,
      domain: extractWebDomain(canonicalUrl),
    };
    if (seen.has(canonicalUrl)) {
      duplicatesInInput.push(entry);
      continue;
    }
    seen.add(canonicalUrl);
    valid.push(entry);
  }

  return { valid, invalid, duplicatesInInput };
}

export function isWebSourceDocument(
  doc: Pick<DocumentItem, "source_type" | "doc_metadata">,
): boolean {
  if (doc.source_type === "web_url") return true;
  const metaType =
    doc.doc_metadata && typeof doc.doc_metadata === "object"
      ? (doc.doc_metadata as { source_type?: unknown }).source_type
      : undefined;
  return metaType === "web_url";
}

export function getWebSourceUrl(
  doc: Pick<DocumentItem, "source_url" | "canonical_url" | "doc_metadata">,
): string | null {
  if (doc.source_url && typeof doc.source_url === "string") {
    return doc.source_url;
  }
  if (doc.canonical_url && typeof doc.canonical_url === "string") {
    return doc.canonical_url;
  }
  const metaUrl =
    doc.doc_metadata && typeof doc.doc_metadata === "object"
      ? (doc.doc_metadata as { source_url?: unknown }).source_url
      : undefined;
  return typeof metaUrl === "string" && metaUrl.trim() ? metaUrl : null;
}

export function getWebSourceDomain(
  doc: Pick<
    DocumentItem,
    "source_url" | "canonical_url" | "source_meta" | "doc_metadata"
  >,
): string | null {
  if (doc.source_meta?.domain) {
    return doc.source_meta.domain;
  }
  const url = getWebSourceUrl(doc);
  if (url) {
    return extractWebDomain(url);
  }
  return null;
}

/**
 * Đọc SSE lines (`data: {...}\n\n`) từ ReadableStream<Uint8Array> một cách an toàn qua ranh giới chunk.
 */
export async function consumeSseJsonStream<TEvent>(
  body: ReadableStream<Uint8Array>,
  onEvent: (event: TEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  try {
    while (true) {
      if (signal?.aborted) break;
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? "";

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line || line.startsWith(":")) continue;
        if (!line.startsWith("data:")) continue;
        const jsonPart = line.slice(5).trim();
        if (!jsonPart) continue;
        try {
          const parsed = JSON.parse(jsonPart) as TEvent;
          onEvent(parsed);
        } catch {
          // Bỏ qua chunk JSON lỗi định dạng lẻ
        }
      }
    }

    const leftover = buffer.trim();
    if (leftover.startsWith("data:")) {
      const jsonPart = leftover.slice(5).trim();
      if (jsonPart) {
        try {
          onEvent(JSON.parse(jsonPart) as TEvent);
        } catch {
          // ignore
        }
      }
    }
  } finally {
    reader.releaseLock();
  }
}

export function computeDocumentFilterCounts(
  documents: ReadonlyArray<Pick<DocumentItem, "mime_type" | "source_type" | "doc_metadata">>,
): DocumentFilterCounts {
  let pdfCount = 0;
  let imageCount = 0;
  let webCount = 0;

  for (const doc of documents) {
    if (isWebSourceDocument(doc)) {
      webCount += 1;
    } else if (doc.mime_type.startsWith("image/")) {
      imageCount += 1;
    } else {
      pdfCount += 1;
    }
  }

  return {
    totalCount: documents.length,
    pdfCount,
    imageCount,
    webCount,
  };
}

export function filterWorkspaceDocuments<
  TDoc extends Pick<
    DocumentItem,
    "file_name" | "mime_type" | "source_type" | "source_url" | "canonical_url" | "source_meta" | "doc_metadata"
  >,
>(
  documents: ReadonlyArray<TDoc>,
  filterType: DocumentTabFilterType,
  searchQuery: string,
): TDoc[] {
  let result: TDoc[] = [];

  if (filterType === "all") {
    result = [...documents];
  } else if (filterType === "web") {
    result = documents.filter((doc) => isWebSourceDocument(doc));
  } else if (filterType === "image") {
    result = documents.filter(
      (doc) => !isWebSourceDocument(doc) && doc.mime_type.startsWith("image/"),
    );
  } else {
    result = documents.filter(
      (doc) => !isWebSourceDocument(doc) && !doc.mime_type.startsWith("image/"),
    );
  }

  const trimmed = searchQuery.toLowerCase().trim();
  if (trimmed) {
    result = result.filter((doc) => {
      const domain = getWebSourceDomain(doc)?.toLowerCase() ?? "";
      return doc.file_name.toLowerCase().includes(trimmed) || domain.includes(trimmed);
    });
  }

  return result;
}

export function pruneSelectedIdsToSet(
  selectedIds: ReadonlySet<string>,
  allowedIds: ReadonlySet<string>,
): Set<string> {
  const next = new Set<string>();
  for (const id of selectedIds) {
    if (allowedIds.has(id)) {
      next.add(id);
    }
  }
  return next;
}
