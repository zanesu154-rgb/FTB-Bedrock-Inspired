import { BOUNTY_SLOT_LIMIT, boardSlots, rarityRibbon } from "../schema/bounty";
import type { BountyBoard } from "../schema/quest";
import { blueprintTexture } from "../skin/blueprint";
import { btbTexture } from "../skin/btb";
import type { SkinId } from "../skin/frames";
import { BOUNTY_FAILED_TEXTURE, bountyAssets, box, button, goalTooltip, image, keyed, label, panel, texture } from "./bountyUi";
import { bound, offerKey, scrollBar, signsPort, slotThresholds, timeWidths, unlockKey } from "./bountySigns";
import type { UiControl } from "./jsonUi";
import type { LangPack } from "../schema/lang";
import { NORMALIZED_HOVER } from "./statusBadge";
import { TOOLTIP_MAX_WIDTH } from "./tooltipText";

type Color = [number, number, number];
type Group = Record<string, UiControl>;

/** Blueprint draws its bounty board as work orders (docs/spec/blueprint-board.md), from the data of the signs. */
export const cardBoard = (skin: SkinId) => skin === "blueprint";

const GAP = 6, SIDE = 8;
/** Room for the scroll bar on the right. */
const RIGHT = scrollBar + 4;
/** A row's height is a share of the board's width. It always has room for a name and three lines, and four rows fit a computer. */
const ROW_SHARE = 16.3, ROW_MIN = 64, ROW_MAX = 86;
const FOOT = 13;
/** The cell of the picture, as a share of the card's width. */
const CELL = 18, ICON = 13;
/** Kept free on the right for the exclamation mark. */
const URGENCY = 16;
const SMALL = 0.8;
const BADGE = 8;

const white: Color = [1, 1, 1], grey: Color = [0.73, 0.75, 0.79];
const yellow: Color = [1, 0.784, 0.29], red: Color = [1, 0.48, 0.43];

/** The same places in numbers, for the editor's own list and for measuring names. */
export function cardLayout(width: number) {
  const row = Math.min(ROW_MAX, Math.max(ROW_MIN, width * ROW_SHARE / 100)), card = width / 2 - (SIDE + RIGHT + GAP) / 2;
  return {
    width: card, height: row - GAP, nameWidth: card * (1 - CELL / 100) - 6 - URGENCY,
    at: (index: number) => ({ x: index % 2 ? SIDE + card + GAP : SIDE, y: GAP + Math.floor(index / 2) * row }),
    contentHeight: (count: number) => Math.ceil(count / 2) * row,
  };
}

const corner = (control: UiControl, anchor: string): UiControl => ({ ...control, anchor_from: anchor, anchor_to: anchor });
const small = (control: UiControl, color = grey): UiControl => ({ ...control, font_scale_factor: SMALL, color });

