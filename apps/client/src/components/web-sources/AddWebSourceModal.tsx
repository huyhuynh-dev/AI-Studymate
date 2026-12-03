"use client";

import React from "react";
import { Globe, Link2, Loader2, Sparkles } from "lucide-react";
import { ModalHeader, ModalShell } from "@/components/ui/ModalShell";
import { useWebSourcesContext } from "@/contexts/WebSourcesContext";
import { AiDiscoveryPanel } from "./AiDiscoveryPanel";
import { DirectUrlInputPanel } from "./DirectUrlInputPanel";
import { IngestProgressPanel } from "./IngestProgressPanel";

export function AddWebSourceModal() {
  const {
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

  const showingProgress = modalTab === "progress" && Boolean(activeBatch);

  return (
    <ModalShell
      isOpen={isModalOpen}
      onClose={closeAddWebSourceModal}
      size="lg"
      className="sm:max-w-[660px]"
    >
      <ModalHeader
        icon={<Globe className="h-5 w-5" />}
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
            type="button"
            role="tab"
            aria-selected={modalTab === "direct"}
            onClick={() => setModalTab("direct")}
            className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-colors cursor-pointer ${
              modalTab === "direct"
                ? "bg-white dark:bg-[#232838] text-[#0B1C30] dark:text-white shadow-2xs"
                : "text-[#5E5C6E] dark:text-[#9DA3AF] hover:text-[#0B1C30] dark:hover:text-white"
            }`}
          >
            <Link2 className="h-3.5 w-3.5" />
            <span>Thêm link trực tiếp</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={modalTab === "discover"}
            onClick={() => setModalTab("discover")}
            className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-colors cursor-pointer ${
              modalTab === "discover"
                ? "bg-white dark:bg-[#232838] text-[#4F46E5] dark:text-[#818CF8] shadow-2xs"
                : "text-[#5E5C6E] dark:text-[#9DA3AF] hover:text-[#0B1C30] dark:hover:text-white"
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>AI tìm kiếm nguồn</span>
          </button>
        </div>

        {activeBatch && modalTab !== "progress" && (
          <button
            type="button"
            onClick={openBatchProgressView}
            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-indigo-500/25 bg-indigo-500/10 px-3 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-500/15 cursor-pointer"
          >
            {backgroundProgressSummary.active > 0 && (
              <Loader2 className="h-3 w-3 animate-spin motion-reduce:animate-none" />
            )}
            <span>
              Tiến trình nạp ({backgroundProgressSummary.done}/
              {backgroundProgressSummary.total})
            </span>
          </button>
        )}
      </div>

      <div className="mt-4">
        {showingProgress && activeBatch ? (
          <IngestProgressPanel
            batch={activeBatch}
            ingestError={ingestError}
            onRetryItem={retryBatchItem}
            onRemoveItem={removeBatchItem}
            onMinimizeBackground={minimizeModalToBackground}
            onAddMore={() => setModalTab("direct")}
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
            isSubmitting={isSubmittingIngest}
            onSubmit={async (items) => {
              await startIngestBatch(items);
            }}
            onSwitchToDiscover={() => setModalTab("discover")}
          />
        )}
      </div>
    </ModalShell>
  );
}
