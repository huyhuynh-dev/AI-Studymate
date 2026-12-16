import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  requiresStructuralBlockReplacement,
  shouldDeferPartialUpdateHtml,
  wrapHtmlStreamToolsProvider,
} from "../blocknoteAiSafeTools.ts";

describe("blocknoteAiSafeTools", () => {
  it("nhận diện đúng các phép chuyển kiểu block (như paragraph -> table) cần thay thế nguyên tử", () => {
    assert.equal(requiresStructuralBlockReplacement("paragraph", ["table"]), true);
    assert.equal(requiresStructuralBlockReplacement("table", ["paragraph"]), true);
    assert.equal(
      requiresStructuralBlockReplacement("paragraph", ["heading", "table"]),
      true,
    );
    assert.equal(
      requiresStructuralBlockReplacement("paragraph", ["paragraph"]),
      false,
    );
  });

  it("tạm hoãn chunk update partial khi chứa thẻ cấu trúc phức tạp hoặc thẻ mở dở dang", () => {
    assert.equal(shouldDeferPartialUpdateHtml("<table><tr><td>A", true), true);
    assert.equal(shouldDeferPartialUpdateHtml("<p>Hello<em", true), true);
    assert.equal(shouldDeferPartialUpdateHtml("<p>Hello", true), false);
    assert.equal(shouldDeferPartialUpdateHtml("<table><tr><td>A</td></tr></table>", false), false);
  });

  it("chuyển update(paragraph -> table) sang add(after) + delete để tránh lỗi Cannot join paragraph onto table", async () => {
    const calls = [];
    const baseTools = [
      {
        name: "update",
        executor: () => ({
          execute: async () => {
            throw new Error("Cannot join paragraph onto table");
          },
        }),
      },
      {
        name: "add",
        executor: () => ({
          execute: async (chunk) => {
            calls.push({ type: "add", chunk });
            return true;
          },
        }),
      },
      {
        name: "delete",
        executor: () => ({
          execute: async (chunk) => {
            calls.push({ type: "delete", chunk });
            return true;
          },
        }),
      },
    ];

    const wrapped = wrapHtmlStreamToolsProvider({
      getStreamTools: () => baseTools,
    });

    const mockEditor = {
      getBlock: (id) => (id === "b1" ? { id: "b1", type: "paragraph" } : undefined),
      tryParseHTMLToBlocks: () => [{ type: "table" }],
    };

    const tools = wrapped.getStreamTools(mockEditor);
    const updateTool = tools.find((t) => t.name === "update");
    assert.ok(updateTool);

    const executor = updateTool.executor();
    const ok = await executor.execute({
      isPossiblyPartial: false,
      operation: {
        type: "update",
        id: "b1",
        block: "<table><tr><td>Cot 1</td></tr></table>",
      },
    });

    assert.equal(ok, true);
    assert.equal(calls.length, 2);
    assert.equal(calls[0].type, "add");
    assert.equal(calls[0].chunk.operation.referenceId, "b1");
    assert.equal(calls[0].chunk.operation.position, "after");
    assert.equal(calls[1].type, "delete");
    assert.equal(calls[1].chunk.operation.id, "b1");
  });

  it("tự fallback sang add + delete nếu update cùng loại block vẫn ném lỗi Cannot join khi chạy thật", async () => {
    const calls = [];
    const fallbackAddTool = {
      name: "add",
      executor: () => ({
        execute: async (chunk) => {
          calls.push({ type: "fallback-add", chunk });
          return true;
        },
      }),
    };
    const fallbackDeleteTool = {
      name: "delete",
      executor: () => ({
        execute: async (chunk) => {
          calls.push({ type: "fallback-delete", chunk });
          return true;
        },
      }),
    };

    const wrapped = wrapHtmlStreamToolsProvider(
      {
        getStreamTools: () => [
          {
            name: "update",
            executor: () => ({
              execute: async () => {
                throw new Error("Cannot join paragraph onto table");
              },
            }),
          },
        ],
      },
      () => ({ addTool: fallbackAddTool, deleteTool: fallbackDeleteTool }),
    );

    const mockEditor = {
      getBlock: () => ({ id: "b2", type: "paragraph" }),
      tryParseHTMLToBlocks: () => [{ type: "paragraph" }],
    };

    const updateTool = wrapped.getStreamTools(mockEditor).find((t) => t.name === "update");
    const ok = await updateTool.executor().execute({
      isPossiblyPartial: false,
      operation: { type: "update", id: "b2", block: "<p>Updated</p>" },
    });

    assert.equal(ok, true);
    assert.deepEqual(
      calls.map((c) => c.type),
      ["fallback-add", "fallback-delete"],
    );
  });
});
