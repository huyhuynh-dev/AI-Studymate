"use client";

import React, { useId, useMemo } from "react";
import { ArrowUpRight, BookOpen, CheckCircle2, Loader2 } from "lucide-react";
import { useWordAgent } from "@/contexts/WordAgentContext";
import { StudyMateAiIcon } from "@/components/ui/StudyMateAiIcon";
import {
  extractCitationsMap,
  sanitizeStreamingCitations,
  type CitationBadgeMeta,
} from "@/lib/citation-parser";
import { ASSISTANT_NAME } from "../constants";
import { useSidebarPopoverCoordinator } from "../hooks/useSidebarPopoverCoordinator";
import type { AgentStatusEvent, ChatMessage } from "../types";
import {
  groupMessageRenderSegments,
  isApprovalPartState,
  localizeAgentActivityText,
  resolvePartToolName,
} from "../utils/agent-activity.helper";
import {
  buildAssetsByProxyUrlMap,
  extractAssetsMap,
  rewriteInlineAssetMarkdown,
} from "../utils/chat-asset.helper";
import { parseBackgroundJobCompletionMessage } from "../utils/job-completion-card.helper";
import { AgentActivityGroup } from "./AgentActivityGroup";
import { ArtifactActionCard } from "./ArtifactActionCard";
import { AskUserQuestionCard } from "./AskUserQuestionCard";
import { CanvasArtifactCard } from "./canvas/CanvasArtifactCard";
import { ChatImageViewer } from "./ChatImageViewer";
import { MarkdownRenderer } from "./MarkdownRenderer";
import { MermaidDiagramBlock } from "./MermaidDiagramBlock";
import { MessageActions } from "./MessageActions";
import { MutationResultCard } from "./MutationResultCard";
import { SourcesDrawer } from "./SourcesDrawer";
import { ToolApprovalCard } from "./ToolApprovalCard";
import { WordToolStatusCard } from "./WordToolStatusCard";

interface AiMessageProps {
  message: ChatMessage;
  isStreaming?: boolean;
  isLastAssistantMessage?: boolean;
  liveAgentStatus?: AgentStatusEvent | null;
  onAddToolOutput?: (params: {
    tool: string;
    toolCallId: string;
    output: unknown;
  }) => void;
  onApproveTool?: (params: {
    id: string;
    approved: boolean;
    reason?: string;
  }) => void;
  onUndoAction?: (actionLogId: string) => Promise<void>;
  onOpenSummary?: (summaryId: string) => void;
  onOpenFlashcardDeck?: (deckId: string) => void;
  onOpenQuiz?: (quizId: string) => void;
  onOpenCanvas?: (artifactId: string) => void;
  onPromoteToCanvas?: (payload: {
    messageId: string;
    title: string;
    content: string;
  }) => void;
}

const MUTATION_TOOLS = new Set([
  "manageNotes",
  "manageFlashcards",
  "manageQuiz",
  "manageEditableDocument",
  "manageWorkspaceAndJobs",
]);

const WORD_TOOLS = new Set([
  "superdoc_inspect",
  "superdoc_perform_action",
  "superdoc_stream_text",
  "superdoc_api_search",
  "superdoc_api_call",
]);

