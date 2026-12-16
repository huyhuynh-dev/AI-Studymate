export interface PopoverRect {
  top: number;
  bottom: number;
  left: number;
  right: number;
  width: number;
  height: number;
}

export interface ComputeBoundedPopoverParams {
  triggerRect: PopoverRect;
  containerRect: PopoverRect;
  viewportWidth: number;
  viewportHeight: number;
  preferredWidth: number;
  estimatedHeight: number;
  headerBottom?: number;
  preferredPlacement?: "top" | "bottom";
  align?: "left" | "center" | "right";
  gap?: number;
  padding?: number;
}

export interface BoundedPopoverPosition {
  top: number;
  left: number;
  width: number;
  maxHeight: number;
  placement: "top" | "bottom";
  transformOrigin: string;
}

/**
 * Tính toán vị trí popover/tooltip nổi nằm gọn 100% trong khung chứa (RightSidebar)
 * và không bị header dính hoặc mép viewport cắt xén.
 */
export function computeBoundedPopoverPosition({
  triggerRect,
  containerRect,
  viewportWidth,
  viewportHeight,
  preferredWidth,
  estimatedHeight,
  headerBottom = containerRect.top,
  preferredPlacement = "bottom",
  align = "left",
  gap = 8,
  padding = 12,
}: ComputeBoundedPopoverParams): BoundedPopoverPosition {
  const safeLeftBound = Math.max(8, containerRect.left + padding);
  const safeRightBound = Math.min(viewportWidth - 8, containerRect.right - padding);
  const availableHorizontal = Math.max(180, safeRightBound - safeLeftBound);
  const width = Math.min(preferredWidth, availableHorizontal);

  let rawLeft = triggerRect.left;
  if (align === "center") {
    rawLeft = triggerRect.left + triggerRect.width / 2 - width / 2;
  } else if (align === "right") {
    rawLeft = triggerRect.right - width;
  }

  const maxLeft = Math.max(safeLeftBound, safeRightBound - width);
  const left = Math.round(Math.min(maxLeft, Math.max(safeLeftBound, rawLeft)));

  const safeTopBound = Math.max(8, headerBottom + 6);
  const safeBottomBound = Math.max(safeTopBound + 120, viewportHeight - 12);

  const spaceAbove = Math.max(0, triggerRect.top - gap - safeTopBound);
  const spaceBelow = Math.max(0, safeBottomBound - (triggerRect.bottom + gap));

  let placement: "top" | "bottom" = preferredPlacement;
  if (preferredPlacement === "top") {
    if (spaceAbove < Math.min(estimatedHeight, 160) && spaceBelow > spaceAbove) {
      placement = "bottom";
    }
  } else {
    if (spaceBelow < Math.min(estimatedHeight, 160) && spaceAbove > spaceBelow) {
      placement = "top";
    }
  }

  const availableVertical = placement === "top" ? spaceAbove : spaceBelow;
  const maxHeight = Math.max(140, Math.min(Math.round(viewportHeight * 0.65), Math.floor(availableVertical)));
  const effectiveHeight = Math.min(estimatedHeight, maxHeight);

  let top =
    placement === "top"
      ? triggerRect.top - gap - effectiveHeight
      : triggerRect.bottom + gap;

  top = Math.round(
    Math.min(
      Math.max(safeTopBound, top),
      Math.max(safeTopBound, safeBottomBound - effectiveHeight),
    ),
  );

  const triggerCenterX = triggerRect.left + triggerRect.width / 2;
  const relativeX = triggerCenterX - left;
  const originX =
    relativeX <= width * 0.3
      ? "left"
      : relativeX >= width * 0.7
        ? "right"
        : "center";
  const originY = placement === "top" ? "bottom" : "top";

  return {
    top,
    left,
    width: Math.round(width),
    maxHeight,
    placement,
    transformOrigin: `${originY} ${originX}`,
  };
}
