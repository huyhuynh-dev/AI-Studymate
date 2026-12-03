import type { DocumentItem } from "../../../types/document";
import type { SummaryItem, SummaryMode } from "../../../types/summary";

export const UNTITLED_NOTE_LABEL = "Ghi chú không có tiêu đề";
export const EMPTY_NOTE_PREVIEW = "Trang ghi chú trống — nhấn để bắt đầu viết…";

export type SummarySourceFilter = "all" | "manual" | "ai";
export type SummaryModeFilter = "all" | SummaryMode;
export type SummarySortOption = "newest" | "oldest" | "name_asc" | "name_desc";

export interface SummaryResolvedSource {
  key: string;
  fileName: string;
  document: DocumentItem | null;
}

export function getNoteDisplayTitle(title: string | null | undefined): string {
  const trimmed = typeof title === "string" ? title.trim() : "";
  return trimmed || UNTITLED_NOTE_LABEL;
}

export function isAiSummaryItem(
  item: Partial<Pick<SummaryItem, "source" | "documentId" | "sourceMeta">>,
): boolean {
  if (item.source === "manual") return false;
  if (item.source === "ai") return true;
  return Boolean(item.documentId || item.sourceMeta);
}

const NON_TEXT_MEANINGFUL_BLOCK_TYPES = new Set([
  "image",
  "video",
  "audio",
  "file",
  "diagram",
  "mathBlock",
  "divider",
]);

function collectBlockInlineText(content: unknown, parts: string[]): void {
  if (typeof content === "string") {
    if (content.trim()) parts.push(content.trim());
    return;
  }

  if (!Array.isArray(content)) return;

  for (const item of content) {
    if (typeof item === "string") {
      if (item.trim()) parts.push(item.trim());
    } else if (item && typeof item === "object") {
      const record = item as Record<string, unknown>;
      if (typeof record.text === "string" && record.text.trim()) {
        parts.push(record.text.trim());
      } else if (typeof record.content === "string" && record.content.trim()) {
        parts.push(record.content.trim());
      }
    }
  }
}

function blockHasMeaningfulContent(block: unknown): boolean {
  if (!block || typeof block !== "object") return false;
  const record = block as Record<string, unknown>;
  const type = typeof record.type === "string" ? record.type : "";

  if (NON_TEXT_MEANINGFUL_BLOCK_TYPES.has(type)) {
    return true;
  }

  const inlineParts: string[] = [];
  collectBlockInlineText(record.content, inlineParts);
  if (inlineParts.length > 0) return true;

  if (type === "table" && record.content && typeof record.content === "object") {
    const tableContent = record.content as { rows?: unknown[] };
    if (Array.isArray(tableContent.rows)) {
      for (const row of tableContent.rows) {
        if (!row || typeof row !== "object") continue;
        const cells = (row as { cells?: unknown[] }).cells;
        if (!Array.isArray(cells)) continue;
        for (const cell of cells) {
          const cellParts: string[] = [];
          collectBlockInlineText(cell, cellParts);
          if (cellParts.length > 0) return true;
          if (cell && typeof cell === "object" && "content" in cell) {
            collectBlockInlineText((cell as { content?: unknown }).content, cellParts);
            if (cellParts.length > 0) return true;
          }
        }
      }
    }
  }

  if (Array.isArray(record.children)) {
    return record.children.some(blockHasMeaningfulContent);
  }

  return false;
}

/**
 * Kiểm tra ghi chú đã có ít nhất 1 ký tự ở tiêu đề hoặc có nội dung thực tế trong BlockNote chưa.
 */
export function hasMeaningfulNoteContent(
  title: string | null | undefined,
  contentJson: unknown[] | null | undefined,
): boolean {
  if (typeof title === "string" && title.trim().length > 0) {
    return true;
  }
  if (!Array.isArray(contentJson) || contentJson.length === 0) {
    return false;
  }
  return contentJson.some(blockHasMeaningfulContent);
}

/**
 * Trích xuất đoạn text ngắn từ BlockNote JSON để làm preview cho thẻ ghi chú.
 */
export function extractNotePreviewText(contentJson: unknown[]): string {
  if (!Array.isArray(contentJson) || contentJson.length === 0) {
    return EMPTY_NOTE_PREVIEW;
  }

  const parts: string[] = [];

  for (const block of contentJson) {
    if (!block || typeof block !== "object") continue;
    const record = block as Record<string, unknown>;

    collectBlockInlineText(record.content, parts);

    if (parts.join(" ").length >= 160) {
      break;
    }
  }

  const fullText = parts.join(" ").trim();
  if (!fullText) return EMPTY_NOTE_PREVIEW;
  return fullText.length > 160 ? `${fullText.slice(0, 157)}…` : fullText;
}

