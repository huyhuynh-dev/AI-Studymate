"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import {
  AlertCircle,
  BookmarkPlus,
  Check,
  ChevronDown,
  Cloud,
  CloudOff,
  Copy,
  Download,
  GitCompareArrows,
  History,
  Loader2,
  Maximize2,
  Minimize2,
  Minus,
  Plus,
  RotateCcw,
  Save,
  X,
} from "lucide-react";
import { canvasArtifactsApi } from "@/services/canvasArtifacts.api";
import { extractApiErrorMessage } from "@/services/subjects.api";
import type {
  CanvasArtifactDetail,
  CanvasArtifactKind,
  CanvasVersionDetail,
} from "@/types/canvas";
import { computeLineDiff } from "./canvasDiff.helper";

const DocumentCanvasEngine = dynamic(() => import("./DocumentCanvasEngine"), {
  ssr: false,
  loading: () => (
    <div className="flex flex-1 flex-col items-center justify-center gap-2.5 bg-white dark:bg-[#12151C] text-neutral-500 dark:text-neutral-400">
      <Loader2 className="h-6 w-6 animate-spin text-[#4F46E5]" />
      <span className="text-xs font-medium">Đang mở trình soạn thảo Canvas…</span>
    </div>
  ),
});

const CodeArtifactEngine = dynamic(() => import("./CodeArtifactEngine"), {
  ssr: false,
  loading: () => (
    <div className="flex flex-1 flex-col items-center justify-center gap-2.5 bg-white dark:bg-[#12151C] text-neutral-500 dark:text-neutral-400">
      <Loader2 className="h-6 w-6 animate-spin text-[#4F46E5]" />
      <span className="text-xs font-medium">Đang mở trình xem mã nguồn…</span>
    </div>
  ),
});

const ZOOM_STEPS = [75, 90, 100, 115, 130, 150, 175];
const ZOOM_STORAGE_KEY = "studymate:canvas-zoom-percent";

interface ToolbarIconButtonProps {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  active?: boolean;
  variant?: "ghost" | "primary" | "danger";
  tooltipAlign?: "center" | "right";
  children: React.ReactNode;
}

function ToolbarIconButton({
  label,
  onClick,
  disabled = false,
  active = false,
  variant = "ghost",
  tooltipAlign = "center",
  children,
}: ToolbarIconButtonProps) {
  const colorClass =
    variant === "primary"
      ? active
        ? "bg-[#4F46E5] text-white"
        : "bg-[#EEF2FF] dark:bg-indigo-500/20 text-[#4F46E5] dark:text-[#A5B4FC] hover:bg-[#E0E7FF] dark:hover:bg-indigo-500/30"
      : variant === "danger"
        ? "text-[#5E5C6E] dark:text-neutral-300 hover:bg-rose-50 dark:hover:bg-rose-500/15 hover:text-rose-600 dark:hover:text-rose-400"
        : active
          ? "bg-[#EEF2FF] dark:bg-indigo-500/20 text-[#4F46E5] dark:text-[#A5B4FC]"
          : "text-[#5E5C6E] dark:text-neutral-300 hover:bg-black/[0.06] dark:hover:bg-white/[0.08] hover:text-[#0B1C30] dark:hover:text-white";

  const alignClass =
    tooltipAlign === "right" ? "right-0" : "left-1/2 -translate-x-1/2";

  return (
    <div className="group/tip relative shrink-0">
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        aria-label={label}
        aria-pressed={active || undefined}
        className={`flex h-7.5 w-7.5 cursor-pointer items-center justify-center rounded-full transition-[background-color,color,transform] duration-150 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#4F46E5] disabled:cursor-not-allowed disabled:opacity-40 ${colorClass}`}
      >
        {children}
      </button>
      <span
        role="tooltip"
        className={`pointer-events-none invisible absolute top-full z-50 mt-1.5 whitespace-nowrap rounded-lg bg-[#0B1C30] px-2 py-1 text-[10.5px] font-medium text-white opacity-0 shadow-lg transition-[opacity,visibility] delay-100 duration-150 group-hover/tip:visible group-hover/tip:opacity-100 group-focus-within/tip:visible group-focus-within/tip:opacity-100 dark:bg-[#2A2F3D] ${alignClass}`}
      >
        {label}
      </span>
    </div>
  );
}

