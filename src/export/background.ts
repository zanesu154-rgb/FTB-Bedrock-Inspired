import { decode } from "fast-png";
import { message } from "../i18n/messages";
import type { SiteLocale } from "../i18n/registry";
import { pngSize } from "../editor/nineSlice";
import { isConfigId, type BackgroundLayer, type BackgroundConfig, type BackgroundFit, type BackgroundScroll, type QuestConfig } from "../schema/quest";
import { isPng } from "../skin/uploads";

export const BG_MAX_EDGE = 1024;
const BG_MAX_MB = 1;
export const BG_MAX_BYTES = BG_MAX_MB * 1024 * 1024;
const BG_MAX_TOTAL_MB = 20;
export const BG_MAX_TOTAL = BG_MAX_TOTAL_MB * 1024 * 1024;
export const BG_DEFAULT_OPACITY = 0.6;
export const BOOK_BACKGROUND_ID = "book";

export type BackgroundPlacement = { x: number; y: number; width: number; height: number };
export type BackgroundLevel = "book" | "chapter" | "page";

export type ResolvedBackground = {
  assetId: string;
  fit: BackgroundFit;
  opacity: number;
  scroll: BackgroundScroll;
  placement?: BackgroundPlacement;
};

export type PageBackground = ResolvedBackground & {
  id?: string;
  aboveGraph?: boolean;
  texture: string;
  pixels: readonly [number, number];
};

export function chapterBackgroundId(chapterId: string) {
  return scopedBackgroundId("ch", chapterId);
}

export function pageBackgroundId(pageId: string) {
  return scopedBackgroundId("pg", pageId);
}

function scopedBackgroundId(prefix: string, id: string) {
  const raw = `${prefix}_${id}`;
  if (raw.length <= 32 && isConfigId(raw)) return raw;
  const trimmed = `${prefix}_${id.replace(/[^a-z0-9_]/g, "").slice(0, 29)}`;
  return isConfigId(trimmed) ? trimmed : BOOK_BACKGROUND_ID;
}

export function resolveBackground(config: BackgroundConfig): ResolvedBackground {
  return {
    assetId: config.assetId,
    fit: config.fit ?? "cover",
    opacity: config.opacity ?? BG_DEFAULT_OPACITY,
    scroll: config.scroll ?? "fixed",
    ...(config.placement ? { placement: config.placement } : {}),
  };
}

export type BackgroundOwner = { background?: BackgroundConfig | null };

/** Page beats chapter beats book. null at the winning level means no image. */
export function backgroundSource(book: BackgroundConfig | undefined, chapter: BackgroundOwner, page?: BackgroundOwner): {
  level: BackgroundLevel;
  config?: BackgroundConfig;
} {
  if (page && page.background !== undefined) return { level: "page", config: page.background ?? undefined };
  if (chapter.background !== undefined) return { level: "chapter", config: chapter.background ?? undefined };
  return { level: "book", config: book };
}

/** undefined inherits. null is an explicit empty level. */
export function effectiveBackground(book: BackgroundConfig | undefined, chapter: BackgroundOwner, page?: BackgroundOwner) {
  const chosen = backgroundSource(book, chapter, page).config;
  return chosen ? resolveBackground(chosen) : undefined;
}

/** Fixed with no placement stays a 100% viewport image. Scroll defaults to the viewport width and the image aspect, at the top of the page. */
export function defaultScrollPlacement(pixels: readonly [number, number], viewportWidth: number): BackgroundPlacement {
  const width = viewportWidth;
  const height = Math.max(1, Math.round(width * pixels[1] / Math.max(1, pixels[0])));
  return { x: 0, y: 0, width, height };
}

export function layerPlacement(layer: BackgroundConfig, pixels: readonly [number, number], view: { width: number; height: number }): BackgroundPlacement {
  if (layer.placement) return layer.placement;
  if (layer.fit === "original") return { x: 0, y: 0, width: pixels[0], height: pixels[1] };
  if (layer.scroll === "scroll") return defaultScrollPlacement(pixels, view.width);
  return { x: 0, y: 0, width: view.width, height: view.height };
}

