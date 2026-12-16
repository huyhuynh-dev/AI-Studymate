import type { DocumentItem } from "@/types/document";

export interface ResolvedWebHtmlDocMeta {
  documentId: string;
  fileName: string;
  sourceUrl: string;
  sourceDomain: string;
  isWebHtml: true;
}

export interface CitationSourceMetaLike {
  documentId?: string;
  fileName?: string;
  isWebHtml?: boolean;
  sourceUrl?: string;
  sourceDomain?: string;
}

const DIRECT_FILE_PATH_REGEX = /\.(?:md|markdown|txt|pdf|docx?|pptx?|xlsx?)$/i;

function getSafeHttpWebUrl(
  doc?: Pick<DocumentItem, "canonical_url" | "source_url"> | null,
): string | null {
  const candidates = [doc?.canonical_url, doc?.source_url];
  for (const raw of candidates) {
    if (typeof raw !== "string" || !raw.trim()) continue;
    try {
      const parsed = new URL(raw.trim());
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        return parsed.toString();
      }
    } catch {
      // ignore invalid URL
    }
  }
  return null;
}

export function extractHostnameFromUrl(url?: string | null): string {
  if (!url) return "";
  try {
    return new URL(url).hostname.replace(/^www\./i, "");
  } catch {
    return "";
  }
}

function getUrlPathname(url: string): string {
  try {
    return new URL(url).pathname;
  } catch {
    return url.split(/[?#]/)[0] ?? "";
  }
}

export function isWebHtmlDocumentItem(
  doc?: Pick<
    DocumentItem,
    "source_type" | "mime_type" | "source_url" | "canonical_url" | "source_meta"
  > | null,
): boolean {
  if (!doc || doc.source_type !== "web_url") return false;
  const sourceUrl = getSafeHttpWebUrl(doc);
  if (!sourceUrl) return false;
  const mime = (doc.mime_type || "").split(";")[0].trim().toLowerCase();
  if (mime !== "text/markdown" && mime !== "text/html") return false;
  if (doc.source_meta?.extractorUsed === "direct_markdown") return false;
  const pathname = getUrlPathname(sourceUrl);
  return !DIRECT_FILE_PATH_REGEX.test(pathname);
}

export function resolveWebHtmlDocumentMeta(
  doc?: Pick<
    DocumentItem,
    | "id"
    | "file_name"
    | "source_type"
    | "mime_type"
    | "source_url"
    | "canonical_url"
    | "source_meta"
  > | null,
): ResolvedWebHtmlDocMeta | null {
  if (!doc || !isWebHtmlDocumentItem(doc)) return null;
  const sourceUrl = getSafeHttpWebUrl(doc);
  if (!sourceUrl) return null;
  const sourceDomain =
    doc.source_meta?.domain?.trim() || extractHostnameFromUrl(sourceUrl);
  return {
    documentId: doc.id,
    fileName: doc.file_name,
    sourceUrl,
    sourceDomain,
    isWebHtml: true,
  };
}

export function resolveCitationWebHtmlMeta(
  citation?: CitationSourceMetaLike | null,
  fallbackMap?: ReadonlyMap<string, ResolvedWebHtmlDocMeta>,
): { isWebHtml: boolean; sourceUrl?: string; sourceDomain?: string } {
  const mapped =
    citation?.documentId && fallbackMap
      ? fallbackMap.get(citation.documentId)
      : undefined;
  const sourceUrl = citation?.sourceUrl || mapped?.sourceUrl;
  const isWebHtml = Boolean(citation?.isWebHtml || mapped?.isWebHtml);
  const sourceDomain =
    citation?.sourceDomain ||
    mapped?.sourceDomain ||
    (sourceUrl ? extractHostnameFromUrl(sourceUrl) : undefined);

  return {
    isWebHtml,
    ...(sourceUrl ? { sourceUrl } : {}),
    ...(sourceDomain ? { sourceDomain } : {}),
  };
}

export function isMarkdownOrPlainTextFileName(fileName?: string | null): boolean {
  if (!fileName) return false;
  return /\.(?:md|markdown|txt)$/i.test(fileName.trim());
}
