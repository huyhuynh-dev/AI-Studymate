"use client";

import React, { useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import { Prism as SyntaxHighlighter } from "react-syntax-highlighter";
import { vscDarkPlus } from "react-syntax-highlighter/dist/esm/styles/prism";
import { Check, Copy } from "lucide-react";
import "katex/dist/katex.min.css";
import type { CitationItem } from "@/lib/citation-parser";
import {
  formatAssetCaptionWithPage,
  normalizeLatexDelimiters,
  type DocumentImageAssetMeta,
} from "../utils/chat-asset.helper";
import { ChatImageViewer } from "./ChatImageViewer";
import { CitationBadge } from "./CitationBadge";
import { ExpandableTableBlock } from "./ExpandableTableBlock";
import { MermaidDiagramBlock } from "./MermaidDiagramBlock";
import { SandboxedHtmlBlock } from "./SandboxedHtmlBlock";
import { SvgDiagramBlock } from "./SvgDiagramBlock";

interface CodeBlockProps {
  language?: string;
  value: string;
}

function CodeBlock({ language, value }: CodeBlockProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore copy error
    }
  };

  return (
    <div className="my-3 overflow-hidden rounded-xl border border-slate-800 bg-slate-950 text-gray-100">
      <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900/90 px-3.5 py-1.5 text-[11px] text-gray-400">
        <span className="font-mono lowercase">{language || "text"}</span>
        <button
          type="button"
          onClick={handleCopy}
          aria-label={copied ? "Đã sao chép mã nguồn" : "Sao chép mã nguồn"}
          className="flex cursor-pointer items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] transition-colors hover:bg-slate-800 hover:text-gray-200 focus-visible:outline-2 focus-visible:outline-[#4F46E5]"
        >
          {copied ? (
            <>
              <Check aria-hidden="true" className="h-3 w-3 text-emerald-400" />
              <span className="text-emerald-400">Đã chép</span>
            </>
          ) : (
            <>
              <Copy aria-hidden="true" className="h-3 w-3" />
              <span>Sao chép</span>
            </>
          )}
        </button>
      </div>
      <div className="overflow-x-auto overscroll-x-contain text-[12px] leading-relaxed font-mono">
        <SyntaxHighlighter
          language={language || "text"}
          style={vscDarkPlus}
          customStyle={{
            margin: 0,
            padding: "0.75rem 0.875rem",
            background: "transparent",
            fontSize: "12px",
            lineHeight: "1.55",
          }}
          codeTagProps={{
            style: {
              fontFamily: "var(--font-mono), monospace",
            },
          }}
        >
          {value}
        </SyntaxHighlighter>
      </div>
    </div>
  );
}

