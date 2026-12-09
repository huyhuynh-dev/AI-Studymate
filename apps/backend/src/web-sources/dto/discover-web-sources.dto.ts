import { IsIn, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';

export class DiscoverWebSourcesDto {
  @IsUUID('4')
  conversationId!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(600)
  query!: string;

  @IsOptional()
  @IsIn(['auto', 'academic', 'web'])
  scope?: 'auto' | 'academic' | 'web';

  @IsOptional()
  @IsIn(['auto', 'vi', 'en'])
  language?: 'auto' | 'vi' | 'en';
}
