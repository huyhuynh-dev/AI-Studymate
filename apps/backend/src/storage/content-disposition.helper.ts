/**
 * Chuyển chuỗi tiếng Việt có dấu sang ASCII không dấu giữ tính dễ đọc cho fallback header / R2 key.
 */
export function transliterateVietnameseToAscii(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .normalize('NFC');
}

/**
 * Tạo slug tên tệp ASCII an toàn (ví dụ: "Bản tóm tắt ôn thi chính thức" -> "Ban_tom_tat_on_thi_chinh_thuc").
 */
export function sanitizeAsciiFileName(
  fileName: string,
  fallback = 'Tai_lieu',
): string {
  const ascii = transliterateVietnameseToAscii(fileName.trim())
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');
  return ascii || fallback;
}

/**
 * Tạo chuỗi tên tệp UTF-8 hiển thị khi tải xuống (giữ nguyên dấu tiếng Việt, bỏ ký tự điều khiển / đường dẫn).
 */
export function sanitizeDisplayFileName(
  fileName: string,
  fallback = 'Tai_lieu',
): string {
  const cleaned = fileName
    .normalize('NFC')
    .replace(/[\r\n\0/\\:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || fallback;
}

/**
 * Mã hóa giá trị chuỗi theo chuẩn RFC 5987 (`filename*=UTF-8''...`).
 */
export function encodeRfc5987Value(value: string): string {
  return encodeURIComponent(value).replace(
    /['()*!]/g,
    (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

/**
 * Dựng header Content-Disposition chuẩn RFC 6266 + RFC 5987:
 * - `filename="..."`: fallback ASCII dễ đọc cho trình duyệt/công cụ cũ.
 * - `filename*=UTF-8''...`: giữ nguyên tên tệp tiếng Việt có dấu chuẩn xác trên trình duyệt hiện đại.
 */
export function buildAttachmentContentDisposition(fileName: string): string {
  const utf8Name = sanitizeDisplayFileName(fileName);
  const asciiFallback = sanitizeAsciiFileName(utf8Name).replace(/"/g, '');
  return `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encodeRfc5987Value(utf8Name)}`;
}
