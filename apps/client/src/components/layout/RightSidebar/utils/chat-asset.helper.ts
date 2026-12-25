export interface DocumentImageAssetMeta {
  imageRef: string;
  assetId: string;
  documentId: string;
  fileName: string;
  assetType: string;
  pageNo?: number | null;
  caption?: string | null;
  hasVlmDescription?: boolean;
  citationId?: string;
  previewUrl: string;
}

interface MessageLike {
  metadata?: Record<string, unknown>;
  parts?: Array<Record<string, unknown>>;
}

const ASSET_PROTOCOL_PREFIX = "studymate-asset:";
const PARTIAL_ASSET_IMAGE_REGEX =
  /!\[[^\]]*\]\(\s*studymate-a(?:s(?:s(?:e(?:t(?::[^\s)]*)?)?)?)?)?$/i;
const COMPLETE_ASSET_IMAGE_REGEX =
  /!\[([^\]]*)\]\(\s*studymate-asset:([a-zA-Z0-9_-]+)\s*\)/gi;

function isValidAssetMeta(raw: unknown): raw is DocumentImageAssetMeta {
  if (!raw || typeof raw !== "object") return false;
  const item = raw as Record<string, unknown>;
  return (
    typeof item.imageRef === "string" &&
    item.imageRef.trim().length > 0 &&
    typeof item.assetId === "string" &&
    item.assetId.trim().length > 0
  );
}

export function buildDocumentAssetProxyUrl(assetId: string): string {
  return `/api/proxy/documents/assets/${encodeURIComponent(assetId.trim())}`;
}

function normalizeAssetMeta(raw: DocumentImageAssetMeta): DocumentImageAssetMeta {
  const assetId = raw.assetId.trim();
  const safePreviewUrl =
    typeof raw.previewUrl === "string" &&
    raw.previewUrl.startsWith("/api/proxy/documents/assets/")
      ? raw.previewUrl
      : buildDocumentAssetProxyUrl(assetId);

  return {
    ...raw,
    imageRef: raw.imageRef.trim(),
    assetId,
    documentId: typeof raw.documentId === "string" ? raw.documentId : "",
    fileName: typeof raw.fileName === "string" ? raw.fileName : "Tài liệu",
    assetType: typeof raw.assetType === "string" ? raw.assetType : "image",
    pageNo: typeof raw.pageNo === "number" && Number.isFinite(raw.pageNo) ? raw.pageNo : null,
    caption: typeof raw.caption === "string" ? raw.caption : null,
    previewUrl: safePreviewUrl,
  };
}

/**
 * Trích xuất bản đồ imageRef -> DocumentImageAssetMeta từ ChatMessage
 * (ưu tiên message.metadata.assets lưu bền vững trong DB, bổ trợ từ tool parts khi đang streaming).
 */
export function extractAssetsMap(
  message: MessageLike | null | undefined,
): Map<string, DocumentImageAssetMeta> {
  const map = new Map<string, DocumentImageAssetMeta>();
  if (!message) return map;

  const metaAssets = message.metadata?.assets;
  if (Array.isArray(metaAssets)) {
    for (const raw of metaAssets) {
      if (!isValidAssetMeta(raw)) continue;
      const normalized = normalizeAssetMeta(raw);
      map.set(normalized.imageRef.toLowerCase(), normalized);
    }
  }

  if (Array.isArray(message.parts)) {
    for (const part of message.parts) {
      const output = part?.output;
      if (!output || typeof output !== "object") continue;
      const out = output as Record<string, unknown>;

      if (Array.isArray(out.chunks)) {
        for (const chunk of out.chunks) {
          if (!chunk || typeof chunk !== "object") continue;
          const imageAssets = (chunk as Record<string, unknown>).imageAssets;
          if (!Array.isArray(imageAssets)) continue;
          for (const raw of imageAssets) {
            if (!isValidAssetMeta(raw)) continue;
            const normalized = normalizeAssetMeta(raw);
            const key = normalized.imageRef.toLowerCase();
            if (!map.has(key)) {
              map.set(key, normalized);
            }
          }
        }
      }

      if (
        typeof out.imageRef === "string" &&
        typeof out.assetId === "string" &&
        out.imageRef.trim() &&
        out.assetId.trim()
      ) {
        const normalized = normalizeAssetMeta({
          imageRef: out.imageRef,
          assetId: out.assetId,
          documentId: typeof out.documentId === "string" ? out.documentId : "",
          fileName: typeof out.fileName === "string" ? out.fileName : "Tài liệu",
          assetType: typeof out.assetType === "string" ? out.assetType : "image",
          pageNo: typeof out.pageNo === "number" ? out.pageNo : null,
          caption: typeof out.caption === "string" ? out.caption : null,
          previewUrl:
            typeof out.previewUrl === "string"
              ? out.previewUrl
              : buildDocumentAssetProxyUrl(out.assetId),
        });
        const key = normalized.imageRef.toLowerCase();
        if (!map.has(key)) {
          map.set(key, normalized);
        }
      }
    }
  }

  return map;
}

export function buildAssetsByProxyUrlMap(
  assetsMap: Map<string, DocumentImageAssetMeta>,
): Map<string, DocumentImageAssetMeta> {
  const byUrl = new Map<string, DocumentImageAssetMeta>();
  for (const asset of assetsMap.values()) {
    byUrl.set(asset.previewUrl, asset);
  }
  return byUrl;
}

/**
 * Thay thế cú pháp `![alt](studymate-asset:imgX)` sang URL proxy xác thực
 * nếu `imgX` nằm trong danh sách assets đã xác thực của lượt trả lời.
 * Chặn mã ảnh bịa đặt và cắt gọn cú pháp đang gõ dở cuối stream.
 */
export function rewriteInlineAssetMarkdown(
  rawText: string,
  assetsMap: Map<string, DocumentImageAssetMeta>,
  isStreaming = false,
): string {
  if (!rawText) return "";

  let processed = rawText;
  if (isStreaming) {
    processed = processed.replace(PARTIAL_ASSET_IMAGE_REGEX, "");
  }

  if (!processed.toLowerCase().includes(ASSET_PROTOCOL_PREFIX)) {
    return processed;
  }

  return processed.replace(
    COMPLETE_ASSET_IMAGE_REGEX,
    (_fullMatch, rawAlt: string, refId: string) => {
      const asset = assetsMap.get(refId.trim().toLowerCase());
      if (!asset) {
        return "";
      }
      const safeAlt = (rawAlt || asset.caption || `Hình minh họa ${asset.imageRef}`)
        .replace(/[\[\]]/g, "")
        .trim();
      return `![${safeAlt}](${asset.previewUrl})`;
    },
  );
}

export function formatAssetCaptionWithPage(
  baseCaption: string | undefined,
  asset?: DocumentImageAssetMeta,
): string {
  const primary = (baseCaption || asset?.caption || "").trim();
  if (!asset) return primary;

  const metaParts: string[] = [];
  if (typeof asset.pageNo === "number" && Number.isFinite(asset.pageNo)) {
    metaParts.push(`Trang ${asset.pageNo}`);
  }
  if (asset.fileName && asset.fileName.trim()) {
    metaParts.push(asset.fileName.trim());
  }

  const metaText = metaParts.join(" · ");
  if (primary && metaText) return `${primary} (${metaText})`;
  return primary || metaText;
}
