import { decode } from "fast-png";
import type { UiControl } from "./jsonUi";
import { encodePNG } from "./png";

export const MAX_SEQUENCE_FRAMES = 16;
export const MAX_SEQUENCE_FRAME_SIZE = 64;
export const SEQUENCE_FPS = 1;

/**
 * Icon sequence source kinds:
 * - "entity_variants": multi-variant entities (implemented in PR #67)
 * - "item_family": tag-based block/item families (reserved)
 * - "multi_target": multi-target OR conditions (reserved)
 */
export type IconSequenceSourceKind = "entity_variants" | "item_family" | "multi_target";

export type IconFrameSource =
  | { kind: "texture"; texture: string }
  | { kind: "png"; bytes: Uint8Array };

export type IconSequence = {
  /** Stable key for deduplication and strip filename (e.g. entity_villager_v2). */
  key: string;
  /** Source category for the sequence (reserved for item_family / multi_target). */
  source?: IconSequenceSourceKind;
  /** Ordered frames: length === 1 exports static image; length >= 2 exports horizontal flip_book strip. */
  frames: readonly IconFrameSource[];
};

export type IconStripMeta = {
  texture: string;
  frameCount: number;
  frameSize: number;
};

export type IconStripRegistry = ReadonlyMap<string, IconStripMeta>;

export type ResolvedStrip = IconStripMeta & {
  key: string;
  png: Uint8Array;
  truncated: boolean;
  originalCount: number;
};

export type UsedFlipAnimations = Map<string, { frameCount: number; frameSize: number }>;

export function stripKeyForReleaseId(id: string): string {
  return `${id.startsWith("entity:") ? "entity_" : ""}${id.slice(id.lastIndexOf(":") + 1)}`;
}

export function stripTexturePath(key: string): string {
  return `textures/tzgq/strips/${key}`;
}

export function flipBookAnimName(frameCount: number, frameSize: number): string {
  return `tzgq_flip_${frameCount}_${frameSize}`;
}

export function flipBookAnimation(frameCount: number, frameSize: number): Record<string, unknown> {
  return {
    anim_type: "flip_book",
    initial_uv: [0, 0],
    frame_count: frameCount,
    frame_step: frameSize,
    fps: SEQUENCE_FPS,
    reversible: false,
    easing: "linear",
  };
}

function toRgba(bytes: Uint8Array): { width: number; height: number; rgba: Uint8Array } {
  const decoded = decode(bytes);
  const { width, height, channels, depth, data } = decoded;
  const scale = depth === 16 ? 257 : 1;
  const rgba = new Uint8Array(width * height * 4);
  const palette = decoded.palette;
  for (let i = 0; i < width * height; i++) {
    const out = i * 4;
    if (palette && channels === 1) {
      const entry = palette[data[i]] ?? [0, 0, 0, 255];
      rgba[out] = entry[0] ?? 0;
      rgba[out + 1] = entry[1] ?? 0;
      rgba[out + 2] = entry[2] ?? 0;
      rgba[out + 3] = entry[3] ?? 255;
    } else if (channels === 4) {
      rgba[out] = Math.floor(data[i * 4] / scale);
      rgba[out + 1] = Math.floor(data[i * 4 + 1] / scale);
      rgba[out + 2] = Math.floor(data[i * 4 + 2] / scale);
      rgba[out + 3] = Math.floor(data[i * 4 + 3] / scale);
    } else if (channels === 3) {
      rgba[out] = Math.floor(data[i * 3] / scale);
      rgba[out + 1] = Math.floor(data[i * 3 + 1] / scale);
      rgba[out + 2] = Math.floor(data[i * 3 + 2] / scale);
      rgba[out + 3] = 255;
    } else if (channels === 2) {
      const v = Math.floor(data[i * 2] / scale);
      rgba[out] = v;
      rgba[out + 1] = v;
      rgba[out + 2] = v;
      rgba[out + 3] = Math.floor(data[i * 2 + 1] / scale);
    } else {
      const v = Math.floor(data[i] / scale);
      rgba[out] = v;
      rgba[out + 1] = v;
      rgba[out + 2] = v;
      rgba[out + 3] = 255;
    }
  }
  return { width, height, rgba };
}

function blitSquareFrame(
  src: { width: number; height: number; rgba: Uint8Array },
  dst: Uint8Array,
  dstWidth: number,
  xOffset: number,
  frameSize: number,
) {
  const scale = Math.min(frameSize / src.width, frameSize / src.height);
  const drawW = Math.max(1, Math.round(src.width * scale));
  const drawH = Math.max(1, Math.round(src.height * scale));
  const padX = Math.floor((frameSize - drawW) / 2);
  const padY = Math.floor((frameSize - drawH) / 2);
  for (let dy = 0; dy < drawH; dy++) {
    const sy = Math.min(src.height - 1, Math.floor((dy * src.height) / drawH));
    for (let dx = 0; dx < drawW; dx++) {
      const sx = Math.min(src.width - 1, Math.floor((dx * src.width) / drawW));
      const si = (sy * src.width + sx) * 4;
      const di = ((padY + dy) * dstWidth + (xOffset + padX + dx)) * 4;
      dst[di] = src.rgba[si];
      dst[di + 1] = src.rgba[si + 1];
      dst[di + 2] = src.rgba[si + 2];
      dst[di + 3] = src.rgba[si + 3];
    }
  }
}

