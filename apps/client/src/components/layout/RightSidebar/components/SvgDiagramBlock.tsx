"use client";

import React, { useId, useMemo, useRef, useState } from "react";
import DOMPurify from "dompurify";
import {
  AlertTriangle,
  Check,
  Code2,
  Copy,
  Download,
  Loader2,
  Maximize2,
  RotateCcw,
  Shapes,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { ModalHeader, ModalShell } from "@/components/ui/ModalShell";
import { analyzeSvgBlockState } from "../utils/visual-stream.helper";

interface SvgDiagramBlockProps {
  code: string;
  isStreaming?: boolean;
  title?: string;
}

const MIN_ZOOM = 0.6;
const MAX_ZOOM = 2.4;
const ZOOM_STEP = 0.25;

/**
 * Component hiển thị đồ họa vector SVG do AI sinh ra:
 * - Sanitize chặt bằng DOMPurify (SVG profile, cấm script/foreignObject/on*).
 * - An toàn khi đang stream (chờ đóng thẻ </svg>).
 * - Hỗ trợ chuyển đổi Đồ họa <-> Mã, Zoom, Tải file .svg và Modal phóng to.
 */
export const SvgDiagramBlock = React.memo(function SvgDiagramBlock({
  code,
  isStreaming = false,
  title = "Đồ họa vector SVG",
}: SvgDiagramBlockProps) {
  const modalTitleId = useId();
  const [viewMode, setViewMode] = useState<"diagram" | "code">("diagram");
  const [zoom, setZoom] = useState(1);
  const [copied, setCopied] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const timerRef = useRef<number | null>(null);

  const phase = analyzeSvgBlockState(code, isStreaming);

  const sanitizedSvg = useMemo(() => {
    if (phase !== "ready") return null;
    if (typeof window === "undefined") return null;
    const cleaned = DOMPurify.sanitize(code.trim(), {
      USE_PROFILES: { svg: true, svgFilters: true },
      FORBID_TAGS: [
        "script",
        "iframe",
        "object",
        "embed",
        "foreignObject",
        "animate",
        "set",
      ],
      FORBID_ATTR: [
        "onerror",
        "onload",
        "onclick",
        "onmouseover",
        "onfocus",
        "onpointerover",
      ],
    });
    if (!cleaned || !/<svg\b/i.test(cleaned)) {
      return null;
    }
    return cleaned;
  }, [code, phase]);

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
    if (!sanitizedSvg) return;
    const blob = new Blob([sanitizedSvg], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "studymate-diagram.svg";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const renderSurface = (inModal: boolean) => {
    if (phase === "streaming-incomplete") {
      return (
        <div className="flex min-h-36 flex-col items-center justify-center gap-2 p-5 text-xs text-[#5E5C6E] dark:text-[#9DA3AF]">
          <Loader2
            aria-hidden="true"
            className="h-4 w-4 animate-spin motion-reduce:animate-none text-[#4F46E5]"
          />
          <span>Đang vẽ hình SVG…</span>
        </div>
      );
    }

    if (!sanitizedSvg) {
      return (
        <div className="flex flex-col items-center justify-center gap-2 p-5 text-xs text-amber-800 dark:text-amber-300">
          <div className="flex items-center gap-2 font-medium">
            <AlertTriangle aria-hidden="true" className="h-4 w-4 shrink-0" />
            <span>Chưa thể hiển thị hình SVG này</span>
          </div>
          <button
            type="button"
            onClick={() => setViewMode("code")}
            className="cursor-pointer rounded-lg border border-[#E5EEFF] dark:border-white/[0.1] bg-white dark:bg-[#12151C] px-3 py-1 text-[11px] font-semibold text-[#4F46E5] dark:text-[#A5B4FC]"
          >
            Xem mã nguồn SVG
          </button>
        </div>
      );
    }

    return (
      <div
        className={`overflow-auto overscroll-contain p-4 flex items-center justify-center ${
          inModal ? "min-h-0 flex-1" : "max-h-96"
        }`}
      >
        <div
          style={{
            transform: `scale(${zoom})`,
            transformOrigin: "center top",
          }}
          className={`block w-full transition-transform duration-150 motion-reduce:transition-none [&_svg]:block [&_svg]:mx-auto [&_svg]:w-full [&_svg]:h-auto ${
            inModal ? "[&_svg]:max-h-[75dvh]" : "[&_svg]:max-h-88"
          }`}
          dangerouslySetInnerHTML={{ __html: sanitizedSvg }}
        />
      </div>
    );
  };

  return (
    <>
      <div className="my-3 overflow-hidden rounded-2xl border border-[#E5EEFF] dark:border-white/[0.1] bg-white dark:bg-[#12151C]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5EEFF]/80 dark:border-white/[0.08] bg-[#F8FAFC] dark:bg-white/[0.03] px-3 py-1.5 select-none">
          <div className="flex min-w-0 items-center gap-1.5">
            <Shapes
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
              aria-label="Chế độ xem SVG"
              className="inline-flex items-center rounded-lg border border-black/[0.07] dark:border-white/[0.1] bg-white dark:bg-[#161922] p-0.5 text-[10.5px]"
            >
              <button
                type="button"
                onClick={() => setViewMode("diagram")}
                className={`cursor-pointer rounded-md px-2 py-0.5 font-medium transition-colors ${
                  viewMode === "diagram"
                    ? "bg-[#4F46E5] text-white"
                    : "text-[#5E5C6E] dark:text-neutral-300"
                }`}
              >
                Đồ họa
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

            {sanitizedSvg ? (
              <button
                type="button"
                onClick={handleDownload}
                title="Tải file SVG"
                aria-label="Tải file SVG"
                className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-[#5E5C6E] dark:text-[#9DA3AF] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] focus-visible:outline-2 focus-visible:outline-[#4F46E5]"
              >
                <Download aria-hidden="true" className="h-3 w-3" />
              </button>
            ) : null}

            <button
              type="button"
              onClick={handleCopy}
              title={copied ? "Đã chép mã SVG" : "Sao chép mã SVG"}
              aria-label={copied ? "Đã chép mã SVG" : "Sao chép mã SVG"}
              className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-[#5E5C6E] dark:text-[#9DA3AF] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] focus-visible:outline-2 focus-visible:outline-[#4F46E5]"
            >
              {copied ? (
                <Check aria-hidden="true" className="h-3 w-3 text-emerald-600" />
              ) : (
                <Copy aria-hidden="true" className="h-3 w-3" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setIsExpanded(true)}
              title="Phóng to hình SVG"
              aria-label="Phóng to hình SVG"
              className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-[#5E5C6E] dark:text-[#9DA3AF] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] hover:text-[#4F46E5] focus-visible:outline-2 focus-visible:outline-[#4F46E5]"
            >
              <Maximize2 aria-hidden="true" className="h-3 w-3" />
            </button>
          </div>
        </div>

        {viewMode === "code" ? (
          <pre className="max-h-72 overflow-auto overscroll-contain bg-slate-950 p-3 font-mono text-[11.5px] leading-relaxed text-slate-100 select-text">
            <code>{code}</code>
          </pre>
        ) : (
          renderSurface(false)
        )}
      </div>

      <ModalShell
        isOpen={isExpanded}
        onClose={() => setIsExpanded(false)}
        size="xl"
        noPadding
        labelledBy={modalTitleId}
        className="w-[92vw] h-[82dvh]"
      >
        <div className="flex h-full min-h-0 flex-col p-5">
          <ModalHeader
            titleId={modalTitleId}
            title={title}
            subtitle="Đồ họa vector sắc nét — phóng to hoặc tải về định dạng SVG"
            onClose={() => setIsExpanded(false)}
          />

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#E5EEFF] dark:border-white/[0.08] pb-2.5">
            <div className="inline-flex items-center rounded-xl border border-black/[0.07] dark:border-white/[0.1] bg-[#F8FAFC] dark:bg-white/[0.04] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setViewMode("diagram")}
                className={`cursor-pointer rounded-lg px-3 py-1 font-semibold ${
                  viewMode === "diagram" ? "bg-[#4F46E5] text-white" : "text-[#5E5C6E] dark:text-neutral-300"
                }`}
              >
                Đồ họa
              </button>
              <button
                type="button"
                onClick={() => setViewMode("code")}
                className={`cursor-pointer rounded-lg px-3 py-1 font-semibold ${
                  viewMode === "code" ? "bg-[#4F46E5] text-white" : "text-[#5E5C6E] dark:text-neutral-300"
                }`}
              >
                Mã nguồn
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              {viewMode === "diagram" ? (
                <>
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.max(MIN_ZOOM, +(z - ZOOM_STEP).toFixed(2)))}
                    disabled={zoom <= MIN_ZOOM}
                    aria-label="Thu nhỏ"
                    className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-[#E5EEFF] dark:border-white/[0.1] disabled:opacity-40"
                  >
                    <ZoomOut aria-hidden="true" className="h-3.5 w-3.5" />
                  </button>
                  <span className="min-w-12 text-center text-xs font-semibold tabular-nums">
                    {Math.round(zoom * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.min(MAX_ZOOM, +(z + ZOOM_STEP).toFixed(2)))}
                    disabled={zoom >= MAX_ZOOM}
                    aria-label="Phóng to"
                    className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-[#E5EEFF] dark:border-white/[0.1] disabled:opacity-40"
                  >
                    <ZoomIn aria-hidden="true" className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setZoom(1)}
                    aria-label="Đặt lại 100%"
                    className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-[#E5EEFF] dark:border-white/[0.1]"
                  >
                    <RotateCcw aria-hidden="true" className="h-3.5 w-3.5" />
                  </button>
                </>
              ) : null}
              {sanitizedSvg ? (
                <button
                  type="button"
                  onClick={handleDownload}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#E5EEFF] dark:border-white/[0.1] px-3 py-1.5 text-xs font-semibold hover:border-[#4F46E5]"
                >
                  <Download aria-hidden="true" className="h-3.5 w-3.5" />
                  <span>Tải SVG</span>
                </button>
              ) : null}
            </div>
          </div>

          <div className="mt-3 flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-[#E5EEFF] dark:border-white/[0.1] bg-[#F8FAFC]/50 dark:bg-[#0D1017]">
            {viewMode === "code" ? (
              <pre className="h-full overflow-auto overscroll-contain bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-100 select-text">
                <code>{code}</code>
              </pre>
            ) : (
              renderSurface(true)
            )}
          </div>
        </div>
      </ModalShell>
    </>
  );
});

SvgDiagramBlock.displayName = "SvgDiagramBlock";
