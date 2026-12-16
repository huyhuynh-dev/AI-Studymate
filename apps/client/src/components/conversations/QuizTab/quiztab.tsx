"use client";

/**
 * QuizTab — Component tổng của tab "Bài kiểm tra".
 * Điều phối các màn hình: Danh sách (A1/A2) → Chi tiết (A4) → Soạn đề (A3) → Làm bài (B1/B2) → Chấm AI (B3) → Kết quả (B4).
 *
 * Cách dùng: <QuizTab conversationId={id} decks={decks} api={quizApi} />
 * Không truyền `api` → chạy bằng dữ liệu giả lập để xem giao diện.
 */

import "./quiztab.css";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useFocusMode } from "@/components/layout";
import {
  DirectionalViewTransition,
  navigateWithViewTransition,
} from "@/components/ui/NavTransition";
import { ToastViewport } from "@/components/ui/Toast";
import { useToast } from "@/hooks/useToast";
import { useWorkspaceContextStore } from "@/contexts/WorkspaceContextProvider";
import { extractClientApiError } from "@/lib/api-error.helper";
import type { DeckOption, DocumentOption, FlashcardTarget, Quiz, QuizAttempt, QuizCreateMode, QuizDraft, TestSetup, EvaluationStatus } from "./types";
import type { QuizApi } from "./data/quizApi";
import { createMockQuizApi } from "./data/mockApi";
import { MOCK_DOCUMENTS } from "./data/mockDocuments";
import { useQuizStore } from "./hooks/useQuizStore";
import { Button, Modal } from "./ui/primitives";
import { cx } from "./utils";
import { QuizListView } from "./list/QuizListView";
import { QuizOverviewView } from "./detail/QuizOverviewView";
import { QuizBuilderView } from "./create/QuizBuilderView";
import { CreateQuizDialog } from "./create/CreateQuizDialog";
import { TestSetupModal } from "./take/TestSetupModal";
import { TestTakingView } from "./take/TestTakingView";
import { GradingState } from "./take/GradingState";
import { ResultView } from "./result/ResultView";

export interface TargetedQuizRequest {
  nonce: number;
  chunkIds?: string[];
  sectionTitle?: string;
  bloomPreset?: "familiarize" | "balanced" | "exam_prep";
}

export interface QuizTabProps {
  conversationId: string;
  /** ID đề kiểm tra cần mở trực tiếp (ví dụ khi nhấn Badge từ RightSidebar AI Chat) */
  initialQuizId?: string;
  /** Nonce kích hoạt mở lại đề khi nhấn nhiều lần */
  openNonce?: number;
  /** Callback báo cáo ID đề kiểm tra đang mở (hoặc null khi ở danh sách/tạo đề) */
  onActiveQuizChange?: (quizId: string | null) => void;
  /** Yêu cầu mở nhanh chế độ tạo đề đặc trị từ Analytics hoặc TOC Heatmap PDF */
  targetedRequest?: TargetedQuizRequest | null;
  /** Các bộ Flashcard của không gian học tập (dùng cho "Tạo từ Flashcard" và "Chuyển câu sai thành Flashcard") */
  decks?: DeckOption[];
  /** Tài liệu của không gian học tập, dùng cho bộ chọn nguồn khi tạo đề bằng AI. Bỏ trống = dữ liệu giả để test. */
  documents?: DocumentOption[];
  /** Lớp API thật. Bỏ trống để dùng dữ liệu giả lập. */
  api?: QuizApi;
  className?: string;
  /** Không gian học tập đã có tài liệu chưa (đồng bộ với FlashcardTab). Mặc định: true */
  hasDocuments?: boolean;
  /** Chuyển sang tab Tài liệu (dùng ở Empty State khi chưa có tài liệu) */
  onUploadDocument?: () => void;
  /** Gọi sau khi tạo Flashcard từ câu sai — để tab Flashcard tải lại dữ liệu */
  onFlashcardsCreated?: (info: { deckId: string; created: number }) => void;
}