export const MarkdownRenderer = React.memo(function MarkdownRenderer({
  content,
  citationMap,
  assetsByUrl,
  isStreaming = false,
}: {
  content: string;
  citationMap?: Map<string, CitationItem>;
  assetsByUrl?: Map<string, DocumentImageAssetMeta>;
  isStreaming?: boolean;
}) {
  const normalizedContent = React.useMemo(
    () => normalizeLatexDelimiters(content),
    [content],
  );

  return (
    <div className="prose prose-sm max-w-none text-inherit leading-[1.68]">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[
          [rehypeKatex, { output: "htmlAndMathml", throwOnError: false }],
        ]}
        components={{
          table: ({ children }) => (
            <ExpandableTableBlock>{children}</ExpandableTableBlock>
          ),
          thead: ({ children }) => (
            <thead className="border-b border-[#E5EEFF] dark:border-white/[0.1] bg-[#F8FAFC] dark:bg-white/[0.04] font-semibold text-[#0B1C30] dark:text-white">
              {children}
            </thead>
          ),
          th: ({ children }) => <th className="px-3 py-2">{children}</th>,
          td: ({ children }) => (
            <td className="border-t border-[#E5EEFF]/80 dark:border-white/[0.06] px-3 py-2 align-top">
              {children}
            </td>
          ),
          img: ({ src, alt, title }) => {
            const safeSrc = typeof src === "string" ? src : "";
            const matchedAsset = safeSrc ? assetsByUrl?.get(safeSrc) : undefined;
            const resolvedCaption = matchedAsset
              ? formatAssetCaptionWithPage(title || alt, matchedAsset)
              : title || alt;
            return (
              <ChatImageViewer
                src={safeSrc}
                alt={alt || matchedAsset?.caption || undefined}
                title={title}
                caption={resolvedCaption || undefined}
                sourceKind={matchedAsset?.sourceKind}
                sourceUrl={matchedAsset?.sourceUrl}
                sourceDomain={matchedAsset?.sourceDomain}
              />
            );
          },
          code: ({ className, children, ...props }) => {
            const match = /language-([^\s]+)/.exec(className || "");
            const lang = match?.[1]?.toLowerCase();
            const codeString = String(children).replace(/\n$/, "");
            const isInline = !match && !codeString.includes("\n");

            if (isInline) {
              return (
                <code
                  className="rounded-md bg-slate-100 dark:bg-white/[0.09] px-1.5 py-0.5 font-mono text-[12px] font-medium text-[#0B1C30] dark:text-[#E2E8F0]"
                  {...props}
                >
                  {children}
                </code>
              );
            }

            if (lang === "mermaid") {
              return (
                <MermaidDiagramBlock
                  code={codeString}
                  isStreaming={isStreaming}
                />
              );
            }

            if (lang === "svg") {
              return (
                <SvgDiagramBlock
                  code={codeString}
                  isStreaming={isStreaming}
                />
              );
            }

            if (lang === "html-preview") {
              return (
                <SandboxedHtmlBlock
                  code={codeString}
                  isStreaming={isStreaming}
                  defaultViewMode="preview"
                />
              );
            }

            if (lang === "html") {
              return (
                <SandboxedHtmlBlock
                  code={codeString}
                  isStreaming={isStreaming}
                  defaultViewMode="code"
                  title="Mã HTML (nhấn Xem trước để chạy)"
                />
              );
            }

            return <CodeBlock language={lang} value={codeString} />;
          },
          ul: ({ children }) => (
            <ul className="my-2 list-disc space-y-1.5 pl-4 text-inherit">
              {children}
            </ul>
          ),
          ol: ({ children }) => (
            <ol className="my-2 list-decimal space-y-1.5 pl-4 text-inherit">
              {children}
            </ol>
          ),
          li: ({ children }) => (
            <li className="leading-[1.65] my-0.5">{children}</li>
          ),
          blockquote: ({ children }) => (
            <blockquote className="my-2.5 border-l-2 border-[#4F46E5]/70 pl-3 italic text-[#464555] dark:text-neutral-400">
              {children}
            </blockquote>
          ),
          a: ({ href, children }) => {
            if (href?.startsWith("#citation-")) {
              const citationId = href.replace("#citation-", "");
              const item = citationMap?.get(citationId);
              const displayVal =
                Array.isArray(children) && children.length > 0
                  ? children[0]
                  : children;
              return (
                <CitationBadge
                  displayNumber={String(displayVal ?? citationId)}
                  citationId={citationId}
                  item={item}
                />
              );
            }

            return (
              <a
                href={href}
                target="_blank"
                rel="noreferrer"
                className="text-[#4F46E5] dark:text-[#A5B4FC] underline underline-offset-2 font-medium hover:text-[#3525CD]"
              >
                {children}
              </a>
            );
          },
          p: ({ node, children }) => {
            const containsMediaElement = Boolean(
              node?.children?.some(
                (child) =>
                  child.type === "element" &&
                  (child.tagName === "img" || child.tagName === "figure"),
              ),
            );
            if (containsMediaElement) {
              return <div className="my-2">{children}</div>;
            }
            return (
              <p className="my-2.5 first:mt-0 last:mb-0 leading-[1.68] whitespace-pre-wrap break-words">
                {children}
              </p>
            );
          },
        }}
      >
        {normalizedContent}
      </ReactMarkdown>
    </div>
  );
});

MarkdownRenderer.displayName = "MarkdownRenderer";

export const InlineMathMarkdown = React.memo(function InlineMathMarkdown({
  content,
}: {
  content: string;
}) {
  const normalizedContent = React.useMemo(
    () => normalizeLatexDelimiters(content),
    [content],
  );

  return (
    <span className="inline [&_.katex]:text-[1em]">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[
          [rehypeKatex, { output: "htmlAndMathml", throwOnError: false }],
        ]}
        components={{
          p: ({ children }) => <span>{children}</span>,
          a: ({ children }) => <span className="underline">{children}</span>,
          code: ({ children }) => (
            <code className="rounded bg-slate-100 dark:bg-white/[0.08] px-1 py-0.5 font-mono text-[11.5px]">
              {children}
            </code>
          ),
        }}
      >
        {normalizedContent}
      </ReactMarkdown>
    </span>
  );
});

InlineMathMarkdown.displayName = "InlineMathMarkdown";
