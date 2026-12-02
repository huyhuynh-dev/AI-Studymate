"use client";

import React, { useRef, useState, useEffect, useMemo, useCallback } from "react";
import Lightbox, { PLUGIN_CAPTIONS, ZoomRef } from "yet-another-react-lightbox";
import Inline from "yet-another-react-lightbox/plugins/inline";
import Zoom from "yet-another-react-lightbox/plugins/zoom";
import Captions from "yet-another-react-lightbox/plugins/captions";

import "yet-another-react-lightbox/styles.css";
import "yet-another-react-lightbox/plugins/captions.css";

import {
  ZoomIn,
  ZoomOut,
  Maximize2,
  ChevronLeft,
  ChevronRight,
  Loader2,
  AlertCircle,
  Download,
  Pencil,
} from "lucide-react";
import { DocumentItem } from "@/types";
import { documentsApi } from "@/services/documents.api";
import { useWorkspaceContextStore } from "@/contexts/WorkspaceContextProvider";
import DocumentViewerHeader, {
  type DocumentViewerOverflowItem,
} from "./shared/DocumentViewerHeader";
import { RenameDocumentModal } from "./RenameDocumentModal";

export interface DocumentImageViewerProps {
  documents: DocumentItem[];
  initialDocumentId: string;
  onClose: () => void;
  onDownload?: (documentId: string, fileName: string) => void;
  onRename?: (documentId: string, fileName: string) => Promise<DocumentItem>;
  onNotify?: (variant: "success" | "error", message: string) => void;
  onActiveImageChange?: (docId: string) => void;
  compactReaderMode?: boolean;
  className?: string;
}

const PLACEHOLDER_IMAGE = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

