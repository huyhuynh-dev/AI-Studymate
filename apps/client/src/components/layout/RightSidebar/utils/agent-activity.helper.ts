export interface ActivityPartLike {
  type?: string;
  toolName?: string;
  toolCallId?: string;
  state?: string;
  text?: string;
  reasoning?: string;
  input?: Record<string, any>;
  output?: Record<string, any>;
}

const COLLAPSIBLE_ACTIVITY_TOOLS = new Set([
  "searchDocumentChunks",
  "searchDocuments",
  "getDocumentSectionOrPages",
  "inspectDocumentImage",
  "getNoteContent",
  "getQuizContent",
  "getDeckCards",
  "searchWorkspaceResources",
  "searchInternet",
  "extractWebPage",
  "generateIllustrationImage",
  "getDocumentsFullContent",
  "getConversationDocumentsMetadata",
]);

const LEGACY_STATUS_MAP: Record<string, string> = {
  "preparing flashcard request": "Đang chuẩn bị tạo bộ thẻ Flashcard…",
  "preparing summary request": "Đang chuẩn bị tạo bản tóm tắt…",
  "preparing quiz request": "Đang chuẩn bị tạo bài kiểm tra…",
  "searching document chunks": "Đang tìm kiếm đoạn trích trong tài liệu…",
  "searching documents": "Đang tra cứu tài liệu…",
  "searching internet": "Đang tìm kiếm thông tin trên Internet…",
  "extracting web page": "Đang đọc sâu nội dung trang web…",
};

export function resolvePartToolName(part: ActivityPartLike | null | undefined): string {
  if (!part || typeof part.type !== "string") return "";
  if (part.type === "dynamic-tool") {
    return typeof part.toolName === "string" ? part.toolName : "";
  }
  if (part.type.startsWith("tool-")) {
    return part.type.slice("tool-".length);
  }
  return "";
}

export function isApprovalPartState(state: unknown): boolean {
  return (
    state === "approval-requested" ||
    state === "approval-responded" ||
    state === "output-denied"
  );
}

export function isCollapsibleActivityPart(part: ActivityPartLike | null | undefined): boolean {
  if (!part) return false;
  if (part.type === "reasoning") {
    const content = (part.reasoning || part.text || "").trim();
    return content.length > 0;
  }
  if (isApprovalPartState(part.state)) {
    return false;
  }
  const toolName = resolvePartToolName(part);
  return Boolean(toolName && COLLAPSIBLE_ACTIVITY_TOOLS.has(toolName));
}

export function localizeAgentActivityText(raw?: string | null): string {
  if (!raw) return "";
  const trimmed = raw.trim();
  if (!trimmed) return "";
  const exact = LEGACY_STATUS_MAP[trimmed.toLowerCase()];
  if (exact) return exact;

  // Chuẩn hóa chuỗi tiếng Anh ngắn dạng "Preparing ... request"
  const prepMatch = trimmed.match(/^preparing\s+(.+?)\s+request$/i);
  if (prepMatch) {
    const target = prepMatch[1].toLowerCase();
    if (target.includes("flashcard")) return "Đang chuẩn bị tạo bộ thẻ Flashcard…";
    if (target.includes("quiz")) return "Đang chuẩn bị tạo bài kiểm tra…";
    if (target.includes("summary") || target.includes("note")) {
      return "Đang chuẩn bị tạo bản tóm tắt…";
    }
    return "Đang chuẩn bị xử lý yêu cầu…";
  }

  return trimmed;
}

export type MessageRenderSegment =
  | {
      kind: "activity-group";
      key: string;
      parts: ActivityPartLike[];
    }
  | {
      kind: "part";
      key: string;
      part: any;
      originalIndex: number;
    };

/**
 * Gom chuỗi các part `reasoning` và tool đọc/tra cứu liên tiếp trong cùng một lượt
 * thành một nhóm thu gọn duy nhất, bỏ qua `step-start` trung gian.
 */
export function groupMessageRenderSegments(parts: any[]): MessageRenderSegment[] {
  const segments: MessageRenderSegment[] = [];
  let activityBuffer: ActivityPartLike[] = [];
  let bufferStartIndex = 0;

  const flushBuffer = () => {
    if (activityBuffer.length === 0) return;
    segments.push({
      kind: "activity-group",
      key: `activity-group-${bufferStartIndex}`,
      parts: activityBuffer,
    });
    activityBuffer = [];
  };

  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (!part) continue;

    if (part.type === "step-start") {
      // Không ngắt nhóm các bước tra cứu khi AI chuyển step stream
      continue;
    }

    if (part.type === "reasoning" && !(part.reasoning || part.text || "").trim()) {
      // Bỏ qua part reasoning rỗng hoàn toàn
      continue;
    }

    if (isCollapsibleActivityPart(part)) {
      if (activityBuffer.length === 0) {
        bufferStartIndex = i;
      }
      activityBuffer.push(part);
      continue;
    }

    flushBuffer();
    segments.push({
      kind: "part",
      key: part.toolCallId || `part-${i}`,
      part,
      originalIndex: i,
    });
  }

  flushBuffer();
  return segments;
}