export interface CanvasWorkspaceShellProps {
  artifactId: string;
  /** Tăng lên khi AI vừa cập nhật chính Canvas đang mở để tự đồng bộ phiên bản mới */
  refreshNonce?: number;
  /** Đang phóng to Canvas chiếm toàn bộ màn hình (ẩn cột chat bên trái) */
  isMaximized?: boolean;
  onToggleMaximize?: () => void;
  /** Đang kéo thanh chia độ rộng (vô hiệu hóa pointer-events trên iframe tạm thời) */
  isResizing?: boolean;
  onClose: () => void;
  onOpenSummary?: (summaryId: string) => void;
}

type SaveState = "idle" | "saving" | "saved" | "error";

function getDownloadExtension(
  kind: CanvasArtifactKind,
  language?: string | null,
): string {
  if (kind === "html") return "html";
  if (kind === "svg") return "svg";
  if (kind === "mermaid") return "mmd";
  if (kind === "code") {
    const lang = (language || "").toLowerCase();
    if (lang === "python" || lang === "py") return "py";
    if (lang === "typescript" || lang === "ts") return "ts";
    if (lang === "tsx") return "tsx";
    if (lang === "javascript" || lang === "js") return "js";
    if (lang === "jsx") return "jsx";
    if (lang === "sql") return "sql";
    if (lang === "json") return "json";
    if (lang === "css") return "css";
    return "txt";
  }
  return "md";
}

function serializeBlocksToPlainMarkdown(blocks: unknown[] | null): string {
  if (!Array.isArray(blocks) || blocks.length === 0) return "";
  const lines: string[] = [];
  for (const b of blocks) {
    if (!b || typeof b !== "object") continue;
    const block = b as {
      type?: string;
      content?: unknown;
      props?: Record<string, unknown>;
    };
    const text = Array.isArray(block.content)
      ? block.content
          .map((item) =>
            typeof item === "string"
              ? item
              : typeof item === "object" && item !== null && "text" in item
                ? String((item as { text?: unknown }).text ?? "")
                : "",
          )
          .join("")
      : typeof block.content === "string"
        ? block.content
        : "";
    if (block.type === "heading") {
      const level = Math.min(6, Math.max(1, Number(block.props?.level ?? 1)));
      lines.push(`${"#".repeat(level)} ${text}`);
    } else if (block.type === "bulletListItem") {
      lines.push(`- ${text}`);
    } else if (block.type === "numberedListItem") {
      lines.push(`1. ${text}`);
    } else if (block.type === "quote") {
      lines.push(`> ${text}`);
    } else if (block.type === "divider") {
      lines.push("---");
    } else if (block.type === "codeBlock") {
      lines.push(`\`\`\`${String(block.props?.language ?? "")}\n${text}\n\`\`\``);
    } else if (block.type === "diagram") {
      lines.push(`\`\`\`mermaid\n${text}\n\`\`\``);
    } else if (block.type === "svgBlock") {
      lines.push(`\`\`\`svg\n${String(block.props?.code ?? text)}\n\`\`\``);
    } else if (block.type === "htmlPreviewBlock") {
      lines.push(
        `\`\`\`html-preview\n${String(block.props?.code ?? text)}\n\`\`\``,
      );
    } else if (block.type === "mathBlock") {
      lines.push(`$$\n${text}\n$$`);
    } else if (text.trim()) {
      lines.push(text);
    }
  }
  return lines.join("\n\n");
}

function getVersionComparableText(
  version: CanvasVersionDetail | null,
): string {
  if (!version) return "";
  if (typeof version.contentMarkdown === "string" && version.contentMarkdown) {
    return version.contentMarkdown;
  }
  return serializeBlocksToPlainMarkdown(version.contentJson ?? null);
}

