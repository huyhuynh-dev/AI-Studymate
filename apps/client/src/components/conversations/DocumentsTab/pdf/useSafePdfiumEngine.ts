"use client";

import { useEffect, useState } from "react";
import { ConsoleLogger, NoopLogger, type PdfEngine } from "@embedpdf/models";
import {
  createPdfiumDirectEngine,
  createPdfiumWorkerEngine,
  DEFAULT_PDFIUM_WASM_URL,
} from "@embedpdf/engines/pdfium";

const LOCAL_PDFIUM_WASM_PATH = "/api/pdfium-wasm";
const WASM_PROBE_TIMEOUT_MS = 3500;
const WORKER_INIT_TIMEOUT_MS = 10000;
const DIRECT_INIT_TIMEOUT_MS = 15000;

interface EngineState {
  resolvedToken: number;
  engine: PdfEngine<Blob> | null;
  error: Error | null;
}

interface UseSafePdfiumEngineOptions {
  reloadToken?: number;
  debug?: boolean;
}

function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  timeoutMessage: string,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(new Error(timeoutMessage));
    }, timeoutMs);

    promise.then(
      (value) => {
        window.clearTimeout(timer);
        resolve(value);
      },
      (err: unknown) => {
        window.clearTimeout(timer);
        reject(err instanceof Error ? err : new Error(String(err)));
      },
    );
  });
}

async function resolveWasmUrl(): Promise<string> {
  if (typeof window === "undefined") {
    return DEFAULT_PDFIUM_WASM_URL;
  }

  const localUrl = `${window.location.origin}${LOCAL_PDFIUM_WASM_PATH}`;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), WASM_PROBE_TIMEOUT_MS);

  try {
    const response = await fetch(localUrl, {
      method: "HEAD",
      signal: controller.signal,
    });
    const contentType = (response.headers.get("content-type") ?? "").toLowerCase();
    if (response.ok && !contentType.startsWith("text/html")) {
      return localUrl;
    }
  } catch {
    // Fallback sang CDN mặc định khi endpoint nội bộ không khả dụng
  } finally {
    window.clearTimeout(timer);
  }

  return DEFAULT_PDFIUM_WASM_URL;
}

async function destroyEngineQuietly(engine: PdfEngine<Blob> | null): Promise<void> {
  if (!engine) return;
  try {
    await engine.closeAllDocuments?.().toPromise();
  } catch {
    // Bỏ qua lỗi đóng tài liệu khi engine đã hoặc đang hủy
  }
  try {
    await engine.destroy?.().toPromise();
  } catch {
    // Bỏ qua lỗi dọn tài nguyên Worker/WASM
  }
}

async function createWorkerWithFallback(
  wasmUrl: string,
  useDebugLogger: boolean,
): Promise<PdfEngine<Blob>> {
  const logger = useDebugLogger ? new ConsoleLogger() : new NoopLogger();

  if (typeof Worker !== "undefined") {
    let workerEngine: PdfEngine<Blob> | null = null;
    try {
      workerEngine = createPdfiumWorkerEngine(wasmUrl, { logger });
      const maybeReadyTask = (
        workerEngine as PdfEngine<Blob> & {
          readyTask?: { toPromise: () => Promise<boolean> };
        }
      ).readyTask;

      if (maybeReadyTask) {
        await withTimeout(
          maybeReadyTask.toPromise(),
          WORKER_INIT_TIMEOUT_MS,
          "Khởi tạo Web Worker PDFium quá thời gian chờ.",
        );
      }

      return workerEngine;
    } catch (workerErr: unknown) {
      await destroyEngineQuietly(workerEngine);
      console.warn(
        "[PDF] Web Worker PDFium gặp sự cố, chuyển sang chế độ Direct WASM:",
        workerErr instanceof Error ? workerErr.message : String(workerErr),
      );
    }
  }

  return await withTimeout(
    createPdfiumDirectEngine(wasmUrl, { logger }),
    DIRECT_INIT_TIMEOUT_MS,
    "Không thể nạp bộ xử lý WebAssembly PDFium. Vui lòng thử lại.",
  );
}

/**
 * Khởi tạo PDFium engine an toàn dưới React 19 StrictMode:
 * - Tự ưu tiên WASM nội bộ `/api/pdfium-wasm` (fallback CDN mặc định nếu cần)
 * - Tránh treo vô hạn ở Web Worker (`wasmError` không reject) bằng timeout + Direct WASM fallback
 * - Kiểm tra `cancelled` chặt chẽ và hủy engine không còn hiệu lực
 */
export function useSafePdfiumEngine({
  reloadToken = 0,
  debug = false,
}: UseSafePdfiumEngineOptions = {}) {
  const [state, setState] = useState<EngineState>({
    resolvedToken: -1,
    engine: null,
    error: null,
  });

  useEffect(() => {
    let cancelled = false;
    let activeEngine: PdfEngine<Blob> | null = null;

    const init = async () => {
      try {
        const wasmUrl = await resolveWasmUrl();
        if (cancelled) return;

        const instance = await createWorkerWithFallback(wasmUrl, debug);
        if (cancelled) {
          await destroyEngineQuietly(instance);
          return;
        }

        activeEngine = instance;
        setState({
          resolvedToken: reloadToken,
          engine: instance,
          error: null,
        });
      } catch (err: unknown) {
        if (cancelled) return;
        const normalizedError =
          err instanceof Error
            ? err
            : new Error("Không thể khởi tạo trình đọc PDF.");
        setState({
          resolvedToken: reloadToken,
          engine: null,
          error: normalizedError,
        });
      }
    };

    void init();

    return () => {
      cancelled = true;
      const engineToDispose = activeEngine;
      activeEngine = null;
      void destroyEngineQuietly(engineToDispose);
    };
  }, [reloadToken, debug]);

  const isLoading = state.resolvedToken !== reloadToken;

  return {
    engine: isLoading ? null : state.engine,
    isLoading,
    error: isLoading ? null : state.error,
  };
}