export const AiMessage = React.memo(function AiMessage({
  message,
  isStreaming = false,
  isLastAssistantMessage = false,
  liveAgentStatus = null,
  onAddToolOutput,
  onApproveTool,
  onUndoAction,
  onOpenSummary,
  onOpenFlashcardDeck,
  onOpenQuiz,
  onOpenCanvas,
  onPromoteToCanvas,
}: AiMessageProps) {
  const { focusDocumentReviewBanner } = useWordAgent();
  const { activePopover, activeCitationKey, openPopover, closePopover } =
    useSidebarPopoverCoordinator();
  const sourcesDrawerKey = useId();
  const isSourcesDrawerOpen =
    activePopover === "sources-drawer" &&
    activeCitationKey === sourcesDrawerKey;
  const parts = message.parts;

  // Chuẩn hóa parts để hỗ trợ cả định dạng phẳng lẫn lồng nhau
  const normalizedParts = useMemo(() => {
    if (!parts || parts.length === 0) return [];
    if (
      parts.length > 0 &&
      (parts[0] as any)?.role &&
      Array.isArray((parts[0] as any)?.content)
    ) {
      return (parts[0] as any).content;
    }
    return parts;
  }, [parts]);

  // Trích xuất toàn bộ text để dùng cho hành động Sao chép
  const fullText = useMemo(() => {
    if (normalizedParts && normalizedParts.length > 0) {
      return normalizedParts
        .filter((p: any) => p.type === "text" || typeof p.text === "string")
        .map((p: any) => p.text || "")
        .join("\n\n");
    }
    return message.content || "";
  }, [normalizedParts, message.content]);

  // Kiểm tra xem message có ít nhất một part có thể hiển thị nội dung hay không
  const hasDisplayableParts = useMemo(() => {
    if (!normalizedParts || normalizedParts.length === 0) return false;
    return normalizedParts.some(
      (p: any) =>
        (p.type === "text" && typeof p.text === "string" && p.text.trim().length > 0) ||
        p.type === "reasoning" ||
        (typeof p.type === "string" && p.type.startsWith("tool-")) ||
        p.type === "dynamic-tool" ||
        p.type === "tool-invocation" ||
        p.type === "source",
    );
  }, [normalizedParts]);

  const citationMap = useMemo(() => extractCitationsMap(message), [message]);
  const assetsMap = useMemo(() => extractAssetsMap(message), [message]);
  const assetsByUrl = useMemo(
    () => buildAssetsByProxyUrlMap(assetsMap),
    [assetsMap],
  );
  const assetsList = useMemo(
    () => Array.from(assetsMap.values()),
    [assetsMap],
  );

  // Đánh số tuần tự [1], [2]... cho tất cả text parts của message
  const { formattedParts, formattedContentFallback, allCitedList } = useMemo(() => {
    const allocatedNumbers = new Map<string, number>();
    const citedList: CitationBadgeMeta[] = [];
    let nextDisplayIndex = 1;

    const formatText = (raw: string) => {
      const withResolvedAssets = rewriteInlineAssetMarkdown(
        raw || "",
        assetsMap,
        isStreaming,
      );
      const sanitized = sanitizeStreamingCitations(withResolvedAssets, false);
      const normalized = sanitized.replace(/\]\s*\[(?=[cw]\d)/gi, "] [");
      return normalized.replace(
        /\[\s*([cw]\d+(?:\s*,\s*[cw]\d+)*)\s*\]/gi,
        (_fullMatch, innerGroup: string) => {
          const ids = innerGroup
            .split(",")
            .map((s) => s.trim().toLowerCase())
            .filter((s) => /^[cw]\d+$/.test(s));

          if (ids.length === 0) return _fullMatch;

          const badges = ids.map((id) => {
            let displayNum = allocatedNumbers.get(id);
            if (!displayNum) {
              displayNum = nextDisplayIndex++;
              allocatedNumbers.set(id, displayNum);

              const item = citationMap.get(id);
              const sourceType = id.startsWith("w") ? "web" : "document";

              citedList.push({
                displayNumber: displayNum,
                citationId: id,
                sourceType: item?.sourceType || (sourceType as any),
                item,
              });
            }

            return `[${displayNum}](#citation-${id})`;
          });

          return badges.join(" ");
        },
      );
    };

    if (!hasDisplayableParts) {
      return {
        formattedParts: null,
        formattedContentFallback: formatText(message.content || ""),
        allCitedList: citedList,
      };
    }

    const partsWithFormattedText = normalizedParts.map((p: any) => {
      if (p.type === "text" || typeof p.text === "string") {
        return {
          ...p,
          _formattedText: formatText(p.text || ""),
        };
      }
      return p;
    });

    return {
      formattedParts: partsWithFormattedText,
      formattedContentFallback: null,
      allCitedList: citedList,
    };
  }, [message, normalizedParts, hasDisplayableParts, citationMap, assetsMap, isStreaming]);

  const segments = useMemo(
    () =>
      hasDisplayableParts
        ? groupMessageRenderSegments(formattedParts || normalizedParts)
        : [],
    [hasDisplayableParts, formattedParts, normalizedParts],
  );

  const hasRunningTool = normalizedParts.some(
    (p: any) =>
      typeof p?.type === "string" &&
      p.type.startsWith("tool-") &&
      (p.state === "input-streaming" || p.state === "input-available"),
  );
  const lastNormalizedPart =
    normalizedParts.length > 0
      ? normalizedParts[normalizedParts.length - 1]
      : null;
  const isActivelyStreamingText = Boolean(
    lastNormalizedPart &&
      (lastNormalizedPart.type === "text" ||
        typeof lastNormalizedPart.text === "string") &&
      String(lastNormalizedPart.text || "").trim().length > 0,
  );
  const showStreamingStatusPill = Boolean(
    isStreaming && !hasRunningTool && !isActivelyStreamingText,
  );
  const localizedStreamingLabel =
    localizeAgentActivityText(liveAgentStatus?.label) ||
    "Đang tổng hợp câu trả lời…";

  const renderTextWithOptionalJobCard = (rawContent: string, key?: string | number) => {
    const jobInfo = parseBackgroundJobCompletionMessage(rawContent);
    if (!jobInfo) {
      return (
        <MarkdownRenderer
          key={key}
          content={rawContent}
          citationMap={citationMap}
          assetsByUrl={assetsByUrl}
          isStreaming={isStreaming}
        />
      );
    }

    return (
      <div key={key} className="space-y-1.5">
        {jobInfo.cleanMessage && (
          <MarkdownRenderer
            content={jobInfo.cleanMessage}
            citationMap={citationMap}
            assetsByUrl={assetsByUrl}
            isStreaming={isStreaming}
          />
        )}
        <ArtifactActionCard
          kind={jobInfo.kind}
          status="ready"
          title={jobInfo.title}
          count={jobInfo.count}
          summaryId={jobInfo.summaryId}
          deckId={jobInfo.deckId}
          quizId={jobInfo.quizId}
          onOpenSummary={onOpenSummary}
          onOpenFlashcardDeck={onOpenFlashcardDeck}
          onOpenQuiz={onOpenQuiz}
        />
      </div>
    );
  };

  return (
    <div className="group/ai-msg space-y-2 select-text">
      {/* Tên trợ lý (Canvas mở, bỏ badge thừa) */}
      <div className="flex items-center gap-2 select-none">
        <StudyMateAiIcon variant="full" className="h-5.5 w-5.5 shrink-0" />
        <span className="text-xs font-bold font-heading text-[#0B1C30] dark:text-[#EFF0F6]">
          {ASSISTANT_NAME}
        </span>
        {message.timestamp && (
          <span className="ml-auto tabular-nums text-[10.5px] font-medium text-[#777587] dark:text-neutral-500">
            {message.timestamp}
          </span>
        )}
      </div>

      {/* Nội dung trình bày trực tiếp trên Canvas mở (Borderless Stream) */}
      <div className="space-y-3 text-[13.5px] @[640px]/sidebar:text-[14px] leading-[1.68] text-[#0B1C30] dark:text-[#EFF0F6]">
        {hasDisplayableParts ? (
          segments.map((segment) => {
            if (segment.kind === "activity-group") {
              return <AgentActivityGroup key={segment.key} parts={segment.parts} />;
            }

            const { part, originalIndex } = segment;

            if (part.type === "text" || typeof part.text === "string") {
              return renderTextWithOptionalJobCard(
                part._formattedText || part.text || "",
                originalIndex,
              );
            }

            if (part.type === "file" && typeof part.url === "string" && String(part.mediaType || "").startsWith("image/")) {
              return (
                <ChatImageViewer
                  key={originalIndex}
                  src={part.url}
                  alt={part.filename || "Hình ảnh đính kèm"}
                />
              );
            }

            if (part.type === "source") {
              return (
                <div
                  key={originalIndex}
                  className="flex w-full items-center justify-between gap-2 rounded-xl border border-[#E5EEFF] dark:border-white/[0.08] bg-[#F8F9FF] dark:bg-white/[0.03] px-3 py-2 text-xs font-semibold text-[#4F46E5] dark:text-[#818CF8]"
                >
                  <div className="flex min-w-0 items-center gap-1.5">
                    <BookOpen aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{part.title || part.url}</span>
                  </div>
                  {part.url && (
                    <a
                      href={part.url}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={`Mở nguồn ${part.title || part.url}`}
                      className="shrink-0 rounded hover:text-[#3525CD] focus-visible:outline-2 focus-visible:outline-[#4F46E5]"
                    >
                      <ArrowUpRight aria-hidden="true" className="h-3.5 w-3.5" />
                    </a>
                  )}
                </div>
              );
            }

            const toolName = resolvePartToolName(part);

            if (toolName && isApprovalPartState(part.state)) {
              const approvalId = String(
                part.approval?.id || part.approvalId || part.toolCallId || "",
              );
              if (approvalId && onApproveTool) {
                return (
                  <ToolApprovalCard
                    key={originalIndex}
                    toolName={toolName}
                    approvalId={approvalId}
                    state={part.state}
                    input={
                      part.input && typeof part.input === "object"
                        ? (part.input as Record<string, unknown>)
                        : undefined
                    }
                    approved={
                      typeof part.approval?.approved === "boolean"
                        ? part.approval.approved
                        : undefined
                    }
                    reason={
                      typeof part.approval?.reason === "string"
                        ? part.approval.reason
                        : undefined
                    }
                    diffPreview={
                      typeof part.output?.diffPreview === "string"
                        ? part.output.diffPreview
                        : undefined
                    }
                    riskReason={
                      typeof part.output?.riskReason === "string"
                        ? part.output.riskReason
                        : undefined
                    }
                    onApprove={onApproveTool}
                  />
                );
              }
            }

            if (toolName === "askUserQuestion") {
              return (
                <AskUserQuestionCard
                  key={part.toolCallId || originalIndex}
                  part={part}
                  onAddToolOutput={onAddToolOutput}
                />
              );
            }

            if (toolName === "createDocumentSummary") {
              const state: string = part.state || "input-available";
              const status =
                state === "input-streaming" || state === "input-available"
                  ? "running"
                  : state === "output-error"
                    ? "error"
                    : "ready";
              if (
                status === "ready" &&
                (part.output?.status === "needs_clarification" ||
                  part.output?.status === "empty_workspace")
              ) {
                return null;
              }
              return (
                <ArtifactActionCard
                  key={originalIndex}
                  kind="summary"
                  status={status}
                  title={part.output?.title || "Bản tóm tắt tài liệu"}
                  summaryId={part.output?.summaryId || ""}
                  onOpenSummary={onOpenSummary}
                />
              );
            }

            if (toolName === "createFlashcards") {
              const state: string = part.state || "input-available";
              const status =
                state === "input-streaming" || state === "input-available"
                  ? "running"
                  : state === "output-error"
                    ? "error"
                    : "ready";
              if (
                status === "ready" &&
                (part.output?.status === "needs_clarification" ||
                  part.output?.status === "empty_workspace")
              ) {
                return null;
              }
              return (
                <ArtifactActionCard
                  key={originalIndex}
                  kind="flashcards"
                  status={status}
                  title={part.output?.deckName || "Bộ thẻ Flashcard mới"}
                  count={part.output?.savedCount ?? 0}
                  targetKind={
                    part.output?.targetKind === "deck" ? "deck" : "new"
                  }
                  types={Array.isArray(part.output?.types) ? part.output.types : []}
                  deckId={part.output?.deckId || ""}
                  onOpenFlashcardDeck={onOpenFlashcardDeck}
                />
              );
            }

            if (toolName === "createQuiz") {
              const state: string = part.state || "input-available";
              const status =
                state === "input-streaming" || state === "input-available"
                  ? "running"
                  : state === "output-error"
                    ? "error"
                    : "ready";
              if (
                status === "ready" &&
                (part.output?.status === "needs_clarification" ||
                  part.output?.status === "empty_workspace")
              ) {
                return null;
              }
              return (
                <ArtifactActionCard
                  key={originalIndex}
                  kind="quiz"
                  status={status}
                  title={part.output?.title || "Đề kiểm tra mới"}
                  count={part.output?.questionCount ?? 0}
                  difficulty={part.output?.difficulty || "applied"}
                  source={part.output?.source || "ai"}
                  types={Array.isArray(part.output?.types) ? part.output.types : []}
                  quizId={part.output?.quizId || ""}
                  onOpenQuiz={onOpenQuiz}
                />
              );
            }

            if (toolName === "manageCanvas") {
              const state: string = part.state || "input-available";
              const out =
                part.output && typeof part.output === "object"
                  ? (part.output as Record<string, unknown>)
                  : undefined;
              const inp =
                part.input && typeof part.input === "object"
                  ? (part.input as Record<string, unknown>)
                  : undefined;
              const action = String(out?.action ?? inp?.action ?? "create");
              if (action === "get") {
                return null;
              }
              const status =
                state === "input-streaming" || state === "input-available"
                  ? "running"
                  : state === "output-error" || out?.ok === false
                    ? "error"
                    : "ready";
              const rawKind = String(out?.kind ?? inp?.kind ?? "document");
              const kind =
                rawKind === "code" ||
                rawKind === "html" ||
                rawKind === "svg" ||
                rawKind === "mermaid"
                  ? rawKind
                  : "document";
              return (
                <CanvasArtifactCard
                  key={part.toolCallId || originalIndex}
                  artifactId={
                    typeof out?.artifactId === "string"
                      ? out.artifactId
                      : typeof inp?.artifactId === "string"
                        ? inp.artifactId
                        : undefined
                  }
                  title={String(out?.title ?? inp?.title ?? "Canvas mới")}
                  kind={kind}
                  language={
                    typeof out?.language === "string"
                      ? out.language
                      : typeof inp?.language === "string"
                        ? inp.language
                        : null
                  }
                  versionNumber={
                    typeof out?.versionNumber === "number"
                      ? out.versionNumber
                      : undefined
                  }
                  changeSummary={
                    typeof out?.changeSummary === "string"
                      ? out.changeSummary
                      : typeof inp?.changeSummary === "string"
                        ? inp.changeSummary
                        : null
                  }
                  previewSnippet={
                    typeof out?.previewSnippet === "string"
                      ? out.previewSnippet
                      : undefined
                  }
                  status={status}
                  errorMessage={
                    typeof out?.message === "string" ? out.message : undefined
                  }
                  onOpenCanvas={onOpenCanvas}
                />
              );
            }

            if (WORD_TOOLS.has(toolName)) {
              return (
                <WordToolStatusCard
                  key={originalIndex}
                  toolName={toolName}
                  part={part}
                  onFocusDocumentReview={focusDocumentReviewBanner}
                />
              );
            }

            if (MUTATION_TOOLS.has(toolName)) {
              return (
                <MutationResultCard
                  key={originalIndex}
                  toolName={toolName}
                  state={String(part.state || "input-available")}
                  input={
                    part.input && typeof part.input === "object"
                      ? (part.input as Record<string, unknown>)
                      : undefined
                  }
                  output={
                    part.output && typeof part.output === "object"
                      ? (part.output as Record<string, unknown>)
                      : undefined
                  }
                  onOpenSummary={onOpenSummary}
                  onOpenFlashcardDeck={onOpenFlashcardDeck}
                  onOpenQuiz={onOpenQuiz}
                  onOpenDocument={(docId) => {
                    if (typeof window !== "undefined") {
                      window.dispatchEvent(
                        new CustomEvent("studymate:open-document", {
                          detail: { documentId: docId },
                        }),
                      );
                    }
                  }}
                  onUndoAction={onUndoAction}
                />
              );
            }

            if (part.type === "tool-invocation") {
              const invocation = part.toolInvocation;
              return (
                <div
                  key={originalIndex}
                  className="my-2 rounded-xl border border-[#E5EEFF] dark:border-white/[0.08] bg-[#F8F9FF] dark:bg-white/[0.03] p-2.5 text-xs text-[#464555] dark:text-neutral-300"
                >
                  <span className="font-semibold text-[#0B1C30] dark:text-white">
                    Công cụ: {invocation?.toolName}
                  </span>
                  <div className="text-[11px] text-[#777587]">
                    Trạng thái: {invocation?.state}
                  </div>
                </div>
              );
            }

            // Hỗ trợ sẵn tool asset (hình ảnh / sơ đồ Mermaid) do AI Agents trả về trong tương lai
            if (part.output && typeof part.output === "object") {
              const out = part.output as Record<string, unknown>;
              if (typeof out.mermaidDiagram === "string" && out.mermaidDiagram.trim()) {
                return (
                  <MermaidDiagramBlock
                    key={originalIndex}
                    code={out.mermaidDiagram}
                    title={typeof out.title === "string" ? out.title : undefined}
                    isStreaming={isStreaming}
                  />
                );
              }
              if (typeof out.imageUrl === "string" && out.imageUrl.trim()) {
                return (
                  <ChatImageViewer
                    key={originalIndex}
                    src={out.imageUrl}
                    alt={typeof out.alt === "string" ? out.alt : undefined}
                    caption={typeof out.caption === "string" ? out.caption : undefined}
                  />
                );
              }
            }

            return null;
          })
        ) : (
          renderTextWithOptionalJobCard(
            formattedContentFallback || message.content || "",
          )
        )}

        {/* Bullets bổ trợ nếu có */}
        {message.bullets && message.bullets.length > 0 && (
          <ul className="space-y-2">
            {message.bullets.map((b, i) => (
              <li key={i} className="flex items-start gap-2">
                <CheckCircle2
                  aria-hidden="true"
                  className="mt-0.5 h-4 w-4 shrink-0 text-[#4F46E5]"
                />
                <p>
                  <span className="font-bold text-[#0B1C30] dark:text-white">
                    {b.title}
                  </span>{" "}
                  <span>{b.desc}</span>
                </p>
              </li>
            ))}
          </ul>
        )}

        {showStreamingStatusPill && (
          <div className="flex items-center gap-2 py-1 text-xs text-[#5E5C6E] dark:text-[#9DA3AF] select-none">
            <Loader2
              aria-hidden="true"
              className="h-3.5 w-3.5 shrink-0 animate-spin motion-reduce:animate-none text-[#4F46E5]"
            />
            <span>{localizedStreamingLabel}</span>
          </div>
        )}

        {!isStreaming &&
          !showStreamingStatusPill &&
          fullText.toLowerCase().includes("studymate-asset:") &&
          (!formattedParts ||
            formattedParts.every((p: any) =>
              p.type === "text" || typeof p.text === "string"
                ? !String(p._formattedText || "").trim()
                : !String(p.type || "").startsWith("tool-") ||
                  p.type === "tool-searchDocumentChunks" ||
                  p.type === "tool-getDocumentSectionOrPages",
            )) &&
          !(message.bullets && message.bullets.length > 0) && (
            <p className="rounded-xl border border-amber-200/70 dark:border-amber-500/20 bg-amber-50/70 dark:bg-amber-500/10 px-3 py-2 text-xs text-amber-900 dark:text-amber-200">
              Chưa thể hiển thị hình ảnh minh họa do ảnh chưa được tạo hoặc truy
              xuất thành công. Bạn hãy thử diễn đạt yêu cầu cụ thể hơn nhé.
            </p>
          )}

        {message.citation && (
          <div className="flex w-full items-center gap-1.5 rounded-xl border border-[#E5EEFF] dark:border-white/[0.08] bg-[#F8FAFC] dark:bg-white/[0.03] px-3 py-2 text-xs font-medium text-[#464555] dark:text-[#CBD5E1]">
            <BookOpen aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-[#4F46E5]" />
            <span className="truncate">{message.citation}</span>
          </div>
        )}
      </div>

      <MessageActions
        content={fullText}
        alwaysVisible={isLastAssistantMessage}
        sourcesCount={allCitedList.length || assetsList.length}
        isSourcesOpen={isSourcesDrawerOpen}
        onOpenInCanvas={
          onPromoteToCanvas && !isStreaming && fullText.trim().length >= 280
            ? () => {
                const firstLine = String(fullText)
                  .split("\n")
                  .map((line: string) => line.replace(/^#+\s*/, "").trim())
                  .find((line: string) => line.length > 0);
                const derivedTitle = (firstLine || "Bản nháp từ trò chuyện").slice(
                  0,
                  80,
                );
                onPromoteToCanvas({
                  messageId: message.id,
                  title: derivedTitle,
                  content: fullText,
                });
              }
            : undefined
        }
        onToggleSources={() => {
          if (isSourcesDrawerOpen) {
            closePopover("sources-drawer");
          } else {
            openPopover("sources-drawer", sourcesDrawerKey);
          }
        }}
      />

      {allCitedList.length > 0 || assetsList.length > 0 ? (
        <SourcesDrawer
          drawerKey={sourcesDrawerKey}
          citedList={allCitedList}
          relatedAssets={assetsList}
        />
      ) : null}
    </div>
  );
});

AiMessage.displayName = "AiMessage";
