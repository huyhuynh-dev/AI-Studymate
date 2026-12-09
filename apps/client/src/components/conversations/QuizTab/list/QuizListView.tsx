"use client";

import { useMemo, useState } from "react";
import { Layers, PenLine, Plus, Target, TriangleAlert } from "lucide-react";
import { StudyMateAiIcon } from "@/components/ui/StudyMateAiIcon";
import ConversationTabHeader from "@/components/conversations/ConversationTabHeader";
import type { Quiz, QuizAttempt, QuizCreateMode, WeakAreasSummary } from "../types";
import { Button, Menu } from "../ui/primitives";
import { QuizCard } from "./QuizCard";
import { QuizEmptyState } from "./QuizEmptyState";

export function QuizListView({ quizzes, attempts, weakSummary, loading, error, onRetry, hasDocuments, hasDecks, onUploadDocument, onCreate, onOpen, onStart, onEdit, onDelete }: {
  quizzes: Quiz[]; attempts: Record<string, QuizAttempt[]>; weakSummary?: WeakAreasSummary | null; loading: boolean; error: string | null; onRetry: () => void;
  hasDocuments: boolean; hasDecks: boolean; onUploadDocument?: () => void;
  onCreate: (s: QuizCreateMode) => void; onOpen: (q: Quiz) => void; onStart: (q: Quiz) => void; onEdit: (q: Quiz) => void; onDelete: (q: Quiz) => void;
}) {
  const [query, setQuery] = useState("");
  const filtered = useMemo(() => {
    const t = query.trim().toLowerCase();
    return t ? quizzes.filter((q) => q.title.toLowerCase().includes(t) || (q.description ?? "").toLowerCase().includes(t)) : quizzes;
  }, [quizzes, query]);

  if (loading)
    return (
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-busy="true" aria-label="Đang tải bài kiểm tra">
        {[0, 1, 2].map((i) => <div key={i} className="h-[320px] animate-pulse motion-reduce:animate-none rounded-[24px] bg-[var(--qz-fill)]" />)}
      </div>
    );

  if (error)
    return (
      <div role="alert" className="mx-auto mt-16 flex max-w-[420px] flex-col items-center text-center">
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--qz-danger-soft)] text-[var(--qz-danger)]"><TriangleAlert aria-hidden="true" className="h-6 w-6" /></span>
        <h2 className="mt-4 text-[20px] font-semibold tracking-[-0.015em]">Không tải được bài kiểm tra</h2>
        <p className="mt-1 text-[14px] text-[var(--on-surface-variant)]">{error}</p>
        <Button variant="secondary" className="mt-5" onClick={onRetry}>Thử lại</Button>
      </div>
    );

  if (quizzes.length === 0) return <QuizEmptyState onCreate={onCreate} hasDocuments={hasDocuments} hasDecks={hasDecks} onUploadDocument={onUploadDocument} />;

  return (
    <div className="flex flex-col gap-6">
      <ConversationTabHeader
        title="Bài kiểm tra"
        count={quizzes.length}
        description="Tạo đề trắc nghiệm hoặc tự luận từ tài liệu và bộ Flashcard"
        search={{
          value: query,
          onChange: setQuery,
          placeholder: "Tìm đề kiểm tra…",
          ariaLabel: "Tìm đề kiểm tra",
        }}
        actions={
          <Menu
            width={280}
            button={(p) => (
              <Button variant="primary" size="sm" icon={<Plus aria-hidden="true" className="h-4 w-4 stroke-[2.25]" />} {...p}>
                Tạo đề mới
              </Button>
            )}
            items={[
              { key: "ai", label: "Từ tài liệu bằng AI", description: "AI đọc tài liệu và soạn đề cho bạn", icon: <StudyMateAiIcon variant="simple" className="h-4 w-4 text-[var(--qz-ai)]" />, onSelect: () => onCreate("ai") },
              {
                key: "targeted",
                label: "Ôn tập bù lỗ hổng",
                description: weakSummary?.hasWeakAreas ? `${weakSummary.weakChunkCount} vùng yếu từ lỗi sai & thẻ khó` : "AI tạo đề xoáy sâu vào phần hay sai",
                icon: <Target aria-hidden="true" className="h-4 w-4 text-[var(--qz-danger)]" />,
                onSelect: () => onCreate("targeted"),
              },
              { key: "deck", label: "Từ bộ Flashcard", description: "Tạo nhanh, không tốn lượt AI", icon: <Layers aria-hidden="true" className="h-4 w-4 text-primary" />, onSelect: () => onCreate("flashcard") },
              { key: "manual", label: "Tự soạn đề", description: "Tự viết từng câu hỏi", icon: <PenLine aria-hidden="true" className="h-4 w-4" />, onSelect: () => onCreate("manual") },
            ]}
          />
        }
      />

      {weakSummary?.hasWeakAreas && (
        <div className="flex flex-col gap-3 rounded-[20px] border border-[var(--border-outline)] bg-[var(--qz-ai-soft)] px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--qz-elevated)] text-[var(--qz-danger)]">
              <Target aria-hidden="true" className="h-4 w-4" />
            </span>
            <div>
              <p className="text-[14px] font-semibold text-foreground">
                Phát hiện {weakSummary.weakChunkCount} vùng kiến thức cần củng cố
              </p>
              <p className="text-[12.5px] text-[var(--on-surface-variant)]">
                {weakSummary.incorrectQuizCount} câu kiểm tra chưa đúng · {weakSummary.leechCardCount} thẻ Flashcard khó nhớ
                {weakSummary.topWeakTopics.length > 0 ? ` · Trọng tâm: ${weakSummary.topWeakTopics.slice(0, 2).join(", ")}` : ""}
              </p>
            </div>
          </div>
          <Button variant="tinted" size="sm" className="shrink-0" icon={<StudyMateAiIcon variant="simple" className="h-3.5 w-3.5" />} onClick={() => onCreate("targeted")}>
            Tạo đề đặc trị
          </Button>
        </div>
      )}

      {filtered.length === 0 ? (
        <p className="mt-12 text-center text-[15px] text-[var(--on-surface-variant)]">Không có đề nào khớp “{query}”.</p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((q) => (
            <QuizCard
              key={q.id} quiz={q} attempts={attempts[q.id] ?? []}
              onOpen={() => onOpen(q)} onStart={() => onStart(q)} onEdit={() => onEdit(q)} onDelete={() => onDelete(q)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
