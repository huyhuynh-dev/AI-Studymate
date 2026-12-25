import { axiosClient } from "@/lib/axios.client";
import type {
  CanvasArtifactDetail,
  CanvasArtifactKind,
  CanvasArtifactSummary,
  CanvasAuthorType,
  CanvasVersionDetail,
  CanvasVersionSummary,
  CreateCanvasArtifactDto,
  SaveCanvasToSummaryResult,
  SaveCanvasVersionDto,
  UpdateCanvasArtifactDto,
} from "@/types/canvas";

interface RawCanvasVersionSummary {
  id: string;
  version_number: number;
  author_type: string;
  change_summary?: string | null;
  created_at: string | Date;
}

interface RawCanvasVersionDetail extends RawCanvasVersionSummary {
  artifact_id: string;
  content_markdown?: string | null;
  content_json?: unknown[] | null;
}

interface RawCanvasArtifactSummary {
  id: string;
  conversation_id: string;
  chat_session_id?: string | null;
  source_message_id?: string | null;
  title: string;
  kind: string;
  language?: string | null;
  current_version_number: number;
  linked_summary_id?: string | null;
  created_at: string | Date;
  updated_at: string | Date;
}

interface RawCanvasArtifactDetail extends RawCanvasArtifactSummary {
  versions?: RawCanvasVersionSummary[];
  active_version?: RawCanvasVersionDetail | null;
}

function normalizeIsoDate(value: string | Date): string {
  return typeof value === "string" ? value : new Date(value).toISOString();
}

function normalizeKind(raw: string): CanvasArtifactKind {
  if (
    raw === "document" ||
    raw === "code" ||
    raw === "html" ||
    raw === "svg" ||
    raw === "mermaid"
  ) {
    return raw;
  }
  return "document";
}

function normalizeAuthor(raw: string): CanvasAuthorType {
  return raw === "ai" ? "ai" : "user";
}

function mapVersionSummary(raw: RawCanvasVersionSummary): CanvasVersionSummary {
  return {
    id: raw.id,
    versionNumber: Number(raw.version_number ?? 1),
    authorType: normalizeAuthor(raw.author_type),
    changeSummary: raw.change_summary ?? null,
    createdAt: normalizeIsoDate(raw.created_at),
  };
}

function mapVersionDetail(raw: RawCanvasVersionDetail): CanvasVersionDetail {
  return {
    ...mapVersionSummary(raw),
    artifactId: raw.artifact_id,
    contentMarkdown: raw.content_markdown ?? null,
    contentJson: Array.isArray(raw.content_json) ? raw.content_json : null,
  };
}

function mapArtifactSummary(raw: RawCanvasArtifactSummary): CanvasArtifactSummary {
  return {
    id: raw.id,
    conversationId: raw.conversation_id,
    chatSessionId: raw.chat_session_id ?? null,
    sourceMessageId: raw.source_message_id ?? null,
    title: raw.title || "Canvas chưa đặt tên",
    kind: normalizeKind(raw.kind),
    language: raw.language ?? null,
    currentVersionNumber: Number(raw.current_version_number ?? 1),
    linkedSummaryId: raw.linked_summary_id ?? null,
    createdAt: normalizeIsoDate(raw.created_at),
    updatedAt: normalizeIsoDate(raw.updated_at),
  };
}

function mapArtifactDetail(raw: RawCanvasArtifactDetail): CanvasArtifactDetail {
  return {
    ...mapArtifactSummary(raw),
    versions: Array.isArray(raw.versions)
      ? raw.versions.map(mapVersionSummary)
      : [],
    activeVersion: raw.active_version ? mapVersionDetail(raw.active_version) : null,
  };
}