/**
 * Stitches a multi-frame PNG IconSequence into a horizontal strip PNG.
 * Returns undefined for single-frame sequences (no strip generated).
 */
// Strips are rebuilt on every preview refresh from the same frame buffers; reuse them.
const stripCache = new WeakMap<Uint8Array, Map<string, ResolvedStrip | undefined>>();

export function buildIconStrip(sequence: IconSequence): ResolvedStrip | undefined {
  const first = sequence.frames.find((frame): frame is { kind: "png"; bytes: Uint8Array } => frame.kind === "png")?.bytes;
  if (!first) return renderIconStrip(sequence);
  const signature = `${sequence.key}|${sequence.frames.length}`;
  let byKey = stripCache.get(first);
  if (!byKey) stripCache.set(first, byKey = new Map());
  if (byKey.has(signature)) {
    const cached = byKey.get(signature);
    const sameFrames = cached === undefined || cachedFrames.get(cached)?.every((bytes, index) => {
      const frame = sequence.frames[index];
      return frame?.kind === "png" && frame.bytes === bytes;
    });
    if (sameFrames) return cached;
  }
  const strip = renderIconStrip(sequence);
  byKey.set(signature, strip);
  if (strip) cachedFrames.set(strip, sequence.frames.map(frame => frame.kind === "png" ? frame.bytes : new Uint8Array()));
  return strip;
}

const cachedFrames = new WeakMap<ResolvedStrip, Uint8Array[]>();

function renderIconStrip(sequence: IconSequence): ResolvedStrip | undefined {
  const pngFrames = sequence.frames.filter((frame): frame is { kind: "png"; bytes: Uint8Array } => frame.kind === "png");
  if (pngFrames.length < 2) return undefined;
  const originalCount = pngFrames.length;
  const truncated = originalCount > MAX_SEQUENCE_FRAMES;
  const active = truncated ? pngFrames.slice(0, MAX_SEQUENCE_FRAMES) : pngFrames;
  const decoded = active.map(frame => toRgba(frame.bytes));
  const maxDim = Math.max(...decoded.map(img => Math.max(img.width, img.height)));
  const frameSize = Math.max(1, Math.min(MAX_SEQUENCE_FRAME_SIZE, maxDim));
  const frameCount = decoded.length;
  const stripWidth = frameCount * frameSize;
  const stripRgba = new Uint8Array(stripWidth * frameSize * 4);
  for (let i = 0; i < frameCount; i++) {
    blitSquareFrame(decoded[i], stripRgba, stripWidth, i * frameSize, frameSize);
  }
  const png = encodePNG(stripRgba, stripWidth, frameSize);
  return {
    key: sequence.key,
    texture: stripTexturePath(sequence.key),
    png,
    frameCount,
    frameSize,
    truncated,
    originalCount,
  };
}

export function singleIconSequence(texture: string): IconSequence {
  return { key: texture, frames: [{ kind: "texture", texture }] };
}

/**
 * Unified icon rendering entry for quest nodes, detail targets, rewards, choice options,
 * chapter sidebar/drawer rows, and modals.
 * - Single-frame: emits plain image control (no uv / uv_size / anims).
 * - Multi-frame (registered in strips): emits strip image control with flip_book uv animation.
 */
export function resolveIconControl(
  sequence: IconSequence | string,
  boxSpec: UiControl,
  strips?: IconStripRegistry,
  usedAnims?: UsedFlipAnimations,
  trailing?: Partial<UiControl>,
): UiControl {
  const texture = typeof sequence === "string"
    ? sequence
    : sequence.frames[0]?.kind === "texture"
      ? sequence.frames[0].texture
      : stripTexturePath(sequence.key);
  const strip = typeof sequence === "string"
    ? strips?.get(sequence)
    : sequence.frames.length >= 2
      ? strips?.get(sequence.key) ?? strips?.get(stripTexturePath(sequence.key))
      : strips?.get(texture);
  if (!strip || strip.frameCount < 2) {
    return { ...boxSpec, type: "image", texture, ...trailing };
  }
  const animName = flipBookAnimName(strip.frameCount, strip.frameSize);
  usedAnims?.set(animName, { frameCount: strip.frameCount, frameSize: strip.frameSize });
  return {
    ...boxSpec,
    type: "image",
    texture: strip.texture,
    ...trailing,
    uv_size: [strip.frameSize, strip.frameSize],
    uv: `@chest.${animName}`,
    disable_anim_fast_forward: true,
    keep_ratio: true,
  };
}
