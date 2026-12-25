import { APICallError, type ImageModel } from 'ai';

export type ImageModelV3Object = Extract<
  ImageModel,
  { specificationVersion: 'v3' }
>;

export type ImageModelCallOptions = Parameters<
  ImageModelV3Object['doGenerate']
>[0];

export type ImageModelGenerateResult = Awaited<
  ReturnType<ImageModelV3Object['doGenerate']>
>;

export const DEFAULT_CLOUDFLARE_IMAGE_MODEL =
  '@cf/black-forest-labs/flux-1-schnell';

const MAX_PROMPT_CHARS = 2048;
const MIN_FLUX_STEPS = 1;
const MAX_FLUX_STEPS = 8;
const DEFAULT_FLUX_STEPS = 4;

export interface CloudflareWorkersAiImageConfig {
  accountId: string;
  apiToken: string;
  provider?: string;
  baseURL?: string;
  fetch?: typeof fetch;
}

/**
 * Tách Cloudflare Account ID (32 ký tự hex) từ CLOUDFLARE_R2_ENDPOINT
 * ví dụ: https://<ACCOUNT_ID>.r2.cloudflarestorage.com
 */
export function extractCloudflareAccountIdFromEndpoint(
  endpoint?: string | null,
): string | undefined {
  if (!endpoint || typeof endpoint !== 'string') {
    return undefined;
  }
  const match = endpoint.trim().match(/^https?:\/\/([a-f0-9]{32})\./i);
  return match?.[1];
}

/**
 * Nhận diện MIME type ảnh thật từ magic bytes (tránh lệch đuôi file khi API trả JPEG/PNG/WebP).
 */
export function detectImageMimeTypeFromBytes(
  bytes: Uint8Array,
): 'image/png' | 'image/jpeg' | 'image/webp' {
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return 'image/png';
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  return 'image/jpeg';
}

export function extensionForImageMimeType(mimeType: string): string {
  const lower = mimeType.toLowerCase();
  if (lower.includes('png')) return 'png';
  if (lower.includes('webp')) return 'webp';
  return 'jpg';
}

function headersToRecord(headers: Headers): Record<string, string> {
  const record: Record<string, string> = {};
  headers.forEach((value, key) => {
    record[key] = value;
  });
  return record;
}

function extractCloudflareErrorMessage(
  responseBody: string,
  fallbackStatusText: string,
): string {
  if (!responseBody) {
    return fallbackStatusText || 'Cloudflare Workers AI image request failed';
  }
  try {
    const parsed = JSON.parse(responseBody) as {
      errors?: Array<{ message?: unknown }>;
      messages?: Array<{ message?: unknown }>;
    };
    const firstErr = parsed.errors?.[0]?.message;
    if (typeof firstErr === 'string' && firstErr.trim()) {
      return firstErr.trim();
    }
    const firstMsg = parsed.messages?.[0]?.message;
    if (typeof firstMsg === 'string' && firstMsg.trim()) {
      return firstMsg.trim();
    }
  } catch {
    // Fallback raw text (rút gọn, tránh log quá dài)
  }
  return responseBody.slice(0, 300);
}

function resolveFluxSteps(
  providerOptions: ImageModelCallOptions['providerOptions'],
): number {
  const cfOpts =
    providerOptions && typeof providerOptions === 'object'
      ? (providerOptions.cloudflare as Record<string, unknown> | undefined)
      : undefined;
  const rawSteps = cfOpts?.steps;
  if (typeof rawSteps === 'number' && Number.isFinite(rawSteps)) {
    return Math.min(
      MAX_FLUX_STEPS,
      Math.max(MIN_FLUX_STEPS, Math.round(rawSteps)),
    );
  }
  return DEFAULT_FLUX_STEPS;
}

export class CloudflareWorkersAiImageModel implements ImageModelV3Object {
  readonly specificationVersion = 'v3' as const;
  readonly provider: string;
  readonly modelId: string;
  readonly maxImagesPerCall = 1;

  private readonly config: CloudflareWorkersAiImageConfig;

  constructor(modelId: string, config: CloudflareWorkersAiImageConfig) {
    this.modelId = modelId.trim() || DEFAULT_CLOUDFLARE_IMAGE_MODEL;
    this.config = config;
    this.provider = config.provider ?? 'cloudflare-workers-ai';
  }

