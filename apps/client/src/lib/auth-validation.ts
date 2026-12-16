export const EMAIL_FORMAT_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Kiểm tra định dạng email phía client và trả về thông báo lỗi tiếng Việt
 * (hoặc `null` nếu hợp lệ) để đồng nhất trải nghiệm trên các form Auth.
 */
export function validateEmailFormat(
  rawEmail: string,
  emptyMessage = 'Vui lòng nhập địa chỉ email của bạn.',
): string | null {
  const trimmed = rawEmail.trim();
  if (!trimmed) {
    return emptyMessage;
  }
  if (!EMAIL_FORMAT_REGEX.test(trimmed)) {
    return 'Địa chỉ email không đúng định dạng.';
  }
  return null;
}