function card(board: BountyBoard, position: number, metadataStart: number, tooltipWidth: number, place: UiControl, language?: LangPack): UiControl {
  const slot = position + 1, status = metadataStart + position, offer = status + BOUNTY_SLOT_LIMIT;
  const right = position % 2 === 1, low = position > 1;
  const threshold = slotThresholds(board)[position - board.slots];
  const inside = "100% - 2px";
  const text = `${CELL}% + 6px`, textWidth = `${100 - CELL}% - ${6 + URGENCY}px`;
  const above = `100% - ${FOOT}px`;
  const cell = (height: string): Group[] => [
    { cell: image(btbTexture("btn_default"), 0, 0, `${CELL}%`, height, 2) },
  ];
  const badge = (name: string, art: string, marker: string): Group => ({ [name]: keyed(slot, corner(image(art, -5, -3, BADGE, BADGE, 6), "bottom_right"), marker) });
  // The status stands left of its badge. The clock stands before its time, whose width the script measures.
  const statusLine = (tone: string, state: string, color: Color): Group => ({ [`status_${tone}`]: keyed(slot, panel({
    ...box(0, 0, "100%", "100%"), layer: 5, controls: ([["plain", 5], ["badged", 5 + BADGE + 3]] as const).map(([kind, space]) => ({ [`status_${kind}`]: keyed(slot, corner(panel({
      ...box(-space, -3, "55%", 8), controls: [
        { status: bound(status, NORMALIZED_HOVER, { ...box(0, 0, "100%", 8), color, text_alignment: "right", font_scale_factor: SMALL }) },
      ],
    }), "bottom_right"), `|${kind}|`) })),
  }), `|bty:${state}|`) });
  const frame = (tone: string, state: string): Group => ({ [`frame_${tone}`]: keyed(slot, image(blueprintTexture(`frame_${tone}` as "frame_active"), 1, 1, inside, inside, 9), `|bty:${state}|`) });
  const waiting = (key: string, more: Group[]): UiControl => panel({ ...box(text, "50% - 10px", textWidth, 22), layer: 5, controls: [
    { sign_state: { ...label(key, 0, 0, "100%"), color: [0.64, 0.67, 0.71] } }, ...more,
  ] });
  return panel({ ...place, layer: 1, allow_clipping: false, controls: [
    { order: keyed(slot, panel({ ...box(0, 0, "100%", "100%"), layer: 0, controls: [
      { paper: image(btbTexture("panel_bg"), 0, 0, "100%", "100%", 1) },
      ...cell(above),
      { foot_line: image(blueprintTexture("line"), 0, above, "100%", 1, 3) },
      { sign_name: bound(offer, offerKey("name"), { layer: 5, ...box(text, 5, textWidth, 10), color: white, text_alignment: "left" }) },
      { sign_about: bound(offer, offerKey("about"), { layer: 5, ...box(text, 17, textWidth, 24), color: grey, text_alignment: "left", font_scale_factor: SMALL }) },
      { sign_foot: bound(offer, offerKey("foot"), { layer: 5, ...corner(box(6, -3, "60%", 8), "bottom_left"), color: grey, text_alignment: "left", font_scale_factor: SMALL }) },
    ] }), "|bty:") },
    ...Object.keys(rarityRibbon).map((rarity): Group => ({ [`rarity_${rarity}`]:
      keyed(slot, image(blueprintTexture(`rarity_${rarity as keyof typeof rarityRibbon}`), 1, 1, 2, inside, 8), `|rar:${rarity}|`) })),
    { offer_icon: texture(8 + slot, corner(image("textures/tzgq/start_concealed_hidden", `${(CELL - ICON) / 2}% + 1px`, -(FOOT - 1) / 2, `${ICON}%`, "100%x", 4), "left_middle")) },
    ...["red", "orange"].map((urgency): Group => ({ [`urg_${urgency}`]: keyed(slot,
      corner(image(bountyAssets + `icon_exclamation_point_${urgency}`, -7, -(FOOT - 1) / 2, 6, 22, 6), "right_middle"), `|urg:${urgency}|`) })),
    { failed_shade: keyed(slot, { ...image(blueprintTexture("shade"), 3, 1, "100% - 4px", `100% - ${FOOT + 1}px`, 7), alpha: 0.55 }, "|bty:failed|") },
    statusLine("offered", "offered", grey),
    statusLine("active", "active", yellow),
    statusLine("ready", "ready", red),
    statusLine("failed", "failed", red),
    badge("failed", BOUNTY_FAILED_TEXTURE, "|st:failed|"),
    badge("submit", "textures/tzgq/start_badge_complete", "|st:submit|"),
    badge("ready", "textures/tzgq/start_badge_claimable", "|st:ready|"),
    ...timeWidths.map((width): Group => ({ [`timed_${width}`]: keyed(slot, corner(image("textures/ui/timer",
      -(5 + width * SMALL + 2), -3, BADGE, BADGE, 6), "bottom_right"), `|clock:${width}|`) })),
    frame("active", "active"),
    frame("ready", "ready"),
    // Cooling down and locked slots: an empty order with a barrier, and what it waits for.
    { empty: keyed(slot, panel({ ...box(0, 0, "100%", "100%"), layer: 0, controls: [
      { paper: { ...image(btbTexture("panel_bg"), 0, 0, "100%", "100%", 1), alpha: 0.55 } },
      { cell_line: image(blueprintTexture("line"), `${CELL}%`, 1, 1, inside, 2) },
      { barrier: corner(image(bountyAssets + "barrier", `${(CELL - ICON) / 2}% + 1px`, 0, `${ICON}%`, "100%x", 4), "left_middle") },
    ] }), "|barrier|") },
    { refill: keyed(slot, waiting("tzgq.ui.bounty_refilling", [
      { clock: image("textures/ui/timer", 0, 12, BADGE, BADGE, 5) },
      { refill_timer: bound(status, NORMALIZED_HOVER, { ...box(BADGE + 3, 12, `100% - ${BADGE + 3}px`, 8), color: grey, text_alignment: "left", font_scale_factor: SMALL }) },
    ]), "|slot_empty|") },
    ...(threshold === undefined ? [] : [{ reputation_locked: keyed(slot, waiting("tzgq.ui.locked", [
      { need: small({ ...label(unlockKey(threshold), 0, 12, "100%"), size: ["100%", 8] }) },
    ]), "|rep_locked|") }]),
    { select: { ...button(slot, 0, 0, "100%", "100%", [
      { highlight: panel({ ...box(0, 0, "100%", "100%"), allow_clipping: false, controls: [
        { face: { ...image("textures/tzgq/start_hover", 1, 1, inside, inside), alpha: 0.12 } },
        { goal_tooltip: goalTooltip(board.pools.flatMap(pool => pool.bounties), offer, right ? -4 : "100% + 4px",
          low ? "100%" : 0, low, tooltipWidth, language, right) },
      ] }) },
    ], "|bty:"), layer: 10 } },
  ] });
}

/** The orders, two in a row, in a list that scrolls. */
export function bountyCards(board: BountyBoard, metadataStart: number, innerWidth: number, index: number, language?: LangPack): { port: Group; content: UiControl } {
  const count = Math.min(BOUNTY_SLOT_LIMIT, boardSlots(board));
  const rows = Math.ceil(count / 2), share = 100 / rows;
  const tooltipWidth = Math.min(TOOLTIP_MAX_WIDTH, Math.floor(innerWidth / 2 - 16));
  const half = (SIDE + RIGHT + GAP) / 2;
  const place = (position: number): UiControl => box(position % 2 ? `50% + ${SIDE + GAP - half}px` : SIDE, `${share * Math.floor(position / 2)}% + ${GAP}px`, `50% - ${half}px`, `${share}% - ${GAP}px`);
  return {
    port: signsPort(index, box(0, 0, "100%", "100%")),
    content: {
      ...box(0, 0, 1, 1), size: ["100%", `${Number((rows * ROW_SHARE).toFixed(2))}%x`], min_size: ["100%", rows * ROW_MIN], max_size: ["100%", rows * ROW_MAX],
      type: "collection_panel", collection_name: "container_items",
      controls: Array.from({ length: count }, (_, position): Group => ({ [`bounty_slot_${position + 1}`]: card(board, position, metadataStart, tooltipWidth, place(position), language) })),
    },
  };
}
