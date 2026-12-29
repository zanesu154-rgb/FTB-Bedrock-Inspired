import type { SkinId } from "../skin/frames";
import { fullScreenOverlay, gate, overlayShield } from "./detailUi";
import { slotText } from "./editedUi";
import type { UiBinding, UiControl } from "./jsonUi";
import { encodePNG } from "./png";
import { DARK_HEADING } from "../skin/colors";

/** The page with the QR codes of the changes made in the game (docs/spec/ingame-editor.md §5). Mirrors edit/codePage.js. */
export const CODE_SLOTS = { page: 1, note: 2, next: 3, prev: 4, mode: 5, back: 6, rows: 10 } as const;
const MODULES = 101, ROWS = Math.ceil(MODULES / 2);
/** The game leaves a gap of one after every character of eight. */
const PITCH = 9, ROW = 4, WIDTH = Math.ceil(MODULES / 4) * PITCH;
/** Readers need four light modules around a code. The last character is not full, so the right side has more. */
const MARGIN = 9;
export const CODE_PAPER = [WIDTH + 2 * MARGIN, MODULES * 2 + 16] as const;
const PAGE = [366, 224] as const;
export const CODE_FONT = "Quests_RP/font/glyph_ED.png";
const PAPER = "textures/tzgq/code_paper";

type Group = Record<string, UiControl>;
const collection = "container_items";
const details: UiBinding = { binding_type: "collection_details", binding_collection_name: collection, binding_condition: "once" };
const place = (x: number, y: number, w: number | string, h: number | string, layer = 0): UiControl => ({ anchor_from: "top_left", anchor_to: "top_left", offset: [x, y], size: [w, h], layer });
const panel = (position: UiControl, controls: Group[]): UiControl => ({ ...position, type: "collection_panel", collection_name: collection, controls });

export function codesPage(skin: SkinId): UiControl {
  const x = CODE_PAPER[0] + 3 + 8, width = PAGE[0] - x - 8;
  const button = (name: "next" | "prev" | "mode" | "back", y: number): Group => ({ [`code_${name}`]: gate(`|${name}|`, 0, panel(place(x, y, width, 17, 3), [
    { back: { ...place(0, 0, "100%", "100%"), type: "image", texture: PAPER, color: [0.42, 0.42, 0.42], keep_ratio: false } },
    { caption: slotText(CODE_SLOTS[name], { ...place(1, 4, width - 2, 10, 2), color: [1, 1, 1], text_alignment: "center" }) },
    // Nothing to choose: the button fades.
    ...(name === "mode" ? [{ faded: gate("|mode_off|", 0, { ...place(0, 0, "100%", "100%", 4), type: "image", texture: PAPER, color: [0.776, 0.776, 0.776], alpha: 0.6, keep_ratio: false }) }] : []),
    { press: { ...place(0, 0, "100%", "100%", 5), type: "button", collection_index: CODE_SLOTS[name], bindings: [details],
      button_mappings: ["button.menu_select", "button.menu_ok"].map(from_button_id => ({ from_button_id, to_button_id: "button.container_auto_place", mapping_type: "pressed" })),
      sound_name: "random.click", consume_hover_events: true, hover_control: "highlight",
      controls: [{ highlight: { ...place(0, 0, "100%", "100%"), type: "image", texture: "textures/tzgq/start_hover", alpha: 0.3 } }] } },
  ])) });
  // The same row twice: the lower one, moved by one, fills the gaps the game leaves between characters.
  const rows = Array.from({ length: ROWS }, (_, row): Group[] => [1, 0].map(shift => ({ [`row_${row}_${shift}`]: {
    ...slotText(CODE_SLOTS.rows + row, { ...place(MARGIN + shift, 8 + row * ROW, WIDTH + PITCH, 10, shift ? 1 : 2), color: [1, 1, 1], shadow: false, text_alignment: "left" }), localize: false,
  } }))).flat();
  return {
    ...gate("|qr_page|", 0, { type: "collection_panel", collection_name: collection }), ...fullScreenOverlay(skin), layer: 900,
    controls: [
      { code_shield: overlayShield(skin) },
      { code_page: { type: "collection_panel", collection_name: collection, anchor_from: "center", anchor_to: "center", size: [...PAGE], layer: 10, controls: [
        { sheet: { ...place(0, 0, "100%", "100%"), type: "image", texture: PAPER, color: [0.776, 0.776, 0.776], keep_ratio: false } },
        { code: gate("|code|", 0, panel(place(3, 3, CODE_PAPER[0], CODE_PAPER[1], 1), [
          { paper: { ...place(0, 0, "100%", "100%"), type: "image", texture: PAPER, keep_ratio: false } }, ...rows,
        ])) },
        { code_title: { ...place(x, 8, width, 12, 3), type: "label", text: "tzgq.ui.edit_bring", localize: true, color: DARK_HEADING } },
        { code_number: slotText(CODE_SLOTS.page, { ...place(x, 22, width, 12, 3), color: DARK_HEADING }) },
        { code_note: slotText(CODE_SLOTS.note, { ...place(x, 38, width, 98, 3), color: DARK_HEADING, font_scale_factor: 0.8 }) },
        button("next", 141), button("prev", 161), button("mode", 181), button("back", 201),
      ] } },
    ],
  };
}

/** The font page, a white picture for the background, and nothing else. */
export function codeArt(): [string, Uint8Array][] {
  const side = 128, pixels = new Uint8Array(side * side * 4);
  for (let byte = 0; byte < 256; byte++) for (let y = 0; y < 4; y++) for (let x = 0; x < 8; x++) {
    const at = (((byte >> 4) * 8 + y) * side + (byte & 15) * 8 + x) * 4;
    pixels.fill(byte >> (y >> 1) * 4 + (x >> 1) & 1 ? 0 : 255, at, at + 3);
    pixels[at + 3] = 255;
  }
  return [[CODE_FONT, new Uint8Array(encodePNG(pixels, side, side))], [`Quests_RP/${PAPER}.png`, new Uint8Array(encodePNG(new Uint8Array(4 * 4 * 4).fill(255), 4, 4))]];
}
