"use client";

import React from "react";
import {
  AlertCircle,
  ArrowUpRight,
  Brain,
  CheckCircle2,
  ChevronDown,
  FileText,
  Globe,
  Loader2,
  Lock,
  Sparkles,
} from "lucide-react";
import { useOptionalWebSourcesContext } from "@/contexts/WebSourcesContext";
import {
  isMarkdownOrPlainTextFileName,
  resolveCitationWebHtmlMeta,
} from "@/lib/web-citation-meta.helper";
import {
  getSingleActivityHeadline,
  resolvePartToolName,
  summarizeActivityGroup,
  type ActivityPartLike,
} from "../utils/agent-activity.helper";
import { MarkdownRenderer } from "./MarkdownRenderer";
import { SaveWebSourceButton } from "./SaveWebSourceButton";

interface AgentActivityGroupProps {
  parts: ActivityPartLike[];
}

function renderExpandedStepDetail(
  part: ActivityPartLike,
  webHtmlSourceById: Parameters<typeof resolveCitationWebHtmlMeta>[1],
) {
  if (part.type === "reasoning") {
    return (
      <div className="mt-1.5 border-l-2 border-[#C7D2FE] dark:border-[#4F46E5]/40 pl-2.5 text-[11.5px] leading-relaxed text-[#464555] dark:text-neutral-300">
        <MarkdownRenderer content={part.reasoning || part.text || ""} />
      </div>
    );
  }

  const toolName = resolvePartToolName(part);
  const state = part.state || "input-available";
  const isDone = state === "output-available";

  if (toolName === "searchDocumentChunks" || toolName === "searchDocuments") {
    const semanticQuery: string =
      part.input?.semanticQuery || part.output?.semanticQuery || "";
    const keywords: string[] = Array.isArray(part.input?.keywords)
      ? part.input.keywords
      : Array.isArray(part.output?.keywords)
        ? part.output.keywords
        : [];
    const sources: Array<{
      documentId: string;
      fileName: string;
      pageNumbers: number[];
      chunkCount: number;
      isWebHtml?: boolean;
      sourceUrl?: string;
      sourceDomain?: string;
    }> = Array.isArray(part.output?.sources) ? part.output.sources : [];

    if (!semanticQuery && keywords.length === 0 && (!isDone || sources.length === 0)) {
      return null;
    }

    return (
      <div className="mt-1.5 space-y-1.5 text-[11px]">
        {semanticQuery && (
          <p className="text-[#5E5C6E] dark:text-[#9DA3AF]">
            Truy vấn: <span className="italic text-[#0B1C30] dark:text-neutral-200">“{semanticQuery}”</span>
          </p>
        )}
        {keywords.length > 0 && (
          <div className="flex flex-wrap items-center gap-1">
            {keywords.map((kw, idx) => (
              <span
                key={`${kw}-${idx}`}
                className="rounded-md bg-[#EEF2FF] dark:bg-[#4F46E5]/20 px-1.5 py-0.5 text-[10px] font-semibold text-[#4F46E5] dark:text-[#818CF8]"
              >
                {kw}
              </span>
            ))}
          </div>
        )}
        {isDone && sources.length > 0 && (
          <ul className="space-y-1">
            {sources.map((src) => {
              const resolvedWeb = resolveCitationWebHtmlMeta(src, webHtmlSourceById);
              const isNoPage =
                resolvedWeb.isWebHtml || isMarkdownOrPlainTextFileName(src.fileName);
              return (
                <li
                  key={src.documentId}
                  className="flex items-center justify-between gap-2 rounded-lg border border-[#E5EEFF] dark:border-white/[0.08] bg-white dark:bg-[#12151C] px-2 py-1 text-[#464555] dark:text-neutral-300"
                >
                  <div className="flex min-w-0 items-center gap-1.5">
                    {resolvedWeb.isWebHtml ? (
                      <Globe aria-hidden="true" className="h-3 w-3 shrink-0 text-[#4F46E5]" />
                    ) : (
                      <FileText aria-hidden="true" className="h-3 w-3 shrink-0 text-[#4F46E5]" />
                    )}
                    <span className="truncate font-medium">{src.fileName}</span>
                  </div>
                  <span className="shrink-0 tabular-nums text-[10px] text-[#777587] dark:text-[#9DA3AF]">
                    {!isNoPage && src.pageNumbers?.length > 0
                      ? `Trang ${src.pageNumbers.join(", ")}`
                      : `${src.chunkCount} đoạn`}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    );
  }

  if (toolName === "getDocumentSectionOrPages") {
    const pageNumbers: number[] = Array.isArray(part.input?.pageNumbers)
      ? part.input.pageNumbers
      : [];
    const headingKeyword: string = part.input?.headingKeyword || "";
    if (pageNumbers.length === 0 && !headingKeyword) return null;
    return (
      <div className="mt-1 space-y-0.5 text-[11px] text-[#5E5C6E] dark:text-[#9DA3AF]">
        {pageNumbers.length > 0 && <p>Trang yêu cầu: Trang {pageNumbers.join(", ")}</p>}
        {headingKeyword && <p>Mục: “{headingKeyword}”</p>}
      </div>
    );
  }

  if (toolName === "getNoteContent") {
    const matchedSection: string =
      part.output?.matchedSection || part.input?.sectionKeyword || "";
    const truncated = Boolean(part.output?.truncated);
    if (!matchedSection && !(isDone && truncated)) return null;
    return (
      <div className="mt-1 space-y-0.5 text-[11px] text-[#5E5C6E] dark:text-[#9DA3AF]">
        {matchedSection && <p>Mục đang xem: “{matchedSection}”</p>}
        {isDone && truncated && <p>Đang nạp một phần ghi chú dài.</p>}
      </div>
    );
  }

  if (toolName === "getQuizContent") {
    const examIntegrityEnforced = Boolean(part.output?.examIntegrityEnforced);
    const filter = part.input?.evaluationFilter;
    if (!examIntegrityEnforced && (!filter || filter === "all")) return null;
    return (
      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10.5px]">
        {examIntegrityEnforced && (
          <span className="inline-flex items-center gap-1 rounded-md border border-amber-200 dark:border-amber-800/50 bg-amber-50 dark:bg-amber-950/40 px-1.5 py-0.5 font-semibold text-amber-700 dark:text-amber-300">
            <Lock aria-hidden="true" className="h-2.5 w-2.5" />
            Chế độ thi · Đã ẩn đáp án
          </span>
        )}
        {filter && filter !== "all" && (
          <span className="text-[#5E5C6E] dark:text-[#9DA3AF]">Bộ lọc: {filter}</span>
        )}
      </div>
    );
  }

  if (toolName === "getDeckCards") {
    const answerHidden =
      Boolean(part.output?.answerHidden) ||
      (Array.isArray(part.output?.cards) &&
        part.output.cards.some((c: { answerHidden?: boolean }) => Boolean(c?.answerHidden)));
    const stateFilter = part.input?.stateFilter;
    if (!answerHidden && (!stateFilter || stateFilter === "all")) return null;
    return (
      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10.5px]">
        {answerHidden && (
          <span className="inline-flex items-center gap-1 rounded-md border border-indigo-200 dark:border-indigo-800/50 bg-indigo-50 dark:bg-indigo-950/40 px-1.5 py-0.5 font-semibold text-indigo-700 dark:text-indigo-300">
            <Lock aria-hidden="true" className="h-2.5 w-2.5" />
            Đang giữ bí mật mặt sau
          </span>
        )}
        {stateFilter && stateFilter !== "all" && (
          <span className="text-[#5E5C6E] dark:text-[#9DA3AF]">Lọc: {stateFilter}</span>
        )}
      </div>
    );
  }

  if (toolName === "searchWorkspaceResources") {
    const query: string = part.input?.query || part.output?.query || "";
    const items: Array<{
      id: string;
      type: string;
      title: string;
      conversationTitle?: string;
    }> = Array.isArray(part.output?.items) ? part.output.items : [];
    if (!query && (!isDone || items.length === 0)) return null;
    return (
      <div className="mt-1 space-y-1 text-[11px]">
        {query && (
          <p className="text-[#5E5C6E] dark:text-[#9DA3AF]">
            Từ khóa: <span className="italic text-[#0B1C30] dark:text-neutral-200">“{query}”</span>
          </p>
        )}
        {isDone && items.length > 0 && (
          <ul className="space-y-1">
            {items.slice(0, 6).map((item) => (
              <li
                key={`${item.type}-${item.id}`}
                className="flex items-center justify-between gap-2 rounded-lg border border-[#E5EEFF] dark:border-white/[0.08] bg-white dark:bg-[#12151C] px-2 py-1 text-[#464555] dark:text-neutral-300"
              >
                <span className="truncate font-medium">
                  [{item.type}] {item.title}
                </span>
                {item.conversationTitle && (
                  <span className="shrink-0 truncate max-w-[110px] text-[10px] text-[#777587]">
                    {item.conversationTitle}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }

  if (toolName === "searchInternet" || toolName === "extractWebPage") {
    const query: string = part.input?.query || part.output?.query || "";
    const results: Array<{
      title: string;
      url: string;
      domain: string;
      favicon?: string;
      publishedDate?: string;
      contentSnippet?: string;
      previewSnippet?: string;
    }> = Array.isArray(part.output?.results) ? part.output.results : [];
    const failedResults: Array<{ url: string; error: string }> = Array.isArray(
      part.output?.failedResults,
    )
      ? part.output.failedResults
      : [];

    if (!query && (!isDone || (results.length === 0 && failedResults.length === 0))) {
      return null;
    }

    return (
      <div className="mt-1.5 space-y-1.5 text-[11px]">
        {query && (
          <p className="text-[#5E5C6E] dark:text-[#9DA3AF]">
            Từ khóa: <span className="italic text-[#0B1C30] dark:text-neutral-200">“{query}”</span>
          </p>
        )}
        {isDone && results.length > 0 && (
          <ul className="space-y-1">
            {results.map((res, rIdx) => (
              <li
                key={`${res.url}-${rIdx}`}
                className="rounded-lg border border-[#E5EEFF] dark:border-white/[0.08] bg-white dark:bg-[#12151C] p-2 text-[#464555] dark:text-neutral-300"
              >
                <div className="flex items-center justify-between gap-2">
                  <a
                    href={res.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex min-w-0 items-center gap-1.5 font-semibold text-[#0B1C30] dark:text-white hover:text-[#4F46E5] dark:hover:text-[#A5B4FC] focus-visible:outline-2 focus-visible:outline-[#4F46E5] rounded"
                  >
                    {res.favicon ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={res.favicon}
                        alt=""
                        width={14}
                        height={14}
                        className="h-3.5 w-3.5 shrink-0 rounded-xs"
                        onError={(e) => {
                          (e.target as HTMLElement).style.display = "none";
                        }}
                      />
                    ) : (
                      <Globe aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-[#4F46E5]" />
                    )}
                    <span className="truncate">{res.title}</span>
                    <ArrowUpRight aria-hidden="true" className="h-3 w-3 shrink-0 text-[#777587]" />
                  </a>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <span className="text-[10px] text-[#777587] dark:text-[#9DA3AF]">
                      {res.domain}
                    </span>
                    <SaveWebSourceButton
                      url={res.url}
                      title={res.title}
                      favicon={res.favicon}
                      publishedDate={res.publishedDate}
                    />
                  </div>
                </div>
                {(res.previewSnippet || res.contentSnippet) && (
                  <p className="mt-1 line-clamp-2 text-[10.5px] leading-normal text-[#5E5C6E] dark:text-[#9DA3AF]">
                    {res.previewSnippet || res.contentSnippet}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
        {isDone && failedResults.length > 0 && (
          <ul className="space-y-1">
            {failedResults.map((f, fIdx) => (
              <li
                key={`${f.url}-${fIdx}`}
                className="flex items-center justify-between gap-2 rounded-lg border border-rose-200 dark:border-rose-900/30 bg-rose-50/60 dark:bg-rose-950/20 px-2 py-1 text-[10.5px] text-rose-700 dark:text-rose-300"
              >
                <span className="truncate font-mono text-[10px]">{f.url}</span>
                <span className="shrink-0 font-medium">{f.error}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }

  if (
    toolName === "getDocumentsFullContent" ||
    toolName === "getConversationDocumentsMetadata"
  ) {
    const docs: Array<{
      documentId: string;
      fileName: string;
      characterCount?: number;
      estimatedPages?: number;
    }> = Array.isArray(part.output?.documents) ? part.output.documents : [];
    if (!isDone || docs.length === 0) return null;
    return (
      <ul className="mt-1.5 space-y-1 text-[11px]">
        {docs.map((doc) => (
          <li
            key={doc.documentId}
            className="flex items-center justify-between gap-2 rounded-lg border border-[#E5EEFF] dark:border-white/[0.08] bg-white dark:bg-[#12151C] px-2 py-1 text-[#464555] dark:text-neutral-300"
          >
            <div className="flex min-w-0 items-center gap-1.5">
              <FileText aria-hidden="true" className="h-3 w-3 shrink-0 text-[#4F46E5]" />
              <span className="truncate font-medium">{doc.fileName}</span>
            </div>
            <span className="shrink-0 tabular-nums text-[10px] text-[#777587] dark:text-[#9DA3AF]">
              {doc.estimatedPages
                ? `~${doc.estimatedPages} trang`
                : `${Number(doc.characterCount || 0).toLocaleString("vi-VN")} ký tự`}
            </span>
          </li>
        ))}
      </ul>
    );
  }

  return null;
}

/**
 * Gom toàn bộ chuỗi suy nghĩ + gọi tool tra cứu của một lượt phản hồi AI
 * thành một thẻ trạng thái gọn gàng duy nhất theo kiểu Claude / ChatGPT.
 */
export function AgentActivityGroup({ parts }: AgentActivityGroupProps) {
  const webSources = useOptionalWebSourcesContext();
  const summary = summarizeActivityGroup(parts);

  return (
    <details className="group my-1.5 rounded-2xl border border-[#E5EEFF] dark:border-white/[0.08] bg-[#F8FAFF] dark:bg-white/[0.03] px-3 py-2 text-xs text-[#464555] dark:text-[#EFF0F6]">
      <summary className="flex cursor-pointer items-center gap-2 font-semibold select-none rounded-lg focus-visible:outline-2 focus-visible:outline-[#4F46E5]">
        {summary.status === "running" && (
          <Loader2
            aria-hidden="true"
            className="h-3.5 w-3.5 shrink-0 animate-spin motion-reduce:animate-none text-[#4F46E5] dark:text-[#818CF8]"
          />
        )}
        {summary.status === "done" && (
          <Sparkles
            aria-hidden="true"
            className="h-3.5 w-3.5 shrink-0 text-[#4F46E5] dark:text-[#818CF8]"
          />
        )}
        {summary.status === "error" && (
          <AlertCircle aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-rose-500" />
        )}

        <span className="min-w-0 flex-1 truncate text-[#0B1C30] dark:text-white">
          {summary.headline}
        </span>

        <ChevronDown
          aria-hidden="true"
          className="h-3.5 w-3.5 shrink-0 text-[#777587] transition-transform duration-200 motion-reduce:transition-none group-open:rotate-180"
        />
      </summary>

      <div className="mt-2.5 space-y-2.5 border-t border-[#E5EEFF] dark:border-white/[0.08] pt-2.5">
        {parts.map((part, idx) => {
          const step = getSingleActivityHeadline(part);
          return (
            <div key={part.toolCallId || `step-${idx}`} className="space-y-1">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold">
                {part.type === "reasoning" ? (
                  <Brain
                    aria-hidden="true"
                    className="h-3.5 w-3.5 shrink-0 text-[#4F46E5] dark:text-[#818CF8]"
                  />
                ) : step.status === "running" ? (
                  <Loader2
                    aria-hidden="true"
                    className="h-3.5 w-3.5 shrink-0 animate-spin motion-reduce:animate-none text-[#4F46E5] dark:text-[#818CF8]"
                  />
                ) : step.status === "error" ? (
                  <AlertCircle
                    aria-hidden="true"
                    className="h-3.5 w-3.5 shrink-0 text-rose-500"
                  />
                ) : (
                  <CheckCircle2
                    aria-hidden="true"
                    className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
                  />
                )}
                <span className="text-[#0B1C30] dark:text-white">{step.title}</span>
              </div>
              {renderExpandedStepDetail(part, webSources?.webHtmlSourceById)}
            </div>
          );
        })}
      </div>
    </details>
  );
}
