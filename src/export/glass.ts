import { decodeTexture } from "../editor/textureAsset";
import type { TextureMetadata } from "../editor/nineSlice";
import { encodePNG } from "./png";
import type { UiControl } from "./jsonUi";

/**
 * A see-through quest canvas (docs/spec/glass-canvas.md). Only the canvas's own backing fades.
 * What lies behind it must let the game through as well.
 */
export const GLASS_SHELL = "textures/tzgq/btb_glass_shell";
export const GLASS_PANE = "textures/tzgq/btb_glass_pane";
/** The game darkens the whole screen behind a container: 0.4 on computers, but 0.75 where the screen sets nothing. */
export const GLASS_SCREEN_ALPHA = 0.4;

/** Keeps the chapter list as dark as it was under the shade of 0.75: 1 - 0.2 * 0.25 = 1 - (1 - x) * 0.6. */
const SIDEBAR_ALPHA = 0.917;

export const glassAlpha = (alpha: number, transparency: number) => Number((alpha * (1 - transparency / 100)).toFixed(4));

export type ShellHole = { left: number; top: number; right: number; bottom: number };

/** The panel's texels per GUI unit, and how many units its border takes. */
const SCALE = 2, BORDER = 3;
const CENTER = 2;

const shorter = (length: number | string): number | string => typeof length === "number" ? length - BORDER * 2
  : /^100% - \d+px$/.test(length) ? `100% - ${Number(length.slice(7, -2)) + BORDER * 2}px` : `${length} - ${BORDER * 2}px`;

/** The pane alone. The engraved rim around it is part of the shell and stays solid. */
function pane(shade: UiControl): UiControl {
  const [x, y] = shade.offset as [number, number], [width, height] = shade.size as [number | string, number | string];
  return { ...shade, texture: GLASS_PANE, offset: [x + BORDER, y + BORDER], size: [shorter(width), shorter(height)] };
}

/** Fades the canvas of one page. BTB's shell lies under the whole book, so it gets a version with a hole. */
export function glassPage(page: UiControl, transparency: number, holed: boolean): UiControl {
  if (!transparency) return page;
  return { ...page, controls: page.controls?.map(group => {
    if (group.canvas_shade) return { ...group, canvas_shade: { ...(holed ? pane(group.canvas_shade) : group.canvas_shade), alpha: glassAlpha(Number(group.canvas_shade.alpha ?? 1), transparency) } };
    if (group.sidebar_shade) return { ...group, sidebar_shade: { ...group.sidebar_shade, alpha: SIDEBAR_ALPHA } };
    if (holed && group.shell) return { ...group, shell: { ...group.shell, texture: GLASS_SHELL } };
    return group;
  }) };
}

/** Draws the panel around the canvas, with the canvas's own rim. The flat parts stretch, so the picture stays small for any book size. */
export function glassShell(panel: Uint8Array, canvas: ShellHole): { png: Uint8Array; pane: Uint8Array; metadata: TextureMetadata } {
  const source = decodeTexture(panel);
  const hole = { left: canvas.left + BORDER, top: canvas.top + BORDER, right: canvas.right + BORDER, bottom: canvas.bottom + BORDER };
  const base = [hole.left + CENTER + hole.right, hole.top + CENTER + hole.bottom] as const;
  const width = base[0] * SCALE, height = base[1] * SCALE;
  const rgba = new Uint8Array(width * height * 4);
  const border = BORDER * SCALE;
  const from = (at: number, size: number, sourceSize: number) =>
    at < border ? at : at >= size - border ? sourceSize - (size - at) : sourceSize >> 1;
  const texel = (x: number, y: number) => source.rgba.subarray((y * source.width + x) * 4, (y * source.width + x) * 4 + 4);
  const rimWidth = (CENTER + BORDER * 2) * SCALE, rimHeight = rimWidth;
  const open = (at: number, before: number) => at >= before * SCALE && at < (before + CENTER) * SCALE;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (open(x, hole.left) && open(y, hole.top)) continue;
    const outer = texel(from(x, width, source.width), from(y, height, source.height));
    const rimX = x - canvas.left * SCALE, rimY = y - canvas.top * SCALE;
    const onCanvas = rimX >= 0 && rimX < rimWidth && rimY >= 0 && rimY < rimHeight;
    const rim = onCanvas ? texel(from(rimX, rimWidth, source.width), from(rimY, rimHeight, source.height)) : outer;
    // The rim's corners are cut out; the panel shows there.
    rgba.set(rim[3] ? rim : outer, (y * width + x) * 4);
  }
  const flat = new Uint8Array(4 * 4);
  for (let i = 0; i < 4; i++) flat.set(texel(source.width >> 1, source.height >> 1), i * 4);
  return { png: encodePNG(rgba, width, height), pane: encodePNG(flat, 2, 2), metadata: { base_size: base, nineslice_size: [hole.left, hole.top, hole.right, hole.bottom] } };
}
