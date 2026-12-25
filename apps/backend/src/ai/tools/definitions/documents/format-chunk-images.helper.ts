import type { RetrievedChunkAsset } from '../../../../documents/services/retrieval.service.js';
import type { DocumentImageAssetItem, ToolCallTracker } from '../../types.js';

export function allocateChunkImages(params: {
  assets: RetrievedChunkAsset[] | undefined;
  documentId: string;
  fileName: string;
  citationId: string;
  tracker?: ToolCallTracker;
}): DocumentImageAssetItem[] {
  const { assets, documentId, fileName, citationId, tracker } = params;
  if (!Array.isArray(assets) || assets.length === 0 || !tracker?.allocateImageAsset) {
    return [];
  }

  const allocated: DocumentImageAssetItem[] = [];
  for (const asset of assets) {
    if (!asset?.id) continue;
    const item = tracker.allocateImageAsset({
      assetId: asset.id,
      documentId,
      fileName,
      assetType: asset.assetType || 'image',
      pageNo: asset.pageNo ?? null,
      caption: asset.caption ?? null,
      hasVlmDescription: Boolean(asset.vlmDescription?.trim()),
      citationId,
    });
    allocated.push(item);
  }
  return allocated;
}

export function formatChunkImagesForModel(
  images?: Array<{
    imageRef: string;
    assetType: string;
    pageNo?: number | null;
    caption?: string | null;
    hasVlmDescription: boolean;
  }>,
): string {
  if (!Array.isArray(images) || images.length === 0) {
    return '';
  }

  const lines = images.map((img) => {
    const pageLabel =
      typeof img.pageNo === 'number' && Number.isFinite(img.pageNo)
        ? `Trang ${img.pageNo}`
        : 'Trang N/A';
    const captionLabel = img.caption?.trim()
      ? `"${img.caption.trim().slice(0, 120)}"`
      : 'không có chú thích';
    const descStatus = img.hasVlmDescription
      ? 'đã có mô tả văn bản'
      : 'chưa có mô tả văn bản';
    return `- [${img.imageRef}] (${img.assetType}, ${pageLabel}, ${captionLabel}, ${descStatus})`;
  });

  return `\n[Hình ảnh trong đoạn này — có thể chèn trực tiếp bằng ![Mô tả ngắn](studymate-asset:imgX) hoặc gọi inspectDocumentImage(imageRef="imgX", question="...") khi cần đọc chi tiết pixel:]\n${lines.join('\n')}`;
}
