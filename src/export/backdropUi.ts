import { BACKDROP_SCALE, DEFAULT_BRIGHTNESS, backdropTexture, type CanvasBlock } from "../skin/backdrop";
import type { UiControl } from "./jsonUi";

/** Covers the canvas of one page, or the whole sheet of the Blueprint skin, with a block. The drafting lines give way. */
export function backdropPage(page: UiControl, block: CanvasBlock | undefined): UiControl {
  if (!block) return page;
  const light = (block.brightness ?? DEFAULT_BRIGHTNESS) / 100;
  return { ...page, controls: page.controls?.filter(group => !group.canvas_grid).map(group => group.canvas_shade ? { ...group, canvas_shade: {
    ...group.canvas_shade, texture: backdropTexture(block.texture), tiled: true, tiled_scale: [BACKDROP_SCALE, BACKDROP_SCALE],
    color: [light, light, light], alpha: 1,
  } } : group) };
}
