"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { filterSuggestionItems } from "@blocknote/core/extensions";
import type { PartialBlock } from "@blocknote/core";
import {
  FilePanelController,
  FormattingToolbar,
  FormattingToolbarController,
  SuggestionMenuController,
  getDefaultReactSlashMenuItems,
  getFormattingToolbarItems,
  useCreateBlockNote,
} from "@blocknote/react";
import { BlockNoteView } from "@blocknote/mantine";
import { MantineProvider } from "@mantine/core";

import "@mantine/core/styles.css";
// Inter font is managed centrally via next/font in @/app/font.ts
import "@blocknote/mantine/style.css";
import "@blocknote/xl-ai/style.css";
import {
  BlockNoteSchema,
  combineByGroup,
  createCodeBlockSpec,
} from "@blocknote/core";
import { codeBlockOptions, syntaxHighlighter } from "@blocknote/code-block";
import {
  createReactInlineMathSpec,
  createReactMathBlockSpec,
  getMathSlashMenuItems,
  locales as mathLocales,
} from "@blocknote/math-block";
import {
  createReactDiagramBlockSpec,
  getDiagramSlashMenuItems,
  locales as diagramLocales,
} from "@blocknote/diagram-block";

import { DefaultChatTransport } from "ai";
import {
  AIExtension,
  AIMenuController,
  AIToolbarButton,
  aiDocumentFormats,
  getAISlashMenuItems,
} from "@blocknote/xl-ai";
import { en } from "@blocknote/core/locales";
import { en as aiEn } from "@blocknote/xl-ai/locales";
import { Clock, ExternalLink, FileText, NotebookPen } from "lucide-react";
import {
  FloatingActionMenu,
  FloatingActionMenuItem,
  computeFloatingMenuPosition,
  type FloatingMenuPosition,
} from "@/components/ui";
import { StudyMateAiIcon } from "@/components/ui/StudyMateAiIcon";
import { useThemePreference } from "@/contexts/ThemePreferenceProvider";
import { isWebHtmlPageDocument } from "@/lib/web-source-url.helper";
import type { SummaryMode } from "@/types/summary";
import { getDisplayDocumentTitle } from "../DocumentsTab/shared/document-filename.helper";
import { getFileIconByFileName } from "../DocumentsTab/shared/DocumentFileIcon";
import { WebSourceFavicon } from "../DocumentsTab/shared/WebSourceFavicon";
import { UNTITLED_NOTE_LABEL, type SummaryResolvedSource } from "./noteHelpers";
import {
  NoteMediaCallbackContext,
  NoteMediaFilePanel,
} from "./NoteMediaFilePanel";
import {
  createBatchedMediaUrlResolver,
  isSafeStoredMediaUrl,
  uploadNoteMediaFile,
} from "./noteMediaUtils";

export interface SummaryNoteMeta {
  isAi: boolean;
  mode?: SummaryMode;
  createdAt?: string;
  updatedAt?: string;
  isDraft?: boolean;
}

interface SummaryEditorProps {
  summaryId: string;
  editorInstanceKey?: string;
  contentRevision?: number;
  title: string;
  titleSyncKey?: number;
  autoFocusTitle?: boolean;
  initialContent: unknown[];
  noteMeta?: SummaryNoteMeta;
  sourceDocuments?: SummaryResolvedSource[];
  onOpenSourceDocument?: (source: SummaryResolvedSource) => void;
  ensureSummaryId?: () => Promise<string | undefined>;
  onChange: (blocks: unknown[]) => void;
  onTitleChange: (title: string) => void;
  onTitleBlur?: () => void;
  onMediaCommitted?: () => void;
  editable?: boolean;
  zoomPercent?: number;
}

type JsonRecord = Record<string, unknown>;
type BlockNoteExtensionFactory = typeof syntaxHighlighter;
type StreamToolsProviderParam = NonNullable<
  Parameters<typeof AIExtension>[0]
>["streamToolsProvider"];

interface StreamToolChunk {
  operation?: { type?: string };
  isPossiblyPartial?: boolean;
  [key: string]: unknown;
}

interface StreamToolExecutor {
  execute: (chunk: StreamToolChunk, abortSignal?: AbortSignal) => Promise<boolean>;
}

interface StreamToolDescriptor {
  name: string;
  executor: () => StreamToolExecutor;
  [key: string]: unknown;
}

interface AiExtensionHandle {
  store?: {
    subscribe?: (
      listener: (snapshot: {
        currentVal?: { aiMenuState?: string };
      }) => void,
    ) => (() => void) | undefined;
    state?: { aiMenuState?: string };
  };
}

