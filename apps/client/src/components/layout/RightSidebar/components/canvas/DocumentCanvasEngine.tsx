"use client";

import React, { useEffect, useRef, useState } from "react";
import { filterSuggestionItems } from "@blocknote/core/extensions";
import {
  BlockNoteSchema,
  combineByGroup,
  createCodeBlockSpec,
  type PartialBlock,
} from "@blocknote/core";
import {
  FormattingToolbar,
  FormattingToolbarController,
  SuggestionMenuController,
  getDefaultReactSlashMenuItems,
  getFormattingToolbarItems,
  useCreateBlockNote,
} from "@blocknote/react";
import { BlockNoteView } from "@blocknote/mantine";
import { MantineProvider } from "@mantine/core";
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

import "@mantine/core/styles.css";
import "@blocknote/mantine/style.css";
import "@blocknote/xl-ai/style.css";

import { useThemePreference } from "@/contexts/ThemePreferenceProvider";
import { aiVi } from "@/components/conversations/SummaryTab/blocknoteAiViLocale";
import {
  wrapHtmlStreamToolsProvider,
  type SafeStreamToolDescriptor,
  type SafeStreamToolsProviderLike,
} from "@/components/conversations/SummaryTab/blocknoteAiSafeTools";
import {
  createCanvasHtmlPreviewBlockSpec,
  createCanvasSvgBlockSpec,
} from "./canvasCustomBlocks";

type JsonRecord = Record<string, unknown>;
type StreamToolsProviderParam = NonNullable<
  Parameters<typeof AIExtension>[0]
>["streamToolsProvider"];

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

const VALID_BLOCKS = new Set([
  "paragraph",
  "heading",
  "quote",
  "bulletListItem",
  "numberedListItem",
  "checkListItem",
  "toggleListItem",
  "codeBlock",
  "table",
  "image",
  "video",
  "audio",
  "file",
  "divider",
  "mathBlock",
  "diagram",
  "svgBlock",
  "htmlPreviewBlock",
]);

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null;
}

function createSafeHtmlStreamToolsProvider(): StreamToolsProviderParam {
  const baseProvider =
    aiDocumentFormats.html.getStreamToolsProvider() as unknown as SafeStreamToolsProviderLike;

  const wrapped = wrapHtmlStreamToolsProvider(
    baseProvider,
    (editor, onBlockUpdate) => {
      const typedEditor = editor as Parameters<
        typeof aiDocumentFormats.html.tools.add
      >[0];
      return {
        addTool: aiDocumentFormats.html.tools.add(typedEditor, {
          idsSuffixed: false,
          withDelays: false,
          onBlockUpdate,
        }) as unknown as SafeStreamToolDescriptor,
        deleteTool: aiDocumentFormats.html.tools.delete(typedEditor, {
          idsSuffixed: false,
          withDelays: false,
          onBlockUpdate,
        }) as unknown as SafeStreamToolDescriptor,
      };
    },
  );

  return wrapped as unknown as StreamToolsProviderParam;
}

const FormattingToolbarWithAI = () => (
  <FormattingToolbar>
    {...getFormattingToolbarItems()}
    <AIToolbarButton />
  </FormattingToolbar>
);

function sanitizeInline(item: unknown): JsonRecord {
  if (typeof item === "string") {
    return { type: "text", text: item, styles: {} };
  }
  if (!isRecord(item)) {
    return { type: "text", text: "", styles: {} };
  }
  if (item.type === "math") {
    return {
      type: "math",
      content: typeof item.content === "string" ? item.content : String(item.text || ""),
    };
  }
  if (item.type === "link") {
    const content = Array.isArray(item.content)
      ? item.content.map(sanitizeInline)
      : [{ type: "text", text: String(item.content || ""), styles: {} }];
    return {
      type: "link",
      content,
      href: typeof item.href === "string" ? item.href : "#",
    };
  }
  let styles: JsonRecord = isRecord(item.styles) ? { ...item.styles } : {};
  if (styles.code) {
    styles = { code: true };
  }
  return {
    type: "text",
    text: typeof item.text === "string" ? item.text : "",
    styles,
  };
}

