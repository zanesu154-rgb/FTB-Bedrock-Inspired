import { BTB_PARTS, btbFile, btbMetadata, btbTexture, type BtbPart } from "./btb";
import { canvasBlock, type CanvasBlock } from "./backdrop";
import type { SkinId } from "./frames";
import type { TextureMetadata } from "../editor/nineSlice";

/** The Blueprint skin (docs/spec/blueprint-skin.md): chapters on the left, a strip of tools on the right. */
export const BLUEPRINT_SIDE = 96;
/** One unit of it is the divider, so a tool is as wide as it is high. */
export const BLUEPRINT_TOOLS = 19;
export const BLUEPRINT_TOOL = 18;
/** Below the campaign's name and the close button, which stay clear of a phone's rounded corners. */
export const BLUEPRINT_HEAD = 22;

/** How much of the paper shows through the columns, in percent. */
export const BLUEPRINT_SIDE_CLEAR = 40;
export const BLUEPRINT_TOOLS_CLEAR = 25;
/** The canvas transparency of a project that sets none. */
export const BLUEPRINT_CLEAR = 15;

/** Where the n-th figure of a bounty board stands in the left column. */
export const blueprintRow = (index: number) => BLUEPRINT_HEAD + 4 + index * 28;

export const BLUEPRINT_TOOL_NAMES = ["close", "back", "list", "claim_all", "prev", "next"] as const;
export type BlueprintTool = typeof BLUEPRINT_TOOL_NAMES[number];
type BlueprintPart = "side" | "canvas" | "line" | "grid" | `tool_${BlueprintTool}`
  | "shade" | "frame_active" | "frame_ready" | `rarity_${"common" | "uncommon" | "rare" | "epic" | "legend"}`;
export const blueprintTexture = (part: BlueprintPart) => `textures/tzgq/blueprint_${part}`;

/** BTB's panels and buttons are shared: the pack keeps their names and gets this skin's pictures. */
const shared: readonly BtbPart[] = ["panel_bg", "btn_default", "btn_hover", "btn_pressed"];
const own: readonly BlueprintPart[] = ["side", "canvas", "line", "grid", "shade", "rarity_common", "rarity_uncommon", "rarity_rare", "rarity_epic", "rarity_legend", ...BLUEPRINT_TOOL_NAMES.map(name => `tool_${name}` as const)];

type Canvas = { canvasTransparency?: number; canvasBlock?: CanvasBlock };
/** How far the canvas lets the game through, in percent. The journal has no canvas. A block is solid until the author says otherwise. */
export const defaultClear = (config: Canvas, skin: SkinId) => skin === "blueprint" && !canvasBlock(config, skin) ? BLUEPRINT_CLEAR : 0;
export const canvasClear = (config: Canvas, skin: SkinId) =>
  skin === "journal" ? 0 : config.canvasTransparency ?? defaultClear(config, skin);

export type SkinPart = { file: string; texture: string; pixels: readonly [number, number]; metadata: TextureMetadata };

const btbPart = (part: BtbPart): SkinPart => ({
  file: btbFile(part), texture: btbTexture(part), metadata: btbMetadata(part),
  pixels: part === "drawer_opaque" ? [1, 1] : part.startsWith("drawer_toggle") ? [16, 32] : [32, 32],
});
const plain = (width: number, height = width): TextureMetadata => ({ base_size: [width, height], nineslice_size: 0 });

/** The pictures a skin adds to the pack besides the shared template. */
export function skinParts(skin: SkinId): SkinPart[] {
  if (skin === "btb") return BTB_PARTS.map(btbPart);
  if (skin !== "blueprint") return [];
  return [
    ...shared.map((part): SkinPart => ({ file: `skin/blueprint/${part}`, texture: btbTexture(part), pixels: [32, 32],
      metadata: { base_size: [16, 16], nineslice_size: part === "btn_hover" || part === "btn_pressed" ? 2 : 1 } })),
    ...(["frame_active", "frame_ready"] as const).map((part): SkinPart => ({ file: `skin/blueprint/${part}`, texture: blueprintTexture(part), pixels: [32, 32],
      metadata: { base_size: [16, 16], nineslice_size: 1 } })),
    ...own.map((part): SkinPart => {
      const units = part === "grid" ? 64 : part.startsWith("tool_") ? 12 : 1;
      const pixels = part === "grid" ? 64 : part.startsWith("tool_") ? 96 : 2;
      return { file: `skin/blueprint/${part}`, texture: blueprintTexture(part), pixels: [pixels, pixels], metadata: plain(units) };
    }),
  ];
}
export const scrollThumbPart = () => btbPart("btn_default");