function createAiActivityTracker() {
  let active = false;
  return {
    isActive: (): boolean => active,
    setActive: (next: boolean): void => {
      active = next;
    },
  };
}

function isJsonRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null;
}

/**
 * Bọc streamToolsProvider chuẩn của BlockNote HTML format:
 * Khi thao tác "add" đang được stream dở dang (isPossiblyPartial = true), nếu chèn sớm bảng <table>
 * chưa đóng hết hàng/cột rồi ở chunk kế tiếp gọi updateToReplaceSteps (changeset diff) để thêm cột/hàng,
 * ProseMirror changeset của @blocknote/xl-ai 0.56.0 sẽ quăng lỗi:
 * "unexpected, openEnd > 0 and size > 1, this should have been split into two steps".
 * Giải pháp: đợi từng operation "add" nhận đủ nội dung (!chunk.isPossiblyPartial) rồi chèn 1 lần qua insertBlocks.
 */
const createSafeHtmlStreamToolsProvider = (): StreamToolsProviderParam => {
  const baseProvider = aiDocumentFormats.html.getStreamToolsProvider() as unknown as {
    getStreamTools: (
      editor: unknown,
      selectionInfo?: unknown,
      onBlockUpdate?: (blockId: string) => void,
    ) => StreamToolDescriptor[];
  };

  return {
    getStreamTools: (
      editor: unknown,
      selectionInfo?: unknown,
      onBlockUpdate?: (blockId: string) => void,
    ) => {
      const tools = baseProvider.getStreamTools(
        editor,
        selectionInfo,
        onBlockUpdate,
      );
      return tools.map((tool) => {
        if (tool.name === "add") {
          return {
            ...tool,
            executor: () => {
              const baseExecutor = tool.executor();
              return {
                execute: async (
                  chunk: StreamToolChunk,
                  abortSignal?: AbortSignal,
                ) => {
                  if (chunk.operation?.type !== "add") {
                    return false;
                  }
                  if (chunk.isPossiblyPartial) {
                    return true;
                  }
                  return baseExecutor.execute(
                    {
                      ...chunk,
                      isUpdateToPreviousOperation: false,
                    },
                    abortSignal,
                  );
                },
              };
            },
          };
        }
        return tool;
      });
    },
  } as unknown as StreamToolsProviderParam;
};

// Formatting toolbar with the `AIToolbarButton` added
const FormattingToolbarWithAI = () => (
  <FormattingToolbar>
    {...getFormattingToolbarItems()}
    {/* Add the AI button */}
    <AIToolbarButton />
  </FormattingToolbar>
);

// Slash menu items with AI, Math, and Diagram options combined by group to prevent duplicate category keys
const getSlashMenuItemsWithAI = (
  editor: Parameters<typeof getDefaultReactSlashMenuItems>[0],
) =>
  combineByGroup(
    getDefaultReactSlashMenuItems(editor),
    getMathSlashMenuItems(
      editor as unknown as Parameters<typeof getMathSlashMenuItems>[0],
    ),
    getDiagramSlashMenuItems(
      editor as unknown as Parameters<typeof getDiagramSlashMenuItems>[0],
    ),
    getAISlashMenuItems(
      editor as unknown as Parameters<typeof getAISlashMenuItems>[0],
    ),
  );

/**
 * Chuẩn hóa phần tử inline content (text hoặc link) để bảo đảm tuân thủ nghiêm ngặt ProseMirror Schema
 */
function sanitizeInline(item: unknown): JsonRecord {
  if (typeof item === "string") {
    return { type: "text", text: item, styles: {} };
  }
  if (!isJsonRecord(item)) {
    return { type: "text", text: "", styles: {} };
  }

  // Chuyen doi inline math sang text thong thuong (do editor dung default schema khong co math spec)
  if (item.type === "math") {
    return {
      type: "math",
      content:
        typeof item.content === "string"
          ? item.content
          : String(item.text || ""),
    };
  }

  if (item.type === "link") {
    let content: JsonRecord[] = [];
    if (Array.isArray(item.content)) {
      content = item.content.map(sanitizeInline);
    } else if (typeof item.content === "string") {
      content = [{ type: "text", text: item.content, styles: {} }];
    } else {
      content = [{ type: "text", text: String(item.content || ""), styles: {} }];
    }
    return {
      type: "link",
      content,
      href: typeof item.href === "string" ? item.href : "#",
    };
  }

  let styles: JsonRecord = isJsonRecord(item.styles) ? { ...item.styles } : {};
  // QUY TAC BAT BUOC CUA PROSEMIRROR / BLOCKNOTE:
  // Mark 'code' co cau hinh excludes: "_" (loai tru moi dinh dang khac).
  // Neu co ca 'code' lan 'bold'/'italic'/'strike'..., ProseMirror se qu?ng RangeError lam sap trang.
  if (styles.code) {
    styles = { code: true };
  }

  return {
    type: "text",
    text: typeof item.text === "string" ? item.text : "",
    styles,
  };
}

