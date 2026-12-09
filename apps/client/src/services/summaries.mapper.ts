import type {
  SummaryDocumentRef,
  SummaryItem,
  SummaryLength,
  SummaryMode,
  SummaryScope,
  SummarySource,
  SummarySourceMeta,
} from '../types/summary';

export interface RawSummaryDocumentResponse {
  id: string;
  file_name: string;
  mime_type: string;
}

export interface RawSummaryResponse {
  id: string;
  conversation_id: string;
  document_id?: string | null;
  source?: string | null;
  source_meta?: unknown;
  title?: string | null;
  content_json?: unknown;
  pdf_storage_key?: string | null;
  created_at?: string | Date;
  updated_at?: string | Date;
  document?: RawSummaryDocumentResponse | null;
}

function toIso(value: string | Date | undefined): string {
  if (!value) return new Date().toISOString();
  return typeof value === 'string' ? value : value.toISOString();
}

function mapSummaryDocument(
  raw: RawSummaryDocumentResponse | null | undefined,
): SummaryDocumentRef | null {
  if (!raw) return null;
  return {
    id: raw.id,
    fileName: raw.file_name,
    mimeType: raw.mime_type,
  };
}

export function mapSummarySource(
  rawSource: string | null | undefined,
): SummarySource {
  return rawSource === 'manual' ? 'manual' : 'ai';
}

export function mapSummarySourceMeta(rawMeta: unknown): SummarySourceMeta | null {
  if (!rawMeta || typeof rawMeta !== 'object') return null;
  const obj = rawMeta as Record<string, unknown>;
  const scope: SummaryScope | undefined =
    obj.scope === 'conversation' || obj.scope === 'document' || obj.scope === 'section'
      ? obj.scope
      : undefined;
  const mode: SummaryMode | undefined =
    obj.mode === 'key_takeaways' || obj.mode === 'study_guide' || obj.mode === 'qa_style'
      ? obj.mode
      : undefined;
  const length: SummaryLength | undefined =
    obj.length === 'short' || obj.length === 'standard' || obj.length === 'detailed'
      ? obj.length
      : undefined;
  const documentNames = Array.isArray(obj.documentNames)
    ? obj.documentNames.filter(
        (item): item is string => typeof item === 'string' && item.trim().length > 0,
      )
    : undefined;

  if (!scope && !mode && !length && (!documentNames || documentNames.length === 0)) {
    return null;
  }

  return {
    ...(scope ? { scope } : {}),
    ...(mode ? { mode } : {}),
    ...(length ? { length } : {}),
    ...(documentNames && documentNames.length > 0 ? { documentNames } : {}),
  };
}

/**
 * Chuyển đổi bản ghi Summary/Note từ snake_case của Backend sang camelCase cho UI Client.
 */
export function mapSummary(raw: RawSummaryResponse): SummaryItem {
  return {
    id: raw.id,
    conversationId: raw.conversation_id,
    documentId: raw.document_id ?? null,
    source: mapSummarySource(raw.source),
    sourceMeta: mapSummarySourceMeta(raw.source_meta),
    title: typeof raw.title === 'string' ? raw.title : '',
    contentJson: Array.isArray(raw.content_json) ? raw.content_json : [],
    pdfStorageKey: raw.pdf_storage_key ?? null,
    createdAt: toIso(raw.created_at),
    updatedAt: toIso(raw.updated_at),
    document: raw.document !== undefined ? mapSummaryDocument(raw.document) : undefined,
  };
}