  async doGenerate(
    options: ImageModelCallOptions,
  ): Promise<ImageModelGenerateResult> {
    const prompt = (options.prompt ?? '').trim();
    if (!prompt) {
      throw new Error('Prompt tạo hình ảnh không được để trống.');
    }

    const warnings: ImageModelGenerateResult['warnings'] = [];
    if (options.size) {
      warnings.push({
        type: 'unsupported',
        feature: 'size',
        details:
          'Cloudflare Workers AI flux-1-schnell REST API không hỗ trợ tham số size trực tiếp.',
      });
    }
    if (options.aspectRatio) {
      warnings.push({
        type: 'unsupported',
        feature: 'aspectRatio',
        details:
          'Cloudflare Workers AI flux-1-schnell REST API không hỗ trợ tham số aspectRatio trực tiếp.',
      });
    }
    if (options.n > 1) {
      warnings.push({
        type: 'unsupported',
        feature: 'n',
        details:
          'Model này hỗ trợ tối đa 1 ảnh mỗi request REST; các ảnh bổ sung sẽ được AI SDK gọi tuần tự.',
      });
    }

    const accountId = this.config.accountId.trim();
    const apiToken = this.config.apiToken.trim();
    if (!accountId || !apiToken) {
      throw new Error(
        'Chưa cấu hình CLOUDFLARE_ACCOUNT_ID / CLOUDFLARE_AI_API_TOKEN cho Cloudflare Workers AI.',
      );
    }

    const baseURL = (
      this.config.baseURL ?? 'https://api.cloudflare.com/client/v4'
    ).replace(/\/+$/, '');
    const url = `${baseURL}/accounts/${encodeURIComponent(accountId)}/ai/run/${this.modelId}`;

    const requestBody: Record<string, unknown> = {
      prompt: prompt.slice(0, MAX_PROMPT_CHARS),
      steps: resolveFluxSteps(options.providerOptions),
    };
    if (typeof options.seed === 'number' && Number.isFinite(options.seed)) {
      requestBody.seed = Math.max(0, Math.round(options.seed));
    }

    const fetchImpl = this.config.fetch ?? globalThis.fetch;
    const timestamp = new Date();
    const response = await fetchImpl(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiToken}`,
        'Content-Type': 'application/json',
        ...options.headers,
      },
      body: JSON.stringify(requestBody),
      signal: options.abortSignal,
    });

    const responseHeaders = headersToRecord(response.headers);
    const rawText = await response.text();

    if (!response.ok) {
      throw new APICallError({
        message: extractCloudflareErrorMessage(rawText, response.statusText),
        url,
        requestBodyValues: {
          promptLength: prompt.length,
          steps: requestBody.steps,
        },
        statusCode: response.status,
        responseHeaders,
        responseBody: rawText.slice(0, 500),
        isRetryable: response.status === 429 || response.status >= 500,
      });
    }

    let parsed: {
      success?: boolean;
      result?: { image?: unknown };
      errors?: Array<{ message?: unknown }>;
    };
    try {
      parsed = JSON.parse(rawText) as typeof parsed;
    } catch {
      throw new APICallError({
        message: 'Cloudflare Workers AI trả về phản hồi JSON không hợp lệ.',
        url,
        requestBodyValues: { promptLength: prompt.length },
        statusCode: response.status,
        responseHeaders,
        responseBody: rawText.slice(0, 300),
        isRetryable: false,
      });
    }

    const base64Image = parsed?.result?.image;
    if (
      parsed?.success === false ||
      typeof base64Image !== 'string' ||
      !base64Image.trim()
    ) {
      const errMsg = extractCloudflareErrorMessage(
        rawText,
        'Cloudflare Workers AI không trả về dữ liệu hình ảnh.',
      );
      throw new APICallError({
        message: errMsg,
        url,
        requestBodyValues: { promptLength: prompt.length },
        statusCode: response.status,
        responseHeaders,
        isRetryable: false,
      });
    }

    const cleanBase64 = base64Image
      .replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '')
      .trim();

    return {
      images: [cleanBase64],
      warnings,
      response: {
        timestamp,
        modelId: this.modelId,
        headers: responseHeaders,
      },
    };
  }
}