/**
 * Chuẩn hóa một ô bảng. Hỗ trợ cả 2 dạng:
 * - Mảng inline content (dữ liệu do AI backend sinh ra)
 * - Object { type: "tableCell", props, content } (dạng editor.document của BlockNote khi autosave)
 * Tránh làm mất nội dung ô khi nạp lại tài liệu.
 */
function sanitizeTableCell(cell: unknown): JsonRecord | JsonRecord[] {
  if (Array.isArray(cell)) {
    return cell.map(sanitizeInline);
  }
  if (isJsonRecord(cell) && cell.type === "tableCell") {
    const inner = Array.isArray(cell.content)
      ? cell.content.map(sanitizeInline)
      : typeof cell.content === "string"
        ? [sanitizeInline(cell.content)]
        : [];
    return {
      type: "tableCell",
      props: isJsonRecord(cell.props) ? { ...cell.props } : {},
      content: inner,
    };
  }
  return [sanitizeInline(cell)];
}

/**
 * Danh sach cac khoi Block chuan duoc ho tro boi BlockNote Default Schema
 */
const VALID_DEFAULT_BLOCKS = [
  "paragraph",
  "heading",
  "quote",
  "bulletListItem",
  "numberedListItem",
  "checkListItem",
  "toggleListItem",
  "codeBlock",
  "table",
  "file",
  "image",
  "video",
  "audio",
  "divider",
  "mathBlock",
  "diagram",
];

/**
 * De quy chuan hoa tung block va con chau cua no de ngan chan moi loi initialContent
 */
function sanitizeBlock(block: unknown): PartialBlock | null {
  if (!isJsonRecord(block)) {
    return null;
  }

  let type = typeof block.type === "string" ? block.type : "paragraph";
  const id =
    typeof block.id === "string" && block.id.trim() ? block.id : undefined;
  const props = isJsonRecord(block.props) ? { ...block.props } : {};

  if (!VALID_DEFAULT_BLOCKS.includes(type)) {
    type = "paragraph";
  }

  let content: unknown = undefined;
  if (type === "table") {
    if (
      isJsonRecord(block.content) &&
      Array.isArray(block.content.rows) &&
      block.content.rows.length > 0
    ) {
      content = {
        type: "tableContent",
        ...(Array.isArray(block.content.columnWidths)
          ? { columnWidths: block.content.columnWidths }
          : {}),
        ...(typeof block.content.headerRows === "number"
          ? { headerRows: block.content.headerRows }
          : {}),
        ...(typeof block.content.headerCols === "number"
          ? { headerCols: block.content.headerCols }
          : {}),
        rows: block.content.rows.map((row: unknown) => ({
          cells:
            isJsonRecord(row) && Array.isArray(row.cells)
              ? row.cells.map(sanitizeTableCell)
              : [],
        })),
      };
    } else {
      // Bang rong khong the nap vao ProseMirror table plugin -> chuyen sang paragraph
      type = "paragraph";
      content = [sanitizeInline("")];
    }
  } else if (["image", "video", "audio", "file"].includes(type)) {
    content = undefined;
    if (typeof props.url === "string" && props.url.trim() !== "") {
      if (!isSafeStoredMediaUrl(props.url)) {
        props.url = "";
      }
    }
    if (
      "previewWidth" in props &&
      (typeof props.previewWidth !== "number" ||
        !Number.isFinite(props.previewWidth))
    ) {
      delete props.previewWidth;
    }
  } else if (type === "divider") {
    content = undefined;
  } else if (["codeBlock", "mathBlock", "diagram"].includes(type)) {
    if (typeof block.content === "string") {
      content = [{ type: "text", text: block.content, styles: {} }];
    } else if (Array.isArray(block.content)) {
      content = block.content.map(sanitizeInline);
    } else {
      content = [{ type: "text", text: "", styles: {} }];
    }
  } else {
    if (Array.isArray(block.content)) {
      content = block.content.map(sanitizeInline);
    } else if (typeof block.content === "string") {
      content = [sanitizeInline(block.content)];
    } else {
      content = [sanitizeInline("")];
    }
  }

  const children = Array.isArray(block.children)
    ? (block.children.map(sanitizeBlock).filter(Boolean) as PartialBlock[])
    : [];

  return {
    ...(id ? { id } : {}),
    type,
    props,
    content,
    children,
  } as PartialBlock;
}