export default function DocumentImageViewer({
  documents = [],
  initialDocumentId,
  onClose,
  onDownload,
  onRename,
  onNotify,
  onActiveImageChange,
  compactReaderMode = false,
  className = "",
}: DocumentImageViewerProps) {
  const workspaceStore = useWorkspaceContextStore();
  // Lọc chỉ lấy các tài liệu ảnh
  const imageDocs = useMemo(() => {
    return documents.filter((doc) => doc.mime_type.startsWith("image/"));
  }, [documents]);

  const initialIndex = useMemo(() => {
    const idx = imageDocs.findIndex((doc) => doc.id === initialDocumentId);
    return idx >= 0 ? idx : 0;
  }, [imageDocs, initialDocumentId]);

  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [prevInitialDocId, setPrevInitialDocId] = useState(initialDocumentId);
  if (initialDocumentId !== prevInitialDocId) {
    setPrevInitialDocId(initialDocumentId);
    const nextIdx = imageDocs.findIndex((doc) => doc.id === initialDocumentId);
    if (nextIdx >= 0 && nextIdx !== currentIndex) {
      setCurrentIndex(nextIdx);
    }
  }
  const [zoomLevel, setZoomLevel] = useState(1);
  const [isRenameModalOpen, setIsRenameModalOpen] = useState(false);
  const [urlMap, setUrlMap] = useState<Record<string, string>>({});
  const [loadingMap, setLoadingMap] = useState<Record<string, boolean>>({});
  const [errorMap, setErrorMap] = useState<Record<string, string>>({});

  const zoomRef = useRef<ZoomRef>(null);
  const fetchingIdsRef = useRef<Set<string>>(new Set());
  const urlMapRef = useRef<Record<string, string>>({});
  const onActiveImageChangeRef = useRef(onActiveImageChange);

  useEffect(() => {
    urlMapRef.current = urlMap;
  }, [urlMap]);

  useEffect(() => {
    onActiveImageChangeRef.current = onActiveImageChange;
  }, [onActiveImageChange]);

  const currentDoc = imageDocs[currentIndex] || imageDocs[0];

  useEffect(() => {
    if (!workspaceStore || compactReaderMode || !currentDoc) return;
    workspaceStore.patchDocumentsViewingDoc({
      documentId: currentDoc.id,
      fileName: currentDoc.file_name,
      viewerKind: "image",
    });
    onActiveImageChangeRef.current?.(currentDoc.id);
  }, [workspaceStore, compactReaderMode, currentDoc]);

  // Fetch URL cho ảnh qua thao tác trực tiếp hoặc thử lại
  const fetchImageUrl = useCallback(async (docId: string, force = false) => {
    if (!docId) return;
    if (!force && (urlMapRef.current[docId] || fetchingIdsRef.current.has(docId))) return;

    fetchingIdsRef.current.add(docId);
    setLoadingMap((prev) => ({ ...prev, [docId]: true }));
    if (force) {
      const nextSnapshot = { ...urlMapRef.current };
      delete nextSnapshot[docId];
      urlMapRef.current = nextSnapshot;
      setUrlMap((prev) => {
        const next = { ...prev };
        delete next[docId];
        return next;
      });
    }
    setErrorMap((prev) => {
      const next = { ...prev };
      delete next[docId];
      return next;
    });

    try {
      const res = await documentsApi.getViewUrl(docId);
      urlMapRef.current = { ...urlMapRef.current, [docId]: res.downloadUrl };
      setUrlMap((prev) => ({ ...prev, [docId]: res.downloadUrl }));
    } catch (err: unknown) {
      console.error(`Không thể lấy URL hình ảnh cho document ${docId}:`, err);
      const errObj = err as { response?: { data?: { message?: string } }; message?: string };
      setErrorMap((prev) => ({
        ...prev,
        [docId]: errObj?.response?.data?.message || errObj?.message || "Lỗi tải ảnh từ hệ thống",
      }));
    } finally {
      fetchingIdsRef.current.delete(docId);
      setLoadingMap((prev) => ({ ...prev, [docId]: false }));
    }
  }, []);

  // Tự động nạp URL cho ảnh đang xem
  useEffect(() => {
    if (!currentDoc) return;
    const docId = currentDoc.id;
    if (urlMapRef.current[docId] || fetchingIdsRef.current.has(docId)) return;

    fetchingIdsRef.current.add(docId);
    setLoadingMap((prev) => ({ ...prev, [docId]: true }));
    let ignore = false;

    documentsApi
      .getViewUrl(docId)
      .then((res) => {
        if (!ignore) {
          urlMapRef.current = { ...urlMapRef.current, [docId]: res.downloadUrl };
          setUrlMap((prev) => ({ ...prev, [docId]: res.downloadUrl }));
          setLoadingMap((prev) => ({ ...prev, [docId]: false }));
        }
      })
      .catch((err: unknown) => {
        if (!ignore) {
          console.error(`Không thể lấy URL hình ảnh cho document ${docId}:`, err);
          const errObj = err as { response?: { data?: { message?: string } }; message?: string };
          setErrorMap((prev) => ({
            ...prev,
            [docId]: errObj?.response?.data?.message || errObj?.message || "Lỗi tải ảnh từ hệ thống",
          }));
          setLoadingMap((prev) => ({ ...prev, [docId]: false }));
        }
      })
      .finally(() => {
        fetchingIdsRef.current.delete(docId);
      });

    return () => {
      ignore = true;
      fetchingIdsRef.current.delete(docId);
    };
  }, [currentDoc]);

  // Prefetch các ảnh còn lại trong danh sách
  useEffect(() => {
    imageDocs.forEach((doc) => {
      if (doc.id !== currentDoc?.id && !urlMapRef.current[doc.id] && !fetchingIdsRef.current.has(doc.id)) {
        fetchingIdsRef.current.add(doc.id);
        documentsApi
          .getViewUrl(doc.id)
          .then((res) => {
            urlMapRef.current = { ...urlMapRef.current, [doc.id]: res.downloadUrl };
            setUrlMap((prev) => ({ ...prev, [doc.id]: res.downloadUrl }));
          })
          .catch(() => {})
          .finally(() => {
            fetchingIdsRef.current.delete(doc.id);
          });
      }
    });
  }, [imageDocs, currentDoc]);

  const handlePrev = useCallback(() => {
    if (imageDocs.length <= 1) return;
    const nextIdx = (currentIndex - 1 + imageDocs.length) % imageDocs.length;
    setCurrentIndex(nextIdx);
    setZoomLevel(1);
  }, [imageDocs.length, currentIndex]);

  const handleNext = useCallback(() => {
    if (imageDocs.length <= 1) return;
    const nextIdx = (currentIndex + 1) % imageDocs.length;
    setCurrentIndex(nextIdx);
    setZoomLevel(1);
  }, [imageDocs.length, currentIndex]);

  // Bắt sự kiện bàn phím: Escape để thoát, Mũi tên trái/phải để chuyển ảnh khi không zoom
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isRenameModalOpen) return;
      const target = e.target as HTMLElement | null;
      const isEditingInput =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.isContentEditable ||
        Boolean(target?.closest('[role="dialog"], [role="alertdialog"]'));
      if (isEditingInput) return;

      if (e.key === "Escape") {
        onClose();
      } else if (e.key === "ArrowLeft" && imageDocs.length > 1 && zoomLevel <= 1.05) {
        handlePrev();
      } else if (e.key === "ArrowRight" && imageDocs.length > 1 && zoomLevel <= 1.05) {
        handleNext();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose, imageDocs.length, zoomLevel, currentIndex, handlePrev, handleNext, isRenameModalOpen]);

  // Slides cấu hình cho yet-another-react-lightbox
  const slides = useMemo(() => {
    return imageDocs.map((doc) => ({
      src: urlMap[doc.id] || PLACEHOLDER_IMAGE,
      title: doc.file_name,
    }));
  }, [imageDocs, urlMap]);

  const handleZoomIn = () => {
    zoomRef.current?.zoomIn();
  };

  const handleZoomOut = () => {
    zoomRef.current?.zoomOut();
  };

  const handleResetZoom = () => {
    zoomRef.current?.changeZoom(1);
    setZoomLevel(1);
  };

  const handleFit = () => {
    zoomRef.current?.changeZoom(1);
    setZoomLevel(1);
  };

  if (imageDocs.length === 0) {
    return (
      <div className={`flex h-full min-h-0 w-full flex-1 flex-col select-none ${className}`}>
        <DocumentViewerHeader
          onBack={onClose}
          backLabel={compactReaderMode ? "Đóng nguồn" : "Quay lại"}
          backAriaLabel={compactReaderMode ? "Đóng trình xem nguồn" : "Quay lại danh sách tài liệu"}
          badgeLabel="IMG"
          badgeClassName="border-emerald-500/20 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
          fileName="Không có hình ảnh"
        />
        <div className="relative flex min-h-[280px] flex-1 w-full flex-col items-center justify-center overflow-hidden bg-neutral-950 text-neutral-400">
          <AlertCircle aria-hidden="true" className="h-8 w-8 text-neutral-500 mb-2" />
          <p className="text-sm">Không tìm thấy tài liệu hình ảnh nào</p>
        </div>
      </div>
    );
  }

  const hasCurrentUrl = currentDoc ? !!urlMap[currentDoc.id] : false;
  const currentError = currentDoc ? errorMap[currentDoc.id] : null;
  const isLoadingCurrent = currentDoc
    ? Boolean(loadingMap[currentDoc.id] || (!hasCurrentUrl && !currentError))
    : false;

  const overflowItems: DocumentViewerOverflowItem[] = [
    ...(onRename && currentDoc && !compactReaderMode
      ? [
          {
            id: "rename",
            label: "Đổi tên tài liệu",
            icon: <Pencil className="h-4 w-4" />,
            onSelect: () => setIsRenameModalOpen(true),
          },
        ]
      : []),
    ...(onDownload && currentDoc
      ? [
          {
            id: "download",
            label: "Tải tệp ảnh gốc",
            icon: <Download className="h-4 w-4" />,
            onSelect: () => onDownload(currentDoc.id, currentDoc.file_name),
          },
        ]
      : []),
  ];

  return (
    <div className={`flex h-full min-h-0 w-full flex-1 flex-col select-none ${className}`}>
      {/* 1. Unified Apple Liquid Glass Header */}
      <DocumentViewerHeader
        onBack={onClose}
        backLabel={compactReaderMode ? "Đóng nguồn" : "Quay lại"}
        backAriaLabel={compactReaderMode ? "Đóng trình xem nguồn" : "Quay lại danh sách tài liệu"}
        badgeLabel="IMG"
        badgeClassName="border-emerald-500/20 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
        fileName={currentDoc?.file_name ?? "Hình ảnh"}
        statusSlot={
          imageDocs.length > 1 ? (
            <span className="hidden sm:inline-flex items-center rounded-full border border-border-default bg-bg-subtle/75 px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-text-secondary">
              {currentIndex + 1} / {imageDocs.length}
            </span>
          ) : null
        }
        overflowItems={overflowItems}
      />

      {/* 2. Vùng xem ảnh trung tâm (Apple Image Canvas) */}
      <div className="relative flex min-h-[280px] flex-1 w-full flex-col items-center justify-center overflow-hidden bg-neutral-950">
        {/* Loading overlay khi đang nạp URL */}
        {isLoadingCurrent && !hasCurrentUrl && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-neutral-950 text-neutral-300">
            <Loader2 aria-hidden="true" className="h-8 w-8 animate-spin motion-reduce:animate-none text-[#818CF8]" />
            <p className="text-xs sm:text-sm font-medium text-neutral-400">Đang tải ảnh từ bộ nhớ đám mây…</p>
          </div>
        )}

        {/* Thông báo lỗi nếu không tải được URL */}
        {currentError && !hasCurrentUrl && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-neutral-950 p-6 text-center text-neutral-300">
            <div className="flex h-12 w-12 items-center justify-center rounded-[16px] bg-rose-950/60 text-rose-400 border border-rose-800/40">
              <AlertCircle className="h-6 w-6" />
            </div>
            <p className="text-xs sm:text-sm font-medium text-rose-300">{currentError}</p>
            <button
              type="button"
              onClick={() => fetchImageUrl(currentDoc.id, true)}
              className="rounded-xl bg-neutral-800 px-4 py-2 text-xs font-semibold text-white hover:bg-neutral-700 transition-colors cursor-pointer"
            >
              Thử lại
            </button>
          </div>
        )}

        {/* Trình xem yet-another-react-lightbox hiển thị trực tiếp nội tuyến (Inline) */}
        {hasCurrentUrl && (
          <div className="relative h-full w-full">
            <Lightbox
              plugins={[Inline, Zoom, Captions]}
              inline={{
                style: {
                  width: "100%",
                  height: "100%",
                  backgroundColor: "transparent",
                },
              }}
              slides={slides}
              index={currentIndex}
              on={{
                view: ({ index }) => {
                  setCurrentIndex(index);
                },
                zoom: ({ zoom }) => {
                  setZoomLevel(zoom);
                },
              }}
              zoom={{
                ref: zoomRef,
                scrollToZoom: true,
                maxZoomPixelRatio: 6,
                zoomInMultiplier: 1.5,
              }}
              captions={{
                showToggle: true,
              }}
              styles={{
                captionsTitle: {
                  fontSize: "12px",
                  fontWeight: 500,
                  lineHeight: "1.35",
                  maxWidth: "75%",
                },
                captionsTitleContainer: {
                  padding: "6px 14px",
                  backgroundColor: "rgba(0, 0, 0, 0.6)",
                  backdropFilter: "blur(8px)",
                },
              }}
              carousel={{
                finite: imageDocs.length <= 1,
                padding: 0,
                preload: 1,
              }}
              render={{
                iconLoading: () => (
                  <div className="flex flex-col items-center justify-center gap-2 text-neutral-400">
                    <Loader2 aria-hidden="true" className="h-8 w-8 animate-spin motion-reduce:animate-none text-[#818CF8]" />
                    <span className="text-xs font-medium">Đang nạp ảnh…</span>
                  </div>
                ),
                iconError: () => (
                  <div className="flex flex-col items-center justify-center gap-3 p-6 text-center text-neutral-300">
                    <div className="flex h-12 w-12 items-center justify-center rounded-[16px] bg-rose-950/60 text-rose-400 border border-rose-800/40">
                      <AlertCircle className="h-6 w-6" />
                    </div>
                    <p className="text-xs sm:text-sm font-medium text-rose-300">
                      Không thể hiển thị hình ảnh từ máy chủ lưu trữ
                    </p>
                    <button
                      type="button"
                      onClick={() => fetchImageUrl(currentDoc.id, true)}
                      className="rounded-xl bg-neutral-800 px-4 py-2 text-xs font-semibold text-white hover:bg-neutral-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 transition-colors motion-reduce:transition-none cursor-pointer"
                    >
                      Thử lại
                    </button>
                  </div>
                ),
                slide: ({ slide }) => {
                  if (!("src" in slide) || !slide.src || slide.src === PLACEHOLDER_IMAGE) {
                    return (
                      <div className="flex h-full w-full items-center justify-center text-neutral-400">
                        <Loader2 aria-hidden="true" className="h-8 w-8 animate-spin motion-reduce:animate-none text-[#818CF8]" />
                      </div>
                    );
                  }
                  return undefined;
                },
              }}
              toolbar={{
                buttons: [PLUGIN_CAPTIONS],
              }}
            />
          </div>
        )}

        {/* 3. Thanh công cụ nổi Floating Pill Toolbar phong cách Apple Dynamic Island */}
        <div
          className={`absolute left-1/2 z-30 flex max-w-[calc(100%-1.5rem)] -translate-x-1/2 items-center gap-1 sm:gap-1.5 overflow-x-auto no-scrollbar rounded-full border border-white/15 bg-neutral-900/90 px-3 py-1.5 text-white shadow-2xl backdrop-blur-xl transition-colors duration-150 motion-reduce:transition-none hover:bg-neutral-900/98 ${
            compactReaderMode
              ? "bottom-5"
              : "bottom-[max(4.5rem,calc(env(safe-area-inset-bottom)+3.75rem))] sm:bottom-5"
          }`}
        >
          {/* Nút lùi ảnh nếu có nhiều ảnh */}
          {imageDocs.length > 1 && (
            <>
              <button
                type="button"
                onClick={handlePrev}
                aria-label="Ảnh trước"
                title="Ảnh trước (Phím mũi tên trái)"
                className="flex h-9 w-9 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-full text-neutral-300 transition-[background-color,color,transform] duration-150 motion-reduce:transition-none hover:bg-white/10 hover:text-white active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 cursor-pointer"
              >
                <ChevronLeft aria-hidden="true" className="h-4 w-4" />
              </button>
              <div className="h-4 w-px bg-white/20 mx-0.5 shrink-0" aria-hidden="true" />
            </>
          )}

          {/* Nút Thu nhỏ [-] */}
          <button
            type="button"
            onClick={handleZoomOut}
            aria-label="Thu nhỏ ảnh"
            title="Thu nhỏ (-)"
            className="flex h-9 w-9 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-full text-neutral-300 transition-[background-color,color,transform] duration-150 motion-reduce:transition-none hover:bg-white/10 hover:text-white active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 cursor-pointer"
          >
            <ZoomOut aria-hidden="true" className="h-4 w-4" />
          </button>

          {/* Nút Reset / Hiển thị Zoom % [100%] */}
          <button
            type="button"
            onClick={handleResetZoom}
            aria-label={`Đặt lại kích thước gốc, hiện tại ${Math.round(zoomLevel * 100)}%`}
            title="Nhấp để đặt lại kích thước gốc 100%"
            className="flex h-9 sm:h-8 min-w-[54px] shrink-0 items-center justify-center rounded-full px-2 text-xs font-semibold text-neutral-200 tabular-nums transition-colors duration-150 motion-reduce:transition-none hover:bg-white/10 hover:text-indigo-400 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 cursor-pointer"
          >
            {Math.round(zoomLevel * 100)}%
          </button>

          {/* Nút Phóng to [+] */}
          <button
            type="button"
            onClick={handleZoomIn}
            aria-label="Phóng to ảnh"
            title="Phóng to (+)"
            className="flex h-9 w-9 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-full text-neutral-300 transition-[background-color,color,transform] duration-150 motion-reduce:transition-none hover:bg-white/10 hover:text-white active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 cursor-pointer"
          >
            <ZoomIn aria-hidden="true" className="h-4 w-4" />
          </button>

          {/* Nút Vừa khung hình */}
          <button
            type="button"
            onClick={handleFit}
            aria-label="Vừa khung hình"
            title="Vừa khung hình"
            className="flex h-9 w-9 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-full text-neutral-300 transition-[background-color,color,transform] duration-150 motion-reduce:transition-none hover:bg-white/10 hover:text-white active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 cursor-pointer"
          >
            <Maximize2 aria-hidden="true" className="h-3.5 w-3.5" />
          </button>

          {/* Nút Tải về (nếu có onDownload) */}
          {onDownload && currentDoc && (
            <>
              <div className="h-4 w-px bg-white/20 mx-0.5 shrink-0" aria-hidden="true" />
              <button
                type="button"
                onClick={() => onDownload(currentDoc.id, currentDoc.file_name)}
                aria-label="Tải tệp ảnh về thiết bị"
                title="Tải tệp về thiết bị"
                className="flex h-9 w-9 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-full text-neutral-300 transition-[background-color,color,transform] duration-150 motion-reduce:transition-none hover:bg-white/10 hover:text-white active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 cursor-pointer"
              >
                <Download aria-hidden="true" className="h-4 w-4" />
              </button>
            </>
          )}

          {/* Nút tiến ảnh nếu có nhiều ảnh */}
          {imageDocs.length > 1 && (
            <>
              <div className="h-4 w-px bg-white/20 mx-0.5 shrink-0" aria-hidden="true" />
              <button
                type="button"
                onClick={handleNext}
                aria-label="Ảnh tiếp theo"
                title="Ảnh tiếp theo (Phím mũi tên phải)"
                className="flex h-9 w-9 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-full text-neutral-300 transition-[background-color,color,transform] duration-150 motion-reduce:transition-none hover:bg-white/10 hover:text-white active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 cursor-pointer"
              >
                <ChevronRight aria-hidden="true" className="h-4 w-4" />
              </button>
            </>
          )}
        </div>
      </div>

      {onRename && currentDoc && (
        <RenameDocumentModal
          isOpen={isRenameModalOpen}
          currentFileName={currentDoc.file_name}
          onClose={() => setIsRenameModalOpen(false)}
          onSubmit={async (nextFileName) => {
            await onRename(currentDoc.id, nextFileName);
            onNotify?.("success", `Đã đổi tên thành "${nextFileName}".`);
          }}
        />
      )}
    </div>
  );
}
