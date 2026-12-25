"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Prism as SyntaxHighlighter } from "react-syntax-highlighter";
import { vscDarkPlus } from "react-syntax-highlighter/dist/esm/styles/prism";
import { Code2, Columns2, Eye, Pencil } from "lucide-react";
import { useThemePreference } from "@/contexts/ThemePreferenceProvider";
import type { CanvasArtifactKind } from "@/types/canvas";
import { MermaidDiagramBlock } from "../MermaidDiagramBlock";
import { SvgDiagramBlock } from "../SvgDiagramBlock";

export interface CodeArtifactEngineProps {
  kind: Exclude<CanvasArtifactKind, "document">;
  language?: string | null;
  value: string;
  editable?: boolean;
  zoomPercent?: number;
  onChange: (nextValue: string) => void;
}

/**
 * Dựng HTML cô lập tuyệt đối cho Canvas (khung full-bleed riêng, không dùng `resizeScript`
 * và không inject `padding` vào `html` để tránh lệch/cắt thẻ `<main>` của HTML đầy đủ).
 * Chỉ chạy trong `<iframe sandbox="allow-scripts">` (TUYỆT ĐỐI KHÔNG gắn `allow-same-origin`).
 */
function buildFullBleedSandboxedHtml(
  rawHtml: string,
  isDark: boolean,
): string {
  const cspMeta =
    `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data: https:; font-src data:;">`;
  const resetStyle = `<style>
    html { width: 100%; margin: 0; padding: 0; }
    body { width: 100%; margin: 0; box-sizing: border-box; }
    *, *::before, *::after { box-sizing: border-box; }
  </style>`;
  // Khắc phục lỗi Chromium OOPIF báo innerWidth gấp đôi CSS px của iframe sandbox thiếu allow-same-origin
  // và đồng bộ mức Zoom an toàn qua postMessage (không reload srcDoc khi resize/zoom)
  const hostWidthSyncScript = `<script>
    (function () {
      var hostW = 0;
      var currentZoom = 1;
      function applyLayout() {
        if (!document.body) return;
        document.body.style.zoom = currentZoom !== 1 ? String(currentZoom) : "";
        if (hostW > 0 && window.innerWidth > hostW + 8) {
          var px = Math.round(hostW / currentZoom) + "px";
          document.documentElement.style.width = px;
          document.documentElement.style.maxWidth = px;
          document.body.style.width = px;
          document.body.style.maxWidth = px;
          document.body.style.margin = "0";
        } else {
          document.documentElement.style.width = "100%";
          document.documentElement.style.maxWidth = "100%";
          document.body.style.width = "100%";
          document.body.style.maxWidth = "100%";
        }
      }
      window.addEventListener("message", function (e) {
        if (!e || !e.data) return;
        if (e.data.type === "studymate:zoom") {
          var z = Number(e.data.zoom);
          if (Number.isFinite(z) && z >= 0.5 && z <= 2.5) {
            currentZoom = z;
            applyLayout();
          }
          return;
        }
        if (e.data.type === "studymate:host-width") {
          var w = Number(e.data.width);
          if (Number.isFinite(w) && w > 0) {
            hostW = w;
            applyLayout();
          }
        }
      });
    })();
  </script>`;
  const trimmed = rawHtml.trim();
  const isFullDoc = /<!doctype html/i.test(trimmed) || /<html\b/i.test(trimmed);

  if (isFullDoc) {
    let doc = trimmed;
    if (/<head\b[^>]*>/i.test(doc)) {
      doc = doc.replace(
        /<head\b[^>]*>/i,
        (match) => `${match}\n${cspMeta}\n${resetStyle}`,
      );
    } else {
      doc = doc.replace(
        /<html\b[^>]*>/i,
        (match) => `${match}\n<head>${cspMeta}${resetStyle}</head>`,
      );
    }
    return /<\/body>/i.test(doc)
      ? doc.replace(/<\/body>/i, `${hostWidthSyncScript}\n</body>`)
      : `${doc}\n${hostWidthSyncScript}`;
  }

  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  ${cspMeta}
  <style>
    html, body {
      width: 100%;
      margin: 0;
      padding: 16px;
      font-family: Inter, system-ui, -apple-system, sans-serif;
      background: ${isDark ? "#0d1017" : "#ffffff"};
      color: ${isDark ? "#eff0f6" : "#0b1c30"};
      box-sizing: border-box;
    }
    *, *::before, *::after { box-sizing: border-box; }
  </style>
</head>
<body>
${trimmed}
${hostWidthSyncScript}
</body>
</html>`;
}

export default function CodeArtifactEngine({
  kind,
  language,
  value,
  editable = true,
  zoomPercent = 100,
  onChange,
}: CodeArtifactEngineProps) {
  const { resolvedTheme } = useThemePreference();
  const isDark = resolvedTheme === "dark";
  const supportsPreview = kind === "html" || kind === "svg" || kind === "mermaid";
  const [mode, setMode] = useState<"preview" | "code" | "edit" | "split">(
    supportsPreview ? "preview" : "code",
  );
  const iframeRef = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    const el = iframeRef.current;
    if (!el || kind !== "html" || (mode !== "preview" && mode !== "split")) {
      return;
    }
    el.contentWindow?.postMessage(
      { type: "studymate:zoom", zoom: zoomPercent / 100 },
      "*",
    );
  }, [kind, mode, zoomPercent]);

  useEffect(() => {
    const el = iframeRef.current;
    if (!el || kind !== "html" || (mode !== "preview" && mode !== "split")) {
      return;
    }
    const syncWidth = () => {
      const w = Math.round(el.getBoundingClientRect().width);
      if (w > 0) {
        el.contentWindow?.postMessage(
          { type: "studymate:host-width", width: w },
          "*",
        );
      }
    };
    syncWidth();
    const ro = new ResizeObserver(syncWidth);
    ro.observe(el);
    return () => ro.disconnect();
  }, [kind, mode]);

  const htmlSrcDoc = useMemo(() => {
    if (kind !== "html" || (mode !== "preview" && mode !== "split")) return "";
    return buildFullBleedSandboxedHtml(value, isDark);
  }, [isDark, kind, mode, value]);

  const syntaxLang =
    language ||
    (kind === "mermaid"
      ? "markdown"
      : kind === "svg"
        ? "xml"
        : kind === "html"
          ? "html"
          : "text");

  const renderPreviewPane = () => {
    if (kind === "html") {
      return (
        <iframe
          ref={iframeRef}
          title="Xem trước HTML tương tác (Sandbox)"
          srcDoc={htmlSrcDoc}
          sandbox="allow-scripts"
          referrerPolicy="no-referrer"
          onLoad={() => {
            const el = iframeRef.current;
            if (!el) return;
            const w = Math.round(el.getBoundingClientRect().width);
            if (w > 0) {
              el.contentWindow?.postMessage(
                { type: "studymate:host-width", width: w },
                "*",
              );
            }
            el.contentWindow?.postMessage(
              { type: "studymate:zoom", zoom: zoomPercent / 100 },
              "*",
            );
          }}
          className="block h-full w-full border-0 bg-white dark:bg-[#0D1017]"
        />
      );
    }
    if (kind === "svg") {
      return (
        <div className="flex h-full w-full items-center justify-center overflow-auto p-6">
          <div style={{ zoom: `${zoomPercent}%` }}>
            <SvgDiagramBlock code={value} />
          </div>
        </div>
      );
    }
    if (kind === "mermaid") {
      return (
        <div className="flex h-full w-full items-center justify-center overflow-auto p-6">
          <div style={{ zoom: `${zoomPercent}%` }}>
            <MermaidDiagramBlock code={value} />
          </div>
        </div>
      );
    }
    return null;
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-white dark:bg-[#12151C]">
      {/* Thanh chuyển chế độ đơn (không lồng header thứ 2) */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[#E5EEFF] dark:border-white/[0.08] bg-[#F8FAFC] dark:bg-white/[0.02] px-4 py-1.5 select-none">
        <div
          role="group"
          aria-label="Chế độ hiển thị Canvas mã nguồn"
          className="inline-flex items-center rounded-lg border border-black/[0.07] dark:border-white/[0.1] bg-white dark:bg-[#161922] p-0.5 text-[11px]"
        >
          {supportsPreview && (
            <button
              type="button"
              onClick={() => setMode("preview")}
              className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-1 font-medium transition-colors ${
                mode === "preview"
                  ? "bg-[#4F46E5] text-white"
                  : "text-[#5E5C6E] dark:text-neutral-300 hover:text-[#0B1C30] dark:hover:text-white"
              }`}
            >
              <Eye className="h-3 w-3" aria-hidden="true" />
              <span>Xem trước</span>
            </button>
          )}
          {supportsPreview && editable && (
            <button
              type="button"
              onClick={() => setMode("split")}
              className={`hidden xl:inline-flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-1 font-medium transition-colors ${
                mode === "split"
                  ? "bg-[#4F46E5] text-white"
                  : "text-[#5E5C6E] dark:text-neutral-300 hover:text-[#0B1C30] dark:hover:text-white"
              }`}
            >
              <Columns2 className="h-3 w-3" aria-hidden="true" />
              <span>Chia đôi</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setMode("code")}
            className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-1 font-medium transition-colors ${
              mode === "code"
                ? "bg-[#4F46E5] text-white"
                : "text-[#5E5C6E] dark:text-neutral-300 hover:text-[#0B1C30] dark:hover:text-white"
            }`}
          >
            <Code2 className="h-3 w-3" aria-hidden="true" />
            <span>Mã nguồn</span>
          </button>
          {editable && (
            <button
              type="button"
              onClick={() => setMode("edit")}
              className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-1 font-medium transition-colors ${
                mode === "edit"
                  ? "bg-[#4F46E5] text-white"
                  : "text-[#5E5C6E] dark:text-neutral-300 hover:text-[#0B1C30] dark:hover:text-white"
              }`}
            >
              <Pencil className="h-3 w-3" aria-hidden="true" />
              <span>Chỉnh sửa</span>
            </button>
          )}
        </div>

        <span className="font-mono text-[11px] uppercase tracking-wide text-[#777587] dark:text-[#9DA3AF]">
          {language || kind}
        </span>
      </div>

      {/* Vùng nội dung */}
      {mode === "preview" && (
        <div className="min-h-0 flex-1 overflow-hidden">
          {renderPreviewPane()}
        </div>
      )}

      {mode === "split" && (
        <div className="grid min-h-0 flex-1 grid-cols-2 divide-x divide-[#E5EEFF] dark:divide-white/[0.08] overflow-hidden">
          <div className="min-h-0 overflow-hidden p-3">
            <textarea
              value={value}
              onChange={(e) => onChange(e.target.value)}
              spellCheck={false}
              aria-label="Trình soạn thảo mã nguồn Canvas"
              style={{ fontSize: `${Math.round((12 * zoomPercent) / 100 * 10) / 10}px` }}
              className="h-full w-full resize-none rounded-xl border border-[#E5EEFF] dark:border-white/[0.1] bg-[#F8FAFC] dark:bg-[#0B0E14] p-3.5 font-mono leading-relaxed text-[#0B1C30] dark:text-[#E2E8F0] focus:border-[#4F46E5] focus:outline-none"
            />
          </div>
          <div className="min-h-0 overflow-hidden">{renderPreviewPane()}</div>
        </div>
      )}

      {mode === "code" && (
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain p-4 sm:p-6">
          <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-950">
            <SyntaxHighlighter
              language={syntaxLang}
              style={vscDarkPlus}
              customStyle={{
                margin: 0,
                padding: "1rem 1.25rem",
                background: "transparent",
                fontSize: `${Math.round((12.5 * zoomPercent) / 100 * 10) / 10}px`,
                lineHeight: "1.6",
              }}
              codeTagProps={{
                style: { fontFamily: "var(--font-mono), monospace" },
              }}
            >
              {value}
            </SyntaxHighlighter>
          </div>
        </div>
      )}

      {mode === "edit" && (
        <div className="min-h-0 flex-1 overflow-hidden p-4 sm:p-6">
          <textarea
            value={value}
            onChange={(e) => onChange(e.target.value)}
            spellCheck={false}
            aria-label="Trình soạn thảo mã nguồn Canvas"
            style={{ fontSize: `${Math.round((12.5 * zoomPercent) / 100 * 10) / 10}px` }}
            className="h-full min-h-[420px] w-full resize-none rounded-2xl border border-[#E5EEFF] dark:border-white/[0.1] bg-[#F8FAFC] dark:bg-[#0B0E14] p-4 font-mono leading-relaxed text-[#0B1C30] dark:text-[#E2E8F0] focus:border-[#4F46E5] focus:outline-none"
          />
        </div>
      )}
    </div>
  );
}
