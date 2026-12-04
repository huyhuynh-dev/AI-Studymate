"use client";

import React from "react";
import {
  AlertCircle,
  ArrowUpRight,
  FileQuestion,
  Layers,
  Loader2,
  Sparkles,
} from "lucide-react";
import { StudyMateAiIcon } from "@/components/ui/StudyMateAiIcon";

export type ArtifactCardKind = "summary" | "flashcards" | "quiz" | "study-chain";

export interface ArtifactActionCardProps {
  kind: ArtifactCardKind;
  status?: "running" | "error" | "ready";
  title: string;
  count?: number;
  targetKind?: "new" | "deck";
  difficulty?: string;
  source?: string;
  types?: string[];
  errorMessage?: string;
  summaryId?: string;
  deckId?: string;
  quizId?: string;
  onOpenSummary?: (summaryId: string) => void;
  onOpenFlashcardDeck?: (deckId: string) => void;
  onOpenQuiz?: (quizId: string) => void;
}

const DIFFICULTY_LABELS: Record<string, string> = {
  basic: "Cơ bản",
  applied: "Vận dụng",
  advanced: "Nâng cao",
};

const TYPE_LABELS: Record<string, string> = {
  basic: "Cơ bản",
  cloze: "Điền khuyết",
  type_in: "Gõ đáp án",
  single_choice: "Trắc nghiệm",
  multiple_choice: "Nhiều đáp án",
  true_false: "Đúng / Sai",
  short_answer: "Điền từ",
  essay: "Tự luận",
};

function triggerOpenResource(
  target: "summary" | "flashcards" | "quiz",
  id: string,
  callbacks: {
    onOpenSummary?: (id: string) => void;
    onOpenFlashcardDeck?: (id: string) => void;
    onOpenQuiz?: (id: string) => void;
  },
) {
  if (!id) return;
  if (target === "summary") {
    if (callbacks.onOpenSummary) {
      callbacks.onOpenSummary(id);
      return;
    }
    if (typeof window !== "undefined") {
      window.sessionStorage.setItem("studymate:open-summary-id", id);
      window.dispatchEvent(
        new CustomEvent("studymate:open-summary", { detail: { summaryId: id } }),
      );
    }
    return;
  }

  if (target === "flashcards") {
    if (callbacks.onOpenFlashcardDeck) {
      callbacks.onOpenFlashcardDeck(id);
      return;
    }
    if (typeof window !== "undefined") {
      window.sessionStorage.setItem("studymate:open-deck-id", id);
      window.dispatchEvent(
        new CustomEvent("studymate:open-flashcard-deck", { detail: { deckId: id } }),
      );
    }
    return;
  }

  if (callbacks.onOpenQuiz) {
    callbacks.onOpenQuiz(id);
    return;
  }
  if (typeof window !== "undefined") {
    window.sessionStorage.setItem("studymate:open-quiz-id", id);
    window.dispatchEvent(
      new CustomEvent("studymate:open-quiz", { detail: { quizId: id } }),
    );
  }
}

/**
 * Thẻ kết quả cho học liệu do AI hoặc tác vụ nền tạo ra (Tóm tắt, Flashcard, Quiz, Chuỗi học tập),
 * ẩn hoàn toàn UUID kỹ thuật và cung cấp nút mở trực tiếp bằng một chạm.
 */
