"use client";

import React, { useState } from 'react';
import { ArrowUpRight, FileText, MessageSquare } from 'lucide-react';
import type {
  DocumentMasterySummary,
  SubjectConversationSummary,
} from '@/types';
import { BentoCard } from '@/components/analytics/AnalyticsPrimitives';
import {
  MASTERY_STATUS_META,
  clampPercent,
  formatCount,
  formatPercent,
} from '@/components/analytics/analytics-helpers';

const DEFAULT_VISIBLE_TILES = 24;

export interface KnowledgeMapSectionProps {
  documentMasterySummaries: DocumentMasterySummary[];
  conversationSummaries?: SubjectConversationSummary[];
  onOpenDocument?: (
    documentId: string,
    fileName: string,
    pageNo?: number,
    conversationId?: string
  ) => void;
  onOpenConversation?: (conversationId: string) => void;
}

export default function KnowledgeMapSection({
  documentMasterySummaries,
  conversationSummaries = [],
  onOpenDocument,
  onOpenConversation,
}: KnowledgeMapSectionProps) {
  const [expandedDocIds, setExpandedDocIds] = useState<Set<string>>(() => new Set());

  if (
    documentMasterySummaries.length === 0 &&
    conversationSummaries.length === 0
  ) {
    return null;
  }

  const toggleDocExpand = (docId: string) => {
    setExpandedDocIds((prev) => {
      const next = new Set(prev);
      if (next.has(docId)) {
        next.delete(docId);
      } else {
        next.add(docId);
      }
      return next;
    });
  };

  return (
    <div className="space-y-6">
      {documentMasterySummaries.length > 0 && (
        <BentoCard className="p-5 sm:p-6 space-y-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-lg sm:text-[20px] font-bold font-heading tracking-tight text-[#0B1C30] dark:text-[#EFF0F6] leading-[1.2]">
                Bản đồ kiến thức
              </h2>
              <p className="mt-1 text-xs sm:text-[13px] text-[#5E5C6E] dark:text-[#9DA3AF]">
                Mỗi ô là một mục trong tài liệu. Bấm vào ô để mở đúng trang cần xem lại.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs font-medium text-[#464555] dark:text-[#9DA3AF]">
              {(['mastered', 'developing', 'weak', 'unstudied'] as const).map(
                (st) => {
                  const meta = MASTERY_STATUS_META[st];
                  return (
                    <span key={st} className="inline-flex items-center gap-1.5">
                      <span
                        aria-hidden="true"
                        className={`inline-flex h-4 w-4 items-center justify-center rounded text-[10px] font-bold leading-none ${meta.tileClass}`}
                      >
                        {meta.symbol}
                      </span>
                      <span>{meta.shortLabel}</span>
                    </span>
                  );
                }
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
            {documentMasterySummaries.map((doc) => {
              const statusMeta = MASTERY_STATUS_META[doc.overallStatus];
              const tiles = doc.sectionTiles ?? [];
              const isExpanded = expandedDocIds.has(doc.documentId);
              const visibleTiles = isExpanded
                ? tiles
                : tiles.slice(0, DEFAULT_VISIBLE_TILES);
              const hiddenCount = Math.max(0, tiles.length - DEFAULT_VISIBLE_TILES);

              return (
                <div
                  key={doc.documentId}
                  className="min-w-0 flex flex-col justify-between gap-3 rounded-2xl border border-[#E5EEFF] dark:border-white/[0.08] bg-[#F8F9FF] dark:bg-white/[0.035] p-4 [content-visibility:auto] [contain-intrinsic-size:auto_180px]"
                >
                  <button
                    type="button"
                    onClick={() =>
                      onOpenDocument?.(
                        doc.documentId,
                        doc.fileName,
                        1,
                        doc.conversationId
                      )
                    }
                    className="group flex w-full min-w-0 items-start justify-between gap-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] rounded-lg cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        aria-hidden="true"
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-500/10 text-[#4F46E5] dark:bg-indigo-500/[0.14] dark:text-[#818CF8]"
                      >
                        <FileText className="h-4.5 w-4.5" />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-[#0B1C30] dark:text-[#EFF0F6] group-hover:text-[#4F46E5] dark:group-hover:text-[#818CF8] transition-colors duration-150">
                          {doc.fileName}
                        </p>
                        <p className="text-xs text-[#5E5C6E] dark:text-[#9DA3AF] tabular-nums">
                          {formatCount(doc.studiedSectionsCount)}/{formatCount(doc.totalSections)} mục đã học
                          {doc.weakSectionsCount > 0
                            ? ` · ${formatCount(doc.weakSectionsCount)} mục cần ôn`
                            : ''}
                        </p>
                      </div>
                    </div>

                    <span
                      className={`shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-semibold tabular-nums ${statusMeta.badgeClass}`}
                    >
                      {formatPercent(doc.overallMasteryScore)}
                    </span>
                  </button>

                  {tiles.length > 0 ? (
                    <div
                      className="flex flex-wrap gap-1.5"
                      aria-label={`Các mục của ${doc.fileName}`}
                    >
                      {visibleTiles.map((tile) => {
                        const tileMeta = MASTERY_STATUS_META[tile.status];
                        const scoreLabel =
                          tile.masteryScore !== null
                            ? `${Math.round(tile.masteryScore)}%`
                            : tileMeta.label;
                        return (
                          <button
                            key={`${doc.documentId}-${tile.index}`}
                            type="button"
                            title={`${tile.text} · ${scoreLabel}${
                              tile.startPage ? ` (Tr. ${tile.startPage})` : ''
                            }`}
                            aria-label={`${tile.text}: ${tileMeta.label}, ${scoreLabel}`}
                            onClick={() =>
                              onOpenDocument?.(
                                doc.documentId,
                                doc.fileName,
                                tile.startPage ?? 1,
                                doc.conversationId
                              )
                            }
                            className={`inline-flex h-9 min-w-[36px] sm:h-7 sm:min-w-[30px] flex-1 max-w-[44px] items-center justify-center rounded-md text-[11px] font-bold leading-none transition-[background-color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none [@media(hover:hover)_and_(pointer:fine)]:hover:scale-105 active:scale-95 motion-reduce:transform-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer ${tileMeta.tileClass}`}
                          >
                            <span aria-hidden="true">{tileMeta.symbol}</span>
                          </button>
                        );
                      })}

                      {hiddenCount > 0 ? (
                        <button
                          type="button"
                          onClick={() => toggleDocExpand(doc.documentId)}
                          className="inline-flex h-9 sm:h-7 items-center justify-center rounded-md border border-[#E5EEFF] dark:border-white/[0.12] bg-white dark:bg-white/[0.06] px-2.5 text-[11px] font-semibold text-[#4F46E5] dark:text-[#818CF8] hover:bg-[#EEF2FF] dark:hover:bg-white/[0.12] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] transition-[background-color,transform] duration-150 cursor-pointer"
                        >
                          {isExpanded ? 'Thu gọn' : `+${formatCount(hiddenCount)} mục`}
                        </button>
                      ) : null}
                    </div>
                  ) : (
                    <div className="h-2 w-full overflow-hidden rounded-full bg-[#E5EEFF] dark:bg-white/[0.08]">
                      <div
                        className={`h-full rounded-full transition-[width] duration-300 motion-reduce:transition-none ${statusMeta.barClass}`}
                        style={{ width: `${clampPercent(doc.overallMasteryScore)}%` }}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </BentoCard>
      )}

      {/* Chế độ Môn học: Các phiên học xếp theo mức cần chú ý */}
      {conversationSummaries.length > 0 && (
        <BentoCard className="p-5 sm:p-6 space-y-4">
          <div>
            <h2 className="text-lg sm:text-[20px] font-bold font-heading tracking-tight text-[#0B1C30] dark:text-[#EFF0F6] leading-[1.2]">
              Các phiên học ({formatCount(conversationSummaries.length)})
            </h2>
            <p className="mt-1 text-xs sm:text-[13px] text-[#5E5C6E] dark:text-[#9DA3AF]">
              Ưu tiên xếp các phiên học có mục cần ôn hoặc thẻ đến hạn lên đầu.
            </p>
          </div>

          <div className="space-y-2">
            {conversationSummaries.map((conv) => (
              <button
                key={conv.conversationId}
                type="button"
                onClick={() => onOpenConversation?.(conv.conversationId)}
                className="group flex w-full flex-col gap-2 rounded-2xl border border-[#E5EEFF] dark:border-white/[0.08] bg-[#F8F9FF] dark:bg-white/[0.035] px-4 py-3.5 text-left hover:border-indigo-500/30 dark:hover:border-indigo-400/30 hover:bg-white dark:hover:bg-[#1D212B] active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] transition-[background-color,border-color,transform] duration-150 motion-reduce:transition-none sm:flex-row sm:items-center sm:justify-between cursor-pointer [content-visibility:auto] [contain-intrinsic-size:auto_72px]"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    aria-hidden="true"
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-500/10 text-[#4F46E5] dark:bg-indigo-500/[0.14] dark:text-[#818CF8]"
                  >
                    <MessageSquare className="h-4 w-4" />
                  </span>
                  <span className="truncate text-sm font-semibold text-[#0B1C30] dark:text-[#EFF0F6]">
                    {conv.title}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-3 text-xs tabular-nums text-[#464555] dark:text-[#9DA3AF]">
                  <span>Thẻ cần ôn: {formatCount(conv.dueNowCount)}/{formatCount(conv.totalCards)}</span>
                  <span>Kiểm tra: {formatPercent(conv.avgQuizScorePct)}</span>
                  {conv.weakSectionsCount > 0 && (
                    <span className="rounded-full bg-amber-500/12 dark:bg-amber-500/[0.14] px-2.5 py-0.5 font-semibold text-amber-800 dark:text-amber-300">
                      {formatCount(conv.weakSectionsCount)} mục cần ôn
                    </span>
                  )}
                  <ArrowUpRight aria-hidden="true" className="h-4 w-4 text-[#5E5C6E] dark:text-[#9DA3AF] group-hover:text-[#4F46E5] dark:group-hover:text-[#818CF8] transition-colors duration-150" />
                </div>
              </button>
            ))}
          </div>
        </BentoCard>
      )}
    </div>
  );
}