export function usedBackgroundIds(config: QuestConfig) {
  const ids = new Set<string>();
  if (config.background) ids.add(config.background.assetId);
  for (const campaign of config.campaigns) {
    for (const chapter of campaign.chapters) {
      if (chapter.background) ids.add(chapter.background.assetId);
      for (const page of chapter.pages) {
        if (page.backgroundLayers) for (const layer of page.backgroundLayers) ids.add(layer.assetId);
        else if (page.background) ids.add(page.background.assetId);
      }
    }
  }
  return [...ids];
}

export function backgroundTotalBytes(config: QuestConfig, files: Readonly<Record<string, Uint8Array>>, assetId: string, bytes: Uint8Array) {
  const ids = new Set(usedBackgroundIds(config));
  ids.add(assetId);
  let total = 0;
  const unique = new Set<Uint8Array>();
  for (const id of ids) {
    const file = id === assetId ? bytes : files[id];
    if (file) unique.add(canonicalBytes(unique, file));
  }
  for (const file of unique) total += file.byteLength;
  return total;
}

export function backgroundTotalError(bytes: number, site: SiteLocale = "zh_CN"): string | undefined {
  if (bytes <= BG_MAX_TOTAL) return undefined;
  return message(site, "background.total", { size: Math.ceil(bytes / 1024), limit: BG_MAX_TOTAL_MB });
}

export function backgroundFileError(bytes: Uint8Array, site: SiteLocale = "zh_CN"): string | undefined {
  if (!isPng(bytes)) return message(site, "background.png");
  if (bytes.byteLength > BG_MAX_BYTES) return message(site, "background.file", { size: Math.ceil(bytes.byteLength / 1024), limit: BG_MAX_MB });
  let size: readonly [number, number];
  try {
    size = pngSize(bytes);
  } catch {
    return message(site, "background.png");
  }
  if (!size[0] || !size[1]) return message(site, "background.png");
  if (size[0] > BG_MAX_EDGE || size[1] > BG_MAX_EDGE) {
    return message(site, "background.dimensions", { size: size.join("×") });
  }
  if (!decoded.has(bytes)) {
    try { decode(bytes, { checkCrc: true }); } catch { return message(site, "background.png"); }
    decoded.add(bytes);
  }
  return undefined;
}

export function toPageBackground(config: BackgroundConfig, pixels: readonly [number, number]): PageBackground {
  const resolved = resolveBackground(config);
  return { ...resolved, pixels, texture: `textures/tzgq/bg/${resolved.assetId}` };
}

/** Centered crop that fills the view. uv is in source pixels. */
export function coverCrop(pixels: readonly [number, number], view: readonly [number, number]) {
  const [imageWidth, imageHeight] = pixels;
  const [viewWidth, viewHeight] = view;
  const viewAspect = viewWidth / Math.max(1, viewHeight);
  const imageAspect = imageWidth / Math.max(1, imageHeight);
  const visibleWidth = imageAspect > viewAspect ? imageHeight * viewAspect : imageWidth;
  const visibleHeight = imageAspect > viewAspect ? imageHeight : imageWidth / viewAspect;
  const x = Math.max(0, Math.round((imageWidth - visibleWidth) / 2));
  const y = Math.max(0, Math.round((imageHeight - visibleHeight) / 2));
  const width = Math.max(1, Math.min(imageWidth - x, Math.round(visibleWidth)));
  const height = Math.max(1, Math.min(imageHeight - y, Math.round(visibleHeight)));
  return { uv: [x, y] as [number, number], uv_size: [width, height] as [number, number] };
}

const decoded = new WeakSet<Uint8Array>();

// Synchronous validation uses exact equality. The asynchronous packer indexes by SHA-256.
export function canonicalBytes(files: Iterable<Uint8Array>, bytes: Uint8Array) {
  for (const file of files) {
    if (file === bytes || (file.length === bytes.length && file.at(-1) === bytes.at(-1) && file.every((byte, i) => byte === bytes[i]))) return file;
  }
  return bytes;
}

export async function backgroundDigest(bytes: Uint8Array) {
  const hash = await crypto.subtle.digest("SHA-256", bytes.slice());
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, "0")).join("");
}

export function effectiveLayers(book: BackgroundConfig | undefined, chapter: BackgroundOwner,
  page?: BackgroundOwner & { backgroundLayers?: BackgroundLayer[] }): BackgroundLayer[] {
  if (page?.backgroundLayers) return page.backgroundLayers;
  const chosen = effectiveBackground(book, chapter, page);
  return chosen ? [{ ...chosen, id: "legacy", visible: true, aboveGraph: false }] : [];
}
