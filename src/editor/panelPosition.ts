export type Rect = { left: number; top: number; width: number; height: number };

/**
 * Places a floating panel beside an anchor (a quest node): to the right when it fits inside the
 * bounds, otherwise to the left, otherwise whichever side has more room; vertically aligned to the
 * anchor's top and clamped inside the bounds.
 */
export function panelPosition(anchor: Rect, panel: { width: number; height: number }, bounds: Rect, gap = 8) {
  const right = anchor.left + anchor.width + gap;
  const left = anchor.left - gap - panel.width;
  const boundsRight = bounds.left + bounds.width;
  const fitsRight = right + panel.width <= boundsRight;
  const fitsLeft = left >= bounds.left;
  const side: "right" | "left" = fitsRight || (!fitsLeft && boundsRight - right >= anchor.left - bounds.left) ? "right" : "left";
  const x = side === "right" ? right : left;
  const maxTop = bounds.top + bounds.height - panel.height;
  const y = Math.max(bounds.top, Math.min(anchor.top, maxTop));
  return { x: Math.round(Math.max(bounds.left, Math.min(x, boundsRight - panel.width))), y: Math.round(y), side };
}
