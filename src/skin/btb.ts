import type { TextureMetadata } from "../editor/nineSlice";

export const BTB_TEXTURES = {
  fullscreen_bg: 1,
  panel_bg: 3,
  drawer_bg: [0, 2, 2, 2],
  drawer_opaque: 0,
  btn_default: 3,
  btn_hover: 3,
  btn_pressed: 3,
  drawer_toggle_open: 0,
  drawer_toggle_close: 0,
} satisfies Record<string, TextureMetadata["nineslice_size"]>;

export type BtbPart = keyof typeof BTB_TEXTURES;
export const BTB_PARTS = Object.keys(BTB_TEXTURES) as BtbPart[];
export const btbFile = (part: BtbPart) => `skin/btb/btb_${part}`;
export const btbTexture = (part: BtbPart) => `textures/tzgq/btb_${part}`;
export const BTB_CLOSE = "textures/ui/close_button_default_light";
export const BTB_CHECK = "textures/ui/realms_slot_check";
export const BTB_ERROR = "textures/ui/realms_red_x";

export function btbMetadata(part: BtbPart): TextureMetadata {
  const base_size = part === "drawer_opaque" ? [1, 1] as const : part.startsWith("drawer_toggle") ? [8, 16] as const : [16, 16] as const;
  return { base_size, nineslice_size: BTB_TEXTURES[part] };
}
