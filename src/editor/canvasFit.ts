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

export function defaultPageSize(target: BookTarget = DESKTOP_TARGET) {
  return target.kind === "phone" ? PHONE_CANVAS : target.kind === "custom" ? { width: target.width, height: target.height } : DESKTOP_CANVAS;
}

export function projectBook(campaigns: readonly {
  chapters: readonly { pages: readonly { width: number; height: number }[] }[];
}[], target: BookTarget = DESKTOP_TARGET) {
  const chapters = campaigns.flatMap(campaign => campaign.chapters);
  const pages = chapters.flatMap(chapter => chapter.pages);
  const width = Math.max(DESKTOP_CANVAS.width, ...pages.map(page => page.width));
  const minimumHeight = Math.min(280, Math.floor(width * 0.55));
  const size = target.kind === "custom" ? { width: target.width, height: target.height } :
    target.kind === "phone" ? PHONE_CANVAS : { width, height: Math.max(DESKTOP_CANVAS.height, minimumHeight, ...pages.map(page => page.height)) };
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

export function pageInset(canvas: { width: number; height: number; target?: BookTarget }, page: { width: number; height: number }) {
  const axis = (available: number, authored: number) => {
    const center = Math.floor((available - authored) / 2);
    return canvas.target && canvas.target.kind !== "desktop" ? Math.max(0, center) : center;
  };
  return { x: axis(canvas.width, page.width), y: axis(canvas.height, page.height) };
}
