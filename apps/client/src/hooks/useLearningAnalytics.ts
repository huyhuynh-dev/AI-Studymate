"use client";

import { useCallback } from 'react';
import useSWR from 'swr';
import { extractClientApiError } from '@/lib/api-error.helper';
import { analyticsApi } from '@/services/analytics.api';
import { workspaceSwrKeys } from '@/lib/workspace-sync';
import type {
  ConversationAnalyticsResponse,
  DocumentMasteryResponse,
  SubjectAnalyticsResponse,
} from '@/types';

function extractAnalyticsError(err: unknown, fallback: string): string {
  if (!err) return '';
  return extractClientApiError(err, fallback, { firstArrayItemOnly: true });
}

export function useConversationAnalytics(
  conversationId?: string | null,
  enabled = true,
  windowDays = 30
) {
  const swrKey =
    enabled && conversationId
      ? workspaceSwrKeys.conversationAnalytics(conversationId, windowDays)
      : null;

  const { data, error, isLoading, isValidating, mutate } =
    useSWR<ConversationAnalyticsResponse>(
      swrKey,
      () =>
        analyticsApi.getConversationAnalytics(conversationId!, {
          windowDays,
        }),
      {
        revalidateOnFocus: false,
        keepPreviousData: true,
      }
    );

  const refresh = useCallback(async () => {
    await mutate();
  }, [mutate]);

  return {
    analytics: data ?? null,
    isLoading: Boolean(swrKey && isLoading && !data),
    isValidating,
    errorMessage: error
      ? extractAnalyticsError(error, 'Không thể tải dữ liệu phân tích phiên học')
      : null,
    refresh,
  };
}

export function useSubjectAnalytics(
  subjectId?: string | null,
  enabled = true,
  windowDays = 30
) {
  const swrKey =
    enabled && subjectId
      ? [`/analytics/subjects/${subjectId}`, windowDays]
      : null;

  const { data, error, isLoading, isValidating, mutate } =
    useSWR<SubjectAnalyticsResponse>(
      swrKey,
      () =>
        analyticsApi.getSubjectAnalytics(subjectId!, {
          windowDays,
        }),
      {
        revalidateOnFocus: false,
        keepPreviousData: true,
      }
    );

  const refresh = useCallback(async () => {
    await mutate();
  }, [mutate]);

  return {
    analytics: data ?? null,
    isLoading: Boolean(swrKey && isLoading && !data),
    isValidating,
    errorMessage: error
      ? extractAnalyticsError(error, 'Không thể tải phân tích tổng hợp môn học')
      : null,
    refresh,
  };
}

export function useDocumentMastery(
  documentId?: string | null,
  enabled = true
) {
  const swrKey =
    enabled && documentId ? `/analytics/documents/${documentId}/mastery` : null;

  const { data, error, isLoading, isValidating, mutate } =
    useSWR<DocumentMasteryResponse>(
      swrKey,
      () => analyticsApi.getDocumentMastery(documentId!),
      {
        revalidateOnFocus: false,
        keepPreviousData: true,
      }
    );

  const refresh = useCallback(async () => {
    await mutate();
  }, [mutate]);

  return {
    mastery: data ?? null,
    isLoading: Boolean(swrKey && isLoading && !data),
    isValidating,
    errorMessage: error
      ? extractAnalyticsError(error, 'Không thể tải bản đồ nhiệt mục lục tài liệu')
      : null,
    refresh,
  };
}