export function CanvasWorkspaceShell({
  artifactId,
  refreshNonce = 0,
  isMaximized = false,
  onToggleMaximize,
  isResizing = false,
  onClose,
  onOpenSummary,
}: CanvasWorkspaceShellProps) {
  const [artifact, setArtifact] = useState<CanvasArtifactDetail | null>(null);
  const [viewedVersion, setViewedVersion] = useState<CanvasVersionDetail | null>(
    null,
  );
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [titleDraft, setTitleDraft] = useState("");
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [copied, setCopied] = useState(false);
  const [isVersionMenuOpen, setIsVersionMenuOpen] = useState(false);
  const [isSavingSummary, setIsSavingSummary] = useState(false);
  const [isRestoring, setIsRestoring] = useState(false);
  const [isSavingSnapshot, setIsSavingSnapshot] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);
  const [showDiff, setShowDiff] = useState(false);
  const [diffBaseVersion, setDiffBaseVersion] =
    useState<CanvasVersionDetail | null>(null);
  const [isLoadingDiff, setIsLoadingDiff] = useState(false);
  const [zoomPercent, setZoomPercent] = useState<number>(() => {
    if (typeof window === "undefined") return 100;
    const saved = Number(window.localStorage.getItem(ZOOM_STORAGE_KEY));
    return ZOOM_STEPS.includes(saved) ? saved : 100;
  });

  const autosaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestBlocksRef = useRef<unknown[] | null>(null);
  const latestCodeRef = useRef<string>("");
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastRefreshNonceRef = useRef(refreshNonce);
  const versionMenuRef = useRef<HTMLDivElement>(null);

  const updateZoom = useCallback((nextZoom: number) => {
    setZoomPercent(nextZoom);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(ZOOM_STORAGE_KEY, String(nextZoom));
    }
  }, []);

  const handleZoomOut = useCallback(() => {
    const idx = ZOOM_STEPS.indexOf(zoomPercent);
    if (idx > 0) updateZoom(ZOOM_STEPS[idx - 1]);
  }, [updateZoom, zoomPercent]);

  const handleZoomIn = useCallback(() => {
    const idx = ZOOM_STEPS.indexOf(zoomPercent);
    if (idx >= 0 && idx < ZOOM_STEPS.length - 1) updateZoom(ZOOM_STEPS[idx + 1]);
  }, [updateZoom, zoomPercent]);

  const handleZoomReset = useCallback(() => {
    updateZoom(100);
  }, [updateZoom]);

  const flashFeedback = useCallback((msg: string) => {
    setFeedbackMessage(msg);
    if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    feedbackTimerRef.current = setTimeout(() => setFeedbackMessage(null), 3200);
  }, []);

  useEffect(() => {
    if (!isVersionMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        versionMenuRef.current &&
        !versionMenuRef.current.contains(e.target as Node)
      ) {
        setIsVersionMenuOpen(false);
      }
    };
    window.addEventListener("mousedown", handleOutside);
    return () => window.removeEventListener("mousedown", handleOutside);
  }, [isVersionMenuOpen]);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    setLoadError(null);
    setShowDiff(false);
    setDiffBaseVersion(null);

    canvasArtifactsApi
      .getById(artifactId)
      .then((detail) => {
        if (cancelled) return;
        setArtifact(detail);
        setViewedVersion(detail.activeVersion);
        setTitleDraft(detail.title);
        latestBlocksRef.current = detail.activeVersion?.contentJson ?? null;
        latestCodeRef.current = detail.activeVersion?.contentMarkdown ?? "";
        setSaveState("saved");
      })
      .catch((err) => {
        if (cancelled) return;
        setLoadError(extractApiErrorMessage(err));
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
      if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
      if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    };
  }, [artifactId]);

  // Đồng bộ trực tiếp khi AI vừa cập nhật phiên bản mới cho Canvas đang mở
  useEffect(() => {
    if (refreshNonce === lastRefreshNonceRef.current) return;
    lastRefreshNonceRef.current = refreshNonce;
    let cancelled = false;

    canvasArtifactsApi
      .getById(artifactId)
      .then((detail) => {
        if (cancelled) return;
        setArtifact(detail);
        setViewedVersion(detail.activeVersion);
        setTitleDraft(detail.title);
        setShowDiff(false);
        latestBlocksRef.current = detail.activeVersion?.contentJson ?? null;
        latestCodeRef.current = detail.activeVersion?.contentMarkdown ?? "";
        setSaveState("saved");
        flashFeedback(
          `Đã tự đồng bộ phiên bản mới v${detail.currentVersionNumber}`,
        );
      })
      .catch(() => {
        // Bỏ qua lỗi sync tạm thời để không làm gián đoạn chỉnh sửa hiện tại
      });

    return () => {
      cancelled = true;
    };
  }, [artifactId, refreshNonce, flashFeedback]);

  const isViewingLatest =
    Boolean(artifact && viewedVersion) &&
    viewedVersion?.versionNumber === artifact?.currentVersionNumber;

  const scheduleAutosave = useCallback(
    (payload: { contentMarkdown?: string; contentJson?: unknown[] }) => {
      if (!artifact || !isViewingLatest) return;
      setSaveState("idle");
      if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = setTimeout(async () => {
        setSaveState("saving");
        try {
          const updated = await canvasArtifactsApi.update(artifact.id, {
            ...payload,
            createNewVersion: false,
          });
          setArtifact(updated);
          setSaveState("saved");
        } catch {
          setSaveState("error");
        }
      }, 1200);
    },
    [artifact, isViewingLatest],
  );

  const handleTitleBlur = async () => {
    if (!artifact) return;
    const trimmed = titleDraft.trim();
    if (!trimmed || trimmed === artifact.title) {
      setTitleDraft(artifact.title);
      return;
    }
    setSaveState("saving");
    try {
      const updated = await canvasArtifactsApi.update(artifact.id, {
        title: trimmed,
      });
      setArtifact(updated);
      setSaveState("saved");
    } catch {
      setSaveState("error");
    }
  };

  const handleSelectVersion = async (versionNumber: number) => {
    if (!artifact) return;
    setIsVersionMenuOpen(false);
    setShowDiff(false);
    if (versionNumber === viewedVersion?.versionNumber) return;
    try {
      const ver = await canvasArtifactsApi.getVersion(artifact.id, versionNumber);
      setViewedVersion(ver);
      latestBlocksRef.current = ver.contentJson ?? null;
      latestCodeRef.current = ver.contentMarkdown ?? "";
    } catch (err) {
      flashFeedback(extractApiErrorMessage(err));
    }
  };

  const handleToggleDiff = async () => {
    if (!artifact || !viewedVersion || artifact.versions.length < 2) return;
    if (showDiff) {
      setShowDiff(false);
      return;
    }
    const compareTarget =
      viewedVersion.versionNumber > 1
        ? viewedVersion.versionNumber - 1
        : artifact.versions.find(
            (v) => v.versionNumber !== viewedVersion.versionNumber,
          )?.versionNumber;
    if (!compareTarget) return;

    setIsLoadingDiff(true);
    try {
      const base = await canvasArtifactsApi.getVersion(artifact.id, compareTarget);
      setDiffBaseVersion(base);
      setShowDiff(true);
    } catch (err) {
      flashFeedback(extractApiErrorMessage(err));
    } finally {
      setIsLoadingDiff(false);
    }
  };

  const diffLines = useMemo(() => {
    if (!showDiff || !diffBaseVersion || !viewedVersion) return [];
    return computeLineDiff(
      getVersionComparableText(diffBaseVersion),
      getVersionComparableText(viewedVersion),
    );
  }, [diffBaseVersion, showDiff, viewedVersion]);

  const handleRestoreVersion = async () => {
    if (!artifact || !viewedVersion || isViewingLatest || isRestoring) return;
    setIsRestoring(true);
    try {
      const restored = await canvasArtifactsApi.restoreVersion(
        artifact.id,
        viewedVersion.versionNumber,
      );
      setArtifact(restored);
      setViewedVersion(restored.activeVersion);
      setShowDiff(false);
      latestBlocksRef.current = restored.activeVersion?.contentJson ?? null;
      latestCodeRef.current = restored.activeVersion?.contentMarkdown ?? "";
      setSaveState("saved");
      flashFeedback(
        `Đã khôi phục v${viewedVersion.versionNumber} thành v${restored.currentVersionNumber}`,
      );
    } catch (err) {
      flashFeedback(extractApiErrorMessage(err));
    } finally {
      setIsRestoring(false);
    }
  };

  const handleSaveSnapshot = async () => {
    if (!artifact || !isViewingLatest || isSavingSnapshot) return;
    if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
    setIsSavingSnapshot(true);
    try {
      const saved = await canvasArtifactsApi.saveNewVersion(artifact.id, {
        authorType: "user",
        ...(artifact.kind === "document"
          ? { contentJson: latestBlocksRef.current ?? [] }
          : { contentMarkdown: latestCodeRef.current }),
        changeSummary: "Bản lưu chủ động từ người dùng",
      });
      setArtifact(saved);
      setViewedVersion(saved.activeVersion);
      setSaveState("saved");
      flashFeedback(`Đã lưu phiên bản v${saved.currentVersionNumber}`);
    } catch (err) {
      flashFeedback(extractApiErrorMessage(err));
    } finally {
      setIsSavingSnapshot(false);
    }
  };

  const handleSaveToSummary = async () => {
    if (!artifact || !viewedVersion || isSavingSummary) return;
    setIsSavingSummary(true);
    try {
      const res = await canvasArtifactsApi.saveToSummary(artifact.id, {
        versionNumber: viewedVersion.versionNumber,
        title: titleDraft.trim() || artifact.title,
      });
      setArtifact(res.artifact);
      flashFeedback("Đã lưu vào mục Ghi chú!");
      onOpenSummary?.(res.summaryId);
    } catch (err) {
      flashFeedback(extractApiErrorMessage(err));
    } finally {
      setIsSavingSummary(false);
    }
  };

  const getExportText = (): string => {
    if (!artifact) return "";
    if (artifact.kind === "document") {
      return (
        viewedVersion?.contentMarkdown ||
        serializeBlocksToPlainMarkdown(latestBlocksRef.current)
      );
    }
    return latestCodeRef.current || viewedVersion?.contentMarkdown || "";
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(getExportText());
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // ignore clipboard block
    }
  };

  const handleDownload = () => {
    if (!artifact) return;
    const ext = getDownloadExtension(artifact.kind, artifact.language);
    const safeName = (artifact.title || "canvas")
      .replace(/[\\/:*?"<>|]+/g, "_")
      .trim();
    const blob = new Blob([getExportText()], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${safeName}-v${viewedVersion?.versionNumber ?? 1}.${ext}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  if (isLoading) {
    return (
      <div className="flex h-full min-w-0 flex-1 flex-col items-center justify-center gap-2.5 bg-white dark:bg-[#12151C] text-neutral-500 dark:text-neutral-400">
        <Loader2 className="h-6 w-6 animate-spin text-[#4F46E5]" />
        <span className="text-xs font-medium">Đang tải Canvas…</span>
      </div>
    );
  }

  if (loadError || !artifact) {
    return (
      <div className="flex h-full min-w-0 flex-1 flex-col items-center justify-center gap-3 bg-white dark:bg-[#12151C] p-6 text-center">
        <AlertCircle className="h-7 w-7 text-rose-500" />
        <p className="text-sm font-medium text-[#0B1C30] dark:text-white">
          {loadError || "Không tìm thấy Canvas artifact."}
        </p>
        <button
          type="button"
          onClick={onClose}
          className="cursor-pointer rounded-full border border-[#E5EEFF] dark:border-white/[0.1] px-4 py-1.5 text-xs font-semibold hover:bg-neutral-100 dark:hover:bg-white/[0.06]"
        >
          Đóng Canvas
        </button>
      </div>
    );
  }

  const saveLabel =
    saveState === "saving"
      ? "Đang tự động lưu…"
      : saveState === "error"
        ? "Lỗi lưu tự động"
        : "Đã lưu thay đổi";

  return (
    <section
      aria-label="Không gian làm việc Canvas"
      className="flex h-full w-full min-w-0 max-w-full min-h-0 flex-1 flex-col overflow-x-hidden border-l border-[#E5EEFF] dark:border-white/[0.08] bg-white dark:bg-[#12151C]"
    >
      {/* Header tinh gọn: icon-only + tooltip nổi, không bao giờ cắt mất nút bên phải */}
      <header className="relative z-30 flex h-12 w-full min-w-0 shrink-0 items-center justify-between gap-2 overflow-visible border-b border-[#E5EEFF] dark:border-white/[0.08] bg-white/95 dark:bg-[#12151C]/95 px-2.5 sm:px-3.5 select-none">
        {/* Bên trái: Tiêu đề sửa inline + Trạng thái lưu */}
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <input
            type="text"
            value={titleDraft}
            title={titleDraft}
            onChange={(e) => setTitleDraft(e.target.value)}
            onBlur={() => void handleTitleBlur()}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                (e.target as HTMLInputElement).blur();
              }
            }}
            aria-label="Tiêu đề Canvas"
            className="min-w-[72px] flex-1 truncate rounded-lg bg-transparent px-1.5 py-1 text-[13px] sm:text-[13.5px] font-semibold font-heading text-[#0B1C30] dark:text-white hover:bg-black/[0.04] dark:hover:bg-white/[0.06] focus:bg-black/[0.04] dark:focus:bg-white/[0.06] focus:outline-none"
          />

          <div className="group/tip relative shrink-0">
            <span
              aria-label={saveLabel}
              className="flex h-6 w-6 items-center justify-center rounded-full"
            >
              {saveState === "saving" ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#4F46E5]" />
              ) : saveState === "error" ? (
                <CloudOff className="h-3.5 w-3.5 text-rose-500" />
              ) : (
                <Cloud className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              )}
            </span>
            <span
              role="tooltip"
              className="pointer-events-none invisible absolute left-1/2 top-full z-50 mt-1.5 -translate-x-1/2 whitespace-nowrap rounded-lg bg-[#0B1C30] px-2 py-1 text-[10.5px] font-medium text-white opacity-0 shadow-lg transition-[opacity,visibility] delay-100 duration-150 group-hover/tip:visible group-hover/tip:opacity-100 dark:bg-[#2A2F3D]"
            >
              {saveLabel}
            </span>
          </div>
        </div>

        {/* Bên phải: Phiên bản + Diff + Zoom + Hành động dạng Icon kèm Tooltip */}
        <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
          {/* Bộ chọn phiên bản */}
          <div ref={versionMenuRef} className="group/tip relative shrink-0">
            <button
              type="button"
              onClick={() => setIsVersionMenuOpen((prev) => !prev)}
              aria-label={`Lịch sử phiên bản (đang xem v${viewedVersion?.versionNumber ?? artifact.currentVersionNumber})`}
              aria-expanded={isVersionMenuOpen}
              className="inline-flex h-7 cursor-pointer items-center gap-0.5 rounded-full border border-[#E5EEFF] dark:border-white/[0.1] bg-[#F8FAFC] dark:bg-white/[0.04] px-2 text-[11px] font-semibold tabular-nums text-[#0B1C30] dark:text-neutral-200 hover:border-[#4F46E5]/50"
            >
              <History className="h-3 w-3 text-[#4F46E5] dark:text-[#818CF8]" />
              <span>v{viewedVersion?.versionNumber ?? artifact.currentVersionNumber}</span>
              <ChevronDown className="h-3 w-3 opacity-60" />
            </button>

            {!isVersionMenuOpen && (
              <span
                role="tooltip"
                className="pointer-events-none invisible absolute left-1/2 top-full z-50 mt-1.5 -translate-x-1/2 whitespace-nowrap rounded-lg bg-[#0B1C30] px-2 py-1 text-[10.5px] font-medium text-white opacity-0 shadow-lg transition-[opacity,visibility] delay-100 duration-150 group-hover/tip:visible group-hover/tip:opacity-100 dark:bg-[#2A2F3D]"
              >
                Lịch sử phiên bản
              </span>
            )}

            {isVersionMenuOpen && (
              <div className="absolute right-0 top-full z-50 mt-1.5 w-64 overflow-hidden rounded-xl border border-[#E5EEFF] dark:border-white/[0.12] bg-white dark:bg-[#1B1F2A] shadow-xl">
                <div className="border-b border-[#E5EEFF]/80 dark:border-white/[0.08] px-3 py-2 text-[11px] font-semibold text-[#5E5C6E] dark:text-neutral-300">
                  Lịch sử phiên bản ({artifact.versions.length})
                </div>
                <div className="max-h-60 overflow-y-auto py-1">
                  {artifact.versions.map((ver) => {
                    const isActive = ver.versionNumber === viewedVersion?.versionNumber;
                    return (
                      <button
                        key={ver.id}
                        type="button"
                        onClick={() => void handleSelectVersion(ver.versionNumber)}
                        className={`flex w-full cursor-pointer flex-col gap-0.5 px-3 py-2 text-left text-[11.5px] transition-colors hover:bg-indigo-50/70 dark:hover:bg-white/[0.06] ${
                          isActive
                            ? "bg-indigo-50/80 dark:bg-indigo-500/15"
                            : ""
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold tabular-nums text-[#0B1C30] dark:text-white">
                            v{ver.versionNumber} ·{" "}
                            {ver.authorType === "ai" ? "AI" : "Bạn"}
                          </span>
                          {ver.versionNumber === artifact.currentVersionNumber && (
                            <span className="rounded bg-emerald-100 dark:bg-emerald-500/20 px-1.5 py-0.5 text-[9.5px] font-semibold text-emerald-700 dark:text-emerald-300">
                              Mới nhất
                            </span>
                          )}
                        </div>
                        {ver.changeSummary && (
                          <span className="truncate text-[10.5px] text-[#777587] dark:text-[#9DA3AF]">
                            {ver.changeSummary}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {artifact.versions.length >= 2 && (
            <ToolbarIconButton
              label={showDiff ? "Đóng so sánh thay đổi" : "So sánh với phiên bản trước"}
              onClick={() => void handleToggleDiff()}
              disabled={isLoadingDiff}
              active={showDiff}
            >
              {isLoadingDiff ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <GitCompareArrows className="h-3.5 w-3.5" />
              )}
            </ToolbarIconButton>
          )}

          {/* Cụm Zoom In / Out */}
          <div className="hidden sm:inline-flex h-7 shrink-0 items-center rounded-full border border-[#E5EEFF] dark:border-white/[0.1] bg-[#F8FAFC] dark:bg-white/[0.04] px-0.5">
            <div className="group/tip relative">
              <button
                type="button"
                onClick={handleZoomOut}
                disabled={zoomPercent <= ZOOM_STEPS[0]}
                aria-label="Thu nhỏ Canvas"
                className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-[#5E5C6E] dark:text-neutral-300 hover:bg-black/[0.06] dark:hover:bg-white/[0.08] disabled:cursor-not-allowed disabled:opacity-35"
              >
                <Minus className="h-3 w-3" />
              </button>
              <span
                role="tooltip"
                className="pointer-events-none invisible absolute left-1/2 top-full z-50 mt-2 -translate-x-1/2 whitespace-nowrap rounded-lg bg-[#0B1C30] px-2 py-1 text-[10.5px] font-medium text-white opacity-0 shadow-lg transition-[opacity,visibility] delay-100 duration-150 group-hover/tip:visible group-hover/tip:opacity-100 dark:bg-[#2A2F3D]"
              >
                Thu nhỏ
              </span>
            </div>

            <div className="group/tip relative">
              <button
                type="button"
                onClick={handleZoomReset}
                aria-label={`Đặt lại tỉ lệ hiển thị 100% (hiện tại ${zoomPercent}%)`}
                className="min-w-[38px] cursor-pointer rounded-full px-1 py-0.5 text-center text-[10.5px] font-semibold tabular-nums text-[#0B1C30] dark:text-neutral-200 hover:bg-black/[0.06] dark:hover:bg-white/[0.08]"
              >
                {zoomPercent}%
              </button>
              <span
                role="tooltip"
                className="pointer-events-none invisible absolute left-1/2 top-full z-50 mt-2 -translate-x-1/2 whitespace-nowrap rounded-lg bg-[#0B1C30] px-2 py-1 text-[10.5px] font-medium text-white opacity-0 shadow-lg transition-[opacity,visibility] delay-100 duration-150 group-hover/tip:visible group-hover/tip:opacity-100 dark:bg-[#2A2F3D]"
              >
                Đặt lại 100%
              </span>
            </div>

            <div className="group/tip relative">
              <button
                type="button"
                onClick={handleZoomIn}
                disabled={zoomPercent >= ZOOM_STEPS[ZOOM_STEPS.length - 1]}
                aria-label="Phóng to Canvas"
                className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-[#5E5C6E] dark:text-neutral-300 hover:bg-black/[0.06] dark:hover:bg-white/[0.08] disabled:cursor-not-allowed disabled:opacity-35"
              >
                <Plus className="h-3 w-3" />
              </button>
              <span
                role="tooltip"
                className="pointer-events-none invisible absolute left-1/2 top-full z-50 mt-2 -translate-x-1/2 whitespace-nowrap rounded-lg bg-[#0B1C30] px-2 py-1 text-[10.5px] font-medium text-white opacity-0 shadow-lg transition-[opacity,visibility] delay-100 duration-150 group-hover/tip:visible group-hover/tip:opacity-100 dark:bg-[#2A2F3D]"
              >
                Phóng to
              </span>
            </div>
          </div>

          <span
            aria-hidden="true"
            className="mx-0.5 hidden h-4 w-px bg-[#E5EEFF] sm:block dark:bg-white/[0.1]"
          />

          {isViewingLatest && !showDiff && (
            <ToolbarIconButton
              label="Lưu thành phiên bản mới"
              onClick={() => void handleSaveSnapshot()}
              disabled={isSavingSnapshot}
            >
              {isSavingSnapshot ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
            </ToolbarIconButton>
          )}

          <ToolbarIconButton
            label="Lưu vào mục Ghi chú (Summaries)"
            onClick={() => void handleSaveToSummary()}
            disabled={isSavingSummary}
            variant="primary"
          >
            {isSavingSummary ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <BookmarkPlus className="h-3.5 w-3.5" />
            )}
          </ToolbarIconButton>

          <ToolbarIconButton
            label={copied ? "Đã sao chép nội dung" : "Sao chép nội dung"}
            onClick={handleCopy}
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
          </ToolbarIconButton>

          <ToolbarIconButton
            label="Tải xuống tệp"
            onClick={handleDownload}
            tooltipAlign="right"
          >
            <Download className="h-3.5 w-3.5" />
          </ToolbarIconButton>

          {onToggleMaximize && (
            <ToolbarIconButton
              label={
                isMaximized
                  ? "Hiển thị lại khung trò chuyện (ESC)"
                  : "Phóng to Canvas toàn màn hình"
              }
              onClick={onToggleMaximize}
              active={isMaximized}
              tooltipAlign="right"
            >
              {isMaximized ? (
                <Minimize2 className="h-3.5 w-3.5" />
              ) : (
                <Maximize2 className="h-3.5 w-3.5" />
              )}
            </ToolbarIconButton>
          )}

          <ToolbarIconButton
            label="Đóng Canvas (ESC)"
            onClick={onClose}
            variant="danger"
            tooltipAlign="right"
          >
            <X className="h-4 w-4" />
          </ToolbarIconButton>
        </div>
      </header>

      {/* Banner thông báo khi xem phiên bản cũ */}
      {!isViewingLatest && viewedVersion && !showDiff && (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-amber-200 dark:border-amber-900/50 bg-amber-50/90 dark:bg-amber-950/30 px-4 py-1.5 text-xs text-amber-900 dark:text-amber-200">
          <span>
            Đang xem phiên bản cũ <strong>v{viewedVersion.versionNumber}</strong> (chế độ chỉ đọc).
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handleSelectVersion(artifact.currentVersionNumber)}
              className="cursor-pointer rounded-md px-2 py-0.5 text-[11px] font-medium hover:bg-amber-100 dark:hover:bg-amber-900/40"
            >
              Về bản mới nhất
            </button>
            <button
              type="button"
              onClick={() => void handleRestoreVersion()}
              disabled={isRestoring}
              className="inline-flex cursor-pointer items-center gap-1 rounded-md bg-amber-600 hover:bg-amber-700 px-2.5 py-0.5 text-[11px] font-semibold text-white disabled:opacity-50"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Khôi phục bản này</span>
            </button>
          </div>
        </div>
      )}

      {/* Toast inline gọn */}
      {feedbackMessage && (
        <div
          role="status"
          className="shrink-0 border-b border-emerald-200 dark:border-emerald-900/50 bg-emerald-50/90 dark:bg-emerald-950/30 px-4 py-1.5 text-center text-[11.5px] font-medium text-emerald-800 dark:text-emerald-200"
        >
          {feedbackMessage}
        </div>
      )}

      {/* Chế độ xem Diff giữa 2 phiên bản */}
      {showDiff && diffBaseVersion && viewedVersion ? (
        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-white dark:bg-[#0D1017]">
          <div className="flex shrink-0 items-center justify-between border-b border-[#E5EEFF] dark:border-white/[0.08] bg-[#F8FAFC] dark:bg-white/[0.03] px-4 py-2 text-xs">
            <span className="font-semibold text-[#0B1C30] dark:text-white">
              So sánh thay đổi: v{diffBaseVersion.versionNumber} → v{viewedVersion.versionNumber}
            </span>
            <button
              type="button"
              onClick={() => setShowDiff(false)}
              className="cursor-pointer rounded-md px-2.5 py-1 text-[11px] font-semibold text-[#4F46E5] dark:text-[#A5B4FC] hover:bg-[#EEF2FF] dark:hover:bg-indigo-500/20"
            >
              Quay lại trình xem
            </button>
          </div>
          <div
            style={{ fontSize: `${Math.round(((12 * zoomPercent) / 100) * 10) / 10}px` }}
            className="min-h-0 flex-1 overflow-auto p-3 font-mono leading-relaxed"
          >
            {diffLines.map((line, idx) => (
              <div
                key={idx}
                className={`flex gap-3 whitespace-pre-wrap break-words rounded px-2 py-0.5 ${
                  line.kind === "added"
                    ? "bg-emerald-50 dark:bg-emerald-950/35 text-emerald-900 dark:text-emerald-200"
                    : line.kind === "removed"
                      ? "bg-rose-50 dark:bg-rose-950/35 text-rose-900 dark:text-rose-200 line-through opacity-85"
                      : "text-[#464555] dark:text-neutral-300"
                }`}
              >
                <span className="w-6 shrink-0 select-none text-right tabular-nums opacity-45">
                  {line.kind === "added"
                    ? "+"
                    : line.kind === "removed"
                      ? "−"
                      : ""}
                </span>
                <span className="min-w-0 flex-1">{line.text || " "}</span>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div
          className={`min-h-0 min-w-0 flex-1 overflow-hidden ${
            isResizing ? "pointer-events-none select-none" : ""
          }`}
        >
          {artifact.kind === "document" ? (
            <DocumentCanvasEngine
              artifactId={artifact.id}
              instanceKey={`${artifact.id}-v${viewedVersion?.versionNumber ?? 1}-${refreshNonce}`}
              initialBlocks={viewedVersion?.contentJson ?? null}
              editable={isViewingLatest}
              zoomPercent={zoomPercent}
              onBlocksChange={(blocks) => {
                latestBlocksRef.current = blocks;
                scheduleAutosave({ contentJson: blocks });
              }}
            />
          ) : (
            <CodeArtifactEngine
              kind={artifact.kind}
              language={artifact.language}
              value={latestCodeRef.current}
              editable={isViewingLatest}
              zoomPercent={zoomPercent}
              onChange={(nextVal) => {
                latestCodeRef.current = nextVal;
                setViewedVersion((prev) =>
                  prev ? { ...prev, contentMarkdown: nextVal } : prev,
                );
                scheduleAutosave({ contentMarkdown: nextVal });
              }}
            />
          )}
        </div>
      )}
    </section>
  );
}
