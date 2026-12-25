export type VisualStreamPhase = "streaming-incomplete" | "ready";

/**
 * Kiểm tra khối SVG đã đóng thẻ đầy đủ khi AI đang stream để tránh nháy lỗi cú pháp.
 */
export function analyzeSvgBlockState(
  code: string,
  isMessageStreaming: boolean,
): VisualStreamPhase {
  const trimmed = code.trim();
  if (!trimmed) return "streaming-incomplete";
  const hasOpening = /<svg\b[^>]*>/i.test(trimmed);
  const hasClosing = /<\/svg>\s*$/i.test(trimmed);
  if (hasOpening && hasClosing) {
    return "ready";
  }
  return isMessageStreaming ? "streaming-incomplete" : "ready";
}

/**
 * Kiểm tra khối HTML tương tác (`html-preview`) đã đủ cơ bản khi đang stream.
 */
export function analyzeHtmlBlockState(
  code: string,
  isMessageStreaming: boolean,
): VisualStreamPhase {
  const trimmed = code.trim();
  if (!trimmed) return "streaming-incomplete";
  if (!isMessageStreaming) return "ready";

  const hasDocClose = /<\/html>\s*$/i.test(trimmed);
  const hasBodyClose = /<\/body>/i.test(trimmed);
  const hasScriptOpen = (trimmed.match(/<script\b/gi) ?? []).length;
  const hasScriptClose = (trimmed.match(/<\/script>/gi) ?? []).length;
  const hasStyleOpen = (trimmed.match(/<style\b/gi) ?? []).length;
  const hasStyleClose = (trimmed.match(/<\/style>/gi) ?? []).length;

  if (hasScriptOpen > hasScriptClose || hasStyleOpen > hasStyleClose) {
    return "streaming-incomplete";
  }
  if (/<html\b/i.test(trimmed) && !hasDocClose) {
    return "streaming-incomplete";
  }
  if (/<body\b/i.test(trimmed) && !hasBodyClose) {
    return "streaming-incomplete";
  }
  if (!/>\s*$/.test(trimmed)) {
    return "streaming-incomplete";
  }
  return "ready";
}

/**
 * Bọc HTML/CSS/JS của AI vào tài liệu cô lập tuyệt đối với CSP nghiêm ngặt
 * và bridge auto-resize chiều cao an toàn qua `postMessage`.
 * Chỉ chạy bên trong `<iframe sandbox="allow-scripts">` (KHÔNG có `allow-same-origin`).
 */
export function buildSandboxedHtmlSrcDoc(
  rawHtml: string,
  options: { isDark: boolean; frameId: string; enableResize?: boolean },
): string {
  const enableResize = options.enableResize !== false;
  const cspMeta =
    `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data: https:; font-src data:;">`;
  const baseStyle = `<style>
    html, body {
      margin: 0;
      padding: 12px;
      max-width: 100%;
      overflow-x: auto;
      font-family: Inter, system-ui, -apple-system, sans-serif;
      background: ${options.isDark ? "#0d1017" : "#ffffff"};
      color: ${options.isDark ? "#eff0f6" : "#0b1c30"};
      box-sizing: border-box;
    }
    *, *::before, *::after { box-sizing: border-box; }
  </style>`;
  const hostWidthSyncScript = `<script>
    (function () {
      window.addEventListener("message", function (e) {
        if (!e || !e.data || e.data.type !== "studymate:host-width") return;
        var w = Number(e.data.width);
        if (!Number.isFinite(w) || w <= 0) return;
        if (window.innerWidth > w + 8) {
          var px = Math.round(w) + "px";
          document.documentElement.style.width = px;
          document.documentElement.style.maxWidth = px;
          if (document.body) {
            document.body.style.width = px;
            document.body.style.maxWidth = px;
            document.body.style.margin = "0";
          }
        }
      });
    })();
  </script>`;
  const resizeScript = enableResize
    ? `<script>
    (function () {
      var frameId = ${JSON.stringify(options.frameId)};
      function reportHeight() {
        var h = document.body
          ? Math.ceil(Math.max(document.body.scrollHeight, document.body.offsetHeight, document.body.getBoundingClientRect().height))
          : 0;
        if (h <= 0) return;
        try {
          parent.postMessage({ type: "studymate:html-preview-height", frameId: frameId, height: h }, "*");
        } catch (e) {}
      }
      window.addEventListener("load", reportHeight);
      if (typeof ResizeObserver !== "undefined" && document.body) {
        new ResizeObserver(reportHeight).observe(document.body);
      }
      setTimeout(reportHeight, 120);
      setTimeout(reportHeight, 500);
    })();
  </script>\n${hostWidthSyncScript}`
    : hostWidthSyncScript;

  const trimmed = rawHtml.trim();
  const isFullDoc = /<!doctype html/i.test(trimmed) || /<html\b/i.test(trimmed);

  if (isFullDoc) {
    let doc = trimmed;
    if (/<head\b[^>]*>/i.test(doc)) {
      doc = doc.replace(/<head\b[^>]*>/i, (match) => `${match}\n${cspMeta}\n${baseStyle}`);
    } else {
      doc = doc.replace(/<html\b[^>]*>/i, (match) => `${match}\n<head>${cspMeta}${baseStyle}</head>`);
    }
    if (!resizeScript) return doc;
    if (/<\/body>/i.test(doc)) {
      return doc.replace(/<\/body>/i, `${resizeScript}\n</body>`);
    }
    return `${doc}\n${resizeScript}`;
  }

  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  ${cspMeta}
  ${baseStyle}
</head>
<body>
${trimmed}
${resizeScript}
</body>
</html>`;
}
