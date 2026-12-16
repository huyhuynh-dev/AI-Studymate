"use client";

import React, { useState } from 'react';
import { BookOpen, CheckCircle2, Target } from 'lucide-react';
import type { AttentionItem, SourceReference, StudyRecommendation } from '@/types';
import { BentoCard } from '@/components/analytics/AnalyticsPrimitives';
import {
  MASTERY_STATUS_META,
  formatPageRange,
  formatPercent,
} from '@/components/analytics/analytics-helpers';

export interface AttentionSectionListProps {
  items: AttentionItem[];
  onExecuteAction: (rec: StudyRecommendation) => void;
  onJumpToSource?: (ref: SourceReference, conversationId?: string) => void;
  onCreateTargetedQuiz?: (opts: {
    conversationId: string;
    chunkIds: string[];
    sectionTitle: string;
  }) => void;
}

export default function AttentionSectionList({
  items,
  onExecuteAction,
  onJumpToSource,
  onCreateTargetedQuiz,
}: AttentionSectionListProps) {
  const [expanded, setExpanded] = useState(false);

  const visibleItems = expanded ? items : items.slice(0, 3);
  const hasMore = items.length > 3;

  return (
    <BentoCard className="p-5 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg sm:text-[20px] font-bold font-heading tracking-tight text-[#0B1C30] dark:text-[#EFF0F6] leading-[1.2]">
            Cần chú ý{items.length > 0 ? ` (${items.length})` : ''}
          </h2>
          <p className="mt-1 text-xs sm:text-[13px] text-[#5E5C6E] dark:text-[#9DA3AF]">
            Các mục có điểm còn thấp, thẻ hay quên hoặc bạn hỏi AI nhiều lần gần đây.
          </p>
        </div>

        {hasMore && (
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="inline-flex h-8 items-center rounded-lg px-2.5 text-xs font-semibold text-[#4F46E5] dark:text-[#818CF8] hover:bg-indigo-500/10 dark:hover:bg-indigo-500/[0.14] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] transition-[color,background-color,transform] duration-150 motion-reduce:transition-none cursor-pointer"
          >
            {expanded ? 'Thu gọn' : `Xem tất cả (${items.length})`}
          </button>
        )}
      </div>

      {items.length === 0 ? (
        <div className="flex items-center gap-3 rounded-2xl border border-dashed border-[#E5EEFF] dark:border-white/[0.1] bg-[#F8F9FF] dark:bg-white/[0.03] px-5 py-6">
          <CheckCircle2 aria-hidden="true" className="h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <p className="text-xs sm:text-[13px] text-[#464555] dark:text-[#9DA3AF] leading-relaxed">
            Các mục bạn đã học hiện đều đang ổn định. Chưa có phần kiến thức nào cần ôn gấp.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {visibleItems.map((item, idx) => {
            const statusMeta = MASTERY_STATUS_META[item.status];
            const isLowConfidence = item.confidence === 'low';

            const handlePrimary = () => {
              const p = item.primaryAction.payload;
              if (
                item.primaryAction.type === 'targeted_quiz_weak_chunk' &&
                onCreateTargetedQuiz &&
                p.chunkIds &&
                p.chunkIds.length > 0
              ) {
                onCreateTargetedQuiz({
                  conversationId: item.conversationId,
                  chunkIds: p.chunkIds,
                  sectionTitle: item.title,
                });
                return;
              }
              onExecuteAction({
                id: `att-${item.sectionKey}`,
                priority: 'high',
                actionType: item.primaryAction.type,
                title: item.title,
                reason: item.reasons[0] ?? '',
                actionLabel: item.primaryAction.label,
                payload: p,
              });
            };

            return (
              <div
                key={item.sectionKey}
                className="flex flex-col gap-3 rounded-2xl border border-[#E5EEFF] dark:border-white/[0.08] bg-[#F8F9FF] dark:bg-white/[0.035] p-4 sm:flex-row sm:items-center sm:justify-between [content-visibility:auto] [contain-intrinsic-size:auto_120px]"
              >
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white dark:bg-white/[0.08] border border-[#E5EEFF] dark:border-white/[0.08] text-xs font-bold text-[#0B1C30] dark:text-[#EFF0F6] tabular-nums">
                      {idx + 1}
                    </span>
                    <h3 className="text-sm font-semibold text-[#0B1C30] dark:text-[#EFF0F6] leading-snug [overflow-wrap:anywhere]">
                      {item.title}
                    </h3>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                        isLowConfidence
                          ? 'bg-white text-[#5E5C6E] border-[#E5EEFF] dark:bg-white/[0.05] dark:text-[#9DA3AF] dark:border-white/[0.08]'
                          : statusMeta.badgeClass
                      }`}
                    >
                      {item.masteryScore !== null
                        ? `${formatPercent(item.masteryScore)}${isLowConfidence ? ' (ít mẫu)' : ''}`
                        : statusMeta.shortLabel}
                    </span>
                  </div>

                  <p className="text-xs text-[#5E5C6E] dark:text-[#9DA3AF] truncate tabular-nums">
                    {item.conversationTitle ? `${item.conversationTitle} · ` : ''}
                    {item.fileName} · {formatPageRange(item.startPage, item.endPage)}
                  </p>

                  {item.reasons.length > 0 && (
                    <p className="text-xs text-[#464555] dark:text-neutral-300 leading-relaxed">
                      {item.reasons.join(' · ')}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {item.secondaryAction && onJumpToSource && (
                    <button
                      type="button"
                      onClick={() =>
                        onJumpToSource(
                          {
                            documentId: item.secondaryAction!.payload.documentId,
                            fileName: item.secondaryAction!.payload.fileName,
                            pageNumbers: [item.secondaryAction!.payload.pageNo],
                          },
                          item.secondaryAction!.payload.conversationId
                        )
                      }
                      className="inline-flex min-h-10 sm:h-9 items-center gap-1.5 rounded-xl border border-[#E5EEFF] dark:border-white/[0.1] bg-white dark:bg-white/[0.06] px-3 text-xs font-semibold text-[#0B1C30] dark:text-[#EFF0F6] hover:bg-[#EFF4FF] dark:hover:bg-white/[0.1] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] transition-[background-color,transform] duration-150 motion-reduce:transition-none cursor-pointer"
                    >
                      <BookOpen aria-hidden="true" className="h-3.5 w-3.5" />
                      <span>{item.secondaryAction.label}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handlePrimary}
                    className="inline-flex min-h-10 sm:h-9 items-center gap-1.5 rounded-xl bg-indigo-500/10 dark:bg-indigo-500/[0.14] border border-transparent dark:border-indigo-400/20 px-3.5 text-xs font-semibold text-[#4F46E5] dark:text-[#818CF8] hover:bg-indigo-500/20 dark:hover:bg-indigo-500/[0.22] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] transition-[background-color,transform] duration-150 motion-reduce:transition-none cursor-pointer"
                  >
                    <Target aria-hidden="true" className="h-3.5 w-3.5" />
                    <span>{item.primaryAction.label}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </BentoCard>
  );
}
