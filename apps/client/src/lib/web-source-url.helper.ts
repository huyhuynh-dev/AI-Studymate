import type { DocumentItem } from "@/types/document";

export type DocumentTabFilterType = "all" | "pdf" | "image" | "web";

export type KnowledgeSourceFilter = "all" | "documents" | "web";
export type DocumentFormatFilter = "all" | "pdf" | "word" | "text" | "image";
export type DocumentSortOption = "newest" | "oldest" | "name_asc" | "name_desc";

export interface DocumentFilterCounts {
  totalCount: number;
  pdfCount: number;
  imageCount: number;
  webCount: number;
}

export interface KnowledgeSourceCounts {
  totalCount: number;
  documentsCount: number;
  webLinksCount: number;
}

export interface WorkspaceDocumentFilterOptions {
  sourceFilter?: KnowledgeSourceFilter;
  formatFilter?: DocumentFormatFilter;
  searchQuery?: string;
  sortBy?: DocumentSortOption;
}

export interface GroupedKnowledgeDocuments<TDoc> {
  documents: TDoc[];
  webLinks: TDoc[];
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

/**
 * Loại bỏ ký tự bọc ngoài token/URL (dấu nháy, `< >`, `;`, dấu mở ngoặc đầu)
 * nhưng giữ nguyên dấu `)` ở cuối khi ngoặc đơn cân bằng (ví dụ URL Wikipedia `..._(deep_learning)`).
 */
function stripOuterWrapperPunctuation(rawValue: string): string {
  let result = rawValue.trim().replace(/^[<("'`]+/, "").trim();
  if (!result) return "";

  let prev = "";
  while (result !== prev) {
    prev = result;
    result = result.replace(/[>"'`;]+$/, "").trim();
    while (result.endsWith(")")) {
      const openCount = (result.match(/\(/g) ?? []).length;
      const closeCount = (result.match(/\)/g) ?? []).length;
      if (closeCount <= openCount) break;
      result = result.slice(0, -1).trim();
    }
  }

  return result;
}

export function canonicalizeWebUrl(rawUrl: string): string | null {
  if (typeof rawUrl !== "string") return null;
  const trimmed = stripOuterWrapperPunctuation(rawUrl);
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
    .map((t) => stripOuterWrapperPunctuation(t))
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

const REAL_WEB_FILE_EXTENSIONS = new Set([
  "pdf",
  "doc",
  "docx",
  "odt",
  "xls",
  "xlsx",
  "ppt",
  "pptx",
  "png",
  "jpg",
  "jpeg",
  "webp",
  "gif",
  "svg",
]);

function getNormalizedFileExt(fileName?: string | null): string {
  if (!fileName) return "";
  const trimmed = fileName.trim();
  const dotIdx = trimmed.lastIndexOf(".");
  if (dotIdx <= 0 || dotIdx === trimmed.length - 1) return "";
  return trimmed.slice(dotIdx + 1).toLowerCase();
}

function getWebExtractorUsed(
  doc: Pick<DocumentItem, "source_meta" | "doc_metadata">,
): string | null {
  if (doc.source_meta?.extractorUsed) {
    return doc.source_meta.extractorUsed;
  }
  const nested =
    doc.doc_metadata && typeof doc.doc_metadata === "object"
      ? (doc.doc_metadata as { web_source_meta?: { extractorUsed?: unknown } })
          .web_source_meta?.extractorUsed
      : undefined;
  return typeof nested === "string" ? nested : null;
}

/**
 * Xác định nguồn Web là trang web HTML đã convert nội bộ (không phải tệp gốc PDF/DOCX/Ảnh/MD tải thẳng).
 */
export function isWebHtmlPageDocument(
  doc: Pick<
    DocumentItem,
    "file_name" | "mime_type" | "source_type" | "source_meta" | "doc_metadata"
  >,
): boolean {
  if (!isWebSourceDocument(doc)) return false;

  const mime = (doc.mime_type || "").split(";")[0]?.trim().toLowerCase() ?? "";
  const ext = getNormalizedFileExt(doc.file_name);
  if (
    mime === "application/pdf" ||
    mime.startsWith("image/") ||
    mime.includes("word") ||
    mime.includes("officedocument") ||
    mime.includes("opendocument") ||
    mime.includes("spreadsheet") ||
    mime.includes("excel") ||
    mime.includes("presentation") ||
    mime.includes("powerpoint") ||
    REAL_WEB_FILE_EXTENSIONS.has(ext)
  ) {
    return false;
  }

  const extractorUsed = getWebExtractorUsed(doc);
  if (extractorUsed === "direct_binary" || extractorUsed === "direct_markdown") {
    return false;
  }

  return true;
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

function isHttpUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  return trimmed.startsWith("https://") || trimmed.startsWith("http://");
}

/**
 * Trả về danh sách URL favicon theo thứ tự ưu tiên:
 * 1. Favicon lưu trong metadata từ backend (nếu hợp lệ)
 * 2. Google S2 Favicons (64px) theo domain
 * 3. DuckDuckGo Icons theo domain
 */
export function getWebSourceFaviconCandidates(
  doc: Pick<
    DocumentItem,
    "source_url" | "canonical_url" | "source_meta" | "doc_metadata"
  >,
): string[] {
  const candidates: string[] = [];
  const seen = new Set<string>();

  const pushUnique = (url: string | null | undefined) => {
    if (!url || seen.has(url)) return;
    seen.add(url);
    candidates.push(url);
  };

  if (isHttpUrl(doc.source_meta?.favicon)) {
    pushUnique(doc.source_meta.favicon.trim());
  }

  const nestedFavicon =
    doc.doc_metadata && typeof doc.doc_metadata === "object"
      ? (doc.doc_metadata as { web_source_meta?: { favicon?: unknown } })
          .web_source_meta?.favicon
      : undefined;
  if (isHttpUrl(nestedFavicon)) {
    pushUnique(nestedFavicon.trim());
  }

  const domain = getWebSourceDomain(doc);
  if (domain && domain.includes(".")) {
    const encoded = encodeURIComponent(domain);
    pushUnique(`https://www.google.com/s2/favicons?domain=${encoded}&sz=64`);
    pushUnique(`https://icons.duckduckgo.com/ip3/${encoded}.ico`);
  }

  return candidates;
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

export function computeKnowledgeSourceCounts(
  documents: ReadonlyArray<
    Pick<
      DocumentItem,
      "file_name" | "mime_type" | "source_type" | "source_meta" | "doc_metadata"
    >
  >,
): KnowledgeSourceCounts {
  let webLinksCount = 0;
  let documentsCount = 0;

  for (const doc of documents) {
    if (isWebHtmlPageDocument(doc)) {
      webLinksCount += 1;
    } else {
      documentsCount += 1;
    }
  }

  return {
    totalCount: documents.length,
    documentsCount,
    webLinksCount,
  };
}

export function matchesDocumentFormatFilter(
  doc: Pick<
    DocumentItem,
    "file_name" | "mime_type" | "source_type" | "source_meta" | "doc_metadata"
  >,
  formatFilter: DocumentFormatFilter,
): boolean {
  if (formatFilter === "all") return true;
  if (isWebHtmlPageDocument(doc)) return false;

  const mime = (doc.mime_type || "").split(";")[0]?.trim().toLowerCase() ?? "";
  const ext = getNormalizedFileExt(doc.file_name);

  if (formatFilter === "pdf") {
    return mime === "application/pdf" || ext === "pdf";
  }

  if (formatFilter === "image") {
    return (
      mime.startsWith("image/") ||
      ext === "png" ||
      ext === "jpg" ||
      ext === "jpeg" ||
      ext === "webp" ||
      ext === "gif" ||
      ext === "svg"
    );
  }

  if (formatFilter === "word") {
    const isGoogleDoc =
      doc.doc_metadata && typeof doc.doc_metadata === "object"
        ? (doc.doc_metadata as { source_type?: unknown }).source_type === "google_docs"
        : false;
    return (
      isGoogleDoc ||
      mime === "application/msword" ||
      mime === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
      mime === "application/vnd.oasis.opendocument.text" ||
      ext === "doc" ||
      ext === "docx" ||
      ext === "odt"
    );
  }

  // formatFilter === "text" (Markdown, TXT, HTML tải lên, JSON/YAML/CSV/XML/TOML, Excel/PPT)
  return (
    mime !== "application/pdf" &&
    !mime.startsWith("image/") &&
    mime !== "application/msword" &&
    mime !== "application/vnd.openxmlformats-officedocument.wordprocessingml.document" &&
    mime !== "application/vnd.oasis.opendocument.text" &&
    ext !== "pdf" &&
    ext !== "doc" &&
    ext !== "docx" &&
    ext !== "odt"
  );
}

function getComparableDocumentTitle(fileName: string): string {
  const trimmed = fileName.trim();
  const lastDot = trimmed.lastIndexOf(".");
  if (lastDot <= 0 || lastDot === trimmed.length - 1) return trimmed;
  return trimmed.slice(0, lastDot);
}

function getDocumentTimestampMs(
  doc: Pick<DocumentItem, "uploaded_at" | "created_at">,
): number {
  const raw = doc.uploaded_at || doc.created_at;
  if (!raw) return 0;
  const parsed = Date.parse(raw);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function filterAndSortWorkspaceDocuments<
  TDoc extends Pick<
    DocumentItem,
    | "file_name"
    | "mime_type"
    | "source_type"
    | "source_url"
    | "canonical_url"
    | "source_meta"
    | "doc_metadata"
    | "uploaded_at"
    | "created_at"
  >,
>(
  documents: ReadonlyArray<TDoc>,
  options: WorkspaceDocumentFilterOptions = {},
): TDoc[] {
  const {
    sourceFilter = "all",
    formatFilter = "all",
    searchQuery = "",
    sortBy = "newest",
  } = options;

  const trimmed = searchQuery.toLowerCase().trim();

  const filtered = documents.filter((doc) => {
    const isWebLink = isWebHtmlPageDocument(doc);
    if (sourceFilter === "web" && !isWebLink) return false;
    if (sourceFilter === "documents" && isWebLink) return false;

    if (!matchesDocumentFormatFilter(doc, formatFilter)) return false;

    if (trimmed) {
      const domain = getWebSourceDomain(doc)?.toLowerCase() ?? "";
      const titleMatch = doc.file_name.toLowerCase().includes(trimmed);
      const domainMatch = domain.includes(trimmed);
      if (!titleMatch && !domainMatch) return false;
    }

    return true;
  });

  const sorted = [...filtered];
  sorted.sort((a, b) => {
    if (sortBy === "name_asc") {
      return getComparableDocumentTitle(a.file_name).localeCompare(
        getComparableDocumentTitle(b.file_name),
        "vi",
        { sensitivity: "base" },
      );
    }
    if (sortBy === "name_desc") {
      return getComparableDocumentTitle(b.file_name).localeCompare(
        getComparableDocumentTitle(a.file_name),
        "vi",
        { sensitivity: "base" },
      );
    }
    const diff = getDocumentTimestampMs(a) - getDocumentTimestampMs(b);
    return sortBy === "oldest" ? diff : -diff;
  });

  return sorted;
}

export function groupKnowledgeDocuments<
  TDoc extends Pick<
    DocumentItem,
    "file_name" | "mime_type" | "source_type" | "source_meta" | "doc_metadata"
  >,
>(documents: ReadonlyArray<TDoc>): GroupedKnowledgeDocuments<TDoc> {
  const grouped: GroupedKnowledgeDocuments<TDoc> = {
    documents: [],
    webLinks: [],
  };

  for (const doc of documents) {
    if (isWebHtmlPageDocument(doc)) {
      grouped.webLinks.push(doc);
    } else {
      grouped.documents.push(doc);
    }
  }

  return grouped;
}