export type ActivityStepStatus = "running" | "done" | "error";

export interface ActivitySummaryInfo {
  status: ActivityStepStatus;
  headline: string;
  stepCount: number;
}

export function getSingleActivityHeadline(part: ActivityPartLike): {
  status: ActivityStepStatus;
  title: string;
} {
  if (part.type === "reasoning") {
    return { status: "done", title: "Phân tích và lập kế hoạch trả lời" };
  }

  const toolName = resolvePartToolName(part);
  const state = part.state || "input-available";
  const outputHasError =
    state === "output-available" && part.output?.error === true;
  const status: ActivityStepStatus =
    state === "output-error" || outputHasError
      ? "error"
      : state === "output-available"
        ? "done"
        : "running";

  switch (toolName) {
    case "searchDocumentChunks":
    case "searchDocuments": {
      if (status === "running") return { status, title: "Đang tìm kiếm trong tài liệu…" };
      if (status === "error") return { status, title: "Lỗi khi tra cứu tài liệu" };
      const total = Number(part.output?.totalChunks ?? 0);
      return {
        status,
        title:
          total > 0
            ? `Tìm thấy ${total} đoạn trích liên quan`
            : "Đã tra cứu tài liệu (không có đoạn khớp)",
      };
    }
    case "getDocumentSectionOrPages": {
      const fileName = part.output?.fileName || "tài liệu";
      if (status === "running") return { status, title: "Đang đọc phân đoạn tài liệu…" };
      if (status === "error") return { status, title: "Lỗi khi đọc phân đoạn tài liệu" };
      const total = Number(part.output?.totalChunks ?? 0);
      return {
        status,
        title:
          total > 0
            ? `Đã đọc ${total} đoạn từ "${fileName}"`
            : `Đã kiểm tra "${fileName}"`,
      };
    }
    case "inspectDocumentImage": {
      const ref = part.output?.imageRef || part.input?.imageRef || "ảnh";
      if (status === "running") {
        return { status, title: "Đang xem trực tiếp hình ảnh trong tài liệu…" };
      }
      if (status === "error") {
        return { status, title: "Lỗi khi kiểm tra trực tiếp hình ảnh" };
      }
      return {
        status,
        title: part.output?.found
          ? `Đã kiểm tra trực tiếp hình ảnh (${ref})`
          : `Không thể xem trực tiếp hình ảnh (${ref})`,
      };
    }
    case "getNoteContent": {
      const found = Boolean(part.output?.found);
      const noteTitle = part.output?.title || part.input?.titleQuery || "ghi chú";
      if (status === "running") return { status, title: "Đang đọc nội dung ghi chú…" };
      if (status === "error") return { status, title: "Lỗi khi đọc ghi chú" };
      return {
        status,
        title: found ? `Đã đọc ghi chú "${noteTitle}"` : "Không tìm thấy ghi chú phù hợp",
      };
    }
    case "getQuizContent": {
      const found = Boolean(part.output?.found);
      const title = part.output?.quizTitle || "bài kiểm tra";
      const ret = Number(part.output?.returnedCount ?? 0);
      const tot = Number(part.output?.totalQuestions ?? 0);
      if (status === "running") return { status, title: "Đang tải nội dung bài kiểm tra…" };
      if (status === "error") return { status, title: "Lỗi khi tải bài kiểm tra" };
      return {
        status,
        title: found ? `Đã đọc ${ret}/${tot} câu hỏi từ "${title}"` : "Không tìm thấy bài kiểm tra",
      };
    }
    case "getDeckCards": {
      const found = Boolean(part.output?.found);
      const name = part.output?.deckName || "bộ thẻ";
      const ret = Number(part.output?.returnedCount ?? 0);
      const tot = Number(part.output?.totalCards ?? 0);
      if (status === "running") return { status, title: "Đang đọc bộ thẻ Flashcard…" };
      if (status === "error") return { status, title: "Lỗi khi đọc bộ thẻ Flashcard" };
      return {
        status,
        title: found ? `Đã đọc ${ret}/${tot} thẻ từ "${name}"` : "Không tìm thấy bộ thẻ Flashcard",
      };
    }
    case "searchWorkspaceResources": {
      const total = Number(part.output?.totalResults ?? 0);
      if (status === "running") return { status, title: "Đang tìm tài nguyên StudyMate…" };
      if (status === "error") return { status, title: "Lỗi khi tìm tài nguyên workspace" };
      return { status, title: `Tìm thấy ${total} tài nguyên trong không gian học` };
    }
    case "searchInternet": {
      const total = Number(part.output?.totalResults ?? 0);
      if (status === "running") return { status, title: "Đang tìm kiếm thông tin trên Internet…" };
      if (status === "error") return { status, title: "Lỗi khi tìm kiếm Internet" };
      return {
        status,
        title:
          total > 0
            ? `Đã tra cứu ${total} nguồn từ Internet`
            : "Đã tìm kiếm Internet (không có kết quả)",
      };
    }
    case "extractWebPage": {
      const total = Number(part.output?.totalSuccess ?? 0);
      if (status === "running") return { status, title: "Đang đọc chi tiết trang web…" };
      if (status === "error") return { status, title: "Lỗi khi đọc trang web" };
      return {
        status,
        title:
          total > 0
            ? `Đã đọc chi tiết ${total} trang web`
            : "Không thể bóc tách trang web",
      };
    }
    case "generateIllustrationImage": {
      if (status === "running") {
        return { status, title: "Đang tạo hình ảnh minh họa bằng AI…" };
      }
      if (status === "error") {
        return { status, title: "Lỗi khi tạo hình ảnh AI" };
      }
      return {
        status,
        title: part.output?.found
          ? `Đã tạo hình ảnh minh họa (${part.output?.imageRef || "gen"})`
          : "Không thể tạo hình ảnh minh họa",
      };
    }
    case "getDocumentsFullContent": {
      const total = Number(part.output?.totalDocuments ?? 0);
      if (status === "running") return { status, title: "Đang đọc toàn bộ nội dung tài liệu…" };
      if (status === "error") return { status, title: "Lỗi khi đọc nội dung tài liệu" };
      return {
        status,
        title:
          total > 0
            ? `Đã nạp toàn bộ nội dung ${total} tài liệu`
            : "Đã kiểm tra tài liệu",
      };
    }
    case "getConversationDocumentsMetadata": {
      const total = Number(part.output?.totalDocuments ?? 0);
      const ready = Number(part.output?.readyDocumentsCount ?? 0);
      if (status === "running") return { status, title: "Đang kiểm tra danh sách tài liệu…" };
      if (status === "error") return { status, title: "Lỗi khi kiểm tra danh sách tài liệu" };
      return { status, title: `Đã kiểm tra ${total} tài liệu (${ready} sẵn sàng)` };
    }
    default:
      return { status, title: localizeAgentActivityText(toolName) || "Đang xử lý…" };
  }
}