export const canvasArtifactsApi = {
  listByConversation: async (
    conversationId: string,
    chatSessionId?: string,
  ): Promise<CanvasArtifactSummary[]> => {
    const res = await axiosClient.get<RawCanvasArtifactSummary[]>(
      `/conversations/${encodeURIComponent(conversationId)}/canvas-artifacts`,
      { params: chatSessionId ? { chatSessionId } : undefined },
    );
    return Array.isArray(res.data) ? res.data.map(mapArtifactSummary) : [];
  },

  getById: async (artifactId: string): Promise<CanvasArtifactDetail> => {
    const res = await axiosClient.get<RawCanvasArtifactDetail>(
      `/canvas-artifacts/${encodeURIComponent(artifactId)}`,
    );
    return mapArtifactDetail(res.data);
  },

  getVersion: async (
    artifactId: string,
    versionNumber: number,
  ): Promise<CanvasVersionDetail> => {
    const res = await axiosClient.get<RawCanvasVersionDetail>(
      `/canvas-artifacts/${encodeURIComponent(artifactId)}/versions/${versionNumber}`,
    );
    return mapVersionDetail(res.data);
  },

  create: async (
    conversationId: string,
    dto: CreateCanvasArtifactDto,
  ): Promise<CanvasArtifactDetail> => {
    const res = await axiosClient.post<RawCanvasArtifactDetail>(
      `/conversations/${encodeURIComponent(conversationId)}/canvas-artifacts`,
      {
        title: dto.title,
        kind: dto.kind,
        language: dto.language,
        chat_session_id: dto.chatSessionId,
        source_message_id: dto.sourceMessageId,
        author_type: dto.authorType,
        content_markdown: dto.contentMarkdown,
        content_json: dto.contentJson,
        change_summary: dto.changeSummary,
      },
    );
    return mapArtifactDetail(res.data);
  },

  update: async (
    artifactId: string,
    dto: UpdateCanvasArtifactDto,
  ): Promise<CanvasArtifactDetail> => {
    const res = await axiosClient.patch<RawCanvasArtifactDetail>(
      `/canvas-artifacts/${encodeURIComponent(artifactId)}`,
      {
        ...(dto.title !== undefined ? { title: dto.title } : {}),
        ...(dto.language !== undefined ? { language: dto.language } : {}),
        ...(dto.contentMarkdown !== undefined
          ? { content_markdown: dto.contentMarkdown }
          : {}),
        ...(dto.contentJson !== undefined
          ? { content_json: dto.contentJson }
          : {}),
        ...(dto.changeSummary !== undefined
          ? { change_summary: dto.changeSummary }
          : {}),
        ...(dto.createNewVersion !== undefined
          ? { create_new_version: dto.createNewVersion }
          : {}),
      },
    );
    return mapArtifactDetail(res.data);
  },

  saveNewVersion: async (
    artifactId: string,
    dto: SaveCanvasVersionDto,
  ): Promise<CanvasArtifactDetail> => {
    const res = await axiosClient.post<RawCanvasArtifactDetail>(
      `/canvas-artifacts/${encodeURIComponent(artifactId)}/versions`,
      {
        ...(dto.title !== undefined ? { title: dto.title } : {}),
        ...(dto.authorType !== undefined ? { author_type: dto.authorType } : {}),
        ...(dto.contentMarkdown !== undefined
          ? { content_markdown: dto.contentMarkdown }
          : {}),
        ...(dto.contentJson !== undefined
          ? { content_json: dto.contentJson }
          : {}),
        ...(dto.changeSummary !== undefined
          ? { change_summary: dto.changeSummary }
          : {}),
      },
    );
    return mapArtifactDetail(res.data);
  },

  restoreVersion: async (
    artifactId: string,
    versionNumber: number,
  ): Promise<CanvasArtifactDetail> => {
    const res = await axiosClient.post<RawCanvasArtifactDetail>(
      `/canvas-artifacts/${encodeURIComponent(artifactId)}/versions/${versionNumber}/restore`,
    );
    return mapArtifactDetail(res.data);
  },

  saveToSummary: async (
    artifactId: string,
    options?: { versionNumber?: number; title?: string },
  ): Promise<SaveCanvasToSummaryResult> => {
    const res = await axiosClient.post<{
      summaryId: string;
      title: string;
      artifact: RawCanvasArtifactDetail;
    }>(
      `/canvas-artifacts/${encodeURIComponent(artifactId)}/save-to-summary`,
      {
        ...(options?.versionNumber !== undefined
          ? { version_number: options.versionNumber }
          : {}),
        ...(options?.title !== undefined ? { title: options.title } : {}),
      },
    );
    return {
      summaryId: res.data.summaryId,
      title: res.data.title,
      artifact: mapArtifactDetail(res.data.artifact),
    };
  },

  delete: async (artifactId: string): Promise<void> => {
    await axiosClient.delete(
      `/canvas-artifacts/${encodeURIComponent(artifactId)}`,
    );
  },
};
