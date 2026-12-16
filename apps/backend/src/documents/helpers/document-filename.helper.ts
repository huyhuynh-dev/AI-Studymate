import { BadRequestException } from '@nestjs/common';
import path from 'node:path';

const VALID_EXTENSION_REGEX = /^\.[a-zA-Z0-9]{1,12}$/;

function stripControlChars(input: string): string {
    let result = '';
    for (const ch of input) {
        const code = ch.codePointAt(0) ?? 0;
        if (code >= 0x20 && code !== 0x7f) {
            result += ch;
        }
    }
    return result;
}

/**
 * Chuẩn hóa tên tài liệu mới và bảo toàn phần mở rộng tệp gốc để tránh làm hỏng
 * cơ chế nhận diện trình xem/soạn thảo ở Client và header Content-Disposition khi tải xuống.
 */
export function resolveRenamedFileName(
    currentFileName: string,
    requestedName: string,
): string {
    const cleaned = stripControlChars(requestedName).trim();
    if (!cleaned) {
        throw new BadRequestException('Tên tài liệu không được để trống');
    }

    if (
        cleaned.includes('/') ||
        cleaned.includes('\\') ||
        cleaned === '.' ||
        cleaned === '..'
    ) {
        throw new BadRequestException(
            'Tên tài liệu không được chứa ký tự đường dẫn (/ hoặc \\)',
        );
    }

    const rawCurrentExt = path.extname(currentFileName.trim());
    const originalExt = VALID_EXTENSION_REGEX.test(rawCurrentExt)
        ? rawCurrentExt
        : '';

    if (!originalExt) {
        if (cleaned.length > 255) {
            throw new BadRequestException('Tên tài liệu tối đa 255 ký tự');
        }
        return cleaned;
    }

    let baseName = cleaned;
    if (baseName.toLowerCase().endsWith(originalExt.toLowerCase())) {
        baseName = baseName.slice(0, baseName.length - originalExt.length);
    }

    baseName = baseName.replace(/[\s.]+$/g, '').trim();
    if (!baseName || baseName === '.' || baseName === '..') {
        throw new BadRequestException('Phần tên tài liệu không được để trống');
    }

    const maxBaseLength = Math.max(1, 255 - originalExt.length);
    if (baseName.length > maxBaseLength) {
        baseName = baseName.slice(0, maxBaseLength).trim();
    }

    return `${baseName}${originalExt}`;
}
