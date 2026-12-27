import { decodeTexture } from "../editor/textureAsset";
import type { TextureMetadata } from "../editor/nineSlice";
import { encodePNG } from "./png";
import type { UiControl } from "./jsonUi";

/**
 * A see-through quest canvas (docs/spec/glass-canvas.md). Only the canvas's own backing fades.
 * What lies behind it must let the game through as well.
 */
export const GLASS_SHELL = "textures/tzgq/btb_glass_shell";
/** The game darkens the whole screen behind a container: 0.4 on computers, but 0.75 where the screen sets nothing. */
export const GLASS_SCREEN_ALPHA = 0.4;

/** Keeps the chapter list as dark as it was under the shade of 0.75: 1 - 0.2 * 0.25 = 1 - (1 - x) * 0.6. */
const SIDEBAR_ALPHA = 0.917;

export const glassAlpha = (alpha: number, transparency: number) => Number((alpha * (1 - transparency / 100)).toFixed(4));

export type ShellHole = { left: number; top: number; right: number; bottom: number };

/** Fades the canvas of one page. BTB's shell lies under the whole book, so it gets a version with a hole. */
export function glassPage(page: UiControl, transparency: number, holed: boolean): UiControl {
  if (!transparency) return page;
  return { ...page, controls: page.controls?.map(group => {
    if (group.canvas_shade) return { ...group, canvas_shade: { ...group.canvas_shade, alpha: glassAlpha(Number(group.canvas_shade.alpha ?? 1), transparency) } };
    if (group.sidebar_shade) return { ...group, sidebar_shade: { ...group.sidebar_shade, alpha: SIDEBAR_ALPHA } };
    if (holed && group.shell) return { ...group, shell: { ...group.shell, texture: GLASS_SHELL } };
    return group;
  }) };
}

/** The panel's texels per GUI unit, and how many units its border takes. */
const SCALE = 2, BORDER = 3;
const CENTER = 2;

/** Draws the panel once around the canvas. Its flat parts stretch, so the picture stays small for any book size. */
export function glassShell(panel: Uint8Array, hole: ShellHole): { png: Uint8Array; metadata: TextureMetadata } {
  const source = decodeTexture(panel);
  const base = [hole.left + CENTER + hole.right, hole.top + CENTER + hole.bottom] as const;
  const width = base[0] * SCALE, height = base[1] * SCALE;
  const rgba = new Uint8Array(width * height * 4);
  const border = BORDER * SCALE;
  const from = (at: number, size: number, sourceSize: number) =>
    at < border ? at : at >= size - border ? sourceSize - (size - at) : sourceSize >> 1;
  const open = (at: number, before: number) => at >= before * SCALE && at < (before + CENTER) * SCALE;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (open(x, hole.left) && open(y, hole.top)) continue;
    const pixel = (from(y, height, source.height) * source.width + from(x, width, source.width)) * 4;
    rgba.set(source.rgba.subarray(pixel, pixel + 4), (y * width + x) * 4);
  }
  return { png: encodePNG(rgba, width, height), metadata: { base_size: base, nineslice_size: [hole.left, hole.top, hole.right, hole.bottom] } };
}
