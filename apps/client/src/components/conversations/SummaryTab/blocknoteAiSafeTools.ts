export interface SafeStreamToolOperation {
  type?: string;
  id?: string;
  block?: string;
  referenceId?: string;
  position?: "before" | "after";
  blocks?: string[];
  [key: string]: unknown;
}

export interface SafeStreamToolChunk {
  operation?: SafeStreamToolOperation;
  isPossiblyPartial?: boolean;
  isUpdateToPreviousOperation?: boolean;
  metadata?: unknown;
  [key: string]: unknown;
}

export interface SafeStreamToolExecutor {
  execute: (
    chunk: SafeStreamToolChunk,
    abortSignal?: AbortSignal,
  ) => Promise<boolean>;
}

export interface SafeStreamToolDescriptor {
  name: string;
  executor: () => SafeStreamToolExecutor;
  [key: string]: unknown;
}

export interface SafeStreamToolsProviderLike {
  getStreamTools: (
    editor: unknown,
    selectionInfo?: unknown,
    onBlockUpdate?: (blockId: string) => void,
  ) => SafeStreamToolDescriptor[];
}

export interface BlockNoteEditorLookup {
  getBlock?: (id: string) => { id: string; type: string } | undefined;
  tryParseHTMLToBlocks?: (html: string) => Array<{ type?: string }>;
}

const STRUCTURAL_HTML_TAG_PATTERN =
  /<\/?(?:table|thead|tbody|tr|th|td|pre|blockquote|ul|ol|h[1-6]|img|div)\b/i;

/**
 * Kiểm tra HTML đang stream dở dạng `update` có chứa thẻ cấu trúc phức tạp hay không.
 * Nếu có, tạm chờ tới chunk hoàn chỉnh để tránh ProseMirror changeset diff nửa chừng gây crash.
 */
export function shouldDeferPartialUpdateHtml(
  html: unknown,
  isPossiblyPartial?: boolean,
): boolean {
  if (!isPossiblyPartial) return false;
  if (typeof html !== "string") return true;
  return STRUCTURAL_HTML_TAG_PATTERN.test(html) || /<[^>]*$/.test(html.trim());
}

/**
 * Xác định phép `update` cần đi qua hoán đổi block nguyên tử (`add` + `delete`)
 * thay vì inline changeset diff (`updateBlockTr`), nhằm triệt tiêu lỗi
 * ProseMirror `"Cannot join paragraph onto table"` khi biến đổi kiểu block (đặc biệt sang `table`).
 */
export function requiresStructuralBlockReplacement(
  targetBlockType: string | undefined,
  parsedBlockTypes: ReadonlyArray<string | undefined>,
): boolean {
  if (parsedBlockTypes.length !== 1) {
    return true;
  }
  const nextType = parsedBlockTypes[0];
  if (!nextType) {
    return true;
  }
  if (nextType === "table" || targetBlockType === "table") {
    return true;
  }
  if (targetBlockType && nextType !== targetBlockType) {
    return true;
  }
  return false;
}

function isProseMirrorStructuralJoinError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err);
  return (
    /cannot join/i.test(message) ||
    /failed to apply step/i.test(message) ||
    /openEnd > 0/i.test(message)
  );
}

/**
 * Bọc `aiDocumentFormats.html.getStreamToolsProvider()` để bảo vệ cả `add` và `update`:
 * - `add`: luôn đợi nhận đủ HTML hoàn chỉnh trước khi chèn (`insertBlocks`).
 * - `update`: đợi đủ HTML nếu có cấu trúc phức tạp; khi chuyển kiểu block (vd `paragraph` -> `table`)
 *   hoặc khi changeset inline lỗi cấu trúc, tự động chuyển sang hoán đổi an toàn (`add after` + `delete`).
 */