/**
 * Ánh xạ danh sách tài liệu nguồn gắn với một bản tóm tắt / ghi chú (hỗ trợ cả 1 nguồn lẫn nhiều nguồn).
 */
export function resolveSummarySourceDocuments(
  summary:
    | Partial<Pick<SummaryItem, "documentId" | "document" | "sourceMeta">>
    | null
    | undefined,
  documents: ReadonlyArray<DocumentItem>,
): SummaryResolvedSource[] {
  if (!summary) return [];

  const resolved: SummaryResolvedSource[] = [];
  const seenDocIds = new Set<string>();
  const seenNames = new Set<string>();

  const docById = new Map<string, DocumentItem>();
  const docByLowerName = new Map<string, DocumentItem>();
  for (const doc of documents) {
    docById.set(doc.id, doc);
    docByLowerName.set(doc.file_name.trim().toLowerCase(), doc);
  }

  if (summary.documentId) {
    const matched = docById.get(summary.documentId) ?? null;
    const fileName = summary.document?.fileName || matched?.file_name || "";
    if (fileName) {
      seenDocIds.add(summary.documentId);
      seenNames.add(fileName.trim().toLowerCase());
      resolved.push({
        key: `doc-${summary.documentId}`,
        fileName,
        document: matched,
      });
    }
  } else if (summary.document?.id && summary.document.fileName) {
    const matched = docById.get(summary.document.id) ?? null;
    seenDocIds.add(summary.document.id);
    seenNames.add(summary.document.fileName.trim().toLowerCase());
    resolved.push({
      key: `doc-${summary.document.id}`,
      fileName: summary.document.fileName,
      document: matched,
    });
  }

  const metaNames = summary.sourceMeta?.documentNames ?? [];
  for (const rawName of metaNames) {
    const trimmed = rawName.trim();
    if (!trimmed) continue;
    const lower = trimmed.toLowerCase();
    if (seenNames.has(lower)) continue;

    const matched = docByLowerName.get(lower) ?? null;
    if (matched && seenDocIds.has(matched.id)) continue;

    seenNames.add(lower);
    if (matched) seenDocIds.add(matched.id);

    resolved.push({
      key: matched ? `doc-${matched.id}` : `name-${lower}`,
      fileName: matched?.file_name || trimmed,
      document: matched,
    });
  }

  return resolved;
}

export interface FilterAndSortSummariesOptions {
  sourceFilter?: SummarySourceFilter;
  modeFilter?: SummaryModeFilter;
  searchQuery?: string;
  sortBy?: SummarySortOption;
  documentNameById?: ReadonlyMap<string, string>;
}

function getSummaryTimestampMs(value: string | undefined): number {
  if (!value) return 0;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function filterAndSortSummaries(
  summaries: ReadonlyArray<SummaryItem>,
  options: FilterAndSortSummariesOptions = {},
): SummaryItem[] {
  const {
    sourceFilter = "all",
    modeFilter = "all",
    searchQuery = "",
    sortBy = "newest",
    documentNameById,
  } = options;

  const query = searchQuery.toLowerCase().trim();

  const filtered = summaries.filter((item) => {
    const itemIsAi = isAiSummaryItem(item);
    if (sourceFilter === "manual" && itemIsAi) return false;
    if (sourceFilter === "ai" && !itemIsAi) return false;

    if (modeFilter !== "all") {
      if (!itemIsAi || item.sourceMeta?.mode !== modeFilter) {
        return false;
      }
    }

    if (!query) return true;

    const displayTitle = getNoteDisplayTitle(item.title).toLowerCase();
    const previewText = extractNotePreviewText(item.contentJson).toLowerCase();
    const docName = (
      item.document?.fileName ||
      (item.documentId ? documentNameById?.get(item.documentId) : "") ||
      item.sourceMeta?.documentNames?.join(" ") ||
      ""
    ).toLowerCase();

    return (
      displayTitle.includes(query) ||
      previewText.includes(query) ||
      docName.includes(query)
    );
  });

  const sorted = [...filtered];
  sorted.sort((a, b) => {
    if (sortBy === "name_asc") {
      return getNoteDisplayTitle(a.title).localeCompare(
        getNoteDisplayTitle(b.title),
        "vi",
        { sensitivity: "base" },
      );
    }
    if (sortBy === "name_desc") {
      return getNoteDisplayTitle(b.title).localeCompare(
        getNoteDisplayTitle(a.title),
        "vi",
        { sensitivity: "base" },
      );
    }
    const diff =
      getSummaryTimestampMs(a.updatedAt) - getSummaryTimestampMs(b.updatedAt);
    return sortBy === "oldest" ? diff : -diff;
  });

  return sorted;
}
