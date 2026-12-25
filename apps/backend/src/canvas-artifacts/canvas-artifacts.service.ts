import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ConversationsRepoService } from '../repo/conversations-repo/conversations-repo.service.js';
import {
  parseMarkdownToBlockNoteBlocks,
  serializeBlockNoteToMarkdown,
} from '../common/utils/blocknote-markdown.helper.js';
import type {
  CanvasArtifactKind,
  CanvasAuthorType,
  CreateCanvasArtifactDto,
  SaveCanvasToSummaryDto,
  SaveCanvasVersionDto,
  UpdateCanvasArtifactDto,
} from './dto/canvas-artifact.dto.js';

const MAX_ARTIFACTS_PER_CONVERSATION = 100;
const DRAFT_COALESCE_WINDOW_MS = 2 * 60 * 1000; // 2 phút

export interface CanvasVersionSummary {
  id: string;
  version_number: number;
  author_type: string;
  change_summary: string | null;
  created_at: Date;
}

export interface CanvasVersionDetail extends CanvasVersionSummary {
  artifact_id: string;
  content_markdown: string | null;
  content_json: unknown[] | null;
}

export interface CanvasArtifactSummary {
  id: string;
  conversation_id: string;
  chat_session_id: string | null;
  source_message_id: string | null;
  title: string;
  kind: string;
  language: string | null;
  current_version_number: number;
  linked_summary_id: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface CanvasArtifactDetail extends CanvasArtifactSummary {
  versions: CanvasVersionSummary[];
  active_version: CanvasVersionDetail | null;
}

function buildCodeFenceMarkdown(
  kind: CanvasArtifactKind,
  rawContent: string,
  language?: string | null,
): string {
  if (kind === 'mermaid') {
    return `\`\`\`mermaid\n${rawContent}\n\`\`\``;
  }
  if (kind === 'svg') {
    return `\`\`\`svg\n${rawContent}\n\`\`\``;
  }
  if (kind === 'html') {
    return `\`\`\`html\n${rawContent}\n\`\`\``;
  }
  if (kind === 'code') {
    const lang = (language || 'text').trim();
    return `\`\`\`${lang}\n${rawContent}\n\`\`\``;
  }
  return rawContent;
}

function stripChatCitationTokens(text: string): string {
  // Chỉ gỡ các token trích dẫn chat dạng [c1], [c1, c2], [w3] để không làm bẩn tài liệu Canvas
  return text.replace(/[ \t]*\[[cw]\d+(?:\s*,\s*[cw]\d+)*\]/gi, '');
}

function downgradeCustomCanvasBlocksForSummary(blocks: unknown[]): unknown[] {
  return blocks.map((raw) => {
    if (!raw || typeof raw !== 'object') return raw;
    const block = raw as Record<string, unknown>;
    const type = block.type;
    const children = Array.isArray(block.children)
      ? downgradeCustomCanvasBlocksForSummary(block.children)
      : block.children;

    if (type === 'svgBlock') {
      return {
        ...block,
        type: 'codeBlock',
        props: { language: 'svg' },
        ...(children !== block.children ? { children } : {}),
      };
    }
    if (type === 'htmlPreviewBlock') {
      return {
        ...block,
        type: 'codeBlock',
        props: { language: 'html-preview' },
        ...(children !== block.children ? { children } : {}),
      };
    }
    return {
      ...block,
      ...(children !== block.children ? { children } : {}),
    };
  });
}

function buildPreviewSnippet(
  contentMarkdown: string | null | undefined,
  contentJson: unknown[] | null | undefined,
  kind?: string,
): string {
  let raw = (contentMarkdown ?? '').trim();
  if (!raw && Array.isArray(contentJson) && contentJson.length > 0) {
    raw = serializeBlockNoteToMarkdown(contentJson).markdown.trim();
  }
  if (!raw) return '';

  if (kind && kind !== 'document') {
    return raw.replace(/\s+/g, ' ').slice(0, 180);
  }

  const cleaned = raw
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/gm, ' ')
    .replace(/^\s*#{1,6}\s+/gm, '')
    .replace(/\|/g, ' ')
    .replace(/[*_`~>]/g, '')
    .replace(/\$\$?/g, '')
    .replace(/\[[cw]\d+(?:\s*,\s*[cw]\d+)*\]/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  return cleaned.slice(0, 180);
}

@Injectable()
export class CanvasArtifactsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly conversationsRepo: ConversationsRepoService,
  ) {}

  private async verifyConversation(conversationId: string, userId: string) {
    const conversation = await this.conversationsRepo.getConversationById(
      conversationId,
      userId,
    );
    if (!conversation) {
      throw new NotFoundException(
        'Không tìm thấy cuộc trò chuyện hoặc bạn không có quyền truy cập',
      );
    }
    return conversation;
  }

  private async verifyArtifact(artifactId: string, userId: string) {
    const artifact = await this.prisma.canvasArtifact.findUnique({
      where: { id: artifactId },
    });
    if (!artifact || artifact.user_id !== userId) {
      throw new NotFoundException(
        'Không tìm thấy Canvas artifact hoặc bạn không có quyền truy cập',
      );
    }
    return artifact;
  }

  private normalizeInitialContent(params: {
    kind: CanvasArtifactKind;
    contentMarkdown?: string;
    contentJson?: unknown[];
    authorType?: CanvasAuthorType;
  }): {
    contentMarkdown: string | null;
    contentJson: unknown[] | null;
  } {
    const { kind, contentMarkdown, contentJson, authorType } = params;
    if (kind === 'document') {
      if (Array.isArray(contentJson) && contentJson.length > 0) {
        const md =
          typeof contentMarkdown === 'string' && contentMarkdown.trim()
            ? contentMarkdown
            : serializeBlockNoteToMarkdown(contentJson).markdown;
        return {
          contentMarkdown: md,
          contentJson,
        };
      }
      const rawMdBase = typeof contentMarkdown === 'string' ? contentMarkdown : '';
      const rawMd =
        authorType === 'ai' ? stripChatCitationTokens(rawMdBase) : rawMdBase;
      const blocks = rawMd.trim()
        ? parseMarkdownToBlockNoteBlocks(rawMd, {
            supportCustomEmbedBlocks: true,
          })
        : [{ type: 'paragraph', content: [{ type: 'text', text: '', styles: {} }] }];
      return {
        contentMarkdown: rawMd,
        contentJson: blocks as unknown[],
      };
    }

    return {
      contentMarkdown: typeof contentMarkdown === 'string' ? contentMarkdown : '',
      contentJson: null,
    };
  }

  async listByConversation(
    userId: string,
    conversationId: string,
    chatSessionId?: string,
  ): Promise<CanvasArtifactSummary[]> {
    await this.verifyConversation(conversationId, userId);

    const rows = await this.prisma.canvasArtifact.findMany({
      where: {
        conversation_id: conversationId,
        user_id: userId,
        ...(chatSessionId ? { chat_session_id: chatSessionId } : {}),
      },
      orderBy: { updated_at: 'desc' },
      take: MAX_ARTIFACTS_PER_CONVERSATION,
      select: {
        id: true,
        conversation_id: true,
        chat_session_id: true,
        source_message_id: true,
        title: true,
        kind: true,
        language: true,
        current_version_number: true,
        linked_summary_id: true,
        created_at: true,
        updated_at: true,
      },
    });

    return rows;
  }

  async getArtifactById(
    userId: string,
    artifactId: string,
  ): Promise<CanvasArtifactDetail> {
    const artifact = await this.verifyArtifact(artifactId, userId);

    const versions = await this.prisma.canvasArtifactVersion.findMany({
      where: { artifact_id: artifact.id },
      orderBy: { version_number: 'desc' },
      select: {
        id: true,
        version_number: true,
        author_type: true,
        change_summary: true,
        created_at: true,
      },
    });

    const activeRow = await this.prisma.canvasArtifactVersion.findUnique({
      where: {
        artifact_id_version_number: {
          artifact_id: artifact.id,
          version_number: artifact.current_version_number,
        },
      },
    });

    const activeVersion: CanvasVersionDetail | null = activeRow
      ? {
          id: activeRow.id,
          artifact_id: activeRow.artifact_id,
          version_number: activeRow.version_number,
          author_type: activeRow.author_type,
          content_markdown: activeRow.content_markdown,
          content_json: Array.isArray(activeRow.content_json)
            ? activeRow.content_json
            : null,
          change_summary: activeRow.change_summary,
          created_at: activeRow.created_at,
        }
      : null;

    return {
      id: artifact.id,
      conversation_id: artifact.conversation_id,
      chat_session_id: artifact.chat_session_id,
      source_message_id: artifact.source_message_id,
      title: artifact.title,
      kind: artifact.kind,
      language: artifact.language,
      current_version_number: artifact.current_version_number,
      linked_summary_id: artifact.linked_summary_id,
      created_at: artifact.created_at,
      updated_at: artifact.updated_at,
      versions,
      active_version: activeVersion,
    };
  }

  async getVersion(
    userId: string,
    artifactId: string,
    versionNumber: number,
  ): Promise<CanvasVersionDetail> {
    await this.verifyArtifact(artifactId, userId);

    const version = await this.prisma.canvasArtifactVersion.findUnique({
      where: {
        artifact_id_version_number: {
          artifact_id: artifactId,
          version_number: versionNumber,
        },
      },
    });
    if (!version) {
      throw new NotFoundException(
        `Không tìm thấy phiên bản v${versionNumber} của Canvas artifact`,
      );
    }

    return {
      id: version.id,
      artifact_id: version.artifact_id,
      version_number: version.version_number,
      author_type: version.author_type,
      content_markdown: version.content_markdown,
      content_json: Array.isArray(version.content_json)
        ? version.content_json
        : null,
      change_summary: version.change_summary,
      created_at: version.created_at,
    };
  }

  async createArtifact(
    userId: string,
    conversationId: string,
    dto: CreateCanvasArtifactDto,
  ): Promise<{ artifact: CanvasArtifactDetail; previewSnippet: string }> {
    await this.verifyConversation(conversationId, userId);

    const cleanTitle = dto.title.trim() || 'Canvas chưa đặt tên';
    const authorType: CanvasAuthorType = dto.author_type ?? 'user';
    const normalized = this.normalizeInitialContent({
      kind: dto.kind,
      contentMarkdown: dto.content_markdown,
      contentJson: dto.content_json,
      authorType,
    });

    const created = await this.prisma.$transaction(async (tx) => {
      const artifact = await tx.canvasArtifact.create({
        data: {
          conversation_id: conversationId,
          chat_session_id: dto.chat_session_id ?? null,
          user_id: userId,
          source_message_id: dto.source_message_id ?? null,
          title: cleanTitle,
          kind: dto.kind,
          language: dto.language?.trim() || null,
          current_version_number: 1,
        },
      });

      const version = await tx.canvasArtifactVersion.create({
        data: {
          artifact_id: artifact.id,
          version_number: 1,
          author_type: authorType,
          content_markdown: normalized.contentMarkdown,
          content_json:
            normalized.contentJson !== null
              ? (normalized.contentJson as Prisma.InputJsonValue)
              : undefined,
          change_summary:
            dto.change_summary?.trim() ||
            (authorType === 'ai' ? 'Phiên bản đầu tiên từ AI' : 'Bản tạo đầu tiên'),
        },
      });

      return { artifact, version };
    });

    const previewSnippet = buildPreviewSnippet(
      created.version.content_markdown,
      Array.isArray(created.version.content_json)
        ? created.version.content_json
        : null,
      dto.kind,
    );

    return {
      artifact: {
        id: created.artifact.id,
        conversation_id: created.artifact.conversation_id,
        chat_session_id: created.artifact.chat_session_id,
        source_message_id: created.artifact.source_message_id,
        title: created.artifact.title,
        kind: created.artifact.kind,
        language: created.artifact.language,
        current_version_number: created.artifact.current_version_number,
        linked_summary_id: created.artifact.linked_summary_id,
        created_at: created.artifact.created_at,
        updated_at: created.artifact.updated_at,
        versions: [
          {
            id: created.version.id,
            version_number: created.version.version_number,
            author_type: created.version.author_type,
            change_summary: created.version.change_summary,
            created_at: created.version.created_at,
          },
        ],
        active_version: {
          id: created.version.id,
          artifact_id: created.version.artifact_id,
          version_number: created.version.version_number,
          author_type: created.version.author_type,
          content_markdown: created.version.content_markdown,
          content_json: Array.isArray(created.version.content_json)
            ? created.version.content_json
            : null,
          change_summary: created.version.change_summary,
          created_at: created.version.created_at,
        },
      },
      previewSnippet,
    };
  }

  async updateArtifact(
    userId: string,
    artifactId: string,
    dto: UpdateCanvasArtifactDto,
  ): Promise<CanvasArtifactDetail> {
    const artifact = await this.verifyArtifact(artifactId, userId);
    const kind = artifact.kind as CanvasArtifactKind;
    const hasContentChange =
      dto.content_markdown !== undefined || dto.content_json !== undefined;

    await this.prisma.$transaction(async (tx) => {
      let nextVersionNumber = artifact.current_version_number;

      if (hasContentChange) {
        const normalized = this.normalizeInitialContent({
          kind,
          contentMarkdown: dto.content_markdown,
          contentJson: dto.content_json,
        });

        const latest = await tx.canvasArtifactVersion.findUnique({
          where: {
            artifact_id_version_number: {
              artifact_id: artifact.id,
              version_number: artifact.current_version_number,
            },
          },
        });

        const canCoalesceDraft =
          !dto.create_new_version &&
          latest &&
          latest.author_type === 'user' &&
          Date.now() - latest.created_at.getTime() <= DRAFT_COALESCE_WINDOW_MS;

        if (canCoalesceDraft && latest) {
          await tx.canvasArtifactVersion.update({
            where: { id: latest.id },
            data: {
              content_markdown: normalized.contentMarkdown,
              content_json:
                normalized.contentJson !== null
                  ? (normalized.contentJson as Prisma.InputJsonValue)
                  : undefined,
              ...(dto.change_summary !== undefined
                ? { change_summary: dto.change_summary.trim() || null }
                : {}),
            },
          });
        } else {
          nextVersionNumber = artifact.current_version_number + 1;
          await tx.canvasArtifactVersion.create({
            data: {
              artifact_id: artifact.id,
              version_number: nextVersionNumber,
              author_type: 'user',
              content_markdown: normalized.contentMarkdown,
              content_json:
                normalized.contentJson !== null
                  ? (normalized.contentJson as Prisma.InputJsonValue)
                  : undefined,
              change_summary: dto.change_summary?.trim() || 'Chỉnh sửa từ người dùng',
            },
          });
        }
      }

      await tx.canvasArtifact.update({
        where: { id: artifact.id },
        data: {
          ...(dto.title !== undefined
            ? { title: dto.title.trim() || artifact.title }
            : {}),
          ...(dto.language !== undefined
            ? { language: dto.language.trim() || null }
            : {}),
          current_version_number: nextVersionNumber,
        },
      });
    });

    return this.getArtifactById(userId, artifactId);
  }

  async saveNewVersion(
    userId: string,
    artifactId: string,
    dto: SaveCanvasVersionDto,
  ): Promise<{ artifact: CanvasArtifactDetail; previewSnippet: string }> {
    const artifact = await this.verifyArtifact(artifactId, userId);
    const kind = artifact.kind as CanvasArtifactKind;
    const authorType: CanvasAuthorType = dto.author_type ?? 'user';

    if (dto.content_markdown === undefined && dto.content_json === undefined) {
      throw new BadRequestException(
        'Vui lòng cung cấp nội dung để lưu phiên bản mới',
      );
    }

    const normalized = this.normalizeInitialContent({
      kind,
      contentMarkdown: dto.content_markdown,
      contentJson: dto.content_json,
      authorType,
    });

    const nextVersionNumber = await this.prisma.$transaction(async (tx) => {
      const latestAggregate = await tx.canvasArtifactVersion.aggregate({
        where: { artifact_id: artifact.id },
        _max: { version_number: true },
      });
      const nextNum = (latestAggregate._max.version_number ?? 0) + 1;

      await tx.canvasArtifactVersion.create({
        data: {
          artifact_id: artifact.id,
          version_number: nextNum,
          author_type: authorType,
          content_markdown: normalized.contentMarkdown,
          content_json:
            normalized.contentJson !== null
              ? (normalized.contentJson as Prisma.InputJsonValue)
              : undefined,
          change_summary:
            dto.change_summary?.trim() ||
            (authorType === 'ai'
              ? `Cập nhật từ AI (v${nextNum})`
              : `Bản lưu v${nextNum}`),
        },
      });

      await tx.canvasArtifact.update({
        where: { id: artifact.id },
        data: {
          ...(dto.title !== undefined
            ? { title: dto.title.trim() || artifact.title }
            : {}),
          current_version_number: nextNum,
        },
      });

      return nextNum;
    });

    const updated = await this.getArtifactById(userId, artifactId);
    const previewSnippet = buildPreviewSnippet(
      updated.active_version?.content_markdown,
      updated.active_version?.content_json,
      kind,
    );

    if (updated.current_version_number !== nextVersionNumber) {
      updated.current_version_number = nextVersionNumber;
    }

    return { artifact: updated, previewSnippet };
  }

  async restoreVersion(
    userId: string,
    artifactId: string,
    versionNumber: number,
  ): Promise<CanvasArtifactDetail> {
    const artifact = await this.verifyArtifact(artifactId, userId);

    const target = await this.prisma.canvasArtifactVersion.findUnique({
      where: {
        artifact_id_version_number: {
          artifact_id: artifact.id,
          version_number: versionNumber,
        },
      },
    });
    if (!target) {
      throw new NotFoundException(
        `Không tìm thấy phiên bản v${versionNumber} để khôi phục`,
      );
    }

    await this.prisma.$transaction(async (tx) => {
      const latestAggregate = await tx.canvasArtifactVersion.aggregate({
        where: { artifact_id: artifact.id },
        _max: { version_number: true },
      });
      const nextNum = (latestAggregate._max.version_number ?? 0) + 1;

      await tx.canvasArtifactVersion.create({
        data: {
          artifact_id: artifact.id,
          version_number: nextNum,
          author_type: 'user',
          content_markdown: target.content_markdown,
          content_json:
            target.content_json !== null
              ? (target.content_json as Prisma.InputJsonValue)
              : undefined,
          change_summary: `Khôi phục từ phiên bản v${versionNumber}`,
        },
      });

      await tx.canvasArtifact.update({
        where: { id: artifact.id },
        data: { current_version_number: nextNum },
      });
    });

    return this.getArtifactById(userId, artifactId);
  }

  async saveToSummary(
    userId: string,
    artifactId: string,
    dto: SaveCanvasToSummaryDto,
  ): Promise<{ summaryId: string; title: string; artifact: CanvasArtifactDetail }> {
    const artifact = await this.verifyArtifact(artifactId, userId);
    const targetVersionNum = dto.version_number ?? artifact.current_version_number;

    const version = await this.prisma.canvasArtifactVersion.findUnique({
      where: {
        artifact_id_version_number: {
          artifact_id: artifact.id,
          version_number: targetVersionNum,
        },
      },
    });
    if (!version) {
      throw new NotFoundException(
        `Không tìm thấy phiên bản v${targetVersionNum} để lưu thành ghi chú`,
      );
    }

    const kind = artifact.kind as CanvasArtifactKind;
    const summaryTitle = (dto.title?.trim() || artifact.title || 'Ghi chú từ Canvas').slice(
      0,
      255,
    );

    let blocks: unknown[];
    if (
      kind === 'document' &&
      Array.isArray(version.content_json) &&
      version.content_json.length > 0
    ) {
      blocks = downgradeCustomCanvasBlocksForSummary(version.content_json);
    } else if (kind === 'document' && version.content_markdown?.trim()) {
      blocks = parseMarkdownToBlockNoteBlocks(version.content_markdown);
    } else {
      const wrapped = buildCodeFenceMarkdown(
        kind,
        version.content_markdown ?? '',
        artifact.language,
      );
      blocks = parseMarkdownToBlockNoteBlocks(wrapped);
    }

    const createdSummary = await this.prisma.$transaction(async (tx) => {
      const summary = await tx.summary.create({
        data: {
          conversation_id: artifact.conversation_id,
          document_id: null,
          source: 'manual',
          source_meta: {
            origin: 'canvas_artifact',
            canvas_artifact_id: artifact.id,
            canvas_version_number: targetVersionNum,
          },
          title: summaryTitle,
          content_json: blocks as Prisma.InputJsonValue,
        },
      });

      await tx.canvasArtifact.update({
        where: { id: artifact.id },
        data: { linked_summary_id: summary.id },
      });

      return summary;
    });

    const updatedArtifact = await this.getArtifactById(userId, artifactId);
    return {
      summaryId: createdSummary.id,
      title: createdSummary.title,
      artifact: updatedArtifact,
    };
  }

  async deleteArtifact(
    userId: string,
    artifactId: string,
  ): Promise<{ deleted: true; id: string }> {
    const artifact = await this.verifyArtifact(artifactId, userId);
    await this.prisma.canvasArtifact.delete({ where: { id: artifact.id } });
    return { deleted: true, id: artifact.id };
  }
}
