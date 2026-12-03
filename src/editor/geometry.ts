export const CANVAS_X = 86;
export const CANVAS_Y = 23;
export const NODE_SIZE = 34;
export const NODE_HALF = 17;
export const SHELL_VERSION = 1;

export function nodeOffset(x: number, y: number): [number, number] {
  return [CANVAS_X + x - NODE_HALF, CANVAS_Y + y - NODE_HALF];
}

export function screenSize(pageWidth: number, pageHeight: number, chapterCount: number) {
  const sidebarH = Math.max(pageHeight, 23 + chapterCount * 23);
  const width = CANVAS_X + pageWidth + 8;
  const footerY = CANVAS_Y + pageHeight + 30;
  const height = Math.max(CANVAS_Y + sidebarH + 8, footerY + 21 + 4);
  return { width, height, sidebarH, footerY };
}

export type Point = { x: number; y: number };

export function edgePolyline(
  quests: { id: string; x: number; y: number; shape?: string }[],
  edge: { from: string; to: string; waypoints?: Point[] },
): Point[] {
  const from = quests.find((quest) => quest.id === edge.from);
  const to = quests.find((quest) => quest.id === edge.to);
  if (!from || !to) return [];
  const middle = edge.waypoints ?? [];
  const start = { x: from.x, y: from.y };
  const end = { x: to.x, y: to.y };
  // Without waypoints the segment follows the node centres, including exact
  // horizontal and vertical alignment, and terminates at the frame edges.
  const points = [start, ...middle, end];
  const next = points[1];
  const previous = points[points.length - 2];
  return [
    edgeEndpoint(start, next, from.shape, !middle.length),
    ...middle,
    edgeEndpoint(end, previous, to.shape, !middle.length),
  ];
}

function edgeEndpoint(from: Point, toward: Point, shape: string | undefined, direct: boolean): Point {
  const dx = toward.x - from.x;
  const dy = toward.y - from.y;
  const distance = Math.hypot(dx, dy);
  if (!distance) return from;
  const rectangular = shape === "square" || !shape || shape === "normal" || shape === "milestone";
  // The template's normal and milestone artwork has transparent padding.
  // Its visible footprint is bounded by the 20px foreground icon.
  const half = !shape || shape === "normal" || shape === "milestone" ? 10 : NODE_HALF;
  const radius = rectangular ? half * distance / Math.max(Math.abs(dx), Math.abs(dy)) : half;
  const trim = Math.min(radius, distance / (direct ? 2 : 1)) / distance;
  return { x: from.x + dx * trim, y: from.y + dy * trim };
}

/** Fit the page in the stage at zoom 1, then let pan and zoom move past that box. */
export function viewCamera(
  stageW: number,
  stageH: number,
  pageW: number,
  pageH: number,
  zoom: number,
  pan: { x: number; y: number },
) {
  const fit = Math.min(stageW / pageW, stageH / pageH);
  const scale = fit * zoom;
  const originX = (stageW - pageW * scale) / 2 + pan.x;
  const originY = (stageH - pageH * scale) / 2 + pan.y;
  return {
    scale,
    originX,
    originY,
    viewX: -originX / scale,
    viewY: -originY / scale,
    viewW: stageW / scale,
    viewH: stageH / scale,
  };
}

export function screenToWorld(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number },
  camera: { scale: number; originX: number; originY: number },
) {
  return {
    x: (clientX - rect.left - camera.originX) / camera.scale,
    y: (clientY - rect.top - camera.originY) / camera.scale,
  };
}

/** Zoom toward a stage point and keep the world point under it. */
export function zoomAt(
  stageW: number,
  stageH: number,
  pageW: number,
  pageH: number,
  zoom: number,
  pan: { x: number; y: number },
  mx: number,
  my: number,
  nextZoom: number,
) {
  const camera = viewCamera(stageW, stageH, pageW, pageH, zoom, pan);
  const worldX = (mx - camera.originX) / camera.scale;
  const worldY = (my - camera.originY) / camera.scale;
  const fit = Math.min(stageW / pageW, stageH / pageH);
  const scale = fit * nextZoom;
  const originX = mx - worldX * scale;
  const originY = my - worldY * scale;
  return {
    zoom: nextZoom,
    pan: {
      x: originX - (stageW - pageW * scale) / 2,
      y: originY - (stageH - pageH * scale) / 2,
    },
  };
}

export function boxesOverlap(
  a: { x: number; y: number },
  b: { x: number; y: number },
): boolean {
  const al = a.x - NODE_HALF;
  const ar = a.x + NODE_HALF;
  const at = a.y - NODE_HALF;
  const ab = a.y + NODE_HALF;
  const bl = b.x - NODE_HALF;
  const br = b.x + NODE_HALF;
  const bt = b.y - NODE_HALF;
  const bb = b.y + NODE_HALF;
  return al < br && bl < ar && at < bb && bt < ab;
}
