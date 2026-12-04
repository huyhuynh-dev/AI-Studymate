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
import { CitationBadge } from "./CitationBadge";
import type { CitationItem } from "@/lib/citation-parser";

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
    <div className="my-2.5 overflow-hidden rounded-xl border border-gray-800 bg-gray-950 text-gray-100 shadow-xs">
      <div className="flex items-center justify-between border-b border-gray-800 bg-gray-900/90 px-3.5 py-1.5 text-[11px] text-gray-400">
        <span className="font-mono lowercase">{language || "text"}</span>
        <button
          type="button"
          onClick={handleCopy}
          aria-label={copied ? "Đã sao chép mã nguồn" : "Sao chép mã nguồn"}
          className="flex cursor-pointer items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] transition-colors hover:bg-gray-800 hover:text-gray-200 focus-visible:outline-2 focus-visible:outline-[#4F46E5]"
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
            lineHeight: "1.5",
          }}
          codeTagProps={{
            style: {
              fontFamily:
                "var(--font-mono), monospace",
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
}: {
  content: string;
  citationMap?: Map<string, CitationItem>;
}) {
  return (
    <div className="prose prose-sm max-w-none text-inherit leading-relaxed">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[[rehypeKatex, { output: "htmlAndMathml", throwOnError: false }]]}
        components={{
          table: ({ children }) => (
            <div className="my-2.5 overflow-x-auto overscroll-x-contain studymate-scroll-x-fade rounded-xl border border-[#E5EEFF] dark:border-white/[0.1]">
              <table className="w-full border-collapse text-left text-xs text-[#0B1C30] dark:text-[#EFF0F6]">
                {children}
              </table>
            </div>
          ),
          thead: ({ children }) => (
            <thead className="border-b border-[#E5EEFF] dark:border-white/[0.1] bg-[#F8F9FF] dark:bg-white/[0.04] font-semibold text-[#0B1C30] dark:text-white">
              {children}
            </thead>
          ),
          th: ({ children }) => <th className="px-3 py-2">{children}</th>,
          td: ({ children }) => (
            <td className="border-t border-[#E5EEFF] dark:border-white/[0.06] px-3 py-2">{children}</td>
          ),
          code: ({ className, children, ...props }) => {
            const match = /language-(\w+)/.exec(className || "");
            const codeString = String(children).replace(/\n$/, "");
            const isInline = !match && !codeString.includes("\n");

            if (isInline) {
              return (
                <code
                  className="rounded-md bg-[#EEF2FF] dark:bg-white/[0.08] px-1.5 py-0.5 font-mono text-[12px] font-semibold text-[#3525CD] dark:text-[#A5B4FC]"
                  {...props}
                >
                  {children}
                </code>
              );
            }

            return (
              <CodeBlock
                language={match ? match[1] : undefined}
                value={codeString}
              />
            );
          },
          ul: ({ children }) => (
            <ul className="my-1.5 list-disc space-y-1 pl-4 text-[13.5px]">
              {children}
            </ul>
          ),
          ol: ({ children }) => (
            <ol className="my-1.5 list-decimal space-y-1 pl-4 text-[13.5px]">
              {children}
            </ol>
          ),
          li: ({ children }) => <li className="leading-relaxed my-0.5">{children}</li>,
          blockquote: ({ children }) => (
            <blockquote className="my-2 border-l-2 border-[#4F46E5] pl-3 italic text-[#464555] dark:text-neutral-400">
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
                className="text-[#4F46E5] dark:text-[#818CF8] underline font-semibold hover:text-[#3525CD]"
              >
                {children}
              </a>
            );
          },
          p: ({ children }) => (
            <p className="my-1.5 first:mt-0 last:mb-0 leading-relaxed whitespace-pre-wrap break-words">
              {children}
            </p>
          ),
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
});

MarkdownRenderer.displayName = "MarkdownRenderer";