export function sanitizeBlockNoteBlocks(blocks: unknown[]): PartialBlock[] {
  if (!Array.isArray(blocks)) return [];
  return blocks.map(sanitizeBlock).filter(Boolean) as PartialBlock[];
}

// Schema mở rộng hỗ trợ đầy đủ Math, Diagram, CodeBlock Syntax Highlighting
const summaryEditorSchema = BlockNoteSchema.create().extend({
  blockSpecs: {
    codeBlock: createCodeBlockSpec(codeBlockOptions),
    mathBlock: createReactMathBlockSpec(),
    diagram: createReactDiagramBlockSpec(),
  },
  inlineContentSpecs: {
    math: createReactInlineMathSpec(),
  },
});

type SummaryPartialBlock = typeof summaryEditorSchema.PartialBlock;

interface NoteTitleInputProps {
  initialTitle: string;
  autoFocus?: boolean;
  editable: boolean;
  onChange: (nextTitle: string) => void;
  onBlur?: () => void;
  onEnterPress?: () => void;
}

function NoteTitleInput({
  initialTitle,
  autoFocus = false,
  editable,
  onChange,
  onBlur,
  onEnterPress,
}: NoteTitleInputProps) {
  const [value, setValue] = useState(initialTitle);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const syncTextareaHeight = useCallback(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, []);

  useEffect(() => {
    syncTextareaHeight();
  }, [value, syncTextareaHeight]);

  useEffect(() => {
    if (autoFocus && editable) {
      textareaRef.current?.focus();
    }
  }, [autoFocus, editable]);

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const next = e.target.value.replace(/[\r\n]+/g, " ");
    setValue(next);
    onChange(next);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" || e.key === "ArrowDown") {
      e.preventDefault();
      onEnterPress?.();
    }
  };

  return (
    <textarea
      ref={textareaRef}
      rows={1}
      value={value}
      readOnly={!editable}
      maxLength={255}
      placeholder={UNTITLED_NOTE_LABEL}
      aria-label="Tiêu đề ghi chú"
      onChange={handleChange}
      onBlur={onBlur}
      onKeyDown={handleKeyDown}
      style={{
        fontSize: "clamp(1.625rem, 2.5vw, 2.125rem)",
        lineHeight: 1.22,
        fontWeight: 700,
      }}
      className="w-full resize-none overflow-hidden bg-transparent border-0 outline-hidden font-heading tracking-[-0.025em] text-neutral-900 dark:text-neutral-50 placeholder:text-neutral-300 dark:placeholder:text-neutral-600"
    />
  );
}

const SUMMARY_MODE_LABELS: Record<SummaryMode, string> = {
  key_takeaways: "Dàn ý cốt lõi",
  study_guide: "Hồ sơ ôn thi",
  qa_style: "Hỏi & Đáp",
};

