"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  Check,
  Code2,
  Copy,
  Download,
  Loader2,
  Maximize2,
  Play,
} from "lucide-react";
import { ModalHeader, ModalShell } from "@/components/ui/ModalShell";
import { useThemePreference } from "@/contexts/ThemePreferenceProvider";
import {
  analyzeHtmlBlockState,
  buildSandboxedHtmlSrcDoc,
} from "../utils/visual-stream.helper";

interface SandboxedHtmlBlockProps {
  code: string;
  isStreaming?: boolean;
  defaultViewMode?: "preview" | "code";
  title?: string;
}

const MIN_FRAME_HEIGHT = 180;
const MAX_FRAME_HEIGHT = 640;

/**
 * Render HTML/CSS/JS tương tác trong `<iframe sandbox="allow-scripts">` cô lập tuyệt đối:
 * - TUYỆT ĐỐI KHÔNG gắn `allow-same-origin` (ngăn truy cập Cookie/localStorage/DOM cha).
 * - Có CSP meta tag chặn network ngoài tùy ý và referrerPolicy="no-referrer".
 * - `html-preview` tự mở xem trước; `html` thường mặc định mở mã nguồn kèm nút "Xem trước".
 */
export const SandboxedHtmlBlock = React.memo(function SandboxedHtmlBlock({
  code,
  isStreaming = false,
  defaultViewMode = "code",
  title = "Mô phỏng HTML tương tác",
}: SandboxedHtmlBlockProps) {
  const { resolvedTheme } = useThemePreference();
  const isDark = resolvedTheme === "dark";
  const frameId = useId();
  const modalTitleId = useId();
  const inlineIframeRef = useRef<HTMLIFrameElement>(null);
  const modalIframeRef = useRef<HTMLIFrameElement>(null);
  const timerRef = useRef<number | null>(null);

  const [viewMode, setViewMode] = useState<"preview" | "code">(defaultViewMode);
  const [copied, setCopied] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [frameHeight, setFrameHeight] = useState(280);

  const phase = analyzeHtmlBlockState(code, isStreaming);

  const srcDoc = useMemo(() => {
    if (phase !== "ready" || viewMode !== "preview") return "";
    return buildSandboxedHtmlSrcDoc(code, {
      isDark,
      frameId,
      enableResize: true,
    });
  }, [code, frameId, isDark, phase, viewMode]);

  const modalSrcDoc = useMemo(() => {
    if (phase !== "ready" || !isExpanded) return "";
    return buildSandboxedHtmlSrcDoc(code, {
      isDark,
      frameId: `${frameId}-modal`,
      enableResize: false,
    });
  }, [code, frameId, isDark, isExpanded, phase]);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== "null") return;
      // Chỉ cập nhật chiều cao từ iframe inline, tuyệt đối không để modal kéo giãn inline iframe (UX-E2E-05)
      const isFromInline = event.source === inlineIframeRef.current?.contentWindow;
      if (!isFromInline) return;

      const data = event.data as {
        type?: unknown;
        frameId?: unknown;
        height?: unknown;
      } | null;
      if (
        !data ||
        data.type !== "studymate:html-preview-height" ||
        data.frameId !== frameId ||
        typeof data.height !== "number" ||
        !Number.isFinite(data.height)
      ) {
        return;
      }
      const nextHeight = Math.min(
        MAX_FRAME_HEIGHT,
        Math.max(MIN_FRAME_HEIGHT, Math.round(data.height)),
      );
      setFrameHeight((prev) =>
        Math.abs(nextHeight - prev) >= 4 ? nextHeight : prev,
      );
    };

    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, [frameId]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      if (timerRef.current) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Bỏ qua lỗi clipboard
    }
  };

  const handleDownload = () => {
    const htmlDoc = buildSandboxedHtmlSrcDoc(code, { isDark: false, frameId });
    const blob = new Blob([htmlDoc], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "studymate-preview.html";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <div className="my-3 mx-auto w-full overflow-hidden rounded-2xl border border-[#E5EEFF] dark:border-white/[0.1] bg-white dark:bg-[#12151C]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5EEFF]/80 dark:border-white/[0.08] bg-[#F8FAFC] dark:bg-white/[0.03] px-3 py-1.5 select-none">
          <div className="flex min-w-0 items-center gap-1.5">
            <Play
              aria-hidden="true"
              className="h-3.5 w-3.5 shrink-0 text-[#4F46E5] dark:text-[#818CF8]"
            />
            <span className="truncate text-[11px] font-semibold text-[#0B1C30] dark:text-[#EFF0F6]">
              {title}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <div
              role="group"
              aria-label="Chế độ xem HTML"
              className="inline-flex items-center rounded-lg border border-black/[0.07] dark:border-white/[0.1] bg-white dark:bg-[#161922] p-0.5 text-[10.5px]"
            >
              <button
                type="button"
                onClick={() => setViewMode("preview")}
                className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-0.5 font-medium transition-colors ${
                  viewMode === "preview"
                    ? "bg-[#4F46E5] text-white"
                    : "text-[#5E5C6E] dark:text-neutral-300"
                }`}
              >
                <Play aria-hidden="true" className="h-2.5 w-2.5" />
                <span>Xem trước</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode("code")}
                className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-0.5 font-medium transition-colors ${
                  viewMode === "code"
                    ? "bg-[#4F46E5] text-white"
                    : "text-[#5E5C6E] dark:text-neutral-300"
                }`}
              >
                <Code2 aria-hidden="true" className="h-2.5 w-2.5" />
                <span>Mã</span>
              </button>
            </div>

            <button
              type="button"
              onClick={handleDownload}
              title="Tải file HTML"
              aria-label="Tải file HTML"
              className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-[#5E5C6E] dark:text-[#9DA3AF] hover:bg-black/[0.05] dark:hover:bg-white/[0.08]"
            >
              <Download aria-hidden="true" className="h-3 w-3" />
            </button>

            <button
              type="button"
              onClick={handleCopy}
              title={copied ? "Đã chép mã HTML" : "Sao chép mã HTML"}
              aria-label={copied ? "Đã chép mã HTML" : "Sao chép mã HTML"}
              className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-[#5E5C6E] dark:text-[#9DA3AF] hover:bg-black/[0.05] dark:hover:bg-white/[0.08]"
            >
              {copied ? (
                <Check aria-hidden="true" className="h-3 w-3 text-emerald-600" />
              ) : (
                <Copy aria-hidden="true" className="h-3 w-3" />
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setViewMode("preview");
                setIsExpanded(true);
              }}
              title="Mở rộng toàn màn hình"
              aria-label="Mở rộng mô phỏng HTML"
              className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-[#5E5C6E] dark:text-[#9DA3AF] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] hover:text-[#4F46E5]"
            >
              <Maximize2 aria-hidden="true" className="h-3 w-3" />
            </button>
          </div>
        </div>

        {viewMode === "code" ? (
          <pre className="max-h-72 overflow-auto overscroll-contain bg-slate-950 p-3 font-mono text-[11.5px] leading-relaxed text-slate-100 select-text">
            <code>{code}</code>
          </pre>
        ) : phase === "streaming-incomplete" ? (
          <div className="flex min-h-36 flex-col items-center justify-center gap-2 p-5 text-xs text-[#5E5C6E] dark:text-[#9DA3AF]">
            <Loader2
              aria-hidden="true"
              className="h-4 w-4 animate-spin motion-reduce:animate-none text-[#4F46E5]"
            />
            <span>Đang dựng mô phỏng tương tác…</span>
          </div>
        ) : (
          <iframe
            ref={inlineIframeRef}
            title={title}
            srcDoc={srcDoc}
            sandbox="allow-scripts"
            referrerPolicy="no-referrer"
            onLoad={() => {
              const el = inlineIframeRef.current;
              const w = el ? Math.round(el.getBoundingClientRect().width) : 0;
              if (el && w > 0) {
                el.contentWindow?.postMessage(
                  { type: "studymate:host-width", width: w },
                  "*",
                );
              }
            }}
            style={{ height: `${frameHeight}px` }}
            className="mx-auto block w-full border-0 bg-white dark:bg-[#0D1017]"
          />
        )}
      </div>

      <ModalShell
        isOpen={isExpanded}
        onClose={() => setIsExpanded(false)}
        size="xl"
        noPadding
        disableZoomAnimation
        labelledBy={modalTitleId}
        className="w-[94vw] h-[85dvh]"
      >
        <div className="flex h-full min-h-0 flex-col p-5">
          <ModalHeader
            titleId={modalTitleId}
            title={title}
            subtitle="Chạy trong môi trường hộp cát (sandbox) tách biệt khỏi phiên đăng nhập"
            onClose={() => setIsExpanded(false)}
          />
          <div className="mt-3 min-h-0 flex-1 overflow-hidden rounded-2xl border border-[#E5EEFF] dark:border-white/[0.1] bg-white dark:bg-[#0D1017]">
            {modalSrcDoc ? (
              <iframe
                ref={modalIframeRef}
                title={`${title} (Phóng to)`}
                srcDoc={modalSrcDoc}
                sandbox="allow-scripts"
                referrerPolicy="no-referrer"
                onLoad={() => {
                  const el = modalIframeRef.current;
                  const w = el ? Math.round(el.getBoundingClientRect().width) : 0;
                  if (el && w > 0) {
                    el.contentWindow?.postMessage(
                      { type: "studymate:host-width", width: w },
                      "*",
                    );
                  }
                }}
                className="block h-full w-full border-0"
              />
            ) : null}
          </div>
        </div>
      </ModalShell>
    </>
  );
});

SandboxedHtmlBlock.displayName = "SandboxedHtmlBlock";
