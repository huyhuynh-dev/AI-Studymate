import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class RenameDocumentDto {
    @IsString({ message: 'fileName phải là chuỗi ký tự' })
    @IsNotEmpty({ message: 'Tên tài liệu không được để trống' })
    @MaxLength(255, { message: 'Tên tài liệu tối đa 255 ký tự' })
    fileName: string;
}
