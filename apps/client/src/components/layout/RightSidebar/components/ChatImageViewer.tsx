"use client";

import React, { useState } from "react";
import Lightbox from "yet-another-react-lightbox";
import Zoom from "yet-another-react-lightbox/plugins/zoom";
import Captions from "yet-another-react-lightbox/plugins/captions";
import "yet-another-react-lightbox/styles.css";
import "yet-another-react-lightbox/plugins/captions.css";
import { Download, ExternalLink, ImageOff, Maximize2, RotateCw } from "lucide-react";

export interface ChatImageViewerProps {
  src?: string;
  alt?: string;
  title?: string;
  caption?: string;
  sourceKind?: "document" | "web" | "generated";
  sourceUrl?: string;
  sourceDomain?: string;
}

function isSafeImageUrl(rawUrl?: string): boolean {
  if (!rawUrl || typeof rawUrl !== "string") return false;
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("/")) return true;
  return /^(https?:\/\/|blob:|data:image\/)/i.test(trimmed);
}

interface InnerImageCardProps {
  src: string;
  alt: string;
  caption: string;
  sourceKind?: "document" | "web" | "generated";
  sourceUrl?: string;
  sourceDomain?: string;
  onRetry: () => void;
}

function InnerImageCard({
  src,
  alt,
  caption,
  sourceKind,
  sourceUrl,
  sourceDomain,
  onRetry,
}: InnerImageCardProps) {
  const [status, setStatus] = useState<"loading" | "loaded" | "error">(
    "loading",
  );
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);

  const handleDownload = async () => {
    try {
      const response = await fetch(src);
      if (!response.ok) throw new Error("fetch failed");
      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = objectUrl;
      a.download = alt
        ? `${alt.slice(0, 40).replace(/[^a-zA-Z0-9_-]/g, "_")}.png`
        : "studymate-image.png";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(objectUrl);
    } catch {
      window.open(src, "_blank", "noopener,noreferrer");
    }
  };

  if (status === "error") {
    return (
      <figure className="my-3 mx-auto max-w-[min(100%,480px)] rounded-2xl border border-[#E5EEFF] dark:border-white/[0.1] bg-[#F8FAFC] dark:bg-white/[0.03] p-4 text-xs text-[#5E5C6E] dark:text-[#9DA3AF]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ImageOff
              aria-hidden="true"
              className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400"
            />
            <span>Không thể tải hình ảnh minh họa</span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#E5EEFF] dark:border-white/[0.1] bg-white dark:bg-[#12151C] px-2.5 py-1 text-[11px] font-semibold text-[#0B1C30] dark:text-white hover:border-[#4F46E5]/50 hover:text-[#4F46E5] focus-visible:outline-2 focus-visible:outline-[#4F46E5]"
            >
              <RotateCw aria-hidden="true" className="h-3 w-3" />
              <span>Thử lại</span>
            </button>
            <a
              href={src}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Mở đường dẫn ảnh gốc"
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-[#4F46E5] dark:text-[#A5B4FC] hover:underline focus-visible:outline-2 focus-visible:outline-[#4F46E5]"
            >
              <ExternalLink aria-hidden="true" className="h-3 w-3" />
              <span>Mở link</span>
            </a>
          </div>
        </div>
        {caption && (
          <figcaption className="mt-2 text-[11px] opacity-80">
            {caption}
          </figcaption>
        )}
      </figure>
    );
  }

  return (
    <>
      <figure className="group/img my-3 mx-auto flex w-fit min-w-[min(100%,clamp(180px,45cqi,240px))] max-w-[min(100%,clamp(220px,68cqi,480px))] flex-col overflow-hidden rounded-2xl border border-[#E5EEFF] dark:border-white/[0.1] bg-[#F8FAFC] dark:bg-[#0D1017]">
        <div
          className={`relative flex items-center justify-center ${
            status === "loading" ? "min-h-32" : ""
          }`.trim()}
        >
          {status === "loading" && (
            <div
              aria-label="Đang tải hình ảnh…"
              className="absolute inset-0 flex items-center justify-center bg-[#F1F5F9] dark:bg-white/[0.04] animate-pulse motion-reduce:animate-none"
            >
              <span className="text-[11px] font-medium text-[#777587] dark:text-[#9DA3AF]">
                Đang tải hình ảnh…
              </span>
            </div>
          )}

          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={src}
            alt={alt || caption || "Hình minh họa từ StudyMate AI"}
            loading="lazy"
            decoding="async"
            onLoad={() => setStatus("loaded")}
            onError={() => setStatus("error")}
            onClick={() => status === "loaded" && setIsLightboxOpen(true)}
            className={`max-h-64 @[560px]/sidebar:max-h-80 @[800px]/sidebar:max-h-[380px] w-auto h-auto max-w-full object-contain transition-opacity duration-200 motion-reduce:transition-none ${
              status === "loaded"
                ? "cursor-zoom-in opacity-100"
                : "opacity-0"
            }`}
          />

          {status === "loaded" && (
            <div className="absolute right-2 top-2 flex items-center gap-1 rounded-xl border border-black/[0.08] bg-white/90 dark:bg-[#12151C]/90 backdrop-blur-md p-1 shadow-sm opacity-0 group-hover/img:opacity-100 group-focus-within/img:opacity-100 [@media(pointer:coarse)]:opacity-100 transition-opacity duration-150">
              <button
                type="button"
                onClick={() => setIsLightboxOpen(true)}
                title="Phóng to toàn màn hình"
                aria-label="Phóng to hình ảnh"
                className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-[#464555] dark:text-neutral-200 hover:bg-black/[0.06] dark:hover:bg-white/[0.1] hover:text-[#4F46E5] focus-visible:outline-2 focus-visible:outline-[#4F46E5]"
              >
                <Maximize2 aria-hidden="true" className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => void handleDownload()}
                title="Tải ảnh về máy"
                aria-label="Tải hình ảnh về máy"
                className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-[#464555] dark:text-neutral-200 hover:bg-black/[0.06] dark:hover:bg-white/[0.1] hover:text-[#4F46E5] focus-visible:outline-2 focus-visible:outline-[#4F46E5]"
              >
                <Download aria-hidden="true" className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>

        {caption || (sourceKind === "web" && sourceUrl) || sourceKind === "generated" ? (
          <figcaption
            className={`flex w-0 min-w-full gap-1.5 border-t border-[#E5EEFF]/75 dark:border-white/[0.06] px-3 py-1.5 text-[11px] leading-snug text-[#5E5C6E] dark:text-[#9DA3AF] ${
              sourceKind === "web" && sourceUrl
                ? "flex-col @[420px]/sidebar:flex-row @[420px]/sidebar:items-center @[420px]/sidebar:justify-between @[420px]/sidebar:gap-2"
                : "flex-row items-center justify-between gap-2"
            }`}
          >
            <span className="min-w-0 flex-1 line-clamp-2 break-words">{caption}</span>
            {sourceKind === "web" && sourceUrl ? (
              <a
                href={sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex shrink-0 self-start @[420px]/sidebar:self-auto items-center gap-1 font-medium text-[#4F46E5] dark:text-[#A5B4FC] hover:underline"
              >
                <ExternalLink aria-hidden="true" className="h-2.5 w-2.5" />
                <span>{sourceDomain || "Nguồn web"}</span>
              </a>
            ) : sourceKind === "generated" ? (
              <span className="shrink-0 rounded-full bg-[#EEF2FF] dark:bg-[#4F46E5]/20 px-2 py-0.5 text-[10px] font-semibold text-[#4F46E5] dark:text-[#A5B4FC]">
                AI
              </span>
            ) : null}
          </figcaption>
        ) : null}
      </figure>

      <Lightbox
        open={isLightboxOpen}
        close={() => setIsLightboxOpen(false)}
        plugins={[Zoom, Captions]}
        slides={[
          {
            src,
            alt: alt || caption || "Hình minh họa",
            title: caption || alt || undefined,
          },
        ]}
        zoom={{ scrollToZoom: true, maxZoomPixelRatio: 5 }}
        styles={{
          container: { backgroundColor: "rgba(0, 0, 0, 0.94)" },
          slide: { paddingTop: 48, paddingBottom: 16 },
        }}
      />
    </>
  );
}

/**
 * Hiển thị hình ảnh / biểu đồ tĩnh trong luồng chat AI:
 * hỗ trợ shimmer loading, xử lý lỗi có nút Thử lại, caption và Lightbox phóng to/tải xuống.
 */
export function ChatImageViewer({
  src,
  alt = "",
  title,
  caption,
  sourceKind,
  sourceUrl,
  sourceDomain,
}: ChatImageViewerProps) {
  const [retryCount, setRetryCount] = useState(0);

  if (!src || !isSafeImageUrl(src)) {
    return null;
  }

  const resolvedCaption = (caption || title || alt || "").trim();
  const effectiveSrc =
    retryCount > 0 && !src.startsWith("data:") && !src.startsWith("blob:")
      ? `${src}${src.includes("?") ? "&" : "?"}_r=${retryCount}`
      : src;

  return (
    <InnerImageCard
      key={`${src}-${retryCount}`}
      src={effectiveSrc}
      alt={alt}
      caption={resolvedCaption}
      sourceKind={sourceKind}
      sourceUrl={sourceUrl}
      sourceDomain={sourceDomain}
      onRetry={() => setRetryCount((c) => c + 1)}
    />
  );
}
