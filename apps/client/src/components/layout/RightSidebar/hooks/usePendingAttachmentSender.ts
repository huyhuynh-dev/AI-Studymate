"use client";

import { useCallback, useEffect, useState } from "react";
import type { DocumentItem } from "@/types";
import { ATTACHMENT_PROCESSING_TIMEOUT_MS } from "../constants";
import type { AttachedFile } from "../types";

export interface PendingSubmissionState {
  text: string;
  attachedFiles: AttachedFile[];
  sessionId: string;
  isNewChat: boolean;
  timestamp: number;
}

export interface UsePendingAttachmentSenderOptions {
  documents?: DocumentItem[];
  onRestoreDraft: (text: string, files: AttachedFile[]) => void;
  onExecuteDirectSend: (
    text: string,
    sessionId: string,
    files: AttachedFile[],
    isNewChat: boolean,
  ) => Promise<void>;
}

/**
 * Theo dõi trạng thái OCR/Embedding của tài liệu đính kèm đang xử lý;
 * tự động kích hoạt gửi khi toàn bộ tài liệu ready, hoặc hoàn trả bản nháp nếu lỗi/timeout.
 */
export function usePendingAttachmentSender({
  documents,
  onRestoreDraft,
  onExecuteDirectSend,
}: UsePendingAttachmentSenderOptions) {
  const [pendingSubmission, setPendingSubmission] =
    useState<PendingSubmissionState | null>(null);

  const handleCancelPendingSubmission = useCallback(() => {
    if (!pendingSubmission) return;
    onRestoreDraft(pendingSubmission.text, pendingSubmission.attachedFiles);
    setPendingSubmission(null);
  }, [pendingSubmission, onRestoreDraft]);

  useEffect(() => {
    if (!pendingSubmission) return;

    const timer = setTimeout(() => {
      console.warn(
        `[RightSidebar] Quá thời gian chờ (${ATTACHMENT_PROCESSING_TIMEOUT_MS / 1000}s) xử lý tài liệu. Tự động hủy gửi hoãn và hoàn trả nội dung.`,
      );
      onRestoreDraft(pendingSubmission.text, pendingSubmission.attachedFiles);
      setPendingSubmission(null);
    }, ATTACHMENT_PROCESSING_TIMEOUT_MS);

    return () => clearTimeout(timer);
  }, [pendingSubmission, onRestoreDraft]);

  useEffect(() => {
    if (!pendingSubmission) return;

    const targetFiles = pendingSubmission.attachedFiles;
    const docMap = new Map((documents || []).map((d) => [d.id, d]));

    let anyFailed = false;
    let failedDocName = "";
    let failErrorMsg = "";
    let allReady = true;

    const updatedFiles: AttachedFile[] = targetFiles.map((file) => {
      if (file.documentId) {
        const doc = docMap.get(file.documentId);
        if (doc) {
          if (doc.ocr_status === "failed" || doc.embed_status === "failed") {
            anyFailed = true;
            failedDocName = file.name;
            failErrorMsg =
              doc.processing_error ||
              "Xử lý trích xuất văn bản hoặc chỉ mục thất bại";
            return { ...file, status: "error", errorMessage: failErrorMsg };
          }
          if (doc.ocr_status === "done" && doc.embed_status === "done") {
            return { ...file, status: "ready" };
          }
          allReady = false;
          return { ...file, status: "processing" };
        }
        allReady = false;
        return file;
      }

      const matchedByName = documents?.find(
        (d) =>
          d.file_name === file.name &&
          Math.abs(
            new Date(d.created_at).getTime() - pendingSubmission.timestamp,
          ) < ATTACHMENT_PROCESSING_TIMEOUT_MS,
      );

      if (matchedByName) {
        if (
          matchedByName.ocr_status === "failed" ||
          matchedByName.embed_status === "failed"
        ) {
          anyFailed = true;
          failedDocName = file.name;
          failErrorMsg =
            matchedByName.processing_error ||
            "Xử lý trích xuất văn bản hoặc chỉ mục thất bại";
          return {
            ...file,
            documentId: matchedByName.id,
            status: "error",
            errorMessage: failErrorMsg,
          };
        }
        if (
          matchedByName.ocr_status === "done" &&
          matchedByName.embed_status === "done"
        ) {
          return { ...file, documentId: matchedByName.id, status: "ready" };
        }
        allReady = false;
        return {
          ...file,
          documentId: matchedByName.id,
          status: "processing",
        };
      }

      allReady = false;
      return file;
    });

    if (anyFailed) {
      console.warn(
        `[RightSidebar] Tệp "${failedDocName}" bị lỗi khi xử lý: ${failErrorMsg}. Hủy lượt gửi tự động.`,
      );
      onRestoreDraft(pendingSubmission.text, updatedFiles);
      setPendingSubmission(null);
      return;
    }

    if (allReady) {
      const currentSubmission = pendingSubmission;
      setPendingSubmission(null);
      void onExecuteDirectSend(
        currentSubmission.text,
        currentSubmission.sessionId,
        updatedFiles,
        currentSubmission.isNewChat,
      );
    }
  }, [pendingSubmission, documents, onRestoreDraft, onExecuteDirectSend]);

  return {
    pendingSubmission,
    setPendingSubmission,
    handleCancelPendingSubmission,
  };
}
