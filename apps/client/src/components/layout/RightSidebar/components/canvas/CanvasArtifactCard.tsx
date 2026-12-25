"use client";

import React from "react";
import {
  AlertCircle,
  ArrowUpRight,
  Code2,
  FileText,
  GitBranch,
  Globe,
  Loader2,
  Shapes,
} from "lucide-react";
import type { CanvasArtifactKind } from "@/types/canvas";

export interface CanvasArtifactCardProps {
  artifactId?: string;
  title: string;
  kind?: CanvasArtifactKind;
  language?: string | null;
  versionNumber?: number;
  changeSummary?: string | null;
  previewSnippet?: string;
  status?: "running" | "ready" | "error";
  errorMessage?: string;
  onOpenCanvas?: (artifactId: string) => void;
}

const KIND_META: Record<
  CanvasArtifactKind,
  { label: string; icon: React.ComponentType<{ className?: string }> }
> = {
  document: { label: "Tài liệu Canvas", icon: FileText },
  code: { label: "Mã nguồn", icon: Code2 },
  html: { label: "Giao diện HTML", icon: Globe },
  svg: { label: "Sơ đồ SVG", icon: Shapes },
  mermaid: { label: "Sơ đồ Mermaid", icon: GitBranch },
};

function cleanCardSnippet(raw: string, kind: CanvasArtifactKind): string {
  if (!raw) return "";
  if (kind !== "document") return raw;
  return raw
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?/g, " ")
    .replace(/(^|\s)#{1,6}\s+/g, "$1")
    .replace(/\|/g, " ")
    .replace(/[*_`~>]/g, "")
    .replace(/\$\$?/g, "")
    .replace(/\[[cw]\d+(?:\s*,\s*[cw]\d+)*\]/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function CanvasArtifactCard({
  artifactId,
  title,
  kind = "document",
  language,
  versionNumber,
  changeSummary,
  previewSnippet,
  status = "ready",
  errorMessage,
  onOpenCanvas,
}: CanvasArtifactCardProps) {
  const meta = KIND_META[kind] ?? KIND_META.document;
  const KindIcon = meta.icon;
  const canOpen = status === "ready" && Boolean(artifactId) && Boolean(onOpenCanvas);
  const displaySnippet = previewSnippet ? cleanCardSnippet(previewSnippet, kind) : "";

  return (
    <div
      className={`my-2.5 overflow-hidden rounded-2xl border transition-[border-color,background-color,box-shadow] duration-150 ${
        status === "error"
          ? "border-rose-200 dark:border-rose-900/50 bg-rose-50/70 dark:bg-rose-950/20"
          : "border-[#E5EEFF] dark:border-white/[0.1] bg-white/90 dark:bg-[#161922] hover:border-[#4F46E5]/45 dark:hover:border-[#818CF8]/45 shadow-2xs"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5">
        <div className="flex min-w-[160px] flex-1 items-center gap-2.5">
          <div
            className={`flex h-8.5 w-8.5 shrink-0 items-center justify-center rounded-xl ${
              status === "error"
                ? "bg-rose-100 dark:bg-rose-900/40 text-rose-600 dark:text-rose-300"
                : "bg-[#EEF2FF] dark:bg-indigo-500/15 text-[#4F46E5] dark:text-[#818CF8]"
            }`}
          >
            {status === "running" ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : status === "error" ? (
              <AlertCircle className="h-4 w-4" aria-hidden="true" />
            ) : (
              <KindIcon className="h-4 w-4" aria-hidden="true" />
            )}
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="truncate text-[13px] font-semibold font-heading text-[#0B1C30] dark:text-[#EFF0F6]">
                {title || "Canvas mới"}
              </span>
              {versionNumber && status === "ready" && (
                <span className="shrink-0 rounded-full bg-[#EEF2FF] dark:bg-indigo-500/20 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-[#4F46E5] dark:text-[#A5B4FC]">
                  v{versionNumber}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5 text-[11px] text-[#777587] dark:text-[#9DA3AF] truncate">
              <span>
                {status === "running"
                  ? "Đang soạn trên Canvas…"
                  : status === "error"
                    ? errorMessage || "Không thể tạo Canvas"
                    : language
                      ? `${meta.label} · ${language}`
                      : meta.label}
              </span>
              {status === "ready" && changeSummary && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="truncate">{changeSummary}</span>
                </>
              )}
            </div>
          </div>
        </div>

        {canOpen && (
          <button
            type="button"
            onClick={() => artifactId && onOpenCanvas?.(artifactId)}
            className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full bg-[#4F46E5] hover:bg-[#4338CA] px-3 py-1.5 text-[11.5px] font-semibold text-white shadow-2xs transition-[background-color,transform] duration-150 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4F46E5]"
          >
            <span>Mở Canvas</span>
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      {status === "ready" && displaySnippet && (
        <div className="border-t border-[#E5EEFF]/70 dark:border-white/[0.06] bg-[#F8FAFC]/80 dark:bg-white/[0.02] px-3.5 py-2.5 text-[11.5px] leading-[1.5] text-[#5E5C6E] dark:text-neutral-400">
          <p className="line-clamp-2 overflow-hidden">{displaySnippet}</p>
        </div>
      )}
    </div>
  );
}
