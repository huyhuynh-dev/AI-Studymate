import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateNested,
} from 'class-validator';

export class IngestWebSourceItemDto {
  @IsString()
  @MaxLength(2048)
  url!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  favicon?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  publishedDate?: string;

  @IsOptional()
  @IsIn([1, 2, 3])
  credibilityTier?: 1 | 2 | 3;

  @IsOptional()
  @IsNumber()
  credibilityScore?: number;

  @IsOptional()
  @IsIn(['tavily', 'arxiv', 'semantic_scholar', 'openalex', 'direct'])
  sourceProvider?: 'tavily' | 'arxiv' | 'semantic_scholar' | 'openalex' | 'direct';

  @IsOptional()
  @IsString()
  @MaxLength(100)
  arxivId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  doi?: string;
}

export class IngestWebSourcesDto {
  @IsUUID('4')
  conversationId!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(25)
  @ValidateNested({ each: true })
  @Type(() => IngestWebSourceItemDto)
  items!: IngestWebSourceItemDto[];
}
