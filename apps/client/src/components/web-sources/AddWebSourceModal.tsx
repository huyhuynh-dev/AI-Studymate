"use client";

import React, { startTransition, useId, ViewTransition } from "react";
import { Globe, Link2, Loader2, Sparkles } from "lucide-react";
import { ModalHeader, ModalShell } from "@/components/ui/ModalShell";
import { FadeViewTransition } from "@/components/ui/NavTransition";
import { useWebSourcesContext } from "@/contexts/WebSourcesContext";
import { AiDiscoveryPanel } from "./AiDiscoveryPanel";
import { DirectUrlInputPanel } from "./DirectUrlInputPanel";
import { IngestProgressPanel } from "./IngestProgressPanel";

function TabPillIndicator() {
  if (typeof ViewTransition !== "function") {
    return (
      <span
        aria-hidden="true"
        className="absolute inset-0 rounded-full bg-white dark:bg-[#232838] shadow-2xs"
      />
    );
  }
  return (
    <ViewTransition name="web-modal-tab-pill" share="vt-tab-pill" default="none">
      <span
        aria-hidden="true"
        className="absolute inset-0 rounded-full bg-white dark:bg-[#232838] shadow-2xs"
      />
    </ViewTransition>
  );
}

export function AddWebSourceModal() {
  const {
    maxBatchUrls,
    maxPerConversation,
    isModalOpen,
    closeAddWebSourceModal,
    modalTab,
    setModalTab,
    savedUrlMap,
    webSourceDocuments,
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
    activeBatch,
    isSubmittingIngest,
    ingestError,
    backgroundProgressSummary,
    startIngestBatch,
    retryBatchItem,
    removeBatchItem,
    minimizeModalToBackground,
    openBatchProgressView,
    dismissFinishedBatch,
  } = useWebSourcesContext();

  const directTabId = useId();
  const discoverTabId = useId();
  const panelId = useId();

  const showingProgress = modalTab === "progress" && Boolean(activeBatch);
  const activeTabKey = showingProgress
    ? "progress"
    : modalTab === "discover"
      ? "discover"
      : "direct";

  const switchTab = (nextTab: "direct" | "discover") => {
    startTransition(() => {
      setModalTab(nextTab);
    });
  };

  return (
    <ModalShell
      isOpen={isModalOpen}
      onClose={closeAddWebSourceModal}
      size="lg"
      className="sm:max-w-[660px]"
    >
      <ModalHeader
        icon={<Globe aria-hidden="true" className="h-5 w-5" />}
        title="Thêm nguồn tri thức từ Internet"
        subtitle="Nhập trực tiếp danh sách URL hoặc để AI tìm kiếm & xếp hạng nguồn uy tín"
        onClose={closeAddWebSourceModal}
      />

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="Chế độ thêm nguồn Web"
          className="inline-flex items-center gap-1 rounded-full border border-black/[0.06] dark:border-white/[0.08] bg-black/[0.03] dark:bg-white/[0.05] p-1"
        >
          <button
            id={directTabId}
            type="button"
            role="tab"
            aria-selected={activeTabKey === "direct"}
            aria-controls={panelId}
            onClick={() => switchTab("direct")}
            className={`relative inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-[color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer ${
              activeTabKey === "direct"
                ? "text-[#0B1C30] dark:text-white"
                : "text-[#5E5C6E] dark:text-[#9DA3AF] hover:text-[#0B1C30] dark:hover:text-white"
            }`}
          >
            {activeTabKey === "direct" ? <TabPillIndicator /> : null}
            <Link2 aria-hidden="true" className="relative z-10 h-3.5 w-3.5" />
            <span className="relative z-10">Thêm link trực tiếp</span>
          </button>

          <button
            id={discoverTabId}
            type="button"
            role="tab"
            aria-selected={activeTabKey === "discover"}
            aria-controls={panelId}
            onClick={() => switchTab("discover")}
            className={`relative inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-[color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer ${
              activeTabKey === "discover"
                ? "text-[#4F46E5] dark:text-[#818CF8]"
                : "text-[#5E5C6E] dark:text-[#9DA3AF] hover:text-[#0B1C30] dark:hover:text-white"
            }`}
          >
            {activeTabKey === "discover" ? <TabPillIndicator /> : null}
            <Sparkles aria-hidden="true" className="relative z-10 h-3.5 w-3.5" />
            <span className="relative z-10">AI tìm kiếm nguồn</span>
          </button>
        </div>

        {activeBatch && modalTab !== "progress" ? (
          <button
            type="button"
            onClick={() =>
              startTransition(() => {
                openBatchProgressView();
              })
            }
            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-indigo-500/25 bg-indigo-500/10 px-3 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-500/15 transition-[background-color,transform] duration-150 ease-[var(--ease-out)] motion-reduce:transition-none active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] cursor-pointer"
          >
            {backgroundProgressSummary.active > 0 ? (
              <Loader2 aria-hidden="true" className="h-3 w-3 animate-spin motion-reduce:animate-none" />
            ) : null}
            <span className="tabular-nums">
              Tiến trình nạp ({backgroundProgressSummary.done}/
              {backgroundProgressSummary.total})
            </span>
          </button>
        ) : null}
      </div>

      <div className="mt-4">
        <FadeViewTransition key={activeTabKey}>
          <div
            id={panelId}
            role="tabpanel"
            aria-labelledby={
              activeTabKey === "discover"
                ? discoverTabId
                : activeTabKey === "direct"
                  ? directTabId
                  : undefined
            }
          >
            {showingProgress && activeBatch ? (
              <IngestProgressPanel
                batch={activeBatch}
                ingestError={ingestError}
                onRetryItem={retryBatchItem}
                onRemoveItem={removeBatchItem}
                onMinimizeBackground={minimizeModalToBackground}
                onAddMore={() => switchTab("direct")}
                onDone={() => {
                  if (backgroundProgressSummary.active > 0) {
                    minimizeModalToBackground();
                  } else {
                    dismissFinishedBatch();
                    closeAddWebSourceModal();
                  }
                }}
              />
            ) : modalTab === "discover" ? (
              <AiDiscoveryPanel
                query={discoveryQuery}
                onQueryChange={setDiscoveryQuery}
                scope={discoveryScope}
                onScopeChange={setDiscoveryScope}
                language={discoveryLanguage}
                onLanguageChange={setDiscoveryLanguage}
                isDiscovering={isDiscovering}
                stage={discoveryStage}
                stageMessage={discoveryStageMessage}
                planSummary={discoveryPlanSummary}
                warnings={discoveryWarnings}
                candidates={discoveryCandidates}
                error={discoveryError}
                savedUrlMap={savedUrlMap}
                maxBatchUrls={maxBatchUrls}
                isSubmittingIngest={isSubmittingIngest}
                onSearch={startDiscovery}
                onCancelSearch={cancelDiscovery}
                onIngestSelected={async (items) => {
                  await startIngestBatch(items);
                }}
              />
            ) : (
              <DirectUrlInputPanel
                savedUrlMap={savedUrlMap}
                currentWebCount={webSourceDocuments.length}
                maxBatchUrls={maxBatchUrls}
                maxPerConversation={maxPerConversation}
                isSubmitting={isSubmittingIngest}
                onSubmit={async (items) => {
                  await startIngestBatch(items);
                }}
                onSwitchToDiscover={() => switchTab("discover")}
              />
            )}
          </div>
        </FadeViewTransition>
      </div>
    </ModalShell>
  );
}
