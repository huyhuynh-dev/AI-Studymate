"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Download,
  ExternalLink,
  Globe,
  Loader2,
  Maximize2,
  Minimize2,
  Pencil,
  RefreshCw,
  Save,
  Search,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import type { DocumentItem, DocumentStatus } from '@/types';
import { documentsApi, extractDocumentApiError } from '@/services/documents.api';
import { subscribeWorkspaceSync } from '@/lib/workspace-sync';
import {
  getWebSourceDomain,
  getWebSourceUrl,
  isWebSourceDocument,
} from '@/lib/web-source-url.helper';
import { useFocusMode } from '@/components/layout';
import { useBeforeUnloadWarning } from '@/hooks/useBeforeUnloadWarning';
import DocumentViewerHeader, {
  type DocumentViewerOverflowItem,
} from '../shared/DocumentViewerHeader';
import { UnsavedChangesDialog } from '@/components/ui/UnsavedChangesDialog';
import { RenameDocumentModal } from '../RenameDocumentModal';
import { resolveDocumentEditorProfile } from './document-format-profiles';
import {
  MarkdownWysiwygCanvas,
} from './MarkdownWysiwygCanvas';
import {
  StructuredSourceCanvas,
  validateStructuredContent,
} from './StructuredSourceCanvas';
import { CitationEvidenceBanner } from './CitationEvidenceBanner';
import type {
  CitationResolutionTier,
  EditorCitationTarget,
  ProseMirrorCitationResolution,
  StructuredCitationResolution,
} from './text-anchor-resolver';

export interface DocumentTextEditorProps {
  document: DocumentItem;
  onClose: () => void;
  onDownload?: (documentId: string, fileName: string) => void;
  onRename?: (documentId: string, fileName: string) => Promise<DocumentItem>;
  onNotify?: (variant: 'success' | 'error', message: string) => void;
  onDocumentUpdated?: (doc: DocumentItem) => void;
  compactReaderMode?: boolean;
  isExternalFullscreen?: boolean;
  onToggleExternalFullscreen?: () => void;
  citationTarget?: EditorCitationTarget | null;
  onCitationDismiss?: () => void;
  highlightSnippet?: string | null;
  onSnippetLocated?: () => void;
  className?: string;
}

const AUTO_SAVE_DEBOUNCE_MS = 2000;
const AI_SYNC_POLL_INTERVAL_MS = 2500;

