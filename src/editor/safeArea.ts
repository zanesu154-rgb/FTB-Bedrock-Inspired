import canvas from "../../public/template/Quests_RP/textures/tzgq/start_shell.json";
import { NODE_HALF, type Point } from "./geometry";

const [left, top, right, bottom] = canvas.nineslice_size;

export const firstSafeCenter = { x: left + NODE_HALF, y: top + NODE_HALF };

export function pageSafeArea(page: { width: number; height: number }) {
  return { x: left, y: top, width: Math.max(0, page.width - left - right), height: Math.max(0, page.height - top - bottom) };
}

export function inPageSafeArea(point: Point, page: { width: number; height: number }) {
  const { x, y, width, height } = pageSafeArea(page);
  return point.x - NODE_HALF >= x && point.y - NODE_HALF >= y
    && point.x + NODE_HALF <= x + width && point.y + NODE_HALF <= y + height;
}