function formatNoteDateTime(iso?: string): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const timePart = new Intl.DateTimeFormat("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
  const datePart = new Intl.DateTimeFormat("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(date);
  return `${timePart} · ${datePart}`;
}

function SourceBacklinkChip({
  source,
  onOpen,
}: {
  source: SummaryResolvedSource;
  onOpen?: (source: SummaryResolvedSource) => void;
}) {
  const displayName = getDisplayDocumentTitle(source.fileName);
  const doc = source.document;
  const isWebHtml = Boolean(doc && isWebHtmlPageDocument(doc));
  const isInteractive = Boolean(doc);

  return (
    <button
      type="button"
      disabled={!isInteractive}
      onClick={() => {
        if (doc) onOpen?.(source);
      }}
      title={
        !isInteractive
          ? `Tài liệu nguồn: ${displayName} (không còn trong không gian hiện tại)`
          : isWebHtml
            ? `Mở liên kết nguồn: ${displayName}`
            : `Mở tài liệu nguồn bên cạnh: ${displayName}`
      }
      className={`group inline-flex max-w-[240px] items-center gap-1.5 rounded-lg border px-2 py-1 text-[11.5px] font-medium transition-colors ${
        isInteractive
          ? "border-black/[0.06] bg-slate-50/80 text-slate-600 hover:border-indigo-200 hover:bg-indigo-50/70 hover:text-indigo-700 active:scale-[0.98] dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-slate-300 dark:hover:border-indigo-400/30 dark:hover:bg-indigo-500/10 dark:hover:text-indigo-200 cursor-pointer"
          : "border-black/[0.04] bg-slate-50/40 text-slate-400 dark:border-white/[0.05] dark:bg-white/[0.02] dark:text-slate-500 cursor-default"
      }`}
    >
      {isWebHtml && doc ? (
        <WebSourceFavicon
          doc={doc}
          className="!h-4 !w-4 !rounded-md !border-0 !bg-transparent !shadow-none [&_img]:!h-3.5 [&_img]:!w-3.5 [&_svg]:!h-3.5 [&_svg]:!w-3.5"
        />
      ) : (
        getFileIconByFileName(source.fileName, "h-3.5 w-3.5 shrink-0")
      )}
      <span className="truncate">{displayName}</span>
      {isInteractive && (
        <ExternalLink className="h-3 w-3 shrink-0 opacity-45 transition-opacity group-hover:opacity-100" />
      )}
    </button>
  );
}

function NoteDocumentProperties({
  noteMeta,
  sources,
  onOpenSource,
}: {
  noteMeta?: SummaryNoteMeta;
  sources?: SummaryResolvedSource[];
  onOpenSource?: (source: SummaryResolvedSource) => void;
}) {
  const [overflowMenuPos, setOverflowMenuPos] =
    useState<FloatingMenuPosition | null>(null);
  const overflowBtnRef = useRef<HTMLButtonElement>(null);

  const hasSources = Boolean(sources && sources.length > 0);
  const formattedUpdated = noteMeta?.isDraft
    ? "Bản nháp — tự động lưu khi nhập"
    : formatNoteDateTime(noteMeta?.updatedAt || noteMeta?.createdAt);

  if (!formattedUpdated && !hasSources) return null;

  const visibleSources = sources?.slice(0, 2) ?? [];
  const overflowCount = (sources?.length ?? 0) - visibleSources.length;

  const toggleOverflowMenu = () => {
    if (overflowMenuPos) {
      setOverflowMenuPos(null);
      return;
    }
    const rect = overflowBtnRef.current?.getBoundingClientRect();
    if (!rect || !sources) return;
    setOverflowMenuPos(
      computeFloatingMenuPosition(rect, {
        menuWidth: 260,
        menuHeight: Math.min(260, sources.length * 38 + 16),
        gap: 6,
      }),
    );
  };

  return (
    <div className="mt-4 space-y-2 text-[12.5px]">
      {formattedUpdated && (
        <div className="flex items-center gap-3">
          <div className="flex w-24 shrink-0 items-center gap-1.5 text-slate-400 dark:text-slate-500 select-none">
            <Clock aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
            <span>{noteMeta?.isDraft ? "Trạng thái" : "Cập nhật"}</span>
          </div>
          <div className="min-w-0 flex-1 text-slate-600 dark:text-slate-300 font-medium">
            {formattedUpdated}
          </div>
        </div>
      )}

      {hasSources && sources && (
        <div className="flex items-start gap-3">
          <div className="flex w-24 shrink-0 items-center gap-1.5 pt-1 text-slate-400 dark:text-slate-500 select-none">
            <FileText aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
            <span>Nguồn</span>
          </div>
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
            {visibleSources.map((source) => (
              <SourceBacklinkChip
                key={source.key}
                source={source}
                onOpen={onOpenSource}
              />
            ))}
            {overflowCount > 0 && (
              <>
                <button
                  ref={overflowBtnRef}
                  type="button"
                  data-menu-trigger="true"
                  onClick={toggleOverflowMenu}
                  aria-expanded={Boolean(overflowMenuPos)}
                  aria-haspopup="menu"
                  className="inline-flex items-center rounded-lg border border-black/[0.06] bg-slate-50/80 px-2 py-1 text-[11.5px] font-medium text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-700 active:scale-[0.98] dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-slate-400 dark:hover:bg-white/[0.08] dark:hover:text-slate-200 cursor-pointer"
                >
                  +{overflowCount} nguồn
                </button>
                <FloatingActionMenu
                  isOpen={Boolean(overflowMenuPos)}
                  position={overflowMenuPos}
                  onClose={() => setOverflowMenuPos(null)}
                  ariaLabel="Danh sách tài liệu nguồn"
                  widthClass="w-64"
                  opaque
                >
                  {sources.slice(2).map((source) => {
                    const displayName = getDisplayDocumentTitle(source.fileName);
                    const doc = source.document;
                    const isWebHtml = Boolean(doc && isWebHtmlPageDocument(doc));
                    return (
                      <FloatingActionMenuItem
                        key={source.key}
                        disabled={!doc}
                        onClick={() => {
                          setOverflowMenuPos(null);
                          if (doc) onOpenSource?.(source);
                        }}
                      >
                        <span className="flex w-full items-center gap-2 min-w-0">
                          {isWebHtml && doc ? (
                            <WebSourceFavicon
                              doc={doc}
                              className="!h-4 !w-4 !rounded-md !border-0 !bg-transparent !shadow-none [&_img]:!h-3.5 [&_img]:!w-3.5 [&_svg]:!h-3.5 [&_svg]:!w-3.5"
                            />
                          ) : (
                            getFileIconByFileName(
                              source.fileName,
                              "h-3.5 w-3.5 shrink-0",
                            )
                          )}
                          <span className="truncate flex-1 text-left">
                            {displayName}
                          </span>
                          {doc && (
                            <ExternalLink className="h-3 w-3 shrink-0 opacity-50" />
                          )}
                        </span>
                      </FloatingActionMenuItem>
                    );
                  })}
                </FloatingActionMenu>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function InnerBlockNoteEditor({
  summaryId,
  editorInstanceKey,
  title,
  titleSyncKey = 0,
  autoFocusTitle = false,
  initialContent,
  noteMeta,
  sourceDocuments,
  onOpenSourceDocument,
  ensureSummaryId,
  onChange,
  onTitleChange,
  onTitleBlur,
  onMediaCommitted,
  editable = true,
  zoomPercent = 100,
}: SummaryEditorProps) {
  const { resolvedTheme } = useThemePreference();
  // Theo dõi AI đang hoạt động (gồm cả Stream và giai đoạn chờ Review Accept/Reject)
  const [aiActivity] = useState(createAiActivityTracker);

  // Giữ callback mới nhất trong ref để các handler/useEffect không bị hủy/đăng ký lại mỗi lần render
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  const onMediaCommittedRef = useRef(onMediaCommitted);
  useEffect(() => {
    onMediaCommittedRef.current = onMediaCommitted;
  }, [onMediaCommitted]);

  const handleMediaCommitted = useCallback(() => {
    onMediaCommittedRef.current?.();
  }, []);

  const editorBlockTypeLookupRef = useRef<
    ((blockId: string) => string | undefined) | null
  >(null);

  const activeSummaryIdRef = useRef(summaryId);
  activeSummaryIdRef.current = summaryId;
  const ensureSummaryIdRef = useRef(ensureSummaryId);
  ensureSummaryIdRef.current = ensureSummaryId;

  const resolveMediaUrl = useMemo(
    () => createBatchedMediaUrlResolver(summaryId),
    [summaryId],
  );
  const resolveMediaUrlRef = useRef(resolveMediaUrl);
  resolveMediaUrlRef.current = resolveMediaUrl;

  // Chuẩn bị initial content an toàn cho BlockNote (khởi tạo 1 lần duy nhất khi mount)
  const [validInitialBlocks] = useState<SummaryPartialBlock[] | undefined>(
    () => {
      if (Array.isArray(initialContent) && initialContent.length > 0) {
        try {
          const sanitized = sanitizeBlockNoteBlocks(initialContent);
          return sanitized.length > 0
            ? (sanitized as unknown as SummaryPartialBlock[])
            : undefined;
        } catch (err) {
          console.error(
            "[SummaryEditor] Lỗi khi làm sạch initialContent:",
            err,
          );
          return undefined;
        }
      }
      return undefined;
    },
  );

  // Create the BlockNote editor with the AI extension and R2 media upload/resolve handlers
  const editor = useCreateBlockNote({
    schema: summaryEditorSchema,
    dictionary: {
      ...en,
      placeholders: {
        ...en.placeholders,
        default: "Nhập nội dung hoặc gõ '/' để mở menu lệnh…",
        emptyDocument:
          "Bắt đầu viết ghi chú hoặc gõ '/' để chèn khối, công thức, sơ đồ, AI…",
      },
      file_panel: {
        upload: {
          title: "Tải lên",
          file_placeholder: {
            image: "Chọn ảnh (tối đa 10 MB)",
            video: "Chọn video (tối đa 50 MB)",
            audio: "Chọn âm thanh (tối đa 25 MB)",
            file: "Chọn tệp đính kèm (tối đa 25 MB)",
          } as Record<string, string>,
          upload_error: "Tải tệp lên thất bại. Vui lòng thử lại.",
        },
        embed: {
          title: "Nhúng URL",
          embed_button: {
            image: "Nhúng hình ảnh",
            video: "Nhúng video",
            audio: "Nhúng âm thanh",
            file: "Nhúng tệp",
          } as Record<string, string>,
          url_placeholder: "Nhập đường dẫn https://…",
        },
      },
      ai: aiEn,
      math: mathLocales.en,
      diagram: diagramLocales.en,
    },
    uploadFile: async (file: File, blockId?: string) => {
      const blockType = blockId
        ? editorBlockTypeLookupRef.current?.(blockId)
        : undefined;
      const expectedKind =
        blockType === "image" ||
        blockType === "video" ||
        blockType === "audio" ||
        blockType === "file"
          ? blockType
          : undefined;
      const targetSummaryId =
        activeSummaryIdRef.current === "__draft__"
          ? (await ensureSummaryIdRef.current?.()) ?? activeSummaryIdRef.current
          : activeSummaryIdRef.current;
      const mediaUri = await uploadNoteMediaFile(
        targetSummaryId,
        file,
        expectedKind,
      );
      setTimeout(() => onMediaCommittedRef.current?.(), 150);
      return mediaUri;
    },
    resolveFileUrl: (url: string) => resolveMediaUrlRef.current(url),
    extensions: [
      syntaxHighlighter,
      AIExtension({
        streamToolsProvider: createSafeHtmlStreamToolsProvider(),
        transport: new DefaultChatTransport({
          // URL to your backend API, see example source in `packages/xl-ai-server/src/routes/regular.ts`
          api: `/api/summaries/${summaryId}/ai-actions`,
          fetch: async (input, init) => {
            aiActivity.setActive(true);
            try {
              let resolvedInput = input;
              if (
                activeSummaryIdRef.current === "__draft__" &&
                typeof input === "string" &&
                input.includes("/__draft__/")
              ) {
                const persistedId = await ensureSummaryIdRef.current?.();
                if (persistedId) {
                  resolvedInput = input.replace("/__draft__/", `/${persistedId}/`);
                }
              }
              const response = await fetch(resolvedInput, init);

              if (!response.ok) {
                aiActivity.setActive(false);
                const errorBody = await response.clone().text();
                console.error("[BlockNote AI client] Request failed", {
                  status: response.status,
                  statusText: response.statusText,
                  body: errorBody,
                });
              }

              return response;
            } catch (err) {
              aiActivity.setActive(false);
              throw err;
            }
          },
        }),
      }) as unknown as BlockNoteExtensionFactory,
    ],
    // Nạp dữ liệu khởi tạo 1 lần duy nhất từ DB khi editor được mount
    initialContent: validInitialBlocks,
  });

  useEffect(() => {
    editorBlockTypeLookupRef.current = (blockId: string) =>
      editor.getBlock(blockId)?.type;
    return () => {
      editorBlockTypeLookupRef.current = null;
    };
  }, [editor]);

  // Theo dõi chính xác vòng đời của AI Menu / Suggestions từ BlockNote Extension Store
  useEffect(() => {
    if (!editor) return;
    const editorWithExt = editor as unknown as {
      getExtension?: (name: string) => AiExtensionHandle | undefined;
    };
    const aiExt = editorWithExt.getExtension?.("ai");
    if (!aiExt?.store?.subscribe) return;

    const unsubscribe = aiExt.store.subscribe((val) => {
      const currentState =
        val?.currentVal?.aiMenuState ?? aiExt.store?.state?.aiMenuState;
      const isClosed = currentState === "closed";
      aiActivity.setActive(!isClosed);

      // Khi người dùng bấm Accept hoặc Reject => Menu đóng => Auto-Save lưu nội dung chính thức
      if (isClosed && editor.document) {
        onChangeRef.current(editor.document);
      }
    });

    return () => {
      unsubscribe?.();
    };
  }, [aiActivity, editor]);

  // Lắng nghe thay đổi nội dung từ editor (Auto-Save 1 chiều từ Editor -> DB)
  useEffect(() => {
    if (!editor) return;

    const unsubscribe = editor.onChange(() => {
      // Khi AI đang hoạt động (Stream hoặc đang hiển thị Suggestions gạch ngang chờ duyệt):
      // Tuyệt đối không phát onChange để tránh Auto-Save lưu nháp dở dang và làm mất gạch ngang
      if (aiActivity.isActive()) {
        return;
      }

      if (editor.document) {
        onChangeRef.current(editor.document);
      }
    });

    return () => {
      if (typeof unsubscribe === "function") {
        unsubscribe();
      }
    };
  }, [aiActivity, editor]);

  return (
    <div className="w-full min-h-0 flex-1 bg-white dark:bg-[#12151C] px-4 pt-5 pb-36 scroll-pb-28 sm:px-6 sm:pt-8 sm:pb-44 overflow-y-auto overscroll-y-contain">
      <div
        className="mx-auto w-full max-w-3xl origin-top"
        style={{
          zoom: `${zoomPercent}%`,
          fontSize: `${(zoomPercent / 100) * 16}px`,
        }}
      >
        {/* Notion-style Document Header & Metadata Zone (tách biệt rõ với BlockNote blocks) */}
        <header className="mx-3 sm:mx-[54px] mb-6 pb-5 border-b border-slate-200/80 dark:border-white/[0.08]">
          {noteMeta && (
            <div className="mb-2.5 flex items-center gap-2">
              {noteMeta.isAi ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50/90 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700 ring-1 ring-inset ring-indigo-200/70 dark:bg-indigo-500/15 dark:text-indigo-300 dark:ring-indigo-400/25 select-none">
                  <StudyMateAiIcon variant="simple" className="h-3 w-3 shrink-0" />
                  <span>Tóm tắt AI</span>
                  {noteMeta.mode && SUMMARY_MODE_LABELS[noteMeta.mode] && (
                    <>
                      <span aria-hidden="true" className="opacity-45">
                        ·
                      </span>
                      <span className="font-medium opacity-90">
                        {SUMMARY_MODE_LABELS[noteMeta.mode]}
                      </span>
                    </>
                  )}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100/90 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600 ring-1 ring-inset ring-slate-200/80 dark:bg-white/[0.06] dark:text-slate-300 dark:ring-white/[0.1] select-none">
                  <NotebookPen aria-hidden="true" className="h-3 w-3 shrink-0" />
                  <span>{noteMeta.isDraft ? "Bản nháp mới" : "Ghi chú cá nhân"}</span>
                </span>
              )}
            </div>
          )}

          <NoteTitleInput
            key={`${editorInstanceKey ?? summaryId}-${titleSyncKey}`}
            initialTitle={title}
            autoFocus={autoFocusTitle}
            editable={editable}
            onChange={onTitleChange}
            onBlur={onTitleBlur}
            onEnterPress={() => editor.focus()}
          />

          <NoteDocumentProperties
            noteMeta={noteMeta}
            sources={sourceDocuments}
            onOpenSource={onOpenSourceDocument}
          />
        </header>

        <BlockNoteView
          editor={editor}
          editable={editable}
          formattingToolbar={false}
          slashMenu={false}
          filePanel={false}
          theme={resolvedTheme}
          className="prose prose-indigo dark:prose-invert max-w-none focus:outline-hidden"
        >
          {/* Add the AI Command menu to the editor */}
          <AIMenuController />

          {/* Custom FilePanel supporting R2 uploads and validated external embed URLs */}
          <NoteMediaCallbackContext.Provider value={handleMediaCommitted}>
            <FilePanelController filePanel={NoteMediaFilePanel} />
          </NoteMediaCallbackContext.Provider>

          {/* We disabled the default formatting toolbar with `formattingToolbar=false`
        and replace it for one with an "AI button" (defined below).
        (See "Formatting Toolbar" in docs)
        */}
          <FormattingToolbarController
            formattingToolbar={FormattingToolbarWithAI}
          />

          {/* We disabled the default SlashMenu with `slashMenu=false`
        and replace it for one with an AI option (defined below).
        (See "Suggestion Menus" in docs)
        */}
          <SuggestionMenuController
            triggerCharacter="/"
            getItems={async (query) =>
              filterSuggestionItems(
                getSlashMenuItemsWithAI(
                  editor as unknown as Parameters<
                    typeof getDefaultReactSlashMenuItems
                  >[0],
                ),
                query,
              )
            }
          />
        </BlockNoteView>
      </div>
    </div>
  );
}

export default function SummaryEditor(props: SummaryEditorProps) {
  const { resolvedTheme } = useThemePreference();

  // Sử dụng key kết hợp summaryId + contentRevision để đồng bộ nội dung mới sau khi AI tinh chỉnh
  return (
    <MantineProvider
      forceColorScheme={resolvedTheme}
      defaultColorScheme={resolvedTheme}
    >
      <InnerBlockNoteEditor
        key={`${props.editorInstanceKey ?? props.summaryId}-${props.contentRevision ?? 0}`}
        {...props}
      />
    </MantineProvider>
  );
}