function sanitizeTableCell(cell: unknown): JsonRecord | JsonRecord[] {
  if (Array.isArray(cell)) {
    return cell.map(sanitizeInline);
  }
  if (isRecord(cell) && cell.type === "tableCell") {
    const inner = Array.isArray(cell.content)
      ? cell.content.map(sanitizeInline)
      : typeof cell.content === "string"
        ? [sanitizeInline(cell.content)]
        : [];
    return {
      type: "tableCell",
      props: isRecord(cell.props) ? { ...cell.props } : {},
      content: inner,
    };
  }
  return [sanitizeInline(cell)];
}

function sanitizeBlock(block: unknown): PartialBlock | null {
  if (!isRecord(block)) return null;
  let type = typeof block.type === "string" ? block.type : "paragraph";
  const id = typeof block.id === "string" && block.id.trim() ? block.id : undefined;
  const props = isRecord(block.props) ? { ...block.props } : {};

  if (!VALID_BLOCKS.has(type)) {
    type = "paragraph";
  }

  let content: unknown = undefined;
  if (type === "svgBlock" || type === "htmlPreviewBlock") {
    const rawCode =
      typeof props.code === "string" && props.code.trim()
        ? props.code
        : typeof block.content === "string"
          ? block.content
          : Array.isArray(block.content)
            ? block.content
                .map((c) => (isRecord(c) && typeof c.text === "string" ? c.text : ""))
                .join("")
            : "";
    props.code = rawCode;
    props.title =
      typeof props.title === "string" && props.title.trim()
        ? props.title
        : type === "svgBlock"
          ? "Minh họa SVG"
          : "Mô phỏng HTML tương tác";
    content = undefined;
  } else if (type === "table") {
    if (
      isRecord(block.content) &&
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
            isRecord(row) && Array.isArray(row.cells)
              ? row.cells.map(sanitizeTableCell)
              : [],
        })),
      };
    } else {
      type = "paragraph";
      content = [sanitizeInline("")];
    }
  } else if (type === "divider") {
    content = undefined;
  } else if (type === "image" || type === "video" || type === "audio" || type === "file") {
    content = undefined;
  } else if (type === "codeBlock" || type === "mathBlock" || type === "diagram") {
    content =
      typeof block.content === "string"
        ? [{ type: "text", text: block.content, styles: {} }]
        : Array.isArray(block.content)
          ? block.content.map(sanitizeInline)
          : [{ type: "text", text: "", styles: {} }];
  } else {
    content = Array.isArray(block.content)
      ? block.content.map(sanitizeInline)
      : typeof block.content === "string"
        ? [sanitizeInline(block.content)]
        : [sanitizeInline("")];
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

const canvasBlockNoteSchema = BlockNoteSchema.create().extend({
  blockSpecs: {
    codeBlock: createCodeBlockSpec(codeBlockOptions),
    mathBlock: createReactMathBlockSpec(),
    diagram: createReactDiagramBlockSpec(),
    svgBlock: createCanvasSvgBlockSpec(),
    htmlPreviewBlock: createCanvasHtmlPreviewBlockSpec(),
  },
  inlineContentSpecs: {
    math: createReactInlineMathSpec(),
  },
});

type CanvasPartialBlock = typeof canvasBlockNoteSchema.PartialBlock;
type CanvasExtensionFactory = typeof syntaxHighlighter;

const getCanvasSlashMenuItems = (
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

export interface DocumentCanvasEngineProps {
  artifactId: string;
  instanceKey: string;
  initialBlocks: unknown[] | null;
  editable?: boolean;
  zoomPercent?: number;
  onBlocksChange: (blocks: unknown[]) => void;
}

function InnerDocumentCanvas({
  artifactId,
  initialBlocks,
  editable = true,
  zoomPercent = 100,
  onBlocksChange,
}: Omit<DocumentCanvasEngineProps, "instanceKey">) {
  const { resolvedTheme } = useThemePreference();
  const aiActiveRef = useRef(false);
  const onChangeRef = useRef(onBlocksChange);
  useEffect(() => {
    onChangeRef.current = onBlocksChange;
  }, [onBlocksChange]);

  const [sanitizedInitial] = useState<CanvasPartialBlock[] | undefined>(() => {
    if (!Array.isArray(initialBlocks) || initialBlocks.length === 0) {
      return undefined;
    }
    try {
      const cleaned = initialBlocks
        .map(sanitizeBlock)
        .filter(Boolean) as unknown as CanvasPartialBlock[];
      return cleaned.length > 0 ? cleaned : undefined;
    } catch {
      return undefined;
    }
  });

  const editor = useCreateBlockNote({
    schema: canvasBlockNoteSchema,
    dictionary: {
      ...en,
      placeholders: {
        ...en.placeholders,
        default: "Nhập nội dung hoặc gõ '/' để chèn khối, công thức, sơ đồ, AI…",
        emptyDocument: "Bắt đầu soạn thảo trên Canvas…",
      },
      ai: aiVi,
      math: mathLocales.en,
      diagram: diagramLocales.en,
    },
    extensions: [
      syntaxHighlighter,
      AIExtension({
        streamToolsProvider: createSafeHtmlStreamToolsProvider(),
        transport: new DefaultChatTransport({
          api: `/api/canvas-artifacts/${artifactId}/ai-actions`,
          fetch: async (input, init) => {
            aiActiveRef.current = true;
            try {
              const response = await fetch(input, init);
              if (!response.ok) {
                aiActiveRef.current = false;
              }
              return response;
            } catch (err) {
              aiActiveRef.current = false;
              throw err;
            }
          },
        }),
      }) as unknown as CanvasExtensionFactory,
    ],
    initialContent: sanitizedInitial,
  });

  // Lắng nghe trạng thái AI Menu để tạm hoãn autosave khi đang stream / chờ Accept hoặc Reject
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
      aiActiveRef.current = !isClosed;

      if (isClosed && editable && editor.document) {
        onChangeRef.current(editor.document);
      }
    });

    return () => {
      unsubscribe?.();
    };
  }, [editor, editable]);

  useEffect(() => {
    if (!editor || !editable) return;
    const unsubscribe = editor.onChange(() => {
      if (aiActiveRef.current) return;
      if (editor.document) {
        onChangeRef.current(editor.document);
      }
    });
    return () => {
      if (typeof unsubscribe === "function") {
        unsubscribe();
      }
    };
  }, [editor, editable]);

  return (
    <div className="h-full w-full min-w-0 overflow-auto overscroll-contain bg-white dark:bg-[#12151C] px-3 py-5 sm:px-6 sm:py-7">
      <div
        className="mx-auto w-full min-w-0 max-w-3xl origin-top pb-24 [&_h1]:break-words [&_h2]:break-words [&_h3]:break-words [&_.bn-editor]:min-w-0 [&_.bn-editor_.tableWrapper]:max-w-full [&_.bn-editor_.tableWrapper]:overflow-x-auto [&_table]:max-w-full"
        style={{
          zoom: `${zoomPercent}%`,
        }}
      >
        <BlockNoteView
          editor={editor}
          editable={editable}
          formattingToolbar={false}
          slashMenu={false}
          theme={resolvedTheme}
          className="prose prose-indigo dark:prose-invert max-w-none min-w-0 focus:outline-hidden"
        >
          <AIMenuController />
          <FormattingToolbarController
            formattingToolbar={FormattingToolbarWithAI}
          />
          <SuggestionMenuController
            triggerCharacter="/"
            getItems={async (query) =>
              filterSuggestionItems(
                getCanvasSlashMenuItems(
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

export default function DocumentCanvasEngine(props: DocumentCanvasEngineProps) {
  const { resolvedTheme } = useThemePreference();
  return (
    <MantineProvider
      forceColorScheme={resolvedTheme}
      defaultColorScheme={resolvedTheme}
    >
      <InnerDocumentCanvas
        key={props.instanceKey}
        artifactId={props.artifactId}
        initialBlocks={props.initialBlocks}
        editable={props.editable}
        zoomPercent={props.zoomPercent}
        onBlocksChange={props.onBlocksChange}
      />
    </MantineProvider>
  );
}
