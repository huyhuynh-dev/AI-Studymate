"use client";

import React from "react";
import { createReactBlockSpec } from "@blocknote/react";
import { SandboxedHtmlBlock } from "../SandboxedHtmlBlock";
import { SvgDiagramBlock } from "../SvgDiagramBlock";

/**
 * Custom BlockNote block bọc lại SvgDiagramBlock sẵn có (đã sanitize SVG qua DOMPurify + phóng to modal).
 * Dùng prop `code` để không xung đột với inline content của ProseMirror.
 */
export const createCanvasSvgBlockSpec = createReactBlockSpec(
  {
    type: "svgBlock",
    propSchema: {
      code: {
        default: "",
      },
      title: {
        default: "Minh họa SVG",
      },
    },
    content: "none",
  },
  {
    render: (props) => {
      const code = String(props.block.props.code ?? "");
      const title = String(props.block.props.title ?? "Minh họa SVG");
      return (
        <div
          contentEditable={false}
          className="my-2 w-full select-none"
          data-canvas-embed="svg"
        >
          <SvgDiagramBlock code={code} title={title} />
        </div>
      );
    },
  },
);

/**
 * Custom BlockNote block bọc lại SandboxedHtmlBlock sẵn có (`sandbox="allow-scripts"`, KHÔNG có `allow-same-origin`).
 */
export const createCanvasHtmlPreviewBlockSpec = createReactBlockSpec(
  {
    type: "htmlPreviewBlock",
    propSchema: {
      code: {
        default: "",
      },
      title: {
        default: "Mô phỏng HTML tương tác",
      },
    },
    content: "none",
  },
  {
    render: (props) => {
      const code = String(props.block.props.code ?? "");
      const title = String(props.block.props.title ?? "Mô phỏng HTML tương tác");
      return (
        <div
          contentEditable={false}
          className="my-2 w-full select-none"
          data-canvas-embed="html-preview"
        >
          <SandboxedHtmlBlock
            code={code}
            defaultViewMode="preview"
            title={title}
          />
        </div>
      );
    },
  },
);
