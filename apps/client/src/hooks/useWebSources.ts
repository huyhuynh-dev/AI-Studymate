"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useDocuments } from "@/hooks/useDocuments";
import { useToast } from "@/hooks/useToast";
import {
  resolveWebHtmlDocumentMeta,
  type ResolvedWebHtmlDocMeta,
} from "@/lib/web-citation-meta.helper";
import {
  canonicalizeWebUrl,
  getWebSourceUrl,
  isWebSourceDocument,
} from "@/lib/web-source-url.helper";
import { publishWorkspaceSync } from "@/lib/workspace-sync";
import {
  extractWebSourcesApiError,
  webSourcesApi,
} from "@/services/webSources.api";
import type { DocumentItem } from "@/types/document";
import type {
  DiscoverWebSourcesParams,
  IngestWebSourceItemInput,
  WebDiscoveryCandidate,
  WebIngestBatchSnapshot,
  WebSearchLanguagePreference,
  WebSearchScope,
  WebSourcesConfig,
} from "@/types/web-source";

export type AddWebSourceModalTab = "direct" | "discover" | "progress";

const DEFAULT_WEB_SOURCES_CONFIG: WebSourcesConfig = {
  maxBatchUrls: 20,
  maxPerConversation: 30,
};

const AUTO_DISMISS_BATCH_DELAY_MS = 4_000;

const IN_PROGRESS_STATUSES = new Set([
  "queued",
  "fetching",
  "extracting",
  "embedding",
]);

