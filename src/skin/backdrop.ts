import blocks from "./backdropBlocks.generated.json";
import type { SkinId } from "./frames";

/** A vanilla block tiled over the quest canvas (docs/spec/block-backdrop.md). */
export type CanvasBlock = { texture: string; brightness?: number };
export type BackdropBlock = { block: string; face?: "top" | "bottom" | "side" | "front" };

/** The pictures on offer, by their name under textures/blocks/. Written by scripts/backdrop-blocks.ts. */
export const BACKDROP_BLOCKS = blocks as Record<string, BackdropBlock>;
export const DEFAULT_BRIGHTNESS = 40;
/** GUI units per texel. The game loads its worlds behind dirt drawn at the same size. */
export const BACKDROP_SCALE = 2;

export const isBackdrop = (texture: string) => Object.hasOwn(BACKDROP_BLOCKS, texture);
export const backdropTexture = (texture: string) => `textures/blocks/${texture}`;

/** The block a skin shows. BTB and the journal keep the choice without using it. */
export const canvasBlock = (config: { canvasBlock?: CanvasBlock }, skin: SkinId) =>
  skin === "adrift" || skin === "blueprint" ? config.canvasBlock : undefined;
