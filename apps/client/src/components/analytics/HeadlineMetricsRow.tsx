"use client";

import React, { useState } from 'react';
import {
  Award,
  Brain,
  CalendarClock,
  CheckCircle2,
  Flame,
  Info,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import type { CoachingInsight, HeadlineMetrics } from '@/types';
import {
  BentoCard,
  InfoPopoverTip,
} from '@/components/analytics/AnalyticsPrimitives';
import {
  METRIC_LABEL_META,
  formatCount,
  formatDeltaPct,
  formatMinutes,
  formatPercent,
} from '@/components/analytics/analytics-helpers';
import { extractClientApiError } from '@/lib/api-error.helper';

const WEEKDAY_LABELS = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'] as const;

function getLast7DayLabels(): string[] {
  const now = new Date();
  return Array.from({ length: 7 }, (_, idx) => {
    const offset = 6 - idx;
    if (offset === 0) return 'H.nay';
    const d = new Date(now);
    d.setDate(now.getDate() - offset);
    return WEEKDAY_LABELS[d.getDay()] ?? '';
  });
}

export interface HeadlineMetricsRowProps {
  headline: HeadlineMetrics;
  insights: CoachingInsight[];
  examDate: string | null;
  targetScore: number | null;
  onUpdateExamGoal?: (input: {
    examDate: string | null;
    targetScore?: number | null;
  }) => Promise<void>;
}

export default function HeadlineMetricsRow({
  headline,
  insights,
  examDate,
  targetScore,
  onUpdateExamGoal,
}: HeadlineMetricsRowProps) {
  const [examEditorOpen, setExamEditorOpen] = useState(false);
  const [draftDate, setDraftDate] = useState(examDate ?? '');
  const [draftTarget, setDraftTarget] = useState(String(targetScore ?? 85));
  const [savingExam, setSavingExam] = useState(false);
  const [examError, setExamError] = useState<string | null>(null);

  const readiness = headline.readiness;
  const retention = headline.retention;
  const habit = headline.habit;

  const isRetentionInsufficient =
    retention.label === 'insufficient_data' || retention.value === null;
  const retentionLabelMeta = METRIC_LABEL_META[retention.label];
  const retentionDelta = formatDeltaPct(retention.deltaVsPrev);

  const handleSaveExam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onUpdateExamGoal) return;
    setExamError(null);

    const trimmedDate = draftDate.trim();
    if (trimmedDate && (!/^\d{4}-\d{2}-\d{2}$/.test(trimmedDate) || Number.isNaN(Date.parse(trimmedDate)))) {
      setExamError('Ngày thi không hợp lệ');
      return;
    }

    const trimmedTarget = draftTarget.trim();
    const parsedTarget = Number(trimmedTarget);
    if (
      !trimmedTarget ||
      !Number.isFinite(parsedTarget) ||
      !Number.isInteger(parsedTarget) ||
      parsedTarget < 50 ||
      parsedTarget > 100
    ) {
      setExamError('Mục tiêu điểm cần là số nguyên từ 50% đến 100%');
      return;
    }

    setSavingExam(true);
    try {
      await onUpdateExamGoal({
        examDate: trimmedDate || null,
        targetScore: parsedTarget,
      });
      setExamEditorOpen(false);
    } catch (err: unknown) {
      setExamError(
        extractClientApiError(
          err,
          'Không thể lưu mục tiêu thi. Vui lòng thử lại.'
        )
      );
    } finally {
      setSavingExam(false);
    }
  };

  const handleClearExam = async () => {
    if (!onUpdateExamGoal) return;
    setExamError(null);
    setSavingExam(true);
    try {
      await onUpdateExamGoal({ examDate: null, targetScore: null });
      setDraftDate('');
      setExamEditorOpen(false);
    } catch (err: unknown) {
      setExamError(
        extractClientApiError(
          err,
          'Không thể xóa ngày thi. Vui lòng thử lại.'
        )
      );
    } finally {
      setSavingExam(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {/* Thẻ 1: Mức nắm vững hoặc Sẵn sàng thi */}
        <BentoCard className="p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-indigo-500/10 text-[#4F46E5] dark:bg-indigo-500/[0.14] dark:text-[#818CF8]">
                {readiness ? (
                  <CalendarClock className="h-4 w-4" />
                ) : (
                  <Award className="h-4 w-4" />
                )}
              </span>
              <span className="truncate text-[13px] font-medium text-neutral-600 dark:text-[#9DA3AF]">
                {readiness ? 'Độ sẵn sàng thi' : 'Mức nắm vững'}
              </span>
            </div>

            <InfoPopoverTip
              label={
                readiness
                  ? 'Giải thích cách tính độ sẵn sàng thi'
                  : 'Giải thích cách tính mức nắm vững'
              }
              content={
                readiness
                  ? readiness.explanation
                  : headline.mastery.explanation
              }
            />
          </div>

          {examEditorOpen && onUpdateExamGoal ? (
            <form
              onSubmit={(e) => void handleSaveExam(e)}
              noValidate
              className="space-y-2.5"
            >
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-2">
                <div>
                  <label
                    htmlFor="exam-date-input"
                    className="block text-[11px] font-medium text-[#5E5C6E] dark:text-[#9DA3AF] mb-1"
                  >
                    Ngày thi
                  </label>
                  <input
                    id="exam-date-input"
                    type="date"
                    value={draftDate}
                    onChange={(e) => {
                      setDraftDate(e.target.value);
                      if (examError) setExamError(null);
                    }}
                    className="h-9 w-full rounded-xl border border-[#C7C4D8] dark:border-white/[0.14] bg-[#F8F9FF] dark:bg-[#1D212B] px-2.5 text-xs text-[#0B1C30] dark:text-[#EFF0F6] focus:border-[#4F46E5] focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/30"
                  />
                </div>
                <div>
                  <label
                    htmlFor="exam-target-input"
                    className="block text-[11px] font-medium text-[#5E5C6E] dark:text-[#9DA3AF] mb-1"
                  >
                    Mục tiêu (%)
                  </label>
                  <input
                    id="exam-target-input"
                    type="number"
                    min={50}
                    max={100}
                    value={draftTarget}
                    onChange={(e) => {
                      setDraftTarget(e.target.value);
                      if (examError) setExamError(null);
                    }}
                    aria-invalid={Boolean(examError)}
                    className="h-9 w-full rounded-xl border border-[#C7C4D8] dark:border-white/[0.14] bg-[#F8F9FF] dark:bg-[#1D212B] px-2.5 text-xs tabular-nums text-[#0B1C30] dark:text-[#EFF0F6] focus:border-[#4F46E5] focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/30"
                  />
                </div>
              </div>
              {examError ? (
                <p
                  role="alert"
                  className="text-[11px] font-medium text-[#BA1A1A] dark:text-[#F87171]"
                >
                  {examError}
                </p>
              ) : null}
              <div className="flex items-center justify-between gap-2">
                {examDate ? (
                  <button
                    type="button"
                    disabled={savingExam}
                    onClick={() => void handleClearExam()}
                    className="inline-flex min-h-9 sm:min-h-0 items-center text-xs font-medium text-[#5E5C6E] hover:text-[#BA1A1A] dark:text-[#9DA3AF] dark:hover:text-[#F87171] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] rounded cursor-pointer"
                  >
                    Xóa ngày thi
                  </button>
                ) : (
                  <span />
                )}
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={savingExam}
                    onClick={() => {
                      setExamError(null);
                      setExamEditorOpen(false);
                    }}
                    className="min-h-9 sm:h-8 rounded-lg px-2.5 text-xs font-medium text-[#464555] dark:text-[#9DA3AF] hover:bg-[#EFF4FF] dark:hover:bg-white/[0.08] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] transition-[background-color,transform] duration-150 cursor-pointer"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    disabled={savingExam}
                    className="min-h-9 sm:h-8 rounded-lg bg-primary hover:bg-primary-hover px-3 text-xs font-semibold text-white disabled:opacity-40 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] transition-[background-color,transform] duration-150 cursor-pointer"
                  >
                    {savingExam ? 'Đang lưu…' : 'Lưu'}
                  </button>
                </div>
              </div>
            </form>
          ) : (
            <div className="space-y-1.5">
              <div className="flex items-baseline justify-between gap-2">
                <div className="flex items-baseline gap-2">
                  <span className="text-[30px] font-bold font-heading leading-[1.15] tabular-nums tracking-tight text-neutral-900 dark:text-[#EFF0F6]">
                    {readiness
                      ? formatPercent(readiness.value)
                      : formatPercent(headline.mastery.value)}
                  </span>
                  {readiness && (
                    <span className="text-xs font-semibold text-neutral-500 dark:text-[#9DA3AF] tabular-nums">
                      {readiness.daysLeft > 0
                        ? `· còn ${formatCount(readiness.daysLeft)} ngày`
                        : readiness.daysLeft === 0
                          ? '· Hôm nay thi'
                          : '· Đã qua ngày thi'}
                    </span>
                  )}
                </div>

                {readiness ? (
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                      METRIC_LABEL_META[readiness.label].badgeClass
                    }`}
                  >
                    {METRIC_LABEL_META[readiness.label].label}
                  </span>
                ) : (
                  headline.mastery.value !== null && (
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                        METRIC_LABEL_META[headline.mastery.label].badgeClass
                      }`}
                    >
                      {METRIC_LABEL_META[headline.mastery.label].label}
                    </span>
                  )
                )}
              </div>

              <div className="flex items-center justify-between gap-2 text-xs text-neutral-500 dark:text-[#9DA3AF] tabular-nums">
                <span className="truncate">
                  {readiness
                    ? readiness.projectedScore !== null
                      ? `Dự phóng ~${readiness.projectedScore}% (mục tiêu ${readiness.targetScore}%)`
                      : `Độ phủ nội dung ${readiness.coverageRate}%`
                    : headline.mastery.sectionsTotal > 0
                      ? `${formatCount(headline.mastery.sectionsMastered)}/${formatCount(headline.mastery.sectionsTotal)} mục đã vững`
                      : 'Chưa có dữ liệu mục tài liệu'}
                </span>
                {onUpdateExamGoal && (
                  <button
                    type="button"
                    onClick={() => {
                      setDraftDate(examDate ?? '');
                      setDraftTarget(String(targetScore ?? 85));
                      setExamError(null);
                      setExamEditorOpen(true);
                    }}
                    className="inline-flex min-h-9 sm:min-h-0 items-center shrink-0 font-semibold text-[#4F46E5] dark:text-[#818CF8] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-xs cursor-pointer"
                  >
                    {examDate ? 'Sửa ngày thi' : '+ Đặt ngày thi'}
                  </button>
                )}
              </div>
            </div>
          )}
        </BentoCard>

        {/* Thẻ 2: Tỉ lệ nhớ đúng */}
        <BentoCard className="p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-600 dark:bg-emerald-500/[0.14] dark:text-emerald-400">
                <Brain className="h-4 w-4" />
              </span>
              <span className="truncate text-[13px] font-medium text-neutral-600 dark:text-[#9DA3AF]">
                Tỉ lệ nhớ đúng
              </span>
            </div>
            <InfoPopoverTip
              label="Giải thích cách tính tỉ lệ nhớ đúng"
              content={retention.explanation}
            />
          </div>

          {isRetentionInsufficient ? (
            <div className="space-y-1.5 opacity-80">
              <p className="text-lg font-bold font-heading leading-[1.2] text-neutral-500 dark:text-[#9DA3AF]">
                Chưa đủ dữ liệu
              </p>
              <p className="text-xs text-neutral-500 dark:text-[#9DA3AF] tabular-nums leading-relaxed">
                Đã ôn {formatCount(retention.sampleSize)}/{formatCount(retention.minSampleSize)} lượt thẻ đã học (cần thêm{' '}
                {formatCount(Math.max(0, retention.minSampleSize - retention.sampleSize))} lượt).
              </p>
            </div>
          ) : (
            <div className="space-y-1.5">
              <div className="flex items-baseline justify-between gap-2">
                <div className="flex items-baseline gap-2 tabular-nums">
                  <span className="text-[30px] font-bold font-heading leading-[1.15] tracking-tight text-neutral-900 dark:text-[#EFF0F6]">
                    {formatPercent(retention.value)}
                  </span>
                  {retentionDelta && (
                    <span
                      className={`text-xs font-semibold ${
                        (retention.deltaVsPrev ?? 0) >= 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {retentionDelta}
                    </span>
                  )}
                </div>

                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${retentionLabelMeta.badgeClass}`}
                >
                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                  <span>{retentionLabelMeta.label}</span>
                </span>
              </div>

              <p className="text-xs text-neutral-500 dark:text-[#9DA3AF] tabular-nums">
                Bạn nhớ đúng {formatPercent(retention.value)} trên {formatCount(retention.sampleSize)} lượt ôn (mục tiêu ~85%)
              </p>
            </div>
          )}
        </BentoCard>

        {/* Thẻ 3: Thói quen tuần này */}
        <BentoCard className="p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-500/12 text-amber-600 dark:bg-amber-500/[0.14] dark:text-amber-400">
                <Flame className="h-4 w-4" />
              </span>
              <span className="truncate text-[13px] font-medium text-neutral-600 dark:text-[#9DA3AF]">
                Thói quen tuần này
              </span>
            </div>
            <span className="text-xs font-semibold tabular-nums text-neutral-700 dark:text-[#EFF0F6]">
              {formatMinutes(habit.minutesThisWeek)}
            </span>
          </div>

          <div className="space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[24px] font-bold font-heading leading-[1.2] tabular-nums tracking-tight text-neutral-900 dark:text-[#EFF0F6]">
                {habit.daysStudiedThisWeek}/7 ngày học
              </span>
            </div>

            {/* 7 thanh mini */}
            <div
              className="grid grid-cols-7 gap-1.5"
              aria-label={`Hoạt động ${habit.daysStudiedThisWeek} trên 7 ngày gần nhất`}
            >
              {(() => {
                const dayLabels = getLast7DayLabels();
                return habit.weekDaysMask.map((active, idx) => (
                  <div key={`${idx}-${dayLabels[idx]}`} className="space-y-1 text-center">
                    <div
                      className={`h-2 w-full rounded-full transition-colors duration-150 ${
                        active
                          ? 'bg-[#4F46E5] dark:bg-[#6366F1]'
                          : 'bg-[#E5EEFF] dark:bg-white/[0.08]'
                      }`}
                    />
                    <span className="block text-[11px] font-medium text-[#5E5C6E] dark:text-[#9DA3AF]">
                      {dayLabels[idx]}
                    </span>
                  </div>
                ));
              })()}
            </div>

            <p className="text-xs text-[#5E5C6E] dark:text-[#9DA3AF] tabular-nums">
              {habit.minutesLastWeek > 0
                ? `Tuần này: ${formatMinutes(habit.minutesThisWeek)} · Tuần trước: ${formatMinutes(
                    habit.minutesLastWeek
                  )}`
                : 'Duy trì đều đặn mỗi ngày vài phút giúp nhớ lâu hơn.'}
            </p>
          </div>
        </BentoCard>
      </div>

      {/* Dải nhận định nhanh (tối đa 3 câu, luôn có tích cực nếu có) */}
      {insights.length > 0 && (
        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
          {insights.map((ins) => {
            const isPositive = ins.tone === 'positive';
            const isFocus = ins.tone === 'focus';
            return (
              <div
                key={ins.ruleId}
                className={`flex items-start gap-2.5 rounded-2xl border px-3.5 py-2.5 text-xs leading-relaxed ${
                  isPositive
                    ? 'border-emerald-500/20 bg-emerald-50/70 text-emerald-900 dark:border-emerald-500/25 dark:bg-emerald-500/[0.09] dark:text-emerald-200'
                    : isFocus
                      ? 'border-indigo-500/20 bg-indigo-50/60 text-indigo-950 dark:border-indigo-400/20 dark:bg-indigo-500/[0.09] dark:text-indigo-100'
                      : 'border-black/[0.05] bg-white text-neutral-700 dark:border-white/[0.08] dark:bg-[#161922] dark:text-[#9DA3AF]'
                }`}
              >
                {isPositive ? (
                  <TrendingUp className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
                ) : isFocus ? (
                  <Sparkles className="h-4 w-4 shrink-0 mt-0.5 text-[#4F46E5] dark:text-[#818CF8]" />
                ) : (
                  <Info className="h-4 w-4 shrink-0 mt-0.5 text-neutral-500 dark:text-[#9DA3AF]" />
                )}
                <span>{ins.message}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