export default function DocumentTextEditor({
  document,
  onClose,
  onDownload,
  onRename,
  onNotify,
  onDocumentUpdated,
  compactReaderMode = false,
  isExternalFullscreen = false,
  onToggleExternalFullscreen,
  citationTarget,
  onCitationDismiss,
  highlightSnippet,
  onSnippetLocated,
  className = '',
}: DocumentTextEditorProps) {
  const { isFocusMode, toggleFocusMode } = useFocusMode();
  const effectiveFullscreen = compactReaderMode ? isExternalFullscreen : isFocusMode;
  const handleToggleFullscreen = compactReaderMode
    ? onToggleExternalFullscreen
    : toggleFocusMode;

  const profile = useMemo(() => resolveDocumentEditorProfile(document), [document]);

  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [content, setContent] = useState('');
  const [savedContent, setSavedContent] = useState('');
  const [version, setVersion] = useState(document.content_version ?? 1);
  const [indexedVersion, setIndexedVersion] = useState(document.indexed_version ?? 0);
  const [embedStatus, setEmbedStatus] = useState<DocumentStatus>(document.embed_status);
  const [syncError, setSyncError] = useState<string | null>(document.sync_error ?? null);
  const [readOnly, setReadOnly] = useState(false);
  const [readOnlyReason, setReadOnlyReason] = useState<string | null>(null);
  const [userToolbarOverride, setUserToolbarOverride] = useState<boolean | null>(null);
  const [findToggleSignal, setFindToggleSignal] = useState(0);
  const [docStats, setDocStats] = useState<{ words: number; chars: number } | null>(null);

  const supportsWysiwygBar =
    profile.mode === 'markdown_wysiwyg' || profile.mode === 'html_wysiwyg';
  const effectiveToolbarOpen =
    userToolbarOverride ?? (supportsWysiwygBar && !readOnly);
  const handleToggleToolbar = useCallback(() => {
    setUserToolbarOverride((prev) => {
      const current = prev ?? (supportsWysiwygBar && !readOnly);
      return !current;
    });
  }, [readOnly, supportsWysiwygBar]);

  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isRenameModalOpen, setIsRenameModalOpen] = useState(false);
  const [showUnsavedDialog, setShowUnsavedDialog] = useState(false);
  const [conflictMessage, setConflictMessage] = useState<string | null>(null);
  const [externalUpdateBanner, setExternalUpdateBanner] = useState<{
    message: string;
    deleted?: boolean;
  } | null>(null);
  const [dismissedCitationKey, setDismissedCitationKey] = useState<string | null>(null);
  const [scrollToCitationNonce, setScrollToCitationNonce] = useState(0);
  const [resolvedInfo, setResolvedInfo] = useState<{
    key: string;
    tier: CitationResolutionTier;
    startLine?: number | null;
    endLine?: number | null;
  } | null>(null);

  const fallbackCitationTarget = useMemo<EditorCitationTarget | null>(() => {
    if (citationTarget) return citationTarget;
    if (highlightSnippet && highlightSnippet.trim()) {
      return {
        documentId: document.id,
        fileName: document.file_name,
        rawContent: highlightSnippet,
        nonce: 1,
      };
    }
    return null;
  }, [citationTarget, highlightSnippet, document.id, document.file_name]);

  const activeCitationKey = fallbackCitationTarget
    ? `${fallbackCitationTarget.documentId}:${fallbackCitationTarget.nonce}:${fallbackCitationTarget.rawContent?.slice(0, 24) ?? ''}`
    : null;

  const activeCitation =
    fallbackCitationTarget && activeCitationKey !== dismissedCitationKey
      ? fallbackCitationTarget
      : null;

  const activeResolvedMeta =
    resolvedInfo && activeCitationKey && resolvedInfo.key === activeCitationKey
      ? resolvedInfo
      : null;

  const handleDismissCitation = useCallback(() => {
    if (activeCitationKey) {
      setDismissedCitationKey(activeCitationKey);
    }
    onCitationDismiss?.();
    onSnippetLocated?.();
  }, [activeCitationKey, onCitationDismiss, onSnippetLocated]);

  const handleCitationResolutionUpdate = useCallback(
    (resolution: ProseMirrorCitationResolution | StructuredCitationResolution | null) => {
      if (!activeCitationKey || !resolution) return;
      const startLine = 'startLine' in resolution ? resolution.startLine : null;
      const endLine = 'endLine' in resolution ? resolution.endLine : null;
      setResolvedInfo({
        key: activeCitationKey,
        tier: resolution.tier,
        startLine,
        endLine,
      });
    },
    [activeCitationKey],
  );

  const mountedRef = useRef(true);
  const versionRef = useRef(document.content_version ?? 1);
  const savedContentRef = useRef('');
  const latestContentRef = useRef('');
  const inFlightSaveRef = useRef(false);
  const inFlightPromiseRef = useRef<Promise<void> | null>(null);
  const queuedSaveRef = useRef(false);
  const conflictRef = useRef(false);
  const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onDocumentUpdatedRef = useRef(onDocumentUpdated);
  const onNotifyRef = useRef(onNotify);

  useEffect(() => {
    onDocumentUpdatedRef.current = onDocumentUpdated;
    onNotifyRef.current = onNotify;
  });

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (autoSaveTimerRef.current) {
        clearTimeout(autoSaveTimerRef.current);
      }
    };
  }, []);

  const loadContent = useCallback(async (withLoadingSpinner = true) => {
    if (withLoadingSpinner) {
      setIsLoading(true);
    }
    setLoadError(null);
    setConflictMessage(null);
    setExternalUpdateBanner(null);
    conflictRef.current = false;
    queuedSaveRef.current = false;
    setSaveError(null);

    try {
      const data = await documentsApi.getContent(document.id);
      if (!mountedRef.current) return;

      versionRef.current = data.version;
      savedContentRef.current = data.content;
      latestContentRef.current = data.content;

      setContent(data.content);
      setSavedContent(data.content);
      setVersion(data.version);
      setIndexedVersion(data.indexedVersion);
      setEmbedStatus(data.embedStatus);
      setSyncError(data.syncError);
      setReadOnly(data.readOnly);
      setReadOnlyReason(data.readOnlyReason);
    } catch (err: unknown) {
      if (!mountedRef.current) return;
      const extracted = extractDocumentApiError(
        err,
        'Không thể tải nội dung tài liệu từ máy chủ.',
      );
      setLoadError(extracted.message);
    } finally {
      if (mountedRef.current) {
        setIsLoading(false);
      }
    }
  }, [document.id]);

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) {
        void loadContent(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [loadContent]);

  useEffect(() => {
    if (profile.mode === 'structured_source' && highlightSnippet && !isLoading && onSnippetLocated) {
      onSnippetLocated();
    }
  }, [profile.mode, highlightSnippet, isLoading, onSnippetLocated]);

  const jsonValidationError = useMemo(
    () =>
      profile.mode === 'structured_source'
        ? validateStructuredContent(profile.language, content)
        : null,
    [profile.mode, profile.language, content],
  );

  const isDirty = !readOnly && content !== savedContent;
  const isDirtyRef = useRef(isDirty);
  isDirtyRef.current = isDirty;
  const loadContentRef = useRef(loadContent);
  loadContentRef.current = loadContent;

  useEffect(() => {
    if (!document.conversation_id) return;

    const unsubscribe = subscribeWorkspaceSync(
      document.conversation_id,
      ['document'],
      (event) => {
        if (event.entityId !== document.id) return;

        if (event.action === 'deleted') {
          setExternalUpdateBanner({
            message:
              'Tài liệu này vừa bị xóa bởi AI hoặc thao tác hoàn tác.',
            deleted: true,
          });
          return;
        }

        if (!isDirtyRef.current && !inFlightSaveRef.current) {
          void loadContentRef.current(false).then(() => {
            onNotifyRef.current?.(
              'success',
              'Nội dung tài liệu vừa được đồng bộ theo bản cập nhật mới từ AI.',
            );
          });
          return;
        }

        setExternalUpdateBanner({
          message:
            'Có bản cập nhật mới từ AI — nội dung bạn đang chỉnh sửa vẫn được giữ nguyên.',
          deleted: false,
        });
      },
    );

    return unsubscribe;
  }, [document.conversation_id, document.id]);

  useBeforeUnloadWarning(isDirty && !compactReaderMode);

  const performSave = useCallback(
    async (options?: { manual?: boolean }): Promise<boolean> => {
      if (readOnly || conflictRef.current || isLoading) {
        return false;
      }

      const contentToSave = latestContentRef.current;
      if (contentToSave === savedContentRef.current) {
        return true;
      }

      if (profile.mode === 'structured_source') {
        const syntaxErr = validateStructuredContent(profile.language, contentToSave);
        if (syntaxErr) {
          if (options?.manual) {
            setSaveError(`JSON chưa hợp lệ: ${syntaxErr}`);
          }
          return false;
        }
      }

      if (inFlightSaveRef.current) {
        queuedSaveRef.current = true;
        return false;
      }

      if (autoSaveTimerRef.current) {
        clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }

      inFlightSaveRef.current = true;
      setIsSaving(true);
      setSaveError(null);

      let saveSucceeded = false;

      const saveTask = (async () => {
        try {
          const res = await documentsApi.updateContent(document.id, {
            content: contentToSave,
            expectedVersion: versionRef.current,
          });

          if (!mountedRef.current) return;

          versionRef.current = res.version;
          savedContentRef.current = contentToSave;

          setVersion(res.version);
          setIndexedVersion(res.indexedVersion);
          setEmbedStatus(res.embedStatus);
          setSyncError(res.document.sync_error ?? null);
          setSavedContent(contentToSave);
          saveSucceeded = true;

          onDocumentUpdatedRef.current?.(res.document);
          if (options?.manual) {
            onNotify?.('success', 'Đã lưu thay đổi tài liệu.');
          }
        } catch (err: unknown) {
          if (!mountedRef.current) return;
          const extracted = extractDocumentApiError(
            err,
            'Không thể lưu nội dung tài liệu.',
          );
          if (extracted.status === 409) {
            conflictRef.current = true;
            setConflictMessage(extracted.message);
          } else {
            setSaveError(extracted.message);
          }
          if (options?.manual) {
            onNotify?.('error', extracted.message);
          }
        } finally {
          inFlightSaveRef.current = false;
          inFlightPromiseRef.current = null;
          if (mountedRef.current) {
            setIsSaving(false);
          }
          if (
            queuedSaveRef.current &&
            mountedRef.current &&
            !conflictRef.current &&
            latestContentRef.current !== savedContentRef.current
          ) {
            queuedSaveRef.current = false;
            void performSave({ manual: false });
          }
        }
      })();

      inFlightPromiseRef.current = saveTask;
      await saveTask;
      return saveSucceeded;
    },
    [document.id, isLoading, profile.mode, profile.language, readOnly, onNotify],
  );

  const handleContentChange = useCallback(
    (nextValue: string) => {
      latestContentRef.current = nextValue;
      setContent(nextValue);
      setSaveError(null);

      if (readOnly || conflictRef.current) {
        return;
      }

      if (autoSaveTimerRef.current) {
        clearTimeout(autoSaveTimerRef.current);
      }

      autoSaveTimerRef.current = setTimeout(() => {
        void performSave({ manual: false });
      }, AUTO_SAVE_DEBOUNCE_MS);
    },
    [performSave, readOnly],
  );

  // Phím tắt Ctrl+S / Cmd+S lưu ngay lập tức
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void performSave({ manual: true });
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [performSave]);

  // Phím Esc tắt vùng highlight trích dẫn trước khi kích hoạt hành vi Esc đóng panel bên ngoài
  useEffect(() => {
    if (!activeCitation) return;

    const handleEscapeHighlight = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      handleDismissCitation();
    };

    window.addEventListener('keydown', handleEscapeHighlight, { capture: true });
    return () => {
      window.removeEventListener('keydown', handleEscapeHighlight, { capture: true });
    };
  }, [activeCitation, handleDismissCitation]);

  const isAiSyncing =
    embedStatus === 'pending' ||
    embedStatus === 'processing' ||
    (embedStatus !== 'failed' && version > indexedVersion);

  // Tầng 2: Polling nhẹ trạng thái đồng bộ Vector Index sau khi lưu
  useEffect(() => {
    if (isLoading || !isAiSyncing) {
      return;
    }

    const timer = setInterval(() => {
      void documentsApi
        .getById(document.id)
        .then((latest) => {
          if (!mountedRef.current) return;
          setEmbedStatus(latest.embed_status);
          setIndexedVersion(latest.indexed_version ?? 0);
          setSyncError(latest.sync_error ?? null);
          onDocumentUpdatedRef.current?.(latest);
        })
        .catch(() => {
          // Bỏ qua lỗi mạng tạm thời trong chu kỳ poll
        });
    }, AI_SYNC_POLL_INTERVAL_MS);

    return () => clearInterval(timer);
  }, [document.id, isLoading, isAiSyncing]);

  const handleCloseWithFlush = async () => {
    if (inFlightPromiseRef.current) {
      await inFlightPromiseRef.current.catch(() => {});
    }
    if (
      !compactReaderMode &&
      !readOnly &&
      latestContentRef.current !== savedContentRef.current
    ) {
      if (conflictRef.current || jsonValidationError) {
        setShowUnsavedDialog(true);
        return;
      }
      const saved = await performSave({ manual: true });
      if (!saved) {
        setShowUnsavedDialog(true);
        return;
      }
    }
    onClose();
  };

  const canSearchContent =
    !isLoading &&
    !loadError &&
    (supportsWysiwygBar ||
      profile.mode === 'plain_text' ||
      profile.mode === 'structured_source');

  const isWebSource = isWebSourceDocument(document);
  const webSourceUrl = getWebSourceUrl(document);
  const webSourceDomain = getWebSourceDomain(document);

  const overflowItems: DocumentViewerOverflowItem[] = [
    ...(isWebSource && webSourceUrl
      ? [
          {
            id: 'open-source-url',
            label: 'Mở trang gốc',
            description: webSourceDomain ?? undefined,
            icon: <ExternalLink className="h-4 w-4" />,
            onSelect: () => {
              window.open(webSourceUrl, '_blank', 'noopener,noreferrer');
            },
          },
        ]
      : []),
    ...(supportsWysiwygBar && !isLoading && !loadError
      ? [
          {
            id: 'toggle-toolbar',
            label: effectiveToolbarOpen
              ? 'Ẩn thanh định dạng'
              : 'Hiện thanh định dạng',
            icon: <SlidersHorizontal className="h-4 w-4" />,
            onSelect: handleToggleToolbar,
          },
        ]
      : []),
    ...(canSearchContent
      ? [
          {
            id: 'find',
            label: 'Tìm kiếm (Ctrl+F)',
            icon: <Search className="h-4 w-4" />,
            onSelect: () => setFindToggleSignal((prev) => prev + 1),
          },
        ]
      : []),
    ...(onRename && !compactReaderMode
      ? [
          {
            id: 'rename',
            label: 'Đổi tên tài liệu',
            icon: <Pencil className="h-4 w-4" />,
            onSelect: () => setIsRenameModalOpen(true),
          },
        ]
      : []),
    ...(onDownload
      ? [
          {
            id: 'download',
            label: 'Tải xuống tệp gốc',
            icon: <Download className="h-4 w-4" />,
            onSelect: () => onDownload(document.id, document.file_name),
          },
        ]
      : []),
    ...(handleToggleFullscreen
      ? [
          {
            id: 'fullscreen',
            label: effectiveFullscreen
              ? 'Thu gọn khung nhìn'
              : 'Mở rộng toàn màn hình',
            icon: effectiveFullscreen ? (
              <Minimize2 className="h-4 w-4" />
            ) : (
              <Maximize2 className="h-4 w-4" />
            ),
            onSelect: () => handleToggleFullscreen(),
          },
        ]
      : []),
  ];

  const headerStatusSlot =
    !isLoading && !loadError ? (
      <div className="flex items-center gap-1.5">
        {conflictMessage ? (
          <span className="inline-flex h-7 items-center gap-1 rounded-full border border-rose-500/30 bg-rose-500/10 px-2.5 text-[11px] font-semibold text-rose-600 dark:text-rose-400">
            <AlertCircle aria-hidden="true" className="h-3 w-3" />
            <span>Xung đột</span>
          </span>
        ) : isSaving ? (
          <span className="inline-flex h-7 items-center gap-1 rounded-full border border-indigo-500/25 bg-indigo-500/10 px-2.5 text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">
            <Loader2 aria-hidden="true" className="h-3 w-3 animate-spin motion-reduce:animate-none" />
            <span className="hidden sm:inline">Đang lưu…</span>
          </span>
        ) : saveError ? (
          <span
            title={saveError}
            className="inline-flex h-7 items-center gap-1 rounded-full border border-rose-500/30 bg-rose-500/10 px-2.5 text-[11px] font-semibold text-rose-600 dark:text-rose-400 cursor-help"
          >
            <AlertCircle aria-hidden="true" className="h-3 w-3" />
            <span className="hidden sm:inline">Lỗi lưu</span>
          </span>
        ) : isDirty ? (
          <span className="inline-flex h-7 items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
            <span className="h-1.5 w-1.5 rounded-full bg-amber-500" aria-hidden="true" />
            <span className="hidden sm:inline">
              {jsonValidationError ? 'Chưa lưu (lỗi JSON)' : 'Chưa lưu'}
            </span>
          </span>
        ) : !readOnly ? (
          <span className="hidden md:inline-flex h-7 items-center gap-1 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
            <Check aria-hidden="true" className="h-3 w-3" />
            <span>Đã lưu</span>
          </span>
        ) : (
          <span className="inline-flex h-7 items-center gap-1 rounded-full border border-neutral-500/25 bg-neutral-500/10 px-2.5 text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">
            <span>Chỉ đọc</span>
          </span>
        )}

        {embedStatus === 'failed' ? (
          <span
            title={syncError || 'Lỗi trong quá trình đồng bộ Vector Index'}
            className="hidden sm:inline-flex h-7 items-center gap-1 rounded-full border border-orange-500/30 bg-orange-500/10 px-2.5 text-[11px] font-semibold text-orange-700 dark:text-orange-400 cursor-help"
          >
            <AlertCircle aria-hidden="true" className="h-3 w-3" />
            {!compactReaderMode && <span className="hidden xl:inline">Lỗi Sync AI</span>}
          </span>
        ) : isAiSyncing ? (
          <span
            title="Đang cập nhật Docling Chunks & Vector Embedding theo thay đổi mới nhất"
            className="hidden sm:inline-flex h-7 items-center gap-1 rounded-full border border-purple-500/25 bg-purple-500/10 px-2.5 text-[11px] font-semibold text-purple-700 dark:text-purple-300"
          >
            <Loader2 aria-hidden="true" className="h-3 w-3 animate-spin motion-reduce:animate-none" />
            <span className="hidden xl:inline">Đang đồng bộ AI…</span>
          </span>
        ) : (
          <span
            title="Dữ liệu tìm kiếm AI & Trích dẫn đã khớp với phiên bản mới nhất"
            className="hidden xl:inline-flex h-7 items-center gap-1 rounded-full border border-emerald-500/20 bg-emerald-500/[0.07] px-2.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400"
          >
            <Sparkles aria-hidden="true" className="h-3 w-3" />
            <span>AI đã đồng bộ</span>
          </span>
        )}

        {docStats && !compactReaderMode && (
          <span className="hidden 2xl:inline-flex h-7 items-center rounded-full border border-black/[0.06] dark:border-white/[0.08] bg-neutral-100/80 dark:bg-white/[0.04] px-2.5 text-[11px] font-medium tabular-nums text-neutral-500 dark:text-neutral-400">
            {docStats.words.toLocaleString()} từ · {docStats.chars.toLocaleString()} ký tự
          </span>
        )}
      </div>
    ) : null;

  return (
    <div
      className={`flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden bg-white dark:bg-[#0D1017] ${className}`}
    >
      {/* Unified Apple Liquid Glass Header Bar */}
      <DocumentViewerHeader
        onBack={() => void handleCloseWithFlush()}
        backLabel={compactReaderMode ? 'Đóng nguồn' : 'Quay lại'}
        backAriaLabel={
          compactReaderMode ? 'Đóng trình xem nguồn' : 'Quay lại danh sách tài liệu'
        }
        badgeLabel={profile.shortBadge}
        badgeClassName={profile.badgeToneClass}
        fileName={document.file_name}
        statusSlot={headerStatusSlot}
        actionsSlot={
          <>
            {isWebSource && webSourceUrl && (
              <a
                href={webSourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                title={`Mở trang gốc (${webSourceDomain ?? webSourceUrl})`}
                className="hidden sm:inline-flex h-8 items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 hover:bg-emerald-500/15 px-2.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 transition-[background-color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 shrink-0"
              >
                <Globe aria-hidden="true" className="h-3.5 w-3.5" />
                <span className="hidden lg:inline">Mở trang gốc</span>
                <ExternalLink aria-hidden="true" className="h-3 w-3" />
              </a>
            )}

            {canSearchContent && (
              <button
                type="button"
                onClick={() => setFindToggleSignal((prev) => prev + 1)}
                aria-label="Tìm kiếm trong tài liệu"
                title="Tìm kiếm trong tài liệu (Ctrl+F)"
                className="hidden sm:flex h-8 w-8 items-center justify-center rounded-full border border-black/[0.07] dark:border-white/[0.1] bg-white/85 dark:bg-white/[0.06] text-neutral-600 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-white/[0.1] active:scale-[0.97] transition-[background-color,color,transform] duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer shrink-0"
              >
                <Search aria-hidden="true" className="h-3.5 w-3.5" />
              </button>
            )}

            {supportsWysiwygBar && !isLoading && !loadError && (
              <button
                type="button"
                onClick={handleToggleToolbar}
                aria-pressed={effectiveToolbarOpen}
                aria-label={
                  effectiveToolbarOpen
                    ? 'Ẩn thanh định dạng'
                    : 'Mở thanh định dạng'
                }
                title={
                  effectiveToolbarOpen
                    ? 'Thu gọn thanh định dạng để mở rộng không gian'
                    : 'Mở thanh định dạng văn bản'
                }
                className={`hidden sm:inline-flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-xs font-semibold transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer shrink-0 ${
                  effectiveToolbarOpen
                    ? 'border-indigo-500/30 bg-indigo-500/10 text-indigo-600 dark:text-indigo-300'
                    : 'border-black/[0.07] dark:border-white/[0.1] bg-white/85 dark:bg-white/[0.06] text-neutral-700 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-white/[0.1]'
                }`}
              >
                <SlidersHorizontal aria-hidden="true" className="h-3.5 w-3.5" />
                <span className="hidden lg:inline">Định dạng</span>
              </button>
            )}

            {!readOnly && !isLoading && !loadError && (
              <button
                type="button"
                onClick={() => void performSave({ manual: true })}
                disabled={!isDirty || isSaving || Boolean(conflictMessage)}
                aria-label="Lưu thay đổi ngay"
                title="Lưu thay đổi ngay (Ctrl+S)"
                className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] ${
                  isDirty && !conflictMessage
                    ? 'bg-[#4F46E5] hover:bg-[#4338CA] text-white shadow-2xs cursor-pointer'
                    : 'border border-black/[0.06] dark:border-white/[0.08] bg-neutral-100/80 dark:bg-white/[0.04] text-neutral-400 dark:text-neutral-500 cursor-not-allowed'
                }`}
              >
                <Save aria-hidden="true" className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Lưu</span>
              </button>
            )}

            {handleToggleFullscreen && (
              <button
                type="button"
                onClick={handleToggleFullscreen}
                aria-pressed={effectiveFullscreen}
                aria-label={
                  effectiveFullscreen
                    ? 'Thu gọn khung nhìn'
                    : 'Mở rộng toàn màn hình'
                }
                title={
                  effectiveFullscreen
                    ? 'Thu gọn khung nhìn (Esc)'
                    : 'Chế độ tập trung toàn màn hình'
                }
                className={`${compactReaderMode ? 'flex' : 'hidden sm:flex'} h-8 w-8 items-center justify-center rounded-full border border-black/[0.07] dark:border-white/[0.1] bg-white/85 dark:bg-white/[0.06] text-neutral-600 dark:text-neutral-300 hover:text-indigo-600 dark:hover:text-indigo-400 active:scale-[0.97] transition-[background-color,color,transform] duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer shrink-0`}
              >
                {effectiveFullscreen ? (
                  <Minimize2 aria-hidden="true" className="h-3.5 w-3.5" />
                ) : (
                  <Maximize2 aria-hidden="true" className="h-3.5 w-3.5" />
                )}
              </button>
            )}
          </>
        }
        overflowItems={overflowItems}
        overflowMenuOpaque
      />

      {/* Banner nguồn Web nếu tài liệu được trích xuất từ Internet */}
      {isWebSource && webSourceUrl && !isLoading && !loadError && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-500/20 bg-emerald-500/[0.06] px-4 py-1.5 text-[11.5px] text-emerald-800 dark:text-emerald-300">
          <div className="flex min-w-0 items-center gap-2">
            <Globe aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
            <span className="[overflow-wrap:anywhere]">
              Bản trích xuất từ{" "}
              <strong className="font-semibold">
                {webSourceDomain ?? webSourceUrl}
              </strong>{" "}
              — chỉnh sửa chỉ lưu trong phiên học này và tự đồng bộ lại AI.
            </span>
          </div>
          <a
            href={webSourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex shrink-0 items-center gap-1 font-semibold underline-offset-2 hover:underline"
          >
            <span>Mở trang gốc</span>
            <ExternalLink aria-hidden="true" className="h-3 w-3" />
          </a>
        </div>
      )}

      {/* Banner Cảnh báo Read-Only (> 2MB), Xung đột 409 hoặc Lỗi Lưu */}
      {readOnly && readOnlyReason && !isLoading && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/20 bg-amber-500/[0.08] px-4 py-2 text-xs text-amber-800 dark:text-amber-300">
          <div className="flex min-w-0 items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span className="[overflow-wrap:anywhere]">{readOnlyReason}</span>
          </div>
          {onDownload && (
            <button
              type="button"
              onClick={() => onDownload(document.id, document.file_name)}
              className="inline-flex h-7 items-center gap-1 rounded-lg bg-amber-600 px-2.5 text-xs font-semibold text-white hover:bg-amber-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Tải tệp đầy đủ</span>
            </button>
          )}
        </div>
      )}

      {externalUpdateBanner && !conflictMessage && (
        <div
          role="status"
          className={`flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2 text-xs ${
            externalUpdateBanner.deleted
              ? 'border-rose-500/25 bg-rose-500/[0.09] text-rose-700 dark:text-rose-300'
              : 'border-indigo-500/25 bg-indigo-500/[0.08] text-indigo-800 dark:text-indigo-200'
          }`}
        >
          <div className="flex min-w-0 items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span className="[overflow-wrap:anywhere]">
              {externalUpdateBanner.message}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {!externalUpdateBanner.deleted && (
              <button
                type="button"
                onClick={() => void loadContent(false)}
                className="inline-flex h-7 items-center gap-1.5 rounded-lg bg-[#4F46E5] px-3 text-xs font-semibold text-white hover:bg-[#4338CA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Tải lại bản mới</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setExternalUpdateBanner(null)}
              className="inline-flex h-7 items-center rounded-lg px-2 text-xs font-medium hover:bg-black/5 dark:hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer"
            >
              Đóng
            </button>
          </div>
        </div>
      )}

      {conflictMessage && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rose-500/25 bg-rose-500/[0.09] px-4 py-2.5 text-xs text-rose-700 dark:text-rose-300">
          <div className="flex min-w-0 items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span className="[overflow-wrap:anywhere]">{conflictMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadContent()}
            className="inline-flex h-7 items-center gap-1.5 rounded-lg bg-rose-600 px-3 text-xs font-semibold text-white hover:bg-rose-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Tải lại phiên bản mới nhất</span>
          </button>
        </div>
      )}

      {saveError && !conflictMessage && (
        <div className="flex items-center justify-between gap-2 border-b border-rose-500/20 bg-rose-500/[0.08] px-4 py-2 text-xs text-rose-700 dark:text-rose-300">
          <div className="flex min-w-0 items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span className="[overflow-wrap:anywhere]">{saveError}</span>
          </div>
        </div>
      )}

      {!isLoading && !loadError && activeCitation && (
        <CitationEvidenceBanner
          target={activeCitation}
          resolvedTier={activeResolvedMeta?.tier ?? 1}
          resolvedStartLine={activeResolvedMeta?.startLine}
          resolvedEndLine={activeResolvedMeta?.endLine}
          onScrollToLocation={() => setScrollToCitationNonce((n) => n + 1)}
          onDismiss={handleDismissCitation}
        />
      )}

      {/* Vùng Nội dung Chính */}
      {isLoading ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
          <Loader2 className="h-7 w-7 animate-spin motion-reduce:animate-none text-[#4F46E5] dark:text-[#818CF8]" />
          <p className="text-sm font-medium text-neutral-500 dark:text-neutral-400">
            Đang tải nội dung tài liệu…
          </p>
        </div>
      ) : loadError ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-500/10 text-rose-600 dark:text-rose-400">
            <AlertCircle className="h-6 w-6" />
          </div>
          <p className="max-w-md text-sm font-semibold text-neutral-900 dark:text-white">
            Không thể mở tài liệu
          </p>
          <p className="max-w-md text-xs text-neutral-500 dark:text-neutral-400 [overflow-wrap:anywhere]">
            {loadError}
          </p>
          <button
            type="button"
            onClick={() => void loadContent()}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#4F46E5] px-4 text-xs font-semibold text-white hover:bg-[#4338CA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] focus-visible:ring-offset-2 cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Thử tải lại</span>
          </button>
        </div>
      ) : profile.mode === 'structured_source' ? (
        <StructuredSourceCanvas
          value={content}
          onChange={handleContentChange}
          language={profile.language}
          readOnly={readOnly}
          compactReaderMode={compactReaderMode}
          findToggleSignal={findToggleSignal}
          onStatsChange={setDocStats}
          citationTarget={activeCitation}
          scrollToCitationNonce={scrollToCitationNonce}
          onCitationResolved={handleCitationResolutionUpdate}
          onCitationDismiss={handleDismissCitation}
        />
      ) : profile.mode === 'markdown_wysiwyg' ||
        profile.mode === 'html_wysiwyg' ||
        profile.mode === 'plain_text' ? (
        <MarkdownWysiwygCanvas
          value={content}
          onChange={handleContentChange}
          mode={profile.mode}
          readOnly={readOnly}
          compactReaderMode={compactReaderMode}
          showFormattingBar={effectiveToolbarOpen}
          isFullscreen={effectiveFullscreen}
          findToggleSignal={findToggleSignal}
          onStatsChange={setDocStats}
          documentId={document.id}
          documentFileName={document.file_name}
          citationTarget={activeCitation}
          scrollToCitationNonce={scrollToCitationNonce}
          onCitationResolved={handleCitationResolutionUpdate}
          onCitationDismiss={handleDismissCitation}
        />
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center">
          <CheckCircle2 className="h-6 w-6 text-neutral-400" />
          <p className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">
            Định dạng chưa hỗ trợ mở trực tiếp
          </p>
        </div>
      )}

      {onRename && (
        <RenameDocumentModal
          isOpen={isRenameModalOpen}
          currentFileName={document.file_name}
          onClose={() => setIsRenameModalOpen(false)}
          onSubmit={async (nextFileName) => {
            await onRename(document.id, nextFileName);
            onNotify?.('success', `Đã đổi tên thành "${nextFileName}".`);
          }}
        />
      )}

      <UnsavedChangesDialog
        isOpen={showUnsavedDialog}
        description={
          conflictMessage ? (
            <span>
              Tệp <strong>{document.file_name}</strong> vừa phát sinh xung đột phiên bản nên chưa thể lưu tự động.
            </span>
          ) : jsonValidationError ? (
            <span>
              Tệp <strong>{document.file_name}</strong> đang có lỗi cú pháp JSON nên thay đổi chưa được lưu.
            </span>
          ) : (
            <span>
              Các thay đổi mới nhất trên <strong>{document.file_name}</strong> chưa được lưu lên đám mây. Bạn có muốn thử lưu lại trước khi đóng không?
            </span>
          )
        }
        isSaving={isSaving}
        errorMessage={
          conflictMessage ??
          (jsonValidationError ? `JSON chưa hợp lệ: ${jsonValidationError}` : saveError)
        }
        onSaveAndClose={async () => {
          const ok = await performSave({ manual: true });
          if (ok) {
            setShowUnsavedDialog(false);
            onClose();
          }
        }}
        onDiscardAndClose={() => {
          setShowUnsavedDialog(false);
          onClose();
        }}
        onClose={() => setShowUnsavedDialog(false)}
      />
    </div>
  );
}
