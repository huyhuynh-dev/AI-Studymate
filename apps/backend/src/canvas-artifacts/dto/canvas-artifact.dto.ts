import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
} from 'class-validator';

export const CANVAS_ARTIFACT_KINDS = [
  'document',
  'code',
  'html',
  'svg',
  'mermaid',
] as const;

export type CanvasArtifactKind = (typeof CANVAS_ARTIFACT_KINDS)[number];

export const CANVAS_AUTHOR_TYPES = ['ai', 'user'] as const;
export type CanvasAuthorType = (typeof CANVAS_AUTHOR_TYPES)[number];

export class CreateCanvasArtifactDto {
  @IsString()
  @MaxLength(255)
  title!: string;

  @IsIn(CANVAS_ARTIFACT_KINDS)
  kind!: CanvasArtifactKind;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  language?: string;

  @IsOptional()
  @IsUUID()
  chat_session_id?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  source_message_id?: string;

  @IsOptional()
  @IsIn(CANVAS_AUTHOR_TYPES)
  author_type?: CanvasAuthorType;

  @IsOptional()
  @IsString()
  @MaxLength(200_000)
  content_markdown?: string;

  @IsOptional()
  @IsArray()
  content_json?: unknown[];

  @IsOptional()
  @IsString()
  @MaxLength(500)
  change_summary?: string;
}

export class UpdateCanvasArtifactDto {
  @IsOptional()
  @IsString()
  @MaxLength(255)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  language?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200_000)
  content_markdown?: string;

  @IsOptional()
  @IsArray()
  content_json?: unknown[];

  @IsOptional()
  @IsString()
  @MaxLength(500)
  change_summary?: string;

  /**
   * Nếu true: luôn tạo phiên bản mới (v+1).
   * Nếu false (mặc định cho autosave gõ tay): cập nhật đè lên phiên bản mới nhất nếu do 'user' tạo
   * để tránh sinh hàng trăm bản nháp rời rạc khi người dùng gõ liên tục.
   */
  @IsOptional()
  @IsBoolean()
  create_new_version?: boolean;
}

export class SaveCanvasVersionDto {
  @IsOptional()
  @IsString()
  @MaxLength(255)
  title?: string;

  @IsOptional()
  @IsIn(CANVAS_AUTHOR_TYPES)
  author_type?: CanvasAuthorType;

  @IsOptional()
  @IsString()
  @MaxLength(200_000)
  content_markdown?: string;

  @IsOptional()
  @IsArray()
  content_json?: unknown[];

  @IsOptional()
  @IsString()
  @MaxLength(500)
  change_summary?: string;
}

export class SaveCanvasToSummaryDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  version_number?: number;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  title?: string;
}