type View =
  | { name: "list" }
  | { name: "detail"; quizId: string }
  | { name: "builder"; quizId: string | null }
  | { name: "taking"; quizId: string; attemptId: string }
  | { name: "grading"; quizId: string; attemptId: string }
  | { name: "result"; quizId: string; attemptId: string };

export function QuizTab({ conversationId, initialQuizId, openNonce, onActiveQuizChange, targetedRequest, decks = [], documents = MOCK_DOCUMENTS, api, className, hasDocuments = true, onUploadDocument, onFlashcardsCreated }: QuizTabProps) {
  const resolvedApi = useMemo(() => api ?? createMockQuizApi(conversationId), [api, conversationId]);
  const store = useQuizStore(resolvedApi, conversationId);

  const [view, setView] = useState<View>({ name: "list" });
  const [pendingQuizId, setPendingQuizId] = useState<string | null>(null);
  const handledTargetedNonceRef = useRef<number | null>(null);
  const [activeTargetedMeta, setActiveTargetedMeta] = useState<Omit<TargetedQuizRequest, "nonce"> | null>(null);
  const [createSource, setCreateSource] = useState<QuizCreateMode | null>(null);
  const [setup, setSetup] = useState<{ quizId: string; retryIds?: string[] } | null>(null);
  const [deleting, setDeleting] = useState<Quiz | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const takingUiStateRef = useRef<Record<string, { idx: number; checkedIds: string[] }>>({});
  const { toast, show: showToast, dismiss: dismissToast, pause: pauseToast, resume: resumeToast } = useToast({ duration: 3200 });
  const scroller = useRef<HTMLDivElement>(null);
  const { setFocusMode } = useFocusMode();
  const workspaceStore = useWorkspaceContextStore();

  const reloadQuizzes = store.reload;

  // Mở nhanh modal tạo đề đặc trị từ Analytics hoặc TOC Heatmap PDF (an toàn React 19, không setState trong render)
  useEffect(() => {
    if (!targetedRequest || targetedRequest.nonce === handledTargetedNonceRef.current) return;
    handledTargetedNonceRef.current = targetedRequest.nonce;
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (cancelled) return;
      setActiveTargetedMeta({
        chunkIds: targetedRequest.chunkIds,
        sectionTitle: targetedRequest.sectionTitle,
        bloomPreset: targetedRequest.bloomPreset,
      });
      setCreateSource("targeted");
      setView({ name: "list" });
    });
    return () => {
      cancelled = true;
    };
  }, [targetedRequest]);

  // Đồng bộ dữ liệu khi điều hướng từ Badge đề kiểm tra AI ở khung Chatbox bên phải
  useEffect(() => {
    const storedId =
      typeof window !== "undefined"
        ? window.sessionStorage.getItem("studymate:open-quiz-id")
        : null;
    const targetId = initialQuizId || storedId;
    if (!targetId) return;

    if (typeof window !== "undefined") {
      window.sessionStorage.removeItem("studymate:open-quiz-id");
    }

    let cancelled = false;
    void Promise.resolve()
      .then(() => {
        if (cancelled) return undefined;
        setPendingQuizId(targetId);
        setView({ name: "detail", quizId: targetId });
        return reloadQuizzes();
      })
      .finally(() => {
        if (!cancelled) {
          setPendingQuizId((prev) => (prev === targetId ? null : prev));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [initialQuizId, openNonce, reloadQuizzes]);

  // Focus Mode: chỉ bật khi đang làm bài / chờ AI chấm. Layout cha tự ẩn Header, Tab, Sidebar.
  const isFocus = view.name === "taking" || view.name === "grading";
  useEffect(() => {
    setFocusMode(isFocus);
    return () => setFocusMode(false);
  }, [isFocus, setFocusMode]);

  const notify = useCallback(
    (msg: string, variant: "success" | "error" = "success") => {
      showToast(variant, msg);
    },
    [showToast],
  );

  useEffect(() => { scroller.current?.scrollTo({ top: 0 }); }, [view.name]);

  const quizOf = (id: string) => store.quizzes.find((q) => q.id === id) ?? null;
  const attemptOf = (quizId: string, id: string): QuizAttempt | null => (store.attempts[quizId] ?? []).find((a) => a.id === id) ?? null;
  const VIEW_DEPTH: Record<View["name"], number> = {
    list: 0,
    builder: 1,
    detail: 1,
    taking: 2,
    grading: 2,
    result: 2,
  };
  const go = (v: View) => {
    const direction = VIEW_DEPTH[v.name] >= VIEW_DEPTH[view.name] ? "forward" : "back";
    navigateWithViewTransition(direction, () => setView(v));
  };

  const openCreate = (s: QuizCreateMode) => {
    setActiveTargetedMeta(null);
    if (s === "manual") go({ name: "builder", quizId: null });
    else setCreateSource(s);
  };

  const saveQuiz = async (quizId: string | null, draft: QuizDraft) => {
    const q = quizId ? await store.updateQuiz(quizId, draft) : await store.createQuiz(draft);
    notify(quizId ? "Đã lưu thay đổi" : "Đã tạo bài kiểm tra");
    go({ name: "detail", quizId: q.id });
  };

  const startAttempt = async (s: TestSetup) => {
    const quiz = quizOf(setup!.quizId)!;
    const att = await store.startAttempt(quiz, s);
    setSetup(null);
    setSubmitError(null);
    go({ name: "taking", quizId: quiz.id, attemptId: att.id });
  };

  const submit = async (quiz: Quiz, att: QuizAttempt, timeSpentSec: number) => {
    if (submitting) return;
    setSubmitting(true);
    setSubmitError(null);
    const ids = att.config?.questionOrder ?? quiz.questions.map((q) => q.id);
    const hasEssay = quiz.questions.some((q) => q.type === "essay" && ids.includes(q.id));
    if (hasEssay) go({ name: "grading", quizId: quiz.id, attemptId: att.id });
    try {
      const res = await store.submitAttempt(att, timeSpentSec, hasEssay);
      delete takingUiStateRef.current[att.id];
      go({ name: "result", quizId: quiz.id, attemptId: res.id });
    } catch (err) {
      const msg = extractClientApiError(
        err,
        "Không thể nộp bài. Bài làm của bạn vẫn được giữ nguyên, hãy kiểm tra kết nối và thử lại.",
      );
      setSubmitError(msg);
      notify(msg, "error");
      go({ name: "taking", quizId: quiz.id, attemptId: att.id });
    } finally {
      setSubmitting(false);
    }
  };

  /* ------------------------------ Render theo view ------------------------------ */
  let content: React.ReactNode;
  const quizId = "quizId" in view ? view.quizId : null;
  const quiz = quizId ? quizOf(quizId) : null;
  const viewAttemptId = "attemptId" in view ? view.attemptId : null;

  // Đồng bộ trạng thái Tab Trắc nghiệm vào Context Engine Store
  useEffect(() => {
    if (!workspaceStore) return;
    workspaceStore.setTabSlice("quiz", {
      viewMode: view.name,
      totalQuizzesCount: store.quizzes.length,
      activeQuiz: quiz ? { quizId: quiz.id, title: quiz.title } : null,
      activeAttempt: viewAttemptId
        ? {
            attemptId: viewAttemptId,
          }
        : null,
    });
  }, [
    workspaceStore,
    view.name,
    store.quizzes.length,
    quiz,
    viewAttemptId,
  ]);

  useEffect(() => {
    return () => {
      workspaceStore?.clearTabSlice("quiz");
    };
  }, [workspaceStore]);

  // Báo cáo ID đề đang xem để lưu trạng thái xuyên thiết bị (luôn khôi phục về detail, không auto-resume taking)
  useEffect(() => {
    if (store.loading || pendingQuizId) return;
    if (
      (view.name === "detail" ||
        view.name === "taking" ||
        view.name === "grading" ||
        view.name === "result") &&
      quiz
    ) {
      onActiveQuizChange?.(quiz.id);
    } else {
      onActiveQuizChange?.(null);
    }
  }, [view.name, quiz, store.loading, pendingQuizId, onActiveQuizChange]);

  if (view.name === "list") {
    content = (
      <QuizListView
        quizzes={store.quizzes} attempts={store.attempts} weakSummary={store.weakSummary} loading={store.loading} error={store.error} onRetry={store.reload}
        onCreate={openCreate}
        hasDocuments={hasDocuments} hasDecks={decks.length > 0} onUploadDocument={onUploadDocument}
        onOpen={(q) => go({ name: "detail", quizId: q.id })}
        onStart={(q) => {
          const running = (store.attempts[q.id] ?? []).find((a) => a.status === "in_progress");
          setSubmitError(null);
          if (running) go({ name: "taking", quizId: q.id, attemptId: running.id });
          else setSetup({ quizId: q.id });
        }}
        onEdit={(q) => go({ name: "builder", quizId: q.id })}
        onDelete={setDeleting}
      />
    );
  } else if (view.name === "builder") {
    content = (
      <QuizBuilderView
        key={view.quizId ?? "new"} quiz={view.quizId ? quiz : null}
        onCancel={() => go(view.quizId ? { name: "detail", quizId: view.quizId } : { name: "list" })}
        onSave={(d) => saveQuiz(view.quizId, d)}
      />
    );
  } else if (!quiz) {
    if (view.name === "detail" && (store.loading || pendingQuizId === view.quizId)) {
      content = (
        <div className="space-y-4 animate-pulse motion-reduce:animate-none" aria-busy="true" aria-label="Đang tải bài kiểm tra">
          <div className="h-8 w-40 rounded-xl bg-[var(--qz-fill)]" />
          <div className="h-44 rounded-[24px] bg-[var(--qz-fill)]" />
          <div className="h-64 rounded-[24px] bg-[var(--qz-fill)]" />
        </div>
      );
    } else {
      content = (
        <QuizListView
          quizzes={store.quizzes} attempts={store.attempts} weakSummary={store.weakSummary} loading={store.loading} error={store.error} onRetry={store.reload}
          onCreate={openCreate}
          hasDocuments={hasDocuments} hasDecks={decks.length > 0} onUploadDocument={onUploadDocument}
          onOpen={(q) => go({ name: "detail", quizId: q.id })}
          onStart={(q) => {
            const running = (store.attempts[q.id] ?? []).find((a) => a.status === "in_progress");
            if (running) go({ name: "taking", quizId: q.id, attemptId: running.id });
            else setSetup({ quizId: q.id });
          }}
          onEdit={(q) => go({ name: "builder", quizId: q.id })}
          onDelete={setDeleting}
        />
      );
    }
  } else if (view.name === "detail") {
    content = (
      <QuizOverviewView
        quiz={quiz} attempts={store.attempts[quiz.id] ?? []}
        onBack={() => go({ name: "list" })}
        onEdit={() => go({ name: "builder", quizId: quiz.id })}
        onDelete={() => setDeleting(quiz)}
        onStart={() => setSetup({ quizId: quiz.id })}
        onReview={(a) => go({ name: "result", quizId: quiz.id, attemptId: a.id })}
        onResume={(a) => { setSubmitError(null); go({ name: "taking", quizId: quiz.id, attemptId: a.id }); }}
      />
    );
  } else {
    const att = attemptOf(quiz.id, view.attemptId);
    if (!att) content = null;
    else if (view.name === "grading" || att.status === "grading") content = <GradingState />;
    else if (view.name === "taking" && att.status === "in_progress") {
      const savedTakingUi = takingUiStateRef.current[att.id];
      content = (
        <TestTakingView
          key={att.id}
          quiz={quiz}
          attempt={att}
          initialIdx={savedTakingUi?.idx}
          initialCheckedIds={savedTakingUi?.checkedIds}
          onUiStateChange={(state) => {
            takingUiStateRef.current[att.id] = state;
          }}
          submitting={submitting}
          submitError={submitError}
          onDismissSubmitError={() => setSubmitError(null)}
          onAnswer={(a) => store.patchAnswer(att, a)}
          onSubmit={(t) => submit(quiz, att, t)}
          onExit={async (t) => {
            setSubmitError(null);
            await store.saveProgress(att, t);
            go({ name: "detail", quizId: quiz.id });
          }}
        />
      );
    } else {
      content = (
        <ResultView
          quiz={quiz} attempt={att} decks={decks}
          onBack={() => go({ name: "detail", quizId: quiz.id })}
          onRetryAll={() => setSetup({ quizId: quiz.id })}
          onRetryIncomplete={(ids) => setSetup({ quizId: quiz.id, retryIds: ids })}
          onOverride={(qid, s: Exclude<EvaluationStatus, "pending">) => store.overrideEvaluation(att, qid, s)}
          onGenerateTargeted={() => setCreateSource("targeted")}
          onConvert={async (ids, target: FlashcardTarget) => {
            const r = await store.convertToFlashcards(att.id, ids, target);
            notify(`Đã tạo ${r.created} thẻ Flashcard`);
            onFlashcardsCreated?.(r);
          }}
        />
      );
    }
  }

  const setupQuiz = setup ? quizOf(setup.quizId) : null;

  return (
    <div ref={scroller} className={cx("qz-root h-full min-h-0 overflow-y-auto overscroll-y-contain text-foreground", className)}>
      <DirectionalViewTransition key={view.name}>
        <div className={cx("mx-auto w-full max-w-[1400px] px-4 sm:px-6", isFocus ? "pt-0 pb-[max(1.5rem,env(safe-area-inset-bottom))]" : "pt-4 pb-[max(6rem,calc(env(safe-area-inset-bottom)+5rem))] sm:pt-6 sm:pb-24")}>{content}</div>
      </DirectionalViewTransition>

      {createSource && (
        <CreateQuizDialog
          open
          key={`${createSource}:${targetedRequest?.nonce ?? 0}`}
          initialSource={createSource}
          decks={decks}
          documents={documents}
          weakSummary={store.weakSummary}
          targetedChunkIds={activeTargetedMeta?.chunkIds}
          targetedSectionTitle={activeTargetedMeta?.sectionTitle}
          initialBloomPreset={activeTargetedMeta?.bloomPreset}
          onClose={() => { setCreateSource(null); setActiveTargetedMeta(null); }}
          onManual={() => undefined}
          onGenerateAI={async (o) => { const q = await store.generateWithAI(o); setCreateSource(null); setActiveTargetedMeta(null); notify("AI đã tạo xong đề kiểm tra"); go({ name: "detail", quizId: q.id }); }}
          onGenerateDeck={async (o) => { const q = await store.generateFromDeck(o); setCreateSource(null); setActiveTargetedMeta(null); notify("Đã tạo bài kiểm tra từ bộ thẻ"); go({ name: "detail", quizId: q.id }); }}
          onGenerateTargeted={async (o) => { const q = await store.generateTargetedQuiz(o); setCreateSource(null); setActiveTargetedMeta(null); notify("AI đã tạo xong đề ôn tập bù lỗ hổng"); go({ name: "detail", quizId: q.id }); }}
        />
      )}

      {setup && setupQuiz && <TestSetupModal quiz={setupQuiz} retryIds={setup.retryIds} onClose={() => setSetup(null)} onStart={startAttempt} />}

      <Modal
        open={Boolean(deleting)} onClose={() => setDeleting(null)} size="sm" title="Xóa bài kiểm tra?"
        description={deleting ? `“${deleting.title}” và toàn bộ lịch sử làm bài sẽ bị xóa vĩnh viễn.` : undefined}
        footer={
          <>
            <Button variant="tertiary" onClick={() => setDeleting(null)}>Hủy</Button>
            <Button
              variant="primary" className="!bg-[var(--qz-danger)] hover:!opacity-90"
              onClick={async () => {
                const q = deleting!;
                setDeleting(null);
                await store.deleteQuiz(q.id);
                notify("Đã xóa bài kiểm tra");
                go({ name: "list" });
              }}
            >
              Xóa đề
            </Button>
          </>
        }
      >
        <p className="text-[14px] text-[var(--on-surface-variant)]">Hành động này không thể hoàn tác.</p>
      </Modal>

      <ToastViewport
        toast={toast}
        onDismiss={dismissToast}
        onPause={pauseToast}
        onResume={resumeToast}
      />
    </div>
  );
}

export default QuizTab;
