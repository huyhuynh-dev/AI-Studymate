"use client";

import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import useSWR from 'swr';
import { summariesApi } from '@/services/summaries.api';
import { extractApiErrorMessage } from '@/services/subjects.api';
import { workspaceSwrKeys } from '@/lib/workspace-sync';
import type {
  CreateManualNoteRequest,
  CreateSummaryRequest,
  SummaryItem,
  UpdateSummaryRequest,
} from '@/types';

export type AutoSaveStatus = 'saved' | 'saving' | 'unsaved' | 'error';

export interface NoteAutoSavePatch {
  title?: string;
  contentJson?: unknown[];
}

interface PendingNoteSave extends NoteAutoSavePatch {
  summaryId: string;
  revision: number;
}

export function useSummaries(conversationId?: string | null) {
  const [selectedSummaryId, setSelectedSummaryId] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isCreatingNote, setIsCreatingNote] = useState(false);
  const [isRefining, setIsRefining] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [autoSaveStatus, setAutoSaveStatus] = useState<AutoSaveStatus>('saved');
  const [autoSaveError, setAutoSaveError] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Lưu thay đổi đang chờ debounce để gộp request và giữ lại an toàn nếu mất kết nối
  const pendingSaveRef = useRef<PendingNoteSave | null>(null);
  const saveRevisionRef = useRef(0);

  const { data: summaries = [], isLoading, mutate } = useSWR<SummaryItem[]>(
    conversationId ? workspaceSwrKeys.summaries(conversationId) : null,
    () => summariesApi.getByConversationId(conversationId!),
    {
      revalidateOnFocus: false,
    },
  );

  // Suy xuất trực tiếp khi render thay vì đồng bộ bằng useEffect
  const activeSummary = useMemo(() => {
    if (summaries.length === 0) return null;
    if (selectedSummaryId) {
      const matched = summaries.find((item) => item.id === selectedSummaryId);
      if (matched) return matched;
    }
    return summaries[0];
  }, [summaries, selectedSummaryId]);

  const effectiveSelectedId = activeSummary?.id ?? null;

  const clearError = useCallback(() => setErrorMessage(null), []);

  const applyOptimisticPatch = useCallback(
    async (summaryId: string, patch: NoteAutoSavePatch) => {
      const nowIso = new Date().toISOString();
      await mutate(
        (prev) =>
          prev?.map((item) =>
            item.id === summaryId
              ? {
                  ...item,
                  ...(patch.title !== undefined ? { title: patch.title } : {}),
                  ...(patch.contentJson !== undefined
                    ? { contentJson: patch.contentJson }
                    : {}),
                  updatedAt: nowIso,
                }
              : item,
          ),
        false,
      );
    },
    [mutate],
  );

  const persistPatch = useCallback(
    async (pending: PendingNoteSave): Promise<SummaryItem | undefined> => {
      const payload: UpdateSummaryRequest = {};
      if (pending.title !== undefined) {
        payload.title = pending.title;
      }
      if (pending.contentJson !== undefined) {
        payload.contentJson = pending.contentJson;
      }
      if (payload.title === undefined && payload.contentJson === undefined) {
        return undefined;
      }

      const updated = await summariesApi.update(pending.summaryId, payload);
      await mutate(
        (prev) =>
          prev?.map((item) => {
            if (item.id !== pending.summaryId) return item;
            const newerPending = pendingSaveRef.current;
            if (newerPending?.summaryId === pending.summaryId) {
              return {
                ...updated,
                ...(newerPending.title !== undefined
                  ? { title: newerPending.title }
                  : {}),
                ...(newerPending.contentJson !== undefined
                  ? { contentJson: newerPending.contentJson }
                  : {}),
              };
            }
            return updated;
          }),
        false,
      );
      return updated;
    },
    [mutate],
  );

  const performSave = useCallback(
    async (snapshot: PendingNoteSave): Promise<boolean> => {
      setAutoSaveStatus('saving');
      setAutoSaveError(null);

      try {
        await persistPatch(snapshot);
        if (pendingSaveRef.current?.revision === snapshot.revision) {
          pendingSaveRef.current = null;
          setAutoSaveStatus('saved');
        }
        return true;
      } catch (err: unknown) {
        if (!pendingSaveRef.current) {
          pendingSaveRef.current = snapshot;
        }
        const msg = extractApiErrorMessage(
          err,
          'Không thể lưu ghi chú vì mất kết nối mạng. Thay đổi vẫn được giữ tạm.',
        );
        setAutoSaveError(msg);
        setAutoSaveStatus('error');
        console.warn('Tự động lưu ghi chú tạm gián đoạn:', msg);
        return false;
      }
    },
    [persistPatch],
  );

  /**
   * Đẩy ngay thay đổi còn chờ lên máy chủ; trả về true nếu đã đồng bộ xong, false nếu thất bại (giữ nguyên dữ liệu)
   */
  const flushPendingSave = useCallback(async (): Promise<boolean> => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }

    const pending = pendingSaveRef.current;
    if (!pending) {
      return autoSaveStatus !== 'error';
    }

    await applyOptimisticPatch(pending.summaryId, pending);
    return await performSave(pending);
  }, [applyOptimisticPatch, autoSaveStatus, performSave]);

  const hasPendingSave = useCallback((): boolean => {
    return Boolean(pendingSaveRef.current) || autoSaveStatus === 'error' || autoSaveStatus === 'saving' || autoSaveStatus === 'unsaved';
  }, [autoSaveStatus]);

  const discardPendingChanges = useCallback(
    (summaryId?: string) => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      pendingSaveRef.current = null;
      setAutoSaveError(null);
      setAutoSaveStatus('saved');
      if (summaryId) {
        void mutate();
      }
    },
    [mutate],
  );

  /**
   * Tự động thử đồng bộ lại ngay khi trình duyệt khôi phục kết nối mạng
   */
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleOnline = () => {
      if (pendingSaveRef.current) {
        void flushPendingSave();
      }
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [flushPendingSave]);

  /**
   * Tạo trang ghi chú thủ công mới (trống hoặc có nội dung ban đầu)
   */
  const createManualNote = async (
    request?: CreateManualNoteRequest,
    options?: { silentError?: boolean },
  ): Promise<SummaryItem | undefined> => {
    if (!conversationId) return undefined;
    setIsCreatingNote(true);
    if (!options?.silentError) {
      setErrorMessage(null);
    }

    try {
      await flushPendingSave();
      const created = await summariesApi.createManual(conversationId, request);
      await mutate((prev) => [created, ...(prev ?? [])], false);
      setSelectedSummaryId(created.id);
      setAutoSaveError(null);
      setAutoSaveStatus('saved');
      return created;
    } catch (err: unknown) {
      const msg = extractApiErrorMessage(err, 'Không thể tạo ghi chú mới');
      if (!options?.silentError) {
        setErrorMessage(msg);
      } else {
        setAutoSaveError(msg);
        setAutoSaveStatus('error');
        console.warn('Chưa thể khởi tạo ghi chú mới do lỗi mạng:', msg);
      }
      throw err;
    } finally {
      setIsCreatingNote(false);
    }
  };

  /**
   * Tạo bản tóm tắt mới qua AI
   */
  const createSummary = async (
    request: CreateSummaryRequest,
  ): Promise<SummaryItem | undefined> => {
    if (!conversationId) return undefined;
    setIsGenerating(true);
    setErrorMessage(null);

    try {
      await flushPendingSave();
      const created = await summariesApi.create(conversationId, request);
      await mutate((prev) => [created, ...(prev ?? [])], false);
      setSelectedSummaryId(created.id);
      setAutoSaveStatus('saved');
      return created;
    } catch (err: unknown) {
      setErrorMessage(extractApiErrorMessage(err, 'Không thể tạo bản tóm tắt AI'));
      throw err;
    } finally {
      setIsGenerating(false);
    }
  };

  /**
   * Tự động lưu tiêu đề & nội dung ghi chú sau 1.5 giây dừng gõ (Debounced Auto-save)
   */
  const autoSaveNote = useCallback(
    (summaryId: string, patch: NoteAutoSavePatch) => {
      setAutoSaveStatus('unsaved');
      setAutoSaveError(null);

      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }

      const nextRevision = ++saveRevisionRef.current;
      const existing = pendingSaveRef.current;
      if (existing && existing.summaryId !== summaryId) {
        void applyOptimisticPatch(existing.summaryId, existing);
        void persistPatch(existing).catch((err: unknown) => {
          console.warn(
            'Chưa thể lưu ghi chú trước đó khi chuyển ghi chú:',
            extractApiErrorMessage(err, 'Lỗi mạng'),
          );
        });
        pendingSaveRef.current = { summaryId, revision: nextRevision, ...patch };
      } else {
        pendingSaveRef.current = {
          summaryId,
          revision: nextRevision,
          ...(existing?.title !== undefined ? { title: existing.title } : {}),
          ...(existing?.contentJson !== undefined
            ? { contentJson: existing.contentJson }
            : {}),
          ...patch,
        };
      }

      debounceTimerRef.current = setTimeout(() => {
        debounceTimerRef.current = null;
        const pending = pendingSaveRef.current;
        if (!pending) return;

        void performSave(pending);
      }, 1500);
    },
    [applyOptimisticPatch, performSave, persistPatch],
  );

  /**
   * Tinh chỉnh ghi chú theo chỉ dẫn người học (Yêu cầu AI chỉnh lại)
   */
  const refineSummary = async (
    instruction: string,
  ): Promise<SummaryItem | undefined> => {
    if (!activeSummary) return undefined;
    setIsRefining(true);
    setErrorMessage(null);

    try {
      const updated = await summariesApi.refine(activeSummary.id, { instruction });
      await mutate(
        (prev) =>
          prev?.map((item) => (item.id === activeSummary.id ? updated : item)),
        false,
      );
      setAutoSaveStatus('saved');
      return updated;
    } catch (err: unknown) {
      setErrorMessage(extractApiErrorMessage(err, 'Không thể tinh chỉnh ghi chú'));
      throw err;
    } finally {
      setIsRefining(false);
    }
  };

  /**
   * Xuất ghi chú ra PDF và kích hoạt tải về trên trình duyệt
   */
  const exportPdf = async (
    targetSummaryId?: string,
  ): Promise<string | undefined> => {
    const target = targetSummaryId
      ? summaries.find((item) => item.id === targetSummaryId)
      : activeSummary;
    if (!target) return undefined;

    setIsExportingPdf(true);
    setErrorMessage(null);

    try {
      if (pendingSaveRef.current?.summaryId === target.id) {
        await flushPendingSave();
      }

      const { downloadUrl } = await summariesApi.exportPdf(target.id);
      if (downloadUrl) {
        const baseName = target.title.trim() || 'Ghi-chu-hoc-tap';
        const anchor = document.createElement('a');
        anchor.href = downloadUrl;
        anchor.target = '_blank';
        anchor.rel = 'noopener noreferrer';
        anchor.download = `${baseName}.pdf`;
        document.body.appendChild(anchor);
        anchor.click();
        document.body.removeChild(anchor);
      }
      return downloadUrl;
    } catch (err: unknown) {
      setErrorMessage(extractApiErrorMessage(err, 'Không thể xuất file PDF'));
      throw err;
    } finally {
      setIsExportingPdf(false);
    }
  };

  /**
   * Đổi tên ghi chú
   */
  const renameSummary = async (summaryId: string, newTitle: string) => {
    const trimmed = newTitle.trim();
    if (!trimmed) return;

    if (pendingSaveRef.current?.summaryId === summaryId) {
      if (pendingSaveRef.current.contentJson !== undefined) {
        pendingSaveRef.current = {
          summaryId,
          revision: ++saveRevisionRef.current,
          contentJson: pendingSaveRef.current.contentJson,
        };
      } else {
        pendingSaveRef.current = null;
        if (debounceTimerRef.current) {
          clearTimeout(debounceTimerRef.current);
          debounceTimerRef.current = null;
        }
      }
    }

    try {
      const updated = await summariesApi.update(summaryId, { title: trimmed });
      await mutate(
        (prev) => prev?.map((item) => (item.id === summaryId ? updated : item)),
        false,
      );
    } catch (err: unknown) {
      setErrorMessage(extractApiErrorMessage(err, 'Không thể đổi tên ghi chú'));
      throw err;
    }
  };

  /**
   * Xóa ghi chú
   */
  const deleteSummary = async (summaryId: string) => {
    if (pendingSaveRef.current?.summaryId === summaryId) {
      pendingSaveRef.current = null;
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
    }

    try {
      await summariesApi.delete(summaryId);
      const remaining = summaries.filter((item) => item.id !== summaryId);
      await mutate(
        (prev) => (prev ?? []).filter((item) => item.id !== summaryId),
        false,
      );
      if (effectiveSelectedId === summaryId) {
        setSelectedSummaryId(remaining[0]?.id ?? null);
      }
    } catch (err: unknown) {
      setErrorMessage(extractApiErrorMessage(err, 'Không thể xóa ghi chú'));
      throw err;
    }
  };

  // Dọn dẹp timer và lưu thay đổi còn dang dở khi unmount
  useEffect(() => {
    return () => {
      const pending = pendingSaveRef.current;
      if (pending) {
        pendingSaveRef.current = null;
        const payload: UpdateSummaryRequest = {};
        if (pending.title !== undefined) {
          payload.title = pending.title;
        }
        if (pending.contentJson !== undefined) {
          payload.contentJson = pending.contentJson;
        }
        if (payload.title !== undefined || payload.contentJson !== undefined) {
          void summariesApi.update(pending.summaryId, payload).catch((err: unknown) => {
            console.warn(
              'Chưa thể lưu ghi chú khi rời trang:',
              extractApiErrorMessage(err, 'Lỗi mạng'),
            );
          });
        }
      }
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
    };
  }, []);

  return {
    summaries,
    activeSummary,
    selectedSummaryId: effectiveSelectedId,
    setSelectedSummaryId,
    isLoading,
    isGenerating,
    isCreatingNote,
    isRefining,
    isExportingPdf,
    autoSaveStatus,
    autoSaveError,
    errorMessage,
    clearError,
    createManualNote,
    createSummary,
    autoSaveNote,
    flushPendingSave,
    hasPendingSave,
    discardPendingChanges,
    refineSummary,
    exportPdf,
    renameSummary,
    deleteSummary,
    refreshSummaries: useCallback(async () => {
      await mutate();
    }, [mutate]),
  };
}
