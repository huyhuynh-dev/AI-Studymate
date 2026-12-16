"use client";

import React, { useMemo, useState } from "react";
import { Check, CheckCircle2, HelpCircle, Loader2, Send } from "lucide-react";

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
      <div className="my-2 flex items-center gap-2 text-xs text-[#5E5C6E] dark:text-[#9DA3AF] py-1">
        <Loader2
          aria-hidden="true"
          className="h-3.5 w-3.5 shrink-0 animate-spin motion-reduce:animate-none text-[#4F46E5]"
        />
        <span>AI đang chuẩn bị câu hỏi làm rõ…</span>
      </div>
    );
  }

  if (state === "output-available" || isSubmittedLocal) {
    const isSkipped = Boolean(part.output?.skipped);
    const submittedAnswers: Array<{
      id?: string;
      question?: string;
      selectedOptions?: string[];
      customAnswer?: string;
      answer?: string;
    }> = Array.isArray(part.output?.answers) ? part.output.answers : [];

    return (
      <div className="my-2 rounded-2xl border border-[#E5EEFF] dark:border-white/[0.08] bg-[#F8FAFC] dark:bg-white/[0.025] px-3.5 py-2.5 text-xs text-[#0B1C30] dark:text-[#EFF0F6]">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#5E5C6E] dark:text-[#9DA3AF]">
          <CheckCircle2
            aria-hidden="true"
            className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
          />
          <span>
            {isSkipped ? "Đã bỏ qua câu hỏi gợi ý" : "Đã xác nhận lựa chọn"}
          </span>
        </div>

        {!isSkipped && questions.length > 0 ? (
          <div className="mt-2 space-y-2 border-t border-[#E5EEFF]/80 dark:border-white/[0.06] pt-2">
            {questions.map((q, qIdx) => {
              const serverAns = submittedAnswers.find(
                (a) => a.id === q.id || a.question === q.question,
              );
              const chosenOpts = new Set(
                serverAns?.selectedOptions && serverAns.selectedOptions.length > 0
                  ? serverAns.selectedOptions
                  : selectedOptions[q.id] || [],
              );
              const customVal =
                serverAns?.customAnswer ?? customInputs[q.id]?.trim();

              return (
                <div key={q.id || qIdx} className="space-y-1.5">
                  <p className="text-[11px] font-medium text-[#464555] dark:text-neutral-300">
                    {q.question}
                  </p>
                  {Array.isArray(q.options) && q.options.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {q.options.map((opt, optIdx) => {
                        const isPicked = chosenOpts.has(opt);
                        return (
                          <span
                            key={`${q.id}-done-${optIdx}`}
                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] transition-opacity ${
                              isPicked
                                ? "border-[#4F46E5]/35 bg-[#EEF2FF] dark:bg-[#4F46E5]/20 font-semibold text-[#3525CD] dark:text-[#A5B4FC]"
                                : "border-[#E5EEFF]/70 dark:border-white/[0.06] bg-white/50 dark:bg-white/[0.02] text-[#777587] dark:text-neutral-500 opacity-45"
                            }`}
                          >
                            {isPicked && (
                              <Check aria-hidden="true" className="h-2.5 w-2.5" />
                            )}
                            <span>{opt}</span>
                          </span>
                        );
                      })}
                    </div>
                  )}
                  {(customVal || (!Array.isArray(q.options) && serverAns?.answer)) && (
                    <p className="text-[11px] font-semibold text-[#0B1C30] dark:text-white">
                      {customVal || serverAns?.answer}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          submittedAnswers.length > 0 && (
            <ul className="mt-2 space-y-1 border-t border-[#E5EEFF]/80 dark:border-white/[0.06] pt-2 text-[11px] text-[#464555] dark:text-neutral-300">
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
          )
        )}
      </div>
    );
  }

  return (
    <div className="my-2 space-y-3 rounded-2xl border border-[#E5EEFF] dark:border-white/[0.1] bg-[#F8FAFC]/80 dark:bg-white/[0.03] p-3.5 text-xs text-[#0B1C30] dark:text-[#EFF0F6]">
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
            <p className="text-[11px] leading-relaxed text-[#5E5C6E] dark:text-[#9DA3AF]">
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
                    (Chọn nhiều)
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
                        className={`inline-flex cursor-pointer items-center gap-1 rounded-full border px-3 py-1 text-left text-[11px] font-medium transition-[color,background-color,border-color,transform] duration-150 motion-reduce:transition-none active:scale-95 focus-visible:outline-2 focus-visible:outline-[#4F46E5] ${
                          isSelected
                            ? "border-[#4F46E5] bg-[#4F46E5] font-semibold text-white shadow-2xs"
                            : "border-[#E5EEFF] dark:border-white/[0.1] bg-white dark:bg-[#12151C] text-[#464555] dark:text-[#EFF0F6] hover:border-[#C7D2FE] hover:text-[#4F46E5]"
                        }`}
                      >
                        {isSelected && (
                          <Check aria-hidden="true" className="h-3 w-3 shrink-0" />
                        )}
                        <span>{opt}</span>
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
                  placeholder="Hoặc nhập câu trả lời riêng…"
                  className="w-full rounded-xl border border-[#E5EEFF] dark:border-white/[0.1] bg-white dark:bg-[#12151C] px-3 py-1.5 text-[11px] text-[#0B1C30] dark:text-white placeholder-[#777587] focus:border-[#4F46E5] focus-visible:outline-2 focus-visible:outline-[#4F46E5] transition-colors"
                />
              )}
            </div>
          );
        })}
      </div>

      <div className="flex items-center justify-end gap-2 pt-0.5">
        <button
          type="button"
          onClick={handleSubmit}
          disabled={!hasAnyAnswer && questions.length > 0}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[#4F46E5] px-3.5 py-1.5 text-[11px] font-semibold text-white shadow-xs transition-[background-color,transform] duration-150 motion-reduce:transition-none hover:bg-[#3525CD] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-[#4F46E5] disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Send aria-hidden="true" className="h-3 w-3" />
          <span>Xác nhận</span>
        </button>
      </div>
    </div>
  );
}
