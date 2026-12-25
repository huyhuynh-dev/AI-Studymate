"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import DOMPurify from "dompurify";
import {
  AlertTriangle,
  Check,
  Code2,
  Copy,
  GitBranch,
  Loader2,
  Maximize2,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { ModalHeader, ModalShell } from "@/components/ui/ModalShell";
import { useThemePreference } from "@/contexts/ThemePreferenceProvider";
import {
  analyzeMermaidBlockState,
  buildMermaidSvgId,
} from "../utils/mermaid-stream.helper";

interface MermaidDiagramBlockProps {
  code: string;
  isStreaming?: boolean;
  title?: string;
}

const MIN_ZOOM = 0.6;
const MAX_ZOOM = 2.4;
const ZOOM_STEP = 0.25;

/**
 * Component render sơ đồ Mermaid tách biệt trong luồng chat AI:
 * - An toàn khi AI đang stream (tránh báo lỗi đỏ lúc cú pháp chưa đóng).
 * - Tự thích ứng Light/Dark theme và sanitize SVG qua DOMPurify.
 * - Hỗ trợ chuyển đổi Sơ đồ <-> Mã nguồn, Zoom, Kéo thả (Pan) và Phóng to toàn màn hình.
 */
export function MermaidDiagramBlock({
  code,
  isStreaming = false,
  title,
}: MermaidDiagramBlockProps) {
  const { resolvedTheme } = useThemePreference();
  const isDark = resolvedTheme === "dark";
  const instanceId = useId();
  const modalTitleId = useId();

  const [viewMode, setViewMode] = useState<"diagram" | "code">("diagram");
  const [zoom, setZoom] = useState(1);
  const [copied, setCopied] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [renderResult, setRenderResult] = useState<{
    sourceKey: string;
    svg: string | null;
    error: string | null;
  }>({
    sourceKey: "",
    svg: null,
    error: null,
  });

  const timerRef = useRef<number | null>(null);
  const modalPanRef = useRef<HTMLDivElement>(null);
  const dragStateRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    scrollLeft: number;
    scrollTop: number;
  }>({
    active: false,
    startX: 0,
    startY: 0,
    scrollLeft: 0,
    scrollTop: 0,
  });

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  const analysis = analyzeMermaidBlockState(code, isStreaming);
  const targetKey = `${isDark ? "dark" : "light"}::${code}`;

  useEffect(() => {
    if (analysis.phase === "streaming-incomplete" || !code.trim()) {
      return;
    }

    let cancelled = false;
    const cleanupMermaidNodes = (id: string) => {
      if (typeof document === "undefined") return;
      document.getElementById(id)?.remove();
      document.getElementById(`d${id}`)?.remove();
    };
    const renderDiagram = async () => {
      let svgId: string | null = null;
      try {
        const mermaidMod = await import("mermaid");
        const mermaid = mermaidMod.default;
        mermaid.initialize({
          startOnLoad: false,
          suppressErrorRendering: true,
          securityLevel: "strict",
          theme: isDark ? "dark" : "default",
          fontFamily: "Inter, system-ui, -apple-system, sans-serif",
          htmlLabels: false,
          flowchart: {
            htmlLabels: false,
            curve: "basis",
          },
          themeVariables: {
            textColor: isDark ? "#EFF0F6" : "#0B1C30",
            primaryTextColor: isDark ? "#EFF0F6" : "#0B1C30",
            secondaryTextColor: isDark ? "#E2E8F0" : "#1E293B",
            tertiaryTextColor: isDark ? "#E2E8F0" : "#1E293B",
            lineColor: isDark ? "#94A3B8" : "#475569",
          },
        });

        svgId = buildMermaidSvgId(`${instanceId}-${Date.now()}`);
        const { svg } = await mermaid.render(svgId, code);
        const sanitizedSvg = DOMPurify.sanitize(svg, {
          ADD_TAGS: ["foreignObject", "style"],
          HTML_INTEGRATION_POINTS: { foreignobject: true },
          FORBID_TAGS: ["script", "iframe", "object", "embed"],
          FORBID_ATTR: [
            "onerror",
            "onload",
            "onclick",
            "onmouseover",
            "onfocus",
          ],
        });

        if (!cancelled) {
          setRenderResult({
            sourceKey: targetKey,
            svg: sanitizedSvg,
            error: null,
          });
        }
      } catch (err) {
        if (svgId) cleanupMermaidNodes(svgId);
        if (!cancelled) {
          setRenderResult({
            sourceKey: targetKey,
            svg: null,
            error:
              err instanceof Error
                ? err.message
                : "Cú pháp sơ đồ Mermaid chưa hợp lệ.",
          });
        }
      } finally {
        if (svgId) cleanupMermaidNodes(svgId);
      }
    };

    void renderDiagram();

    return () => {
      cancelled = true;
    };
  }, [analysis.phase, code, instanceId, isDark, targetKey]);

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

  const isWaitingForStream = analysis.phase === "streaming-incomplete";
  const hasCurrentSvg =
    renderResult.sourceKey === targetKey && Boolean(renderResult.svg);
  const currentError =
    renderResult.sourceKey === targetKey ? renderResult.error : null;
  const effectiveSvg = renderResult.svg;
  const headerLabel = title || analysis.diagramLabel;

  const renderDiagramSurface = (inModal: boolean) => {
    if (isWaitingForStream && !effectiveSvg) {
      return (
        <div className="flex min-h-36 flex-col items-center justify-center gap-2 p-5 text-center text-xs text-[#5E5C6E] dark:text-[#9DA3AF]">
          <Loader2
            aria-hidden="true"
            className="h-4 w-4 animate-spin motion-reduce:animate-none text-[#4F46E5]"
          />
          <span className="font-medium">
            Đang dựng {analysis.diagramLabel.toLowerCase()}…
          </span>
        </div>
      );
    }

    if (currentError && !isStreaming) {
      return (
        <div className="flex flex-col items-center justify-center gap-2.5 p-5 text-center text-xs">
          <div className="flex items-center gap-2 font-medium text-amber-800 dark:text-amber-300">
            <AlertTriangle aria-hidden="true" className="h-4 w-4 shrink-0" />
            <span>Chưa thể hiển thị trực quan sơ đồ này</span>
          </div>
          <button
            type="button"
            onClick={() => setViewMode("code")}
            className="cursor-pointer rounded-lg border border-[#E5EEFF] dark:border-white/[0.1] bg-white dark:bg-[#12151C] px-3 py-1 text-[11px] font-semibold text-[#4F46E5] dark:text-[#A5B4FC] hover:border-[#4F46E5]"
          >
            Xem mã nguồn Mermaid
          </button>
        </div>
      );
    }

    if (!effectiveSvg) {
      return (
        <div className="flex min-h-36 items-center justify-center p-5 text-xs text-[#777587] dark:text-[#9DA3AF]">
          <Loader2
            aria-hidden="true"
            className="mr-2 h-4 w-4 animate-spin motion-reduce:animate-none text-[#4F46E5]"
          />
          <span>Đang kết xuất sơ đồ…</span>
        </div>
      );
    }

    return (
      <div
        ref={inModal ? modalPanRef : undefined}
        onPointerDown={
          inModal
            ? (e) => {
                const container = modalPanRef.current;
                if (!container) return;
                dragStateRef.current = {
                  active: true,
                  startX: e.clientX,
                  startY: e.clientY,
                  scrollLeft: container.scrollLeft,
                  scrollTop: container.scrollTop,
                };
              }
            : undefined
        }
        onPointerMove={
          inModal
            ? (e) => {
                const container = modalPanRef.current;
                if (!dragStateRef.current.active || !container) return;
                container.scrollLeft =
                  dragStateRef.current.scrollLeft -
                  (e.clientX - dragStateRef.current.startX);
                container.scrollTop =
                  dragStateRef.current.scrollTop -
                  (e.clientY - dragStateRef.current.startY);
              }
            : undefined
        }
        onPointerUp={
          inModal
            ? () => {
                dragStateRef.current.active = false;
              }
            : undefined
        }
        onPointerCancel={
          inModal
            ? () => {
                dragStateRef.current.active = false;
              }
            : undefined
        }
        className={`overflow-auto overscroll-contain p-4 flex ${
          inModal
            ? "min-h-0 flex-1 cursor-grab active:cursor-grabbing items-start"
            : "max-h-96 items-start"
        }`}
      >
        <div
          style={{
            transform: `scale(${zoom})`,
            transformOrigin: "top center",
          }}
          className={
            inModal
              ? "mx-auto shrink-0 min-w-fit transition-transform duration-150 motion-reduce:transition-none [&_svg]:mx-auto [&_svg]:h-auto [&_svg]:max-w-none"
              : "mx-auto shrink-0 min-w-fit transition-transform duration-150 motion-reduce:transition-none [&_svg]:mx-auto [&_svg]:max-w-full [&_svg]:h-auto"
          }
          dangerouslySetInnerHTML={{
            __html: hasCurrentSvg ? (renderResult.svg ?? "") : effectiveSvg,
          }}
        />
      </div>
    );
  };

  return (
    <>
      <div className="my-3 mx-auto w-full overflow-hidden rounded-2xl border border-[#E5EEFF] dark:border-white/[0.1] bg-white dark:bg-[#12151C]">
        {/* Header Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5EEFF]/80 dark:border-white/[0.08] bg-[#F8FAFC] dark:bg-white/[0.03] px-3 py-1.5 select-none">
          <div className="flex min-w-0 items-center gap-1.5">
            <GitBranch
              aria-hidden="true"
              className="h-3.5 w-3.5 shrink-0 text-[#4F46E5] dark:text-[#818CF8]"
            />
            <span className="truncate text-[11px] font-semibold text-[#0B1C30] dark:text-[#EFF0F6]">
              {headerLabel}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            {/* Chuyển đổi Sơ đồ <-> Mã nguồn */}
            <div
              role="group"
              aria-label="Chế độ xem sơ đồ Mermaid"
              className="inline-flex items-center rounded-lg border border-black/[0.07] dark:border-white/[0.1] bg-white dark:bg-[#161922] p-0.5 text-[10.5px]"
            >
              <button
                type="button"
                onClick={() => setViewMode("diagram")}
                className={`cursor-pointer rounded-md px-2 py-0.5 font-medium transition-colors focus-visible:outline-2 focus-visible:outline-[#4F46E5] ${
                  viewMode === "diagram"
                    ? "bg-[#4F46E5] text-white"
                    : "text-[#5E5C6E] dark:text-neutral-300 hover:text-[#0B1C30] dark:hover:text-white"
                }`}
              >
                Sơ đồ
              </button>
              <button
                type="button"
                onClick={() => setViewMode("code")}
                className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-0.5 font-medium transition-colors focus-visible:outline-2 focus-visible:outline-[#4F46E5] ${
                  viewMode === "code"
                    ? "bg-[#4F46E5] text-white"
                    : "text-[#5E5C6E] dark:text-neutral-300 hover:text-[#0B1C30] dark:hover:text-white"
                }`}
              >
                <Code2 aria-hidden="true" className="h-2.5 w-2.5" />
                <span>Mã</span>
              </button>
            </div>

            {viewMode === "diagram" && effectiveSvg && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    setZoom((z) => Math.max(MIN_ZOOM, +(z - ZOOM_STEP).toFixed(2)))
                  }
                  disabled={zoom <= MIN_ZOOM}
                  title="Thu nhỏ"
                  aria-label="Thu nhỏ sơ đồ"
                  className="hidden @[360px]/sidebar:flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-[#5E5C6E] dark:text-[#9DA3AF] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-[#4F46E5]"
                >
                  <ZoomOut aria-hidden="true" className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setZoom((z) => Math.min(MAX_ZOOM, +(z + ZOOM_STEP).toFixed(2)))
                  }
                  disabled={zoom >= MAX_ZOOM}
                  title="Phóng to"
                  aria-label="Phóng to sơ đồ"
                  className="hidden @[360px]/sidebar:flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-[#5E5C6E] dark:text-[#9DA3AF] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-[#4F46E5]"
                >
                  <ZoomIn aria-hidden="true" className="h-3 w-3" />
                </button>
              </>
            )}

            <button
              type="button"
              onClick={handleCopy}
              title={copied ? "Đã chép mã Mermaid" : "Sao chép mã nguồn"}
              aria-label={copied ? "Đã chép mã Mermaid" : "Sao chép mã Mermaid"}
              className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-[#5E5C6E] dark:text-[#9DA3AF] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] hover:text-[#0B1C30] dark:hover:text-white focus-visible:outline-2 focus-visible:outline-[#4F46E5]"
            >
              {copied ? (
                <Check
                  aria-hidden="true"
                  className="h-3 w-3 text-emerald-600 dark:text-emerald-400"
                />
              ) : (
                <Copy aria-hidden="true" className="h-3 w-3" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setIsExpanded(true)}
              title="Mở rộng sơ đồ toàn màn hình"
              aria-label="Mở rộng sơ đồ toàn màn hình"
              className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-[#5E5C6E] dark:text-[#9DA3AF] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] hover:text-[#4F46E5] dark:hover:text-[#A5B4FC] focus-visible:outline-2 focus-visible:outline-[#4F46E5]"
            >
              <Maximize2 aria-hidden="true" className="h-3 w-3" />
            </button>
          </div>
        </div>

        {/* Body */}
        {viewMode === "code" ? (
          <pre className="max-h-72 overflow-auto overscroll-contain bg-slate-950 p-3 font-mono text-[11.5px] leading-relaxed text-slate-100 select-text">
            <code>{code}</code>
          </pre>
        ) : (
          renderDiagramSurface(false)
        )}
      </div>

      {/* Modal Mở rộng (Zoom + Pan thoải mái trên khung rộng) */}
      <ModalShell
        isOpen={isExpanded}
        onClose={() => setIsExpanded(false)}
        size="xl"
        noPadding
        labelledBy={modalTitleId}
        className="w-[94vw] h-[85dvh]"
      >
        <div className="flex h-full min-h-0 flex-col p-5">
          <ModalHeader
            titleId={modalTitleId}
            title={headerLabel}
            subtitle="Kéo thả vùng sơ đồ để di chuyển hoặc điều chỉnh thu phóng"
            onClose={() => setIsExpanded(false)}
          />

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#E5EEFF] dark:border-white/[0.08] pb-2.5 select-none">
            <div className="inline-flex items-center rounded-xl border border-black/[0.07] dark:border-white/[0.1] bg-[#F8FAFC] dark:bg-white/[0.04] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setViewMode("diagram")}
                className={`cursor-pointer rounded-lg px-3 py-1 font-semibold transition-colors ${
                  viewMode === "diagram"
                    ? "bg-[#4F46E5] text-white"
                    : "text-[#5E5C6E] dark:text-neutral-300"
                }`}
              >
                Sơ đồ trực quan
              </button>
              <button
                type="button"
                onClick={() => setViewMode("code")}
                className={`cursor-pointer rounded-lg px-3 py-1 font-semibold transition-colors ${
                  viewMode === "code"
                    ? "bg-[#4F46E5] text-white"
                    : "text-[#5E5C6E] dark:text-neutral-300"
                }`}
              >
                Mã nguồn
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              {viewMode === "diagram" && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      setZoom((z) =>
                        Math.max(MIN_ZOOM, +(z - ZOOM_STEP).toFixed(2)),
                      )
                    }
                    disabled={zoom <= MIN_ZOOM}
                    aria-label="Thu nhỏ"
                    className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-[#E5EEFF] dark:border-white/[0.1] hover:border-[#4F46E5] disabled:opacity-40"
                  >
                    <ZoomOut aria-hidden="true" className="h-3.5 w-3.5" />
                  </button>
                  <span className="min-w-12 text-center text-xs font-semibold tabular-nums">
                    {Math.round(zoom * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setZoom((z) =>
                        Math.min(MAX_ZOOM, +(z + ZOOM_STEP).toFixed(2)),
                      )
                    }
                    disabled={zoom >= MAX_ZOOM}
                    aria-label="Phóng to"
                    className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-[#E5EEFF] dark:border-white/[0.1] hover:border-[#4F46E5] disabled:opacity-40"
                  >
                    <ZoomIn aria-hidden="true" className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setZoom(1)}
                    aria-label="Đặt lại tỷ lệ 100%"
                    title="Đặt lại 100%"
                    className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-[#E5EEFF] dark:border-white/[0.1] hover:border-[#4F46E5]"
                  >
                    <RotateCcw aria-hidden="true" className="h-3.5 w-3.5" />
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#E5EEFF] dark:border-white/[0.1] px-3 py-1.5 text-xs font-semibold hover:border-[#4F46E5]"
              >
                {copied ? (
                  <>
                    <Check aria-hidden="true" className="h-3.5 w-3.5 text-emerald-600" />
                    <span>Đã chép</span>
                  </>
                ) : (
                  <>
                    <Copy aria-hidden="true" className="h-3.5 w-3.5" />
                    <span>Sao chép mã</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="mt-3 flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-[#E5EEFF] dark:border-white/[0.1] bg-[#F8FAFC]/50 dark:bg-[#0D1017]">
            {viewMode === "code" ? (
              <pre className="h-full overflow-auto overscroll-contain bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-100 select-text">
                <code>{code}</code>
              </pre>
            ) : (
              renderDiagramSurface(true)
            )}
          </div>
        </div>
      </ModalShell>
    </>
  );
}
