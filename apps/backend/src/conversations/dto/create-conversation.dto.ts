import { IsNotEmpty, IsString, IsUUID, MaxLength } from 'class-validator';

export class CreateConversationDto {
    @IsUUID()
    @IsNotEmpty()
    subject_id: string;

    @IsString()
    @IsNotEmpty()
    @MaxLength(255)
    title: string;
}
