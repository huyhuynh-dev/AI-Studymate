"use client";

import React, { Component, useCallback, useEffect, useState } from "react";
import { AlertTriangle, RefreshCw, RotateCcw } from "lucide-react";

type ComponentModule<P> =
  | { default: React.ComponentType<P> }
  | React.ComponentType<P>;

export interface SafeDynamicOptions<P extends object> {
  loader: () => Promise<ComponentModule<P>>;
  loading?: () => React.ReactNode;
  errorTitle?: string;
  compact?: boolean;
}

function resolveDefaultExport<P extends object>(
  mod: ComponentModule<P>,
): React.ComponentType<P> {
  if (mod && typeof mod === "object" && "default" in mod && mod.default) {
    return mod.default;
  }
  return mod as React.ComponentType<P>;
}

function resolveChunkErrorMessage(): string {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return "Bạn đang ngoại tuyến nên chưa thể tải mã nguồn giao diện mục này. Vui lòng kết nối lại mạng rồi bấm Thử tải lại.";
  }
  return "Kết nối mạng bị gián đoạn khi tải giao diện. Vui lòng thử lại.";
}

interface ChunkErrorCardProps {
  title: string;
  message: string;
  compact?: boolean;
  onRetry: () => void;
}

function ChunkErrorCard({
  title,
  message,
  compact = false,
  onRetry,
}: ChunkErrorCardProps) {
  return (
    <div
      role="alert"
      className={
        compact
          ? "flex flex-col items-center rounded-[24px] border border-rose-500/20 dark:border-rose-500/25 bg-white dark:bg-[#161922] p-6 text-center"
          : "mx-auto my-auto flex w-full max-w-md flex-col items-center rounded-[24px] border border-rose-500/20 dark:border-rose-500/25 bg-white dark:bg-[#161922] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] p-7 sm:p-8 text-center"
      }
    >
      <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-500/10 dark:bg-rose-500/[0.14] text-rose-600 dark:text-rose-400">
        <AlertTriangle aria-hidden="true" className="h-6 w-6" />
      </span>
      <h2 className="text-lg font-semibold font-heading tracking-tight text-[#0B1C30] dark:text-[#EFF0F6]">
        {title}
      </h2>
      <p className="mt-1.5 text-sm text-[#464555] dark:text-[#9DA3AF] leading-relaxed">
        {message}
      </p>
      <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex h-11 items-center gap-2 rounded-xl bg-primary hover:bg-primary-hover px-5 text-sm font-semibold text-white dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] transition-[background-color,transform] duration-150 motion-reduce:transition-none active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-[#161922] cursor-pointer"
        >
          <RefreshCw aria-hidden="true" className="h-4 w-4" />
          <span>Thử tải lại</span>
        </button>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="inline-flex h-11 items-center gap-2 rounded-xl border border-[#E5EEFF] dark:border-white/[0.12] bg-white dark:bg-white/[0.06] px-4 text-sm font-semibold text-[#464555] dark:text-[#EFF0F6] hover:bg-[#F8F9FF] dark:hover:bg-white/[0.1] transition-[background-color,transform] duration-150 motion-reduce:transition-none active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer"
        >
          <RotateCcw aria-hidden="true" className="h-4 w-4" />
          <span>Tải lại trang</span>
        </button>
      </div>
    </div>
  );
}

interface ChunkRenderErrorBoundaryProps {
  title: string;
  compact?: boolean;
  resetToken: number;
  onRetry: () => void;
  children: React.ReactNode;
}

interface ChunkRenderErrorBoundaryState {
  hasError: boolean;
}

class ChunkRenderErrorBoundary extends Component<
  ChunkRenderErrorBoundaryProps,
  ChunkRenderErrorBoundaryState
> {
  state: ChunkRenderErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ChunkRenderErrorBoundaryState {
    return { hasError: true };
  }

  componentDidUpdate(prevProps: ChunkRenderErrorBoundaryProps) {
    if (prevProps.resetToken !== this.props.resetToken && this.state.hasError) {
      this.setState({ hasError: false });
    }
  }

  componentDidCatch(error: Error) {
    console.warn("[DynamicChunkBoundary] Bắt lỗi render/chunk:", error.message);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex flex-1 min-h-0 w-full items-center justify-center p-4 sm:p-6">
          <ChunkErrorCard
            title={this.props.title}
            message={resolveChunkErrorMessage()}
            compact={this.props.compact}
            onRetry={this.props.onRetry}
          />
        </div>
      );
    }
    return this.props.children;
  }
}

interface LoadState<P extends object> {
  status: "loading" | "ready" | "error";
  Component: React.ComponentType<P> | null;
  errorMessage: string | null;
}

/**
 * Tạo lazy component an toàn thay cho `next/dynamic`:
 * không ném unhandled `ChunkLoadError` ra toàn trang khi mất mạng,
 * giữ UI lỗi tiếng Việt thân thiện và hỗ trợ thử tải lại tại chỗ.
 */
export function createSafeDynamic<P extends object>(
  options: SafeDynamicOptions<P>,
): React.ComponentType<P> {
  let cachedComponent: React.ComponentType<P> | null = null;
  const errorTitle = options.errorTitle ?? "Không thể tải giao diện";

  function SafeDynamicComponent(props: P) {
    const [retryToken, setRetryToken] = useState(0);
    const [loadState, setLoadState] = useState<LoadState<P>>(() =>
      cachedComponent
        ? { status: "ready", Component: cachedComponent, errorMessage: null }
        : { status: "loading", Component: null, errorMessage: null },
    );

    useEffect(() => {
      if (cachedComponent) return;

      let cancelled = false;
      options
        .loader()
        .then((mod) => {
          const Resolved = resolveDefaultExport(mod);
          cachedComponent = Resolved;
          if (!cancelled) {
            setLoadState({
              status: "ready",
              Component: Resolved,
              errorMessage: null,
            });
          }
        })
        .catch((err: unknown) => {
          const raw = err instanceof Error ? err.message : String(err);
          console.warn("[SafeDynamic] Không thể nạp chunk:", raw);
          if (!cancelled) {
            setLoadState({
              status: "error",
              Component: null,
              errorMessage: resolveChunkErrorMessage(),
            });
          }
        });

      return () => {
        cancelled = true;
      };
    }, [retryToken]);

    const handleRetry = useCallback(() => {
      if (cachedComponent) {
        setLoadState({
          status: "ready",
          Component: cachedComponent,
          errorMessage: null,
        });
        return;
      }
      setLoadState({ status: "loading", Component: null, errorMessage: null });
      setRetryToken((n) => n + 1);
    }, []);

    if (loadState.status === "loading") {
      return <>{options.loading ? options.loading() : null}</>;
    }

    if (loadState.status === "error" || !loadState.Component) {
      return (
        <div
          className={
            options.compact
              ? "w-full"
              : "flex flex-1 min-h-0 w-full items-center justify-center p-4 sm:p-6"
          }
        >
          <ChunkErrorCard
            title={errorTitle}
            message={loadState.errorMessage ?? resolveChunkErrorMessage()}
            compact={options.compact}
            onRetry={handleRetry}
          />
        </div>
      );
    }

    const LoadedComponent = loadState.Component;
    return (
      <ChunkRenderErrorBoundary
        title={errorTitle}
        compact={options.compact}
        resetToken={retryToken}
        onRetry={handleRetry}
      >
        <LoadedComponent {...props} />
      </ChunkRenderErrorBoundary>
    );
  }

  SafeDynamicComponent.displayName = `SafeDynamic(${errorTitle})`;
  return SafeDynamicComponent;
}
