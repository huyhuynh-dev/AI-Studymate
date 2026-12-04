"use client";

import React, { useMemo, useState } from "react";
import { CheckCircle2, HelpCircle, Loader2, Send } from "lucide-react";

interface AskUserQuestionItem {
  id: string;
  question: string;
  options?: string[];
  allowMultiple?: boolean;
  allowCustomInput?: boolean;
}

export interface AskUserQuestionCardProps {
  part: any;
  onAddToolOutput?: (params: {
    tool: string;
    toolCallId: string;
    output: unknown;
  }) => void;
}

export function AskUserQuestionCard({
  part,
  onAddToolOutput,
}: AskUserQuestionCardProps) {
  const state: string = part.state || "input-available";
  const contextMessage: string = part.input?.contextMessage || "";
  const questions: AskUserQuestionItem[] = Array.isArray(part.input?.questions)
    ? part.input.questions
    : [];

  const [selectedOptions, setSelectedOptions] = useState<
    Record<string, string[]>
  >({});
  const [customInputs, setCustomInputs] = useState<Record<string, string>>({});
  const [isSubmittedLocal, setIsSubmittedLocal] = useState(false);

  const toggleOption = (qId: string, option: string, allowMultiple?: boolean) => {
    setSelectedOptions((prev) => {
      const current = prev[qId] || [];
      if (allowMultiple) {
        return {
          ...prev,
          [qId]: current.includes(option)
            ? current.filter((item) => item !== option)
            : [...current, option],
        };
      }
      return {
        ...prev,
        [qId]: current.includes(option) ? [] : [option],
      };
    });
  };

  const handleCustomChange = (qId: string, value: string) => {
    setCustomInputs((prev) => ({
      ...prev,
      [qId]: value,
    }));
  };

  const hasAnyAnswer = useMemo(() => {
    return questions.some((q) => {
      const opts = selectedOptions[q.id] || [];
      const custom = (customInputs[q.id] || "").trim();
      return opts.length > 0 || custom.length > 0;
    });
  }, [questions, selectedOptions, customInputs]);

  const handleSubmit = () => {
    if (!onAddToolOutput || !part.toolCallId || isSubmittedLocal) return;

    const answers = questions.map((q) => {
      const opts = selectedOptions[q.id] || [];
      const custom = (customInputs[q.id] || "").trim();
      const combined = [...opts, ...(custom ? [custom] : [])];
      return {
        id: q.id,
        question: q.question,
        selectedOptions: opts,
        customAnswer: custom || undefined,
        answer:
          combined.length > 0
            ? combined.join("; ")
            : "Theo đề xuất mặc định của AI",
      };
    });

    setIsSubmittedLocal(true);
    onAddToolOutput({
      tool: "askUserQuestion",
      toolCallId: part.toolCallId,
      output: { answers },
    });
  };

  if (state === "input-streaming") {
    return (
      <div className="my-2 flex items-center gap-2 rounded-xl border border-[#C7D2FE] dark:border-[#4F46E5]/30 bg-[#EEF2FF] dark:bg-[#4F46E5]/10 p-3 text-xs text-[#4F46E5] dark:text-[#818CF8] shadow-2xs">
        <Loader2
          aria-hidden="true"
          className="h-3.5 w-3.5 shrink-0 animate-spin motion-reduce:animate-none text-[#4F46E5]"
        />
        <span>AI đang chuẩn bị câu hỏi làm rõ yêu cầu…</span>
      </div>
    );
  }

  if (state === "output-available" || isSubmittedLocal) {
    const isSkipped = Boolean(part.output?.skipped);
    const submittedAnswers: Array<{
      id?: string;
      question?: string;
      answer?: string;
    }> = Array.isArray(part.output?.answers) ? part.output.answers : [];

    return (
      <div className="my-2 rounded-xl border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50/60 dark:bg-emerald-950/20 p-3 text-xs text-[#0B1C30] dark:text-[#EFF0F6] shadow-2xs">
        <div className="flex items-center gap-1.5 font-semibold text-emerald-800 dark:text-emerald-400">
          <CheckCircle2
            aria-hidden="true"
            className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
          />
          <span>
            {isSkipped ? "Đã bỏ qua câu hỏi gợi ý" : "Đã gửi phản hồi"}
          </span>
        </div>
        {submittedAnswers.length > 0 && (
          <ul className="mt-2 space-y-1 border-t border-emerald-100 dark:border-emerald-900/40 pt-2 text-[11px] text-[#464555] dark:text-neutral-300">
            {submittedAnswers.map((ans, idx) => (
              <li key={ans.id || idx} className="leading-snug">
                {ans.question && (
                  <span className="font-medium text-[#777587] dark:text-neutral-400">
                    {ans.question}:{" "}
                  </span>
                )}
                <span className="font-semibold text-[#0B1C30] dark:text-white">
                  {ans.answer}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }

  return (
    <div className="my-2 space-y-3 rounded-2xl border border-[#C7D2FE] dark:border-[#4F46E5]/30 bg-white dark:bg-[#161922] p-3.5 text-xs text-[#0B1C30] dark:text-[#EFF0F6] shadow-xs">
      <div className="flex items-start gap-2">
        <HelpCircle
          aria-hidden="true"
          className="mt-0.5 h-4 w-4 shrink-0 text-[#4F46E5] dark:text-[#818CF8]"
        />
        <div className="space-y-0.5">
          <div className="font-bold text-[#0B1C30] dark:text-[#EFF0F6]">
            Làm rõ yêu cầu
          </div>
          {contextMessage && (
            <p className="text-[11px] leading-relaxed text-[#777587] dark:text-[#9DA3AF]">
              {contextMessage}
            </p>
          )}
        </div>
      </div>

      <div className="space-y-3 border-t border-[#E5EEFF] dark:border-white/[0.08] pt-2.5">
        {questions.map((q, qIdx) => {
          const currentSelected = selectedOptions[q.id] || [];
          const allowCustom = q.allowCustomInput !== false;
          return (
            <div key={q.id || qIdx} className="space-y-1.5">
              <div className="font-semibold text-[#0B1C30] dark:text-[#EFF0F6]">
                {questions.length > 1 ? `${qIdx + 1}. ` : ""}
                {q.question}
                {q.allowMultiple && (
                  <span className="ml-1 text-[10px] font-normal text-[#777587] dark:text-neutral-400">
                    (Có thể chọn nhiều)
                  </span>
                )}
              </div>

              {Array.isArray(q.options) && q.options.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {q.options.map((opt, optIdx) => {
                    const isSelected = currentSelected.includes(opt);
                    return (
                      <button
                        key={`${q.id}-opt-${optIdx}`}
                        type="button"
                        onClick={() =>
                          toggleOption(q.id, opt, q.allowMultiple)
                        }
                        className={`cursor-pointer rounded-xl border px-2.5 py-1 text-left text-[11px] font-semibold transition-[color,background-color,border-color,transform] duration-150 motion-reduce:transition-none active:scale-95 focus-visible:outline-2 focus-visible:outline-[#4F46E5] ${
                          isSelected
                            ? "border-[#4F46E5] bg-[#4F46E5] text-white shadow-2xs"
                            : "border-[#E5EEFF] dark:border-white/[0.1] bg-[#F8F9FF] dark:bg-white/[0.03] text-[#464555] dark:text-[#EFF0F6] hover:border-[#C7D2FE] hover:text-[#4F46E5]"
                        }`}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
              )}

              {allowCustom && (
                <input
                  type="text"
                  aria-label={q.question || "Câu trả lời riêng"}
                  value={customInputs[q.id] || ""}
                  onChange={(e) => handleCustomChange(q.id, e.target.value)}
                  placeholder="Hoặc nhập câu trả lời / yêu cầu riêng của bạn…"
                  className="w-full rounded-xl border border-[#E5EEFF] dark:border-white/[0.1] bg-[#F8F9FF] dark:bg-white/[0.03] px-3 py-1.5 text-[11px] text-[#0B1C30] dark:text-white placeholder-[#777587] focus:border-[#4F46E5] focus:bg-white dark:focus:bg-black focus-visible:outline-2 focus-visible:outline-[#4F46E5] transition-colors"
                />
              )}
            </div>
          );
        })}
      </div>

      <div className="flex items-center justify-end gap-2 pt-1">
        <button
          type="button"
          onClick={handleSubmit}
          disabled={!hasAnyAnswer && questions.length > 0}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#4F46E5] px-3.5 py-1.5 text-[11px] font-semibold text-white shadow-xs transition-[background-color,transform] duration-150 motion-reduce:transition-none hover:bg-[#3525CD] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-[#4F46E5] disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Send aria-hidden="true" className="h-3 w-3" />
          <span>Xác nhận & Tiếp tục</span>
        </button>
      </div>
    </div>
  );
}
