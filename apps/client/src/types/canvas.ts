export type CanvasArtifactKind =
  | "document"
  | "code"
  | "html"
  | "svg"
  | "mermaid";

export type CanvasAuthorType = "ai" | "user";

export interface CanvasVersionSummary {
  id: string;
  versionNumber: number;
  authorType: CanvasAuthorType;
  changeSummary: string | null;
  createdAt: string;
}

export interface CanvasVersionDetail extends CanvasVersionSummary {
  artifactId: string;
  contentMarkdown: string | null;
  contentJson: unknown[] | null;
}

export interface CanvasArtifactSummary {
  id: string;
  conversationId: string;
  chatSessionId: string | null;
  sourceMessageId: string | null;
  title: string;
  kind: CanvasArtifactKind;
  language: string | null;
  currentVersionNumber: number;
  linkedSummaryId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CanvasArtifactDetail extends CanvasArtifactSummary {
  versions: CanvasVersionSummary[];
  activeVersion: CanvasVersionDetail | null;
}

export interface CreateCanvasArtifactDto {
  title: string;
  kind: CanvasArtifactKind;
  language?: string;
  chatSessionId?: string;
  sourceMessageId?: string;
  authorType?: CanvasAuthorType;
  contentMarkdown?: string;
  contentJson?: unknown[];
  changeSummary?: string;
}

export interface UpdateCanvasArtifactDto {
  title?: string;
  language?: string;
  contentMarkdown?: string;
  contentJson?: unknown[];
  changeSummary?: string;
  createNewVersion?: boolean;
}

export interface SaveCanvasVersionDto {
  title?: string;
  authorType?: CanvasAuthorType;
  contentMarkdown?: string;
  contentJson?: unknown[];
  changeSummary?: string;
}

export interface SaveCanvasToSummaryResult {
  summaryId: string;
  title: string;
  artifact: CanvasArtifactDetail;
}