export function ArtifactActionCard({
  kind,
  status = "ready",
  title,
  count,
  targetKind = "new",
  difficulty,
  source,
  types = [],
  errorMessage,
  summaryId,
  deckId,
  quizId,
  onOpenSummary,
  onOpenFlashcardDeck,
  onOpenQuiz,
}: ArtifactActionCardProps) {
  if (status === "running") {
    const runningHeading =
      kind === "flashcards"
        ? "Đang khởi tạo bộ thẻ Flashcard bằng AI…"
        : kind === "quiz"
          ? "Đang khởi tạo đề kiểm tra bằng AI…"
          : "Đang khởi tạo bản tóm tắt học tập bằng AI…";
    const runningHint =
      kind === "flashcards"
        ? "AI đang trích xuất kiến thức trọng tâm và tạo thẻ ghi nhớ"
        : kind === "quiz"
          ? "AI đang biên soạn câu hỏi, phương án nhiễu và đáp án giải thích"
          : "Quá trình tổng hợp cấu trúc có thể mất vài giây";

    return (
      <div className="my-2 flex items-center gap-2.5 rounded-2xl border border-[#C7D2FE] dark:border-[#4F46E5]/30 bg-[#EEF2FF] dark:bg-[#4F46E5]/10 p-3.5 text-xs text-[#4F46E5] dark:text-[#818CF8]">
        <Loader2
          aria-hidden="true"
          className="h-4 w-4 shrink-0 animate-spin motion-reduce:animate-none text-[#4F46E5]"
        />
        <div className="space-y-0.5">
          <div className="font-bold text-[#3525CD] dark:text-white">{runningHeading}</div>
          <div className="text-[11px] text-[#5E5C6E] dark:text-[#9DA3AF]">{runningHint}</div>
        </div>
      </div>
    );
  }

  if (status === "error") {
    const fallbackErr =
      kind === "flashcards"
        ? "Không thể tạo bộ thẻ Flashcard. Vui lòng thử lại."
        : kind === "quiz"
          ? "Không thể tạo đề kiểm tra. Vui lòng thử lại."
          : "Không thể tạo bản tóm tắt tài liệu. Vui lòng thử lại.";

    return (
      <div className="my-2 flex items-center gap-2 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50/60 dark:bg-rose-950/20 p-3 text-xs text-[#BA1A1A] dark:text-rose-400">
        <AlertCircle aria-hidden="true" className="h-4 w-4 shrink-0" />
        <span>{errorMessage || fallbackErr}</span>
      </div>
    );
  }

  const callbacks = { onOpenSummary, onOpenFlashcardDeck, onOpenQuiz };

  if (kind === "study-chain") {
    return (
      <div className="my-2 space-y-2.5 rounded-2xl border border-[#C7D2FE] dark:border-[#4F46E5]/40 bg-gradient-to-r from-[#EEF2FF]/70 via-white to-[#EEF2FF]/50 dark:from-[#4F46E5]/20 dark:via-[#161922] dark:to-[#4F46E5]/10 p-3.5 text-left shadow-xs">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#4F46E5] text-white shadow-xs">
            <Sparkles aria-hidden="true" className="h-4 w-4" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="rounded-md bg-[#EEF2FF] dark:bg-[#4F46E5]/30 px-1.5 py-0.5 text-[10px] font-bold text-[#4F46E5] dark:text-[#A5B4FC]">
                Chuỗi học tập 3 bước
              </span>
              <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                • Hoàn tất
              </span>
            </div>
            <div className="mt-0.5 truncate text-xs font-bold text-[#0B1C30] dark:text-white">
              {title}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {summaryId && (
            <button
              type="button"
              onClick={() => triggerOpenResource("summary", summaryId, callbacks)}
              className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-[#E5EEFF] dark:border-white/[0.1] bg-white dark:bg-[#12151C] px-2.5 py-1.5 text-[11px] font-semibold text-[#4F46E5] dark:text-[#A5B4FC] hover:bg-[#4F46E5] hover:text-white active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-[#4F46E5] transition-[color,background-color,transform] duration-150 motion-reduce:transition-none"
            >
              <span>Mở Tóm tắt</span>
              <ArrowUpRight aria-hidden="true" className="h-3 w-3" />
            </button>
          )}
          {deckId && (
            <button
              type="button"
              onClick={() => triggerOpenResource("flashcards", deckId, callbacks)}
              className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-[#E5EEFF] dark:border-white/[0.1] bg-white dark:bg-[#12151C] px-2.5 py-1.5 text-[11px] font-semibold text-[#4F46E5] dark:text-[#A5B4FC] hover:bg-[#4F46E5] hover:text-white active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-[#4F46E5] transition-[color,background-color,transform] duration-150 motion-reduce:transition-none"
            >
              <span>Mở Flashcards</span>
              <ArrowUpRight aria-hidden="true" className="h-3 w-3" />
            </button>
          )}
          {quizId && (
            <button
              type="button"
              onClick={() => triggerOpenResource("quiz", quizId, callbacks)}
              className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-[#E5EEFF] dark:border-white/[0.1] bg-white dark:bg-[#12151C] px-2.5 py-1.5 text-[11px] font-semibold text-[#4F46E5] dark:text-[#A5B4FC] hover:bg-[#4F46E5] hover:text-white active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-[#4F46E5] transition-[color,background-color,transform] duration-150 motion-reduce:transition-none"
            >
              <span>Làm Quiz</span>
              <ArrowUpRight aria-hidden="true" className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>
    );
  }

  const targetId =
    kind === "flashcards" ? deckId : kind === "quiz" ? quizId : summaryId;
  if (!targetId) return null;

  const badgeLabel =
    kind === "flashcards"
      ? "Bộ thẻ Flashcard AI"
      : kind === "quiz"
        ? source === "flashcard"
          ? "Đề từ Flashcard"
          : "Đề kiểm tra AI"
        : "Bản tóm tắt AI";

  const statusMeta =
    kind === "flashcards" && typeof count === "number"
      ? targetKind === "deck"
        ? `• Đã thêm ${count} thẻ`
        : `• Đã tạo ${count} thẻ`
      : kind === "quiz" && typeof count === "number"
        ? `• ${count} câu hỏi`
        : "• Đã hoàn thành";

  const ctaLabel =
    kind === "flashcards"
      ? "Mở bộ Flashcard"
      : kind === "quiz"
        ? "Mở đề kiểm tra"
        : "Mở bản tóm tắt";

  const handleOpen = () => triggerOpenResource(kind, targetId, callbacks);

  return (
    <button
      type="button"
      onClick={handleOpen}
      title={`Nhấn để ${ctaLabel.toLowerCase()} "${title}"`}
      className="group my-2 flex w-full cursor-pointer flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-[#C7D2FE] dark:border-[#4F46E5]/40 bg-gradient-to-r from-[#EEF2FF]/80 via-white to-[#EEF2FF]/60 dark:from-[#4F46E5]/20 dark:via-[#161922] dark:to-[#4F46E5]/10 p-3.5 text-left shadow-xs hover:border-[#4F46E5] hover:shadow-md active:scale-[0.985] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4F46E5] transition-[border-color,box-shadow,transform] duration-150 motion-reduce:transition-none"
    >
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#4F46E5] text-white shadow-xs transition-transform duration-150 motion-reduce:transition-none group-hover:scale-105">
          {kind === "flashcards" ? (
            <Layers aria-hidden="true" className="h-4 w-4" />
          ) : kind === "quiz" ? (
            <FileQuestion aria-hidden="true" className="h-4 w-4" />
          ) : (
            <StudyMateAiIcon variant="simple" className="h-4.5 w-4.5" />
          )}
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="rounded-md bg-[#EEF2FF] dark:bg-[#4F46E5]/30 px-1.5 py-0.5 text-[10px] font-bold text-[#4F46E5] dark:text-[#A5B4FC]">
              {badgeLabel}
            </span>
            <span className="tabular-nums text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
              {statusMeta}
            </span>
            {kind === "quiz" && difficulty && source !== "flashcard" && (
              <span className="text-[10px] font-medium text-[#777587] dark:text-[#9DA3AF]">
                • {DIFFICULTY_LABELS[difficulty] || difficulty}
              </span>
            )}
          </div>
          <div className="mt-1 truncate text-xs font-bold text-[#0B1C30] dark:text-white group-hover:text-[#4F46E5]">
            {title}
          </div>
          {types.length > 0 && (
            <div className="mt-1 flex flex-wrap gap-1">
              {types.map((t) => (
                <span
                  key={t}
                  className="rounded border border-[#E5EEFF] dark:border-white/[0.08] bg-white/80 dark:bg-white/[0.06] px-1.5 py-0.5 text-[10px] font-medium text-[#464555] dark:text-neutral-300"
                >
                  {TYPE_LABELS[t] || t}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      <span className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-[#E5EEFF] dark:border-white/[0.1] bg-white dark:bg-[#12151C] px-2.5 py-1.5 text-[11px] font-semibold text-[#4F46E5] dark:text-[#A5B4FC] transition-colors duration-150 group-hover:bg-[#4F46E5] group-hover:text-white shadow-2xs">
        <span>{ctaLabel}</span>
        <ArrowUpRight aria-hidden="true" className="h-3.5 w-3.5" />
      </span>
    </button>
  );
}
