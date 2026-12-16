export interface ApiErrorPayload {
  statusCode?: number;
  message?: string | string[];
  error?: string;
}

interface AxiosLikeError {
  isAxiosError?: boolean;
  code?: string;
  name?: string;
  message?: string;
  response?: {
    status?: number;
    data?: ApiErrorPayload;
  };
}

export interface LocalizeErrorOptions {
  isNetworkError?: boolean;
  isTimeoutError?: boolean;
  fallback?: string;
}

const NETWORK_ERROR_VI =
  'Không thể kết nối mạng. Vui lòng kiểm tra kết nối Internet và thử lại.';
const TIMEOUT_ERROR_VI =
  'Yêu cầu quá thời gian chờ. Vui lòng thử lại.';

/**
 * Chuẩn hóa thông điệp lỗi kỹ thuật từ trình duyệt/Axios (`Network Error`, `Failed to fetch`, timeout)
 * sang tiếng Việt thân thiện, giữ nguyên các thông điệp nghiệp vụ đã dịch từ backend.
 */
export function localizeClientErrorMessage(
  rawMessage: string | null | undefined,
  options: LocalizeErrorOptions = {},
): string {
  const fallback = options.fallback ?? 'Đã có lỗi xảy ra';
  const trimmed = typeof rawMessage === 'string' ? rawMessage.trim() : '';
  const lower = trimmed.toLowerCase();

  if (
    options.isTimeoutError ||
    lower.includes('timeout of') ||
    lower.includes('timed out') ||
    lower === 'timeout' ||
    lower === 'aborterror'
  ) {
    return TIMEOUT_ERROR_VI;
  }

  if (
    options.isNetworkError ||
    lower === 'network error' ||
    lower === 'networkerror' ||
    lower.includes('failed to fetch') ||
    lower.includes('load failed') ||
    lower.includes('err_internet_disconnected') ||
    lower.includes('err_network')
  ) {
    return NETWORK_ERROR_VI;
  }

  return trimmed || fallback;
}

/**
 * Trích xuất và bản địa hóa lỗi từ Axios/Fetch/Error một cách thống nhất cho các service & hook Client.
 */
export function extractClientApiError(
  error: unknown,
  defaultMessage = 'Đã có lỗi xảy ra',
  options?: { preferErrorField?: boolean; firstArrayItemOnly?: boolean },
): string {
  if (!error || typeof error !== 'object') {
    return defaultMessage;
  }

  const errObj = error as AxiosLikeError;
  const data = errObj.response?.data;

  const formattedMessage = Array.isArray(data?.message)
    ? options?.firstArrayItemOnly
      ? data.message[0]
      : data.message.join(', ')
    : typeof data?.message === 'string'
      ? data.message
      : undefined;

  const serverField = options?.preferErrorField
    ? data?.error || formattedMessage
    : formattedMessage || data?.error;

  if (typeof serverField === 'string' && serverField.trim()) {
    return serverField.trim();
  }

  const isTimeout =
    errObj.code === 'ECONNABORTED' ||
    errObj.code === 'ETIMEDOUT' ||
    errObj.name === 'AbortError';

  const rawMsg = typeof errObj.message === 'string' ? errObj.message : '';
  const isNetwork =
    errObj.code === 'ERR_NETWORK' ||
    (Boolean(errObj.isAxiosError) && !errObj.response) ||
    (errObj.name === 'TypeError' && /fetch|network|load failed/i.test(rawMsg));

  if (rawMsg || isNetwork || isTimeout) {
    return localizeClientErrorMessage(rawMsg, {
      isNetworkError: isNetwork,
      isTimeoutError: isTimeout,
      fallback: defaultMessage,
    });
  }

  return defaultMessage;
}