export function wrapHtmlStreamToolsProvider(
  baseProvider: SafeStreamToolsProviderLike,
  createFallbackTools?: (
    editor: unknown,
    onBlockUpdate?: (blockId: string) => void,
  ) => {
    addTool?: SafeStreamToolDescriptor;
    deleteTool?: SafeStreamToolDescriptor;
  },
): SafeStreamToolsProviderLike {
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
      const rawAddTool = tools.find((tool) => tool.name === "add");
      const rawDeleteTool = tools.find((tool) => tool.name === "delete");

      const resolveAtomicSwapExecutors = () => {
        const fallbackTools = createFallbackTools?.(editor, onBlockUpdate);
        const addSource = rawAddTool ?? fallbackTools?.addTool;
        const deleteSource = rawDeleteTool ?? fallbackTools?.deleteTool;
        if (!addSource || !deleteSource) {
          return null;
        }
        return {
          addExecutor: addSource.executor(),
          deleteExecutor: deleteSource.executor(),
        };
      };

      const executeAtomicBlockReplacement = async (
        targetId: string,
        rawHtml: string,
        chunk: SafeStreamToolChunk,
        abortSignal?: AbortSignal,
      ): Promise<boolean> => {
        const swapExecutors = resolveAtomicSwapExecutors();
        if (!swapExecutors) {
          return false;
        }
        const addOk = await swapExecutors.addExecutor.execute(
          {
            isPossiblyPartial: false,
            isUpdateToPreviousOperation: false,
            metadata: chunk.metadata,
            operation: {
              type: "add",
              referenceId: targetId,
              position: "after",
              blocks: [rawHtml],
            },
          },
          abortSignal,
        );
        if (!addOk) {
          return false;
        }
        return swapExecutors.deleteExecutor.execute(
          {
            isPossiblyPartial: false,
            isUpdateToPreviousOperation: false,
            metadata: chunk.metadata,
            operation: {
              type: "delete",
              id: targetId,
            },
          },
          abortSignal,
        );
      };

      return tools.map((tool) => {
        if (tool.name === "add") {
          return {
            ...tool,
            executor: () => {
              const baseExecutor = tool.executor();
              return {
                execute: async (
                  chunk: SafeStreamToolChunk,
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

        if (tool.name === "update") {
          return {
            ...tool,
            executor: () => {
              const baseExecutor = tool.executor();
              return {
                execute: async (
                  chunk: SafeStreamToolChunk,
                  abortSignal?: AbortSignal,
                ) => {
                  if (chunk.operation?.type !== "update") {
                    return false;
                  }

                  const rawHtml = chunk.operation.block;
                  if (shouldDeferPartialUpdateHtml(rawHtml, chunk.isPossiblyPartial)) {
                    return true;
                  }

                  const targetId = chunk.operation.id;
                  const typedEditor = editor as BlockNoteEditorLookup;

                  if (
                    !chunk.isPossiblyPartial &&
                    typeof targetId === "string" &&
                    typeof rawHtml === "string" &&
                    typedEditor.getBlock &&
                    typedEditor.tryParseHTMLToBlocks
                  ) {
                    const targetBlock = typedEditor.getBlock(targetId);
                    const parsedBlocks = typedEditor.tryParseHTMLToBlocks(rawHtml);
                    const parsedTypes = parsedBlocks.map((block) => block.type);

                    if (
                      targetBlock &&
                      requiresStructuralBlockReplacement(
                        targetBlock.type,
                        parsedTypes,
                      )
                    ) {
                      const swapped = await executeAtomicBlockReplacement(
                        targetId,
                        rawHtml,
                        chunk,
                        abortSignal,
                      );
                      if (swapped) {
                        return true;
                      }
                    }
                  }

                  try {
                    return await baseExecutor.execute(chunk, abortSignal);
                  } catch (err: unknown) {
                    if (
                      !chunk.isPossiblyPartial &&
                      !abortSignal?.aborted &&
                      typeof targetId === "string" &&
                      typeof rawHtml === "string" &&
                      isProseMirrorStructuralJoinError(err) &&
                      typedEditor.getBlock?.(targetId)
                    ) {
                      const swapped = await executeAtomicBlockReplacement(
                        targetId,
                        rawHtml,
                        chunk,
                        abortSignal,
                      );
                      if (swapped) {
                        return true;
                      }
                    }
                    throw err;
                  }
                },
              };
            },
          };
        }

        return tool;
      });
    },
  };
}
