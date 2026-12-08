import { BTB_TEXTURES } from "../skin/btb";
import type { SkinId } from "../skin/frames";
export const SCREEN_PRESETS = [
  { width: 1920, height: 1080 }, { width: 2400, height: 1080 }, { width: 1280, height: 720 },
] as const;
export const GUI_SCALES = [1, 2, 3, 4] as const;

// The visible book wraps the authored canvas. Keep eight GUI units around the
// book on each side when choosing a simulated scale.
export const BOOK_SIDEBAR_WIDTH = 96;
export const BOOK_EXTRA_WIDTH = BOOK_SIDEBAR_WIDTH + 15;
export const BOOK_EXTRA_HEIGHT = 52;
const SCREEN_PADDING = 16;

export type BookTarget = { kind: "desktop" | "phone" } | { kind: "custom"; width: number; height: number };
export const DESKTOP_TARGET: BookTarget = { kind: "desktop" };
export const PHONE_GUI = { width: 427, height: 240 };
export const DESKTOP_CANVAS = { width: 480, height: 270 };
export const PHONE_CANVAS = { width: 360, height: 170 };
/**
 * Largest desktop quest canvas that still fits every SCREEN_PRESETS entry at GUI scale 1.
 * The tight screen is 1280×720. The default-skin frame is bookFitSize:
 * canvas + BOOK_EXTRA_WIDTH (111) + SCREEN_PADDING (16) wide, and
 * canvas + BOOK_EXTRA_HEIGHT (52) + SCREEN_PADDING tall.
 * 1280 − 16 − 111 = 1153, 720 − 16 − 52 = 652.
 * BTB's frame is only book + 26 wide (7px inset each side plus a 12px rail), so the
 * default skin is the tighter limit. The chest root is `100% - 16px` and the book is
 * anchored to the screen center, so a larger frame is clipped. outerWidth/outerHeight
 * in chestUi (max(623, frame), max(332, frame)) are the minimum detail-viewport box,
 * not this display cap. Phone stays PHONE_CANVAS; its visible guide is that size
 * minus the skin border (358×168 default, 354×164 BTB).
 */
export const DESKTOP_MAX_CANVAS = { width: 1153, height: 652 };

export function defaultPageSize(target: BookTarget = DESKTOP_TARGET) {
  return target.kind === "phone" ? PHONE_CANVAS : target.kind === "custom" ? { width: target.width, height: target.height } : DESKTOP_CANVAS;
}

export function projectBook(campaigns: readonly {
  chapters: readonly { pages: readonly { width: number; height: number }[] }[];
}[], target: BookTarget = DESKTOP_TARGET) {
  const chapters = campaigns.flatMap(campaign => campaign.chapters);
  const pages = chapters.flatMap(chapter => chapter.pages);
  const grown = Math.max(DESKTOP_CANVAS.width, ...pages.map(page => page.width));
  const width = Math.min(DESKTOP_MAX_CANVAS.width, grown);
  const minimumHeight = Math.min(280, Math.floor(width * 0.55));
  const size = target.kind === "custom" ? { width: target.width, height: target.height } :
    target.kind === "phone" ? PHONE_CANVAS : {
      width, height: Math.min(DESKTOP_MAX_CANVAS.height, Math.max(DESKTOP_CANVAS.height, minimumHeight)),
    };
  return {
    ...size,
    target,
    chapterCount: Math.max(0, ...campaigns.map(campaign => campaign.chapters.length)),
  };
}

export function bookSize(page: { width: number; height: number }, chapterCount = 0) {
  return { width: page.width + BOOK_EXTRA_WIDTH, height: Math.max(page.height + BOOK_EXTRA_HEIGHT, 54 + chapterCount * 23) };
}

export function bookFitSize(page: { width: number; height: number }, chapterCount = 0) {
  const book = bookSize(page, chapterCount);
  return { width: book.width + SCREEN_PADDING, height: book.height + SCREEN_PADDING };
}

export function canvasOverflows(page: { width: number; height: number }, chapterCount = 0) {
  const fit = bookFitSize(page, chapterCount);
  return SCREEN_PRESETS.flatMap(({ width, height }) => GUI_SCALES.flatMap(scale => {
    const canvas = {
      width: Math.max(0, width / scale - SCREEN_PADDING - BOOK_EXTRA_WIDTH),
      height: Math.max(0, height / scale - SCREEN_PADDING - BOOK_EXTRA_HEIGHT),
    };
    return fit.width > width / scale || fit.height > height / scale ? [{ width, height, scale, canvas }] : [];
  }));
}

// The legacy graph uses the generated shade; BTB draws its own nine-sliced panel.
export const LEGACY_CANVAS_SLICE = { nineslice_size: 1, base_size: [3, 3] };

export function canvasViewport<T extends { width: number; height: number }>(canvas: T, skin: SkinId) {
  const border = skin === "btb" ? BTB_TEXTURES.panel_bg : LEGACY_CANVAS_SLICE.nineslice_size;
  return { ...canvas, width: Math.max(1, canvas.width - 2 * border), height: Math.max(1, canvas.height - 2 * border), border };
}

export function pageInset(canvas: { width: number; height: number; target?: BookTarget }, page: { width: number; height: number }) {
  const center = (available: number, authored: number) => Math.floor((available - authored) / 2);
  const x = center(canvas.width, page.width);
  const y = center(canvas.height, page.height);
  return { x: canvas.target && canvas.target.kind !== "desktop" ? Math.max(0, x) : x, y: Math.max(0, y) };
}

/** Fixed device viewport in page coordinates. It does not move when the page grows. */
export function visibleCanvasGuide(target: BookTarget, skin: SkinId) {
  const size = target.kind === "phone" ? PHONE_CANVAS
    : target.kind === "custom" ? { width: target.width, height: target.height }
    : DESKTOP_MAX_CANVAS;
  const viewport = canvasViewport({ ...size, target }, skin);
  return { x: 0, y: 0, width: viewport.width, height: viewport.height };
}