export function summarizeActivityGroup(parts: ActivityPartLike[]): ActivitySummaryInfo {
  if (parts.length === 1) {
    const single = getSingleActivityHeadline(parts[0]);
    return {
      status: single.status,
      headline: single.title,
      stepCount: 1,
    };
  }

  const headlines = parts.map(getSingleActivityHeadline);
  const runningItem = [...headlines].reverse().find((h) => h.status === "running");
  if (runningItem) {
    return {
      status: "running",
      headline: `${runningItem.title} (${parts.length} bước)`,
      stepCount: parts.length,
    };
  }

  const errorCount = headlines.filter((h) => h.status === "error").length;
  if (errorCount === headlines.length) {
    return {
      status: "error",
      headline: `Không thể hoàn tất ${parts.length} bước tra cứu`,
      stepCount: parts.length,
    };
  }

  const toolSteps = parts.filter((p) => p.type !== "reasoning").length;
  const hasReasoning = parts.some((p) => p.type === "reasoning");
  const webToolsCount = parts.filter((p) => {
    const name = resolvePartToolName(p);
    return name === "searchInternet" || name === "extractWebPage";
  }).length;
  const docToolsCount = parts.filter((p) => {
    const name = resolvePartToolName(p);
    return (
      name === "searchDocumentChunks" ||
      name === "searchDocuments" ||
      name === "getDocumentSectionOrPages" ||
      name === "inspectDocumentImage" ||
      name === "getDocumentsFullContent" ||
      name === "getConversationDocumentsMetadata"
    );
  }).length;

  const summaryBits: string[] = [];
  if (hasReasoning && toolSteps > 0) {
    summaryBits.push("Đã phân tích");
  }
  if (docToolsCount > 0) {
    summaryBits.push(`tra cứu tài liệu (${docToolsCount})`);
  }
  if (webToolsCount > 0) {
    summaryBits.push(`tìm trên web (${webToolsCount})`);
  }

  const headline =
    summaryBits.length > 0
      ? `${summaryBits.join(" · ")} (${parts.length} bước)`
      : `Đã thực hiện ${parts.length} bước xử lý`;

  return {
    status: "done",
    headline,
    stepCount: parts.length,
  };
}
