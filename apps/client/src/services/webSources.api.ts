import { axiosClient } from "@/lib/axios.client";
import { consumeSseJsonStream } from "@/lib/web-source-url.helper";
import type {
  DiscoverWebSourcesParams,
  IngestWebSourceItemInput,
  IngestWebSourcesResponse,
  WebDiscoverySseEvent,
  WebIngestBatchSnapshot,
  WebIngestSseEvent,
  WebSourcesConfig,
  WebUrlMatchEntry,
} from "@/types/web-source";

async function extractFetchErrorMessage(
  response: Response,
  fallback: string,
): Promise<string> {
  try {
    const contentType = response.headers.get("content-type") || "";
    if (contentType.includes("application/json")) {
      const data = (await response.json()) as {
        message?: string | string[];
        error?: string;
      };
      if (Array.isArray(data?.message)) {
        return data.message[0] || fallback;
      }
      if (typeof data?.message === "string" && data.message.trim()) {
        return data.message;
      }
      if (typeof data?.error === "string" && data.error.trim()) {
        return data.error;
      }
    } else {
      const text = await response.text();
      if (text.trim()) return text.slice(0, 220);
    }
  } catch {
    // ignore
  }
  return fallback;
}

export function extractWebSourcesApiError(
  error: unknown,
  fallback = "Không thể kết nối dịch vụ nguồn Web. Vui lòng thử lại.",
): string {
  if (!error || typeof error !== "object") {
    return fallback;
  }
  const errObj = error as {
    response?: { data?: { message?: string | string[] } };
    message?: string;
  };
  const apiMessage = errObj?.response?.data?.message;
  if (Array.isArray(apiMessage)) {
    return apiMessage[0] || fallback;
  }
  if (typeof apiMessage === "string" && apiMessage.trim()) {
    return apiMessage;
  }
  if (typeof errObj?.message === "string" && errObj.message.trim()) {
    return errObj.message;
  }
  return fallback;
}

async function consumeProxySseEndpoint<TEvent>(params: {
  url: string;
  init: RequestInit;
  errorPrefix: string;
  unavailableBodyMessage: string;
  onEvent: (event: TEvent) => void;
  signal?: AbortSignal;
}): Promise<void> {
  const response = await fetch(params.url, {
    ...params.init,
    signal: params.signal,
  });

  if (!response.ok) {
    const msg = await extractFetchErrorMessage(
      response,
      `${params.errorPrefix} (${response.status})`,
    );
    throw new Error(msg);
  }

  if (!response.body) {
    throw new Error(params.unavailableBodyMessage);
  }

  await consumeSseJsonStream<TEvent>(
    response.body,
    params.onEvent,
    params.signal,
  );
}

export const webSourcesApi = {
  async getConfig(): Promise<WebSourcesConfig> {
    const res = await axiosClient.get<WebSourcesConfig>("/web-sources/config");
    return res.data;
  },

  async streamDiscover(
    params: DiscoverWebSourcesParams,
    onEvent: (event: WebDiscoverySseEvent) => void,
    signal?: AbortSignal,
  ): Promise<void> {
    await consumeProxySseEndpoint<WebDiscoverySseEvent>({
      url: "/api/proxy/web-sources/discover/stream",
      init: {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(params),
      },
      errorPrefix: "Lỗi tìm kiếm nguồn Internet",
      unavailableBodyMessage: "Luồng phản hồi SSE không khả dụng.",
      onEvent,
      signal,
    });
  },

  async ingest(
    conversationId: string,
    items: IngestWebSourceItemInput[],
  ): Promise<IngestWebSourcesResponse> {
    const res = await axiosClient.post<IngestWebSourcesResponse>(
      "/web-sources/ingest",
      {
        conversationId,
        items,
      },
    );
    return res.data;
  },

  async getBatch(batchId: string): Promise<WebIngestBatchSnapshot> {
    const res = await axiosClient.get<WebIngestBatchSnapshot>(
      `/web-sources/batches/${batchId}`,
    );
    return res.data;
  },

  async streamBatchProgress(
    batchId: string,
    onEvent: (event: WebIngestSseEvent) => void,
    signal?: AbortSignal,
  ): Promise<void> {
    await consumeProxySseEndpoint<WebIngestSseEvent>({
      url: `/api/proxy/web-sources/batches/${encodeURIComponent(batchId)}/stream`,
      init: {
        method: "GET",
        headers: {
          Accept: "text/event-stream",
        },
      },
      errorPrefix: "Không thể theo dõi tiến trình nạp",
      unavailableBodyMessage: "Luồng SSE tiến trình nạp không khả dụng.",
      onEvent,
      signal,
    });
  },

  async retryBatchItem(
    batchId: string,
    itemId: string,
  ): Promise<WebIngestBatchSnapshot> {
    const res = await axiosClient.post<WebIngestBatchSnapshot>(
      `/web-sources/batches/${batchId}/items/${itemId}/retry`,
    );
    return res.data;
  },

  async removeBatchItem(
    batchId: string,
    itemId: string,
  ): Promise<WebIngestBatchSnapshot> {
    const res = await axiosClient.delete<WebIngestBatchSnapshot>(
      `/web-sources/batches/${batchId}/items/${itemId}`,
    );
    return res.data;
  },

  async checkUrls(
    conversationId: string,
    urls: string[],
  ): Promise<Record<string, WebUrlMatchEntry>> {
    if (!urls.length) return {};
    const res = await axiosClient.post<{
      matches: Record<string, WebUrlMatchEntry>;
    }>("/web-sources/check-urls", {
      conversationId,
      urls,
    });
    return res.data?.matches ?? {};
  },
};
