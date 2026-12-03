export interface SanitizableDomNode {
  nodeType: number;
  parentNode: SanitizableDomNode | null;
  childNodes: ArrayLike<SanitizableDomNode>;
  removeChild(child: SanitizableDomNode): SanitizableDomNode;
}

export interface SanitizableDomElement extends SanitizableDomNode {
  hasAttribute(name: string): boolean;
  getAttribute(name: string): string | null;
}

export interface SanitizableDomDocument {
  documentElement?: SanitizableDomNode | null;
  querySelectorAll(selectors: string): ArrayLike<SanitizableDomElement>;
}

const STRIP_TAG_SELECTOR =
  'script, style, noscript, template, iframe, object, embed';

const HIDDEN_STYLE_PATTERNS = [
  /display\s*:\s*none/i,
  /visibility\s*:\s*hidden/i,
  /opacity\s*:\s*0(?:\.0+)?(?:\s*;|\s*$)/i,
  /font-size\s*:\s*0(?:px|em|rem|pt|%|\s*;|\s*$)/i,
];

export function hasHiddenInlineStyle(styleAttr: string | null): boolean {
  if (!styleAttr) return false;
  return HIDDEN_STYLE_PATTERNS.some((pattern) => pattern.test(styleAttr));
}

export function removeCommentNodesRecursively(node: SanitizableDomNode): void {
  const children = Array.from(node.childNodes ?? []);
  for (const child of children) {
    if (child.nodeType === 8) {
      child.parentNode?.removeChild(child);
    } else if (child.childNodes && child.childNodes.length > 0) {
      removeCommentNodesRecursively(child);
    }
  }
}

/**
 * Làm sạch DOM HTML trước khi đưa qua @mozilla/readability nhằm loại bỏ các phần tử ẩn
 * và vector Prompt Injection ẩn trong comment/CSS.
 */
export function sanitizeHtmlDomForReadability(
  doc: SanitizableDomDocument,
): void {
  if (!doc || typeof doc.querySelectorAll !== 'function') {
    return;
  }

  for (const el of Array.from(doc.querySelectorAll(STRIP_TAG_SELECTOR))) {
    el.parentNode?.removeChild(el);
  }

  for (const el of Array.from(doc.querySelectorAll('[hidden], [style]'))) {
    const isHiddenAttr = el.hasAttribute('hidden');
    const styleValue = el.getAttribute('style');
    if (isHiddenAttr || hasHiddenInlineStyle(styleValue)) {
      el.parentNode?.removeChild(el);
    }
  }

  if (doc.documentElement) {
    removeCommentNodesRecursively(doc.documentElement);
  }
}

/**
 * Làm sạch Markdown trích xuất: xóa ký tự zero-width / bidi override, comment HTML còn sót
 * và bình thường hóa khoảng trắng dư thừa.
 */
export function sanitizeExtractedMarkdown(markdown: string): string {
  if (!markdown) return '';
  return markdown
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/[\u200B-\u200F\u202A-\u202E\uFEFF]/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