export function useWebSources(conversationId?: string | null) {
  const {
    documents,
    isLoading: isLoadingDocuments,
    deleteDocument,
    refresh: mutateDocuments,
  } = useDocuments(conversationId);
  const toast = useToast();

  const [config, setConfig] = useState<WebSourcesConfig>(DEFAULT_WEB_SOURCES_CONFIG);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalTab, setModalTab] = useState<AddWebSourceModalTab>("direct");
  const [isMinimizedInBackground, setIsMinimizedInBackground] = useState(false);

  // Discovery state
  const [discoveryQuery, setDiscoveryQuery] = useState("");
  const [discoveryScope, setDiscoveryScope] = useState<WebSearchScope>("auto");
  const [discoveryLanguage, setDiscoveryLanguage] =
    useState<WebSearchLanguagePreference>("auto");
  const [isDiscovering, setIsDiscovering] = useState(false);
  const [discoveryStage, setDiscoveryStage] = useState<
    "idle" | "planning" | "searching" | "ranking"
  >("idle");
  const [discoveryStageMessage, setDiscoveryStageMessage] = useState<
    string | null
  >(null);
  const [discoveryPlanSummary, setDiscoveryPlanSummary] = useState<
    string | null
  >(null);
  const [discoveryWarnings, setDiscoveryWarnings] = useState<string[]>([]);
  const [discoveryCandidates, setDiscoveryCandidates] = useState<
    WebDiscoveryCandidate[]
  >([]);
  const [discoveryError, setDiscoveryError] = useState<string | null>(null);

  // Ingest batch state scoped by conversationId
  const [batchesByConversation, setBatchesByConversation] = useState<
    Record<string, WebIngestBatchSnapshot>
  >({});
  const [isSubmittingIngest, setIsSubmittingIngest] = useState(false);
  const [isBatchStreaming, setIsBatchStreaming] = useState(false);
  const [ingestError, setIngestError] = useState<string | null>(null);
  const [quickSavingCanonicals, setQuickSavingCanonicals] = useState<
    Record<string, boolean>
  >({});

  const discoverAbortRef = useRef<AbortController | null>(null);
  const batchAbortRefs = useRef<
    Record<string, { convId: string; controller: AbortController }>
  >({});
  const activeBatchByConvRef = useRef<Record<string, string>>({});
  const autoDismissTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);
  const prevConversationIdRef = useRef<string | null>(conversationId ?? null);

  useEffect(() => {
    mountedRef.current = true;
    const batchCtrls = batchAbortRefs.current;
    return () => {
      mountedRef.current = false;
      discoverAbortRef.current?.abort();
      discoverAbortRef.current = null;
      if (autoDismissTimerRef.current) {
        clearTimeout(autoDismissTimerRef.current);
        autoDismissTimerRef.current = null;
      }
      for (const entry of Object.values(batchCtrls)) {
        entry.controller.abort();
      }
    };
  }, []);

  // Tải cấu hình giới hạn batch / phiên học đồng bộ từ Backend
  useEffect(() => {
    let active = true;
    void webSourcesApi
      .getConfig()
      .then((serverCfg) => {
        if (!active || !mountedRef.current) return;
        if (
          typeof serverCfg?.maxBatchUrls === "number" &&
          serverCfg.maxBatchUrls > 0 &&
          typeof serverCfg?.maxPerConversation === "number" &&
          serverCfg.maxPerConversation > 0
        ) {
          setConfig(serverCfg);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  // Hủy stream tìm kiếm & dọn state modal khi chuyển sang cuộc trò chuyện khác
  useEffect(() => {
    const normalizedId = conversationId ?? null;
    if (prevConversationIdRef.current === normalizedId) {
      return;
    }
    prevConversationIdRef.current = normalizedId;
    discoverAbortRef.current?.abort();
    discoverAbortRef.current = null;
    if (autoDismissTimerRef.current) {
      clearTimeout(autoDismissTimerRef.current);
      autoDismissTimerRef.current = null;
    }
    setIsModalOpen(false);
    setIsMinimizedInBackground(false);
    setIsDiscovering(false);
    setDiscoveryStage("idle");
    setDiscoveryStageMessage(null);
    setDiscoveryPlanSummary(null);
    setDiscoveryWarnings([]);
    setDiscoveryCandidates([]);
    setDiscoveryError(null);
    setDiscoveryQuery("");
    setIngestError(null);
  }, [conversationId]);

  const activeBatch = useMemo(() => {
    if (!conversationId) return null;
    return batchesByConversation[conversationId] ?? null;
  }, [batchesByConversation, conversationId]);

  const activeBatchIdRef = useRef<string | null>(null);
  useEffect(() => {
    activeBatchIdRef.current = activeBatch?.batchId ?? null;
  }, [activeBatch?.batchId]);

  const webSourceDocuments = useMemo<DocumentItem[]>(
    () => documents.filter((doc) => isWebSourceDocument(doc)),
    [documents],
  );

  const webHtmlSourceById = useMemo<ReadonlyMap<string, ResolvedWebHtmlDocMeta>>(
    () => {
      const map = new Map<string, ResolvedWebHtmlDocMeta>();
      for (const doc of documents) {
        const meta = resolveWebHtmlDocumentMeta(doc);
        if (meta) {
          map.set(doc.id, meta);
        }
      }
      return map;
    },
    [documents],
  );

  // Tập URL đã chuẩn hóa có sẵn trong phiên học hiện tại (từ documents hoặc mới hoàn tất)
  const savedUrlMap = useMemo(() => {
    const map = new Map<string, { documentId: string; fileName: string }>();
    for (const doc of documents) {
      const rawUrl = doc.canonical_url || getWebSourceUrl(doc);
      if (!rawUrl) continue;
      const canonical = canonicalizeWebUrl(rawUrl) ?? rawUrl;
      map.set(canonical, { documentId: doc.id, fileName: doc.file_name });
    }
    if (activeBatch) {
      for (const item of activeBatch.items) {
        if (
          (item.status === "ready" || item.status === "duplicate") &&
          item.documentId
        ) {
          map.set(item.canonicalUrl, {
            documentId: item.documentId,
            fileName: item.fileName ?? item.title,
          });
        }
      }
    }
    return map;
  }, [documents, activeBatch]);

  const backgroundProgressSummary = useMemo(() => {
    if (!activeBatch) {
      return { total: 0, done: 0, failed: 0, active: 0 };
    }
    let done = 0;
    let failed = 0;
    let active = 0;
    for (const item of activeBatch.items) {
      if (item.status === "ready" || item.status === "duplicate") {
        done += 1;
      } else if (item.status === "failed") {
        failed += 1;
      } else if (IN_PROGRESS_STATUSES.has(item.status)) {
        active += 1;
      }
    }
    return {
      total: activeBatch.items.length,
      done,
      failed,
      active,
    };
  }, [activeBatch]);

  const updateBatchSnapshot = useCallback(
    (convId: string, snapshot: WebIngestBatchSnapshot) => {
      if (!mountedRef.current) return;
      const expectedBatchId = activeBatchByConvRef.current[convId];
      if (expectedBatchId && expectedBatchId !== snapshot.batchId) {
        return;
      }
      setBatchesByConversation((prev) => ({
        ...prev,
        [convId]: snapshot,
      }));
    },
    [],
  );

  const attachBatchSseListener = useCallback(
    (convId: string, batchId: string) => {
      activeBatchByConvRef.current[convId] = batchId;
      activeBatchIdRef.current = batchId;

      for (const [existingBatchId, entry] of Object.entries(
        batchAbortRefs.current,
      )) {
        if (entry.convId === convId || existingBatchId === batchId) {
          entry.controller.abort();
          delete batchAbortRefs.current[existingBatchId];
        }
      }

      const controller = new AbortController();
      batchAbortRefs.current[batchId] = { convId, controller };
      setIsBatchStreaming(true);

      void (async () => {
        try {
          await webSourcesApi.streamBatchProgress(
            batchId,
            (event) => {
              if (!mountedRef.current) return;
              if (activeBatchByConvRef.current[convId] !== batchId) return;

              if (event.type === "snapshot") {
                updateBatchSnapshot(convId, event.batch);
              } else if (event.type === "item_updated") {
                setBatchesByConversation((prev) => {
                  const current = prev[convId];
                  if (!current || current.batchId !== event.batchId) {
                    return prev;
                  }
                  return {
                    ...prev,
                    [convId]: {
                      ...current,
                      updatedAt: event.item.updatedAt,
                      items: current.items.map((it) =>
                        it.itemId === event.item.itemId ? event.item : it,
                      ),
                    },
                  };
                });
                if (event.item.status === "ready") {
                  void mutateDocuments();
                  if (event.item.documentId) {
                    publishWorkspaceSync({
                      resource: "document",
                      action: "created",
                      entityId: event.item.documentId,
                      conversationId: convId,
                      occurredAt: event.item.updatedAt || new Date().toISOString(),
                      title: event.item.fileName ?? event.item.title,
                    });
                  }
                }
              } else if (event.type === "batch_completed") {
                updateBatchSnapshot(convId, event.batch);
                void mutateDocuments();
                const readyItems = event.batch.items.filter(
                  (i) => i.status === "ready",
                );
                const readyCount = readyItems.length;
                const backgroundCount = readyItems.filter(
                  (i) => i.backgroundIndexing,
                ).length;
                const failCount = event.batch.items.filter(
                  (i) => i.status === "failed",
                ).length;
                if (readyCount > 0 && failCount === 0) {
                  if (backgroundCount === readyCount) {
                    toast.show(
                      "success",
                      `Đã lưu ${readyCount} nguồn Web; hệ thống đang tiếp tục lập chỉ mục RAG trong nền.`,
                    );
                  } else if (backgroundCount > 0) {
                    toast.show(
                      "success",
                      `Đã nạp ${readyCount} nguồn Web (${backgroundCount} nguồn đang lập chỉ mục nền).`,
                    );
                  } else {
                    toast.show(
                      "success",
                      `Đã nạp thành công ${readyCount} nguồn Web vào phiên học.`,
                    );
                  }
                } else if (readyCount > 0 && failCount > 0) {
                  const bgNote =
                    backgroundCount > 0
                      ? `, ${backgroundCount} đang lập chỉ mục nền`
                      : "";
                  toast.show(
                    "success",
                    `Đã nạp ${readyCount} nguồn Web (${failCount} liên kết gặp lỗi${bgNote}).`,
                  );
                } else if (failCount > 0) {
                  toast.show(
                    "error",
                    `Không thể trích xuất ${failCount} liên kết đã chọn.`,
                  );
                }
              }
            },
            controller.signal,
          );
        } catch (err: unknown) {
          if (controller.signal.aborted || !mountedRef.current) return;
          if (activeBatchByConvRef.current[convId] !== batchId) return;
          setIngestError(
            extractWebSourcesApiError(
              err,
              "Mất kết nối theo dõi tiến trình nạp nguồn Web.",
            ),
          );
        } finally {
          if (batchAbortRefs.current[batchId]?.controller === controller) {
            delete batchAbortRefs.current[batchId];
          }
          if (mountedRef.current) {
            setIsBatchStreaming(Object.keys(batchAbortRefs.current).length > 0);
          }
        }
      })();
    },
    [mutateDocuments, toast, updateBatchSnapshot],
  );

  const openAddWebSourceModal = useCallback(
    (tab: AddWebSourceModalTab = "direct") => {
      setIsMinimizedInBackground(false);
      setModalTab(tab);
      setIsModalOpen(true);
    },
    [],
  );

  const openBatchProgressView = useCallback(() => {
    setIsMinimizedInBackground(false);
    setModalTab("progress");
    setIsModalOpen(true);
  }, []);

  const closeAddWebSourceModal = useCallback(() => {
    if (backgroundProgressSummary.active > 0) {
      setIsMinimizedInBackground(true);
    }
    setIsModalOpen(false);
  }, [backgroundProgressSummary.active]);

  const minimizeModalToBackground = useCallback(() => {
    setIsMinimizedInBackground(true);
    setIsModalOpen(false);
  }, []);

  const cancelDiscovery = useCallback(() => {
    discoverAbortRef.current?.abort();
    discoverAbortRef.current = null;
    setIsDiscovering(false);
  }, []);

  const startDiscovery = useCallback(
    async (override?: Partial<DiscoverWebSourcesParams>) => {
      const targetConvId = override?.conversationId ?? conversationId;
      const q = (override?.query ?? discoveryQuery).trim();
      const scope = override?.scope ?? discoveryScope;
      const language = override?.language ?? discoveryLanguage;

      if (!targetConvId || q.length < 2) {
        setDiscoveryError("Vui lòng nhập mô tả chủ đề ít nhất 2 ký tự.");
        return;
      }

      discoverAbortRef.current?.abort();
      const controller = new AbortController();
      discoverAbortRef.current = controller;

      setIsDiscovering(true);
      setDiscoveryStage("planning");
      setDiscoveryStageMessage("Đang khởi tạo tìm kiếm nguồn…");
      setDiscoveryPlanSummary(null);
      setDiscoveryWarnings([]);
      setDiscoveryCandidates([]);
      setDiscoveryError(null);

      try {
        await webSourcesApi.streamDiscover(
          {
            conversationId: targetConvId,
            query: q,
            scope,
            language,
          },
          (event) => {
            if (!mountedRef.current) return;
            if (event.type === "stage") {
              setDiscoveryStage(event.stage);
              setDiscoveryStageMessage(event.message);
            } else if (event.type === "plan") {
              setDiscoveryPlanSummary(event.reasoningSummary);
            } else if (event.type === "source_warning") {
              setDiscoveryWarnings((prev) =>
                prev.includes(event.message) ? prev : [...prev, event.message],
              );
            } else if (event.type === "result") {
              setDiscoveryCandidates(event.candidates);
            } else if (event.type === "error") {
              setDiscoveryError(event.message);
            }
          },
          controller.signal,
        );
      } catch (err: unknown) {
        if (!controller.signal.aborted && mountedRef.current) {
          setDiscoveryError(
            extractWebSourcesApiError(
              err,
              "Không thể tìm kiếm nguồn từ Internet.",
            ),
          );
        }
      } finally {
        if (mountedRef.current) {
          setIsDiscovering(false);
          setDiscoveryStage("idle");
        }
        if (discoverAbortRef.current === controller) {
          discoverAbortRef.current = null;
        }
      }
    },
    [conversationId, discoveryLanguage, discoveryQuery, discoveryScope],
  );

  const startIngestBatch = useCallback(
    async (
      items: IngestWebSourceItemInput[],
      opts?: { minimizeImmediately?: boolean },
    ): Promise<WebIngestBatchSnapshot | null> => {
      if (!conversationId) {
        toast.show("error", "Hãy mở một cuộc trò chuyện trước khi thêm nguồn.");
        return null;
      }

      setIsSubmittingIngest(true);
      setIngestError(null);

      try {
        const res = await webSourcesApi.ingest(conversationId, items);
        activeBatchByConvRef.current[conversationId] = res.snapshot.batchId;
        activeBatchIdRef.current = res.snapshot.batchId;
        updateBatchSnapshot(conversationId, res.snapshot);

        if (opts?.minimizeImmediately) {
          setIsMinimizedInBackground(true);
          setIsModalOpen(false);
        } else {
          setIsMinimizedInBackground(false);
          setModalTab("progress");
          setIsModalOpen(true);
        }

        if (res.totalAccepted > 0) {
          attachBatchSseListener(conversationId, res.batchId);
        } else if (res.duplicatesSkipped > 0) {
          toast.show(
            "success",
            "Tất cả liên kết đều đã có trong phiên học.",
          );
        }

        return res.snapshot;
      } catch (err: unknown) {
        const msg = extractWebSourcesApiError(
          err,
          "Không thể bắt đầu nạp nguồn Web.",
        );
        setIngestError(msg);
        toast.show("error", msg);
        return null;
      } finally {
        if (mountedRef.current) {
          setIsSubmittingIngest(false);
        }
      }
    },
    [attachBatchSseListener, conversationId, toast, updateBatchSnapshot],
  );

  const retryBatchItem = useCallback(
    async (itemId: string) => {
      const targetBatchId = activeBatchIdRef.current;
      if (!conversationId || !targetBatchId) return;
      setIngestError(null);
      try {
        const updated = await webSourcesApi.retryBatchItem(
          targetBatchId,
          itemId,
        );
        updateBatchSnapshot(conversationId, updated);
        attachBatchSseListener(conversationId, targetBatchId);
      } catch (err: unknown) {
        const msg = extractWebSourcesApiError(
          err,
          "Không thể thử lại liên kết này.",
        );
        setIngestError(msg);
        toast.show("error", msg);
      }
    },
    [attachBatchSseListener, conversationId, toast, updateBatchSnapshot],
  );

  const removeBatchItem = useCallback(
    async (itemId: string) => {
      const targetBatchId = activeBatchIdRef.current;
      if (!conversationId || !targetBatchId) return;
      try {
        const updated = await webSourcesApi.removeBatchItem(
          targetBatchId,
          itemId,
        );
        updateBatchSnapshot(conversationId, updated);
      } catch (err: unknown) {
        toast.show(
          "error",
          extractWebSourcesApiError(err, "Không thể gỡ liên kết khỏi danh sách."),
        );
      }
    },
    [conversationId, toast, updateBatchSnapshot],
  );

  const dismissFinishedBatch = useCallback(() => {
    if (!conversationId) return;
    delete activeBatchByConvRef.current[conversationId];
    activeBatchIdRef.current = null;
    if (autoDismissTimerRef.current) {
      clearTimeout(autoDismissTimerRef.current);
      autoDismissTimerRef.current = null;
    }
    setBatchesByConversation((prev) => {
      const next = { ...prev };
      delete next[conversationId];
      return next;
    });
    setIsMinimizedInBackground(false);
    setModalTab((prev) => (prev === "progress" ? "direct" : prev));
  }, [conversationId]);

  // Tự động dọn banner batch đã hoàn tất 100% thành công sau 4 giây khi không còn ở màn hình tiến trình
  useEffect(() => {
    if (autoDismissTimerRef.current) {
      clearTimeout(autoDismissTimerRef.current);
      autoDismissTimerRef.current = null;
    }
    if (!conversationId || !activeBatch) return;

    const shouldAutoDismiss =
      backgroundProgressSummary.total > 0 &&
      backgroundProgressSummary.active === 0 &&
      backgroundProgressSummary.failed === 0 &&
      (!isModalOpen || modalTab !== "progress");

    if (!shouldAutoDismiss) return;

    autoDismissTimerRef.current = setTimeout(() => {
      autoDismissTimerRef.current = null;
      if (mountedRef.current) {
        dismissFinishedBatch();
      }
    }, AUTO_DISMISS_BATCH_DELAY_MS);

    return () => {
      if (autoDismissTimerRef.current) {
        clearTimeout(autoDismissTimerRef.current);
        autoDismissTimerRef.current = null;
      }
    };
  }, [
    activeBatch,
    backgroundProgressSummary.active,
    backgroundProgressSummary.failed,
    backgroundProgressSummary.total,
    conversationId,
    dismissFinishedBatch,
    isModalOpen,
    modalTab,
  ]);

  const getUrlSaveState = useCallback(
    (rawUrl: string): "saved" | "saving" | "idle" => {
      const canonical = canonicalizeWebUrl(rawUrl) ?? rawUrl.trim();
      if (!canonical) return "idle";
      if (savedUrlMap.has(canonical)) return "saved";
      if (quickSavingCanonicals[canonical]) return "saving";
      if (activeBatch) {
        const activeItem = activeBatch.items.find(
          (i) => i.canonicalUrl === canonical,
        );
        if (activeItem && IN_PROGRESS_STATUSES.has(activeItem.status)) {
          return "saving";
        }
      }
      return "idle";
    },
    [activeBatch, quickSavingCanonicals, savedUrlMap],
  );

  const quickSaveWebUrl = useCallback(
    async (item: IngestWebSourceItemInput) => {
      if (!conversationId) return;
      const canonical = canonicalizeWebUrl(item.url) ?? item.url.trim();
      if (!canonical) return;

      if (savedUrlMap.has(canonical)) {
        toast.show("success", "Nguồn Web này đã có trong phiên học.");
        return;
      }

      setQuickSavingCanonicals((prev) => ({ ...prev, [canonical]: true }));
      try {
        const res = await webSourcesApi.ingest(conversationId, [item]);
        activeBatchByConvRef.current[conversationId] = res.snapshot.batchId;
        activeBatchIdRef.current = res.snapshot.batchId;
        updateBatchSnapshot(conversationId, res.snapshot);

        if (res.duplicatesSkipped > 0 && res.totalAccepted === 0) {
          toast.show("success", "Liên kết đã tồn tại trong phiên học.");
          return;
        }

        toast.show(
          "success",
          `Đang lưu "${item.title || canonical}" vào kho nguồn…`,
        );
        if (res.totalAccepted > 0) {
          attachBatchSseListener(conversationId, res.batchId);
        }
      } catch (err: unknown) {
        toast.show(
          "error",
          extractWebSourcesApiError(err, "Không thể lưu nguồn Web."),
        );
      } finally {
        if (mountedRef.current) {
          setQuickSavingCanonicals((prev) => {
            const next = { ...prev };
            delete next[canonical];
            return next;
          });
        }
      }
    },
    [
      attachBatchSseListener,
      conversationId,
      savedUrlMap,
      toast,
      updateBatchSnapshot,
    ],
  );

  return useMemo(
    () => ({
      conversationId: conversationId ?? null,
      maxBatchUrls: config.maxBatchUrls,
      maxPerConversation: config.maxPerConversation,
      documents,
      webSourceDocuments,
      webHtmlSourceById,
      isLoadingDocuments,
      deleteDocument,
      mutateDocuments,
      savedUrlMap,
      toast,

      // Modal state
      isModalOpen,
      modalTab,
      setModalTab,
      openAddWebSourceModal,
      closeAddWebSourceModal,
      openBatchProgressView,
      minimizeModalToBackground,
      isMinimizedInBackground,

      // Discovery
      discoveryQuery,
      setDiscoveryQuery,
      discoveryScope,
      setDiscoveryScope,
      discoveryLanguage,
      setDiscoveryLanguage,
      isDiscovering,
      discoveryStage,
      discoveryStageMessage,
      discoveryPlanSummary,
      discoveryWarnings,
      discoveryCandidates,
      discoveryError,
      startDiscovery,
      cancelDiscovery,

      // Batch ingest
      activeBatch,
      isSubmittingIngest,
      isBatchStreaming,
      ingestError,
      backgroundProgressSummary,
      startIngestBatch,
      retryBatchItem,
      removeBatchItem,
      dismissFinishedBatch,

      // Quick-save [wX]
      getUrlSaveState,
      quickSaveWebUrl,
    }),
    [
      activeBatch,
      backgroundProgressSummary,
      cancelDiscovery,
      closeAddWebSourceModal,
      config.maxBatchUrls,
      config.maxPerConversation,
      conversationId,
      deleteDocument,
      discoveryCandidates,
      discoveryError,
      discoveryLanguage,
      discoveryPlanSummary,
      discoveryQuery,
      discoveryScope,
      discoveryStage,
      discoveryStageMessage,
      discoveryWarnings,
      dismissFinishedBatch,
      documents,
      getUrlSaveState,
      ingestError,
      isBatchStreaming,
      isDiscovering,
      isLoadingDocuments,
      isMinimizedInBackground,
      isModalOpen,
      isSubmittingIngest,
      minimizeModalToBackground,
      modalTab,
      mutateDocuments,
      openAddWebSourceModal,
      openBatchProgressView,
      quickSaveWebUrl,
      removeBatchItem,
      retryBatchItem,
      savedUrlMap,
      startDiscovery,
      startIngestBatch,
      toast,
      webHtmlSourceById,
      webSourceDocuments,
    ],
  );
}
