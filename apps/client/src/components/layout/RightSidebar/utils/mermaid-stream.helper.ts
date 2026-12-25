export type MermaidStreamPhase = "streaming-incomplete" | "ready";

export interface MermaidBlockAnalysis {
  phase: MermaidStreamPhase;
  diagramLabel: string;
}

const DIAGRAM_HEADERS: Array<{ pattern: RegExp; label: string }> = [
  { pattern: /^(flowchart|graph)\b/i, label: "Lưu đồ" },
  { pattern: /^sequenceDiagram\b/i, label: "Sơ đồ tuần tự" },
  { pattern: /^mindmap\b/i, label: "Sơ đồ tư duy" },
  { pattern: /^classDiagram\b/i, label: "Sơ đồ lớp" },
  { pattern: /^stateDiagram(?:-v2)?\b/i, label: "Sơ đồ trạng thái" },
  { pattern: /^erDiagram\b/i, label: "Sơ đồ quan hệ (ER)" },
  { pattern: /^gantt\b/i, label: "Biểu đồ Gantt" },
  { pattern: /^timeline\b/i, label: "Dòng thời gian" },
  { pattern: /^pie\b/i, label: "Biểu đồ tròn" },
  { pattern: /^gitGraph\b/i, label: "Nhánh Git" },
  { pattern: /^journey\b/i, label: "Hành trình người dùng" },
  { pattern: /^quadrantChart\b/i, label: "Biểu đồ 4 góc phần tư" },
  { pattern: /^xychart-beta\b/i, label: "Biểu đồ XY" },
  { pattern: /^sankey-beta\b/i, label: "Biểu đồ Sankey" },
];

const TRAILING_INCOMPLETE_TOKENS_RE = /(-->|-.->|==>|--o|--x|---|-\.-|===|::|\|)\s*$/;
const UNCLOSED_EDGE_LABEL_RE = /(?:-->|-.->|==>|--)\s*\|[^|]*$/;

function stripDirectiveAndCommentLines(code: string): string[] {
  return code
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith("%%"));
}

/**
 * Xác định nhãn tiếng Việt thân thiện cho từng loại sơ đồ Mermaid.
 */
export function detectMermaidDiagramLabel(code: string): string {
  const lines = stripDirectiveAndCommentLines(code);
  const firstLine = lines[0] ?? "";
  for (const entry of DIAGRAM_HEADERS) {
    if (entry.pattern.test(firstLine)) {
      return entry.label;
    }
  }
  return "Sơ đồ Mermaid";
}

function hasUnbalancedQuotes(line: string): boolean {
  let count = 0;
  for (let i = 0; i < line.length; i++) {
    if (line[i] === '"' && line[i - 1] !== "\\") {
      count++;
    }
  }
  return count % 2 === 1;
}

function hasUnbalancedBrackets(code: string): boolean {
  let round = 0;
  let square = 0;
  let curly = 0;
  let inQuotes = false;

  for (let i = 0; i < code.length; i++) {
    const ch = code[i];
    if (ch === '"' && code[i - 1] !== "\\") {
      inQuotes = !inQuotes;
      continue;
    }
    if (inQuotes) continue;

    if (ch === "(") round++;
    else if (ch === ")" && round > 0) round--;
    else if (ch === "[") square++;
    else if (ch === "]" && square > 0) square--;
    else if (ch === "{") curly++;
    else if (ch === "}" && curly > 0) curly--;
  }

  return inQuotes || round > 0 || square > 0 || curly > 0;
}

/**
 * Đánh giá trạng thái khối Mermaid khi đang stream để tránh hiển thị khung báo lỗi
 * trong lúc cú pháp AI đang sinh dở từng ký tự.
 */
export function analyzeMermaidBlockState(
  code: string,
  isMessageStreaming: boolean,
): MermaidBlockAnalysis {
  const diagramLabel = detectMermaidDiagramLabel(code);
  if (!isMessageStreaming) {
    return { phase: "ready", diagramLabel };
  }

  const lines = stripDirectiveAndCommentLines(code);
  if (lines.length < 2) {
    return { phase: "streaming-incomplete", diagramLabel };
  }

  const hasValidHeader = DIAGRAM_HEADERS.some((entry) =>
    entry.pattern.test(lines[0]),
  );
  if (!hasValidHeader) {
    return { phase: "streaming-incomplete", diagramLabel };
  }

  const lastLine = lines[lines.length - 1];
  if (
    TRAILING_INCOMPLETE_TOKENS_RE.test(lastLine) ||
    UNCLOSED_EDGE_LABEL_RE.test(lastLine) ||
    hasUnbalancedQuotes(lastLine) ||
    hasUnbalancedBrackets(lines.join("\n"))
  ) {
    return { phase: "streaming-incomplete", diagramLabel };
  }

  const subgraphCount = lines.filter((l) => /^subgraph\b/i.test(l)).length;
  const endCount = lines.filter((l) => /^end\s*$/i.test(l)).length;
  if (subgraphCount > endCount) {
    return { phase: "streaming-incomplete", diagramLabel };
  }

  return { phase: "ready", diagramLabel };
}

/**
 * Chuẩn hóa ID SVG hợp lệ tuyệt đối cho hàm `mermaid.render`.
 */
export function buildMermaidSvgId(seed: string): string {
  const cleaned = seed.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 24);
  return `studymate-mmd-${cleaned || "diagram"}`;
}
