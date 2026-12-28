import { BOUNTY_SLOT_LIMIT, boardSlots, bountyPage } from "../schema/bounty";
import type { BountyBoard } from "../schema/quest";
import { darkSkin, type SkinId } from "../skin/frames";
import { active, bountyAssets as assets, boardLength, box, button, closeHighlight, costTooltip, details, goalTooltip, hover, image, keyed, label, panel, rerollPrice, rerollPrices, texture, view, BOUNTY_FAILED_TEXTURE } from "./bountyUi";
import { hasTag } from "./detailUi";
import type { LangPack } from "../schema/lang";
import { TOOLTIP_MAX_WIDTH } from "./tooltipText";
import type { UiControl } from "./jsonUi";
import { NORMALIZED_HOVER } from "./statusBadge";
import { subtractAll } from "./uiExpression";

type Color = [number, number, number];
type Group = Record<string, UiControl>;

/** The default skin draws its bounty board as signs (docs/spec/bounty-signs.md). BTB and the journal have boards of their own. */
export const signBoard = (skin: SkinId) => !darkSkin(skin) && skin !== "journal";
export const signsContent = (index: number) => `bounty_signs_${index}`;

/** Pale planks take dark ink, dark planks take white with a shadow. */
const darkWoods = new Set(["spruce", "jungle", "warped", "mangrove", "dark_oak", "crimson"]);
export const signInk = (wood: string) => darkWoods.has(wood) ? "light" : "dark";
const inks: Record<"dark" | "light", { color: Color; shadow: boolean }> = {
  dark: { color: [0.2, 0.13, 0.05], shadow: false }, light: { color: [1, 1, 1], shadow: true },
};
/** Drawn by the site owner; the nine-slice border is 4 pixels on every side. */
export const signAssets = ["sign_button", "sign_button_hover", "sign_button_pressed", "sign_button_disabled", "sign_plate"]
  .flatMap(name => [`bounty/${name}.png`, `bounty/${name}.json`]);
/** Widths of the times a sign can show, from "5s" to "23h 59m". */
export const timeWidths = [12, 18, 28, 34, 40];
const shade = "textures/ui/Black";
export const scrollBar = 6;

/** Each slot past the first ones opens at a reputation, lowest first. */
export const slotThresholds = (board: Pick<BountyBoard, "reputation">) =>
  (board.reputation?.unlocks ?? []).flatMap(unlock => Array<number>(unlock.slots ?? 0).fill(unlock.at)).sort((a, b) => a - b);
export const unlockKey = (at: number) => `tzgq.bounty.unlock.${at}`;
export const signKey = (id: string, part: "name" | "about" | "rarity" | "foot") => `tzgq.bounty.sign.${id}.${part}`;

/**
 * Two hanging signs side by side make one 30-texel card; two cards share a row. The scale is the largest that
 * fits the width and still shows two rows. Also lays out the editor's board, so both always agree.
 */
export function signLayout(width: number, height: number, count: number) {
  const column = Math.floor((width - scrollBar) / 2);
  const s = Math.max(3, Math.floor(4 * Math.min((column - 6) / 30, (height - 6) / 32)) / 4);
  const row = 16 * s + 4;
  // Text grows with the planks: 1x on phones, 1.5x on the desktop book.
  const font = s >= 7 ? 1.5 : s >= 5.5 ? 1.25 : 1;
  const nameY = 6 * s + 4;
  const statusY = 16 * s - 4 - 10 * font;
  const line = 8 * font;
  const aboutY = nameY + 11 * font;
  // Whole units, so the border of the plate stays even.
  const plateHeight = Math.round(11 * font);
  const plate = { x: Math.round(2.4 * s), y: 16 * s - 4 - plateHeight, width: Math.round(8.6 * s), height: plateHeight };
  const icon = plate.y - 6 * s - 6;
  return {
    s, column, row, font, line, width: 30 * s, height: 16 * s,
    contentHeight: Math.ceil(count / 2) * row + 2,
    at: (index: number) => ({ x: index % 2 * column + Math.floor((column - 30 * s) / 2), y: 2 + Math.floor(index / 2) * row }),
    icon: { x: plate.x + (plate.width - icon) / 2, y: 6 * s + 3, size: icon },
    plate,
    // Text stops short of the edge by almost two texels of the plank.
    text: { x: 11.8 * s, y: nameY, width: 15.45 * s, aboutY, aboutHeight: line * Math.min(3, Math.floor((statusY - aboutY) / line)), statusY },
  };
}

export const offerKey = (part: string) => `(('tzgq.bounty.sign.' + ${subtractAll(NORMALIZED_HOVER, "'|offer:'", "'|'")}) + '.${part}')`;

/** A label whose text is a language key the script put into the slot. */
export const bound = (slot: number, expression: string, control: UiControl, marker?: string): UiControl => ({
  ...control, type: "label", text: "#text", localize: true, collection_index: slot,
  bindings: [details, hover, view(expression, "#text"), ...(marker ? [view(hasTag(marker), "#visible")] : [])],
});

/** A status whose text is a language key. */
export const words = (slot: number, control: UiControl) => bound(slot, NORMALIZED_HOVER, control);
/** A time or a count from the script. The game reads the result of an expression that begins with a digit as a number and shows nothing, so the text is taken as it is. */
export const figures = (slot: number, control: UiControl): UiControl => keyed(slot, { ...control, type: "label", text: "#hover_text", localize: false });

function card(board: BountyBoard, position: number, metadataStart: number, layout: ReturnType<typeof signLayout>, language?: LangPack): UiControl {
  const { s, text, icon, plate, font } = layout;
  const slot = position + 1, sign = 20 + slot, status = metadataStart + position, offer = status + BOUNTY_SLOT_LIMIT;
  const { x, y } = layout.at(position);
  const threshold = slotThresholds(board)[position - board.slots];
  const plank = (left: number, overlap = 0) => image(assets + "hanging_sign_oak_no_chains", left, 6 * s, 14 * s + overlap, 10 * s, 2);
  const backing = (left: number) => image(assets + "hanging_sign_oak_backing", left, 0, 16 * s, 16 * s);
  const backingTexture = `((${NORMALIZED_HOVER} - '_no_chains') + '_backing')`;
  const badgeSize = 8 * font;
  const badge = { x: text.x + text.width - badgeSize, y: text.statusY };
  const small = 0.8 * font;
  const plateBox = { ...box(plate.x, plate.y + 1.75 * font, plate.width, 9 * font), layer: 6, text_alignment: "center" as const, font_scale_factor: small };
  const plateText = (key: string): UiControl => ({ ...label(key, 0, 0, 0), ...plateBox });
  const ink = (tone: "dark" | "light"): UiControl => keyed(slot, panel({
    ...box(0, 0, layout.width, layout.height), layer: 4, controls: [
      { sign_name: bound(offer, offerKey("name"), { ...box(text.x, text.y, text.width, 10 * font), ...inks[tone], text_alignment: "left", font_scale_factor: font }) },
      { sign_about: bound(offer, offerKey("about"), { ...box(text.x, text.aboutY, text.width, text.aboutHeight), ...inks[tone], text_alignment: "left", font_scale_factor: small }) },
      ...[["plain", text.width], ["badged", text.width - badgeSize - 3]].map(([kind, width]) => ({ [`status_${kind}`]: keyed(slot, panel({
        ...box(text.x, text.statusY, Number(width), 10 * font), controls: [
          { status: (kind === "plain" ? figures : words)(status, { ...box(0, 0, Number(width), 10 * font), ...inks[tone], text_alignment: "right", font_scale_factor: small }) },
        ],
      }), `|${kind}|`) })),
    ],
  }), `|ink:${tone}|`);
  return panel({ ...box(x, y, layout.width, layout.height), layer: 1, controls: [
    { backing: texture(sign, backing(0), backingTexture, "_no_chains") },
    { backing_right: texture(sign, backing(14 * s), backingTexture, "_no_chains") },
    // The left plank runs under the right one: where the seam falls between two pixels, the dark backing would show.
    { sign: texture(sign, plank(s, 1), NORMALIZED_HOVER, "_no_chains") },
    { sign_right: texture(sign, plank(15 * s), NORMALIZED_HOVER, "_no_chains") },
    { offer_icon: texture(8 + slot, image("textures/tzgq/start_concealed_hidden", icon.x, icon.y, icon.size, icon.size, 4)) },
    ...["red", "orange"].map(urgency => ({ [`urg_${urgency}`]: keyed(slot,
      image(assets + `icon_exclamation_point_${urgency}`, 1.9 * s, 6 * s + 4, s, 4 * s, 5), `|urg:${urgency}|`) })),
    { plate: image(assets + "sign_plate", plate.x, plate.y, plate.width, plate.height, 4) },
    { rarity: bound(offer, offerKey("rarity"), plateBox, "|offer:") },
    { ink_dark: ink("dark") },
    { ink_light: ink("light") },
    { failed: keyed(slot, image(BOUNTY_FAILED_TEXTURE, badge.x, badge.y, badgeSize, badgeSize, 5), "|st:failed|") },
    { submit: keyed(slot, image("textures/tzgq/start_badge_complete", badge.x, badge.y, badgeSize, badgeSize, 5), "|st:submit|") },
    { ready: keyed(slot, image("textures/tzgq/start_badge_claimable", badge.x, badge.y, badgeSize, badgeSize, 5), "|st:ready|") },
    // The clock stands before its time, which the script measures, because the text is aligned to the right.
    ...timeWidths.map(width => ({ [`timed_${width}`]: keyed(slot, image("textures/ui/timer",
      text.x + text.width - width * small - badgeSize - 1, badge.y, badgeSize, badgeSize, 5), `|clock:${width}|`) })),
    // Cooling down and locked slots: a barrier, what it is on the plate, and what it waits for beside it.
    { barrier: keyed(slot, image(assets + "barrier", icon.x, icon.y, icon.size, icon.size, 4), "|barrier|") },
    { refill: keyed(slot, panel({ ...box(0, 0, layout.width, layout.height), layer: 4, controls: [
      { sign_state: plateText("tzgq.ui.bounty_refilling") },
      { clock: image("textures/ui/timer", text.x, text.aboutY + font, badgeSize, badgeSize, 5) },
      { refill_timer: figures(status, { ...box(text.x + badgeSize + 3, text.aboutY, text.width - badgeSize - 3, 10 * font), ...inks.dark, text_alignment: "left", font_scale_factor: font }) },
    ] }), "|slot_empty|") },
    ...(threshold === undefined ? [] : [{ reputation_locked: keyed(slot, panel({ ...box(0, 0, layout.width, layout.height), layer: 4, controls: [
      { sign_state: plateText("tzgq.ui.locked") },
      { need: { ...label(unlockKey(threshold), text.x, text.aboutY, text.width), size: [text.width, 20 * font], ...inks.dark, font_scale_factor: font } },
    ] }), "|rep_locked|") }]),
    { select: button(slot, s, 6 * s, 28 * s, 10 * s, [
      { highlight: panel({ ...box(0, 0, 28 * s, 10 * s), allow_clipping: false, controls: [
        { face: { ...image("textures/tzgq/start_hover", 0, 0, 28 * s, 10 * s), alpha: 0.3 } },
        { goal_tooltip: goalTooltip(board.pools.flatMap(pool => pool.bounties), offer, position % 2 ? -5 : 28 * s + 5,
          position > 1 ? 10 * s : 0, position > 1, Math.min(TOOLTIP_MAX_WIDTH, layout.column - 16), language) },
      ] }) },
    ], "|bty:") },
  ] });
}

/** The scrolling list of a board. */
export const signsPort = (index: number, place: UiControl): Group => ({ signs_port: { ...place, type: "panel", layer: 2, clips_children: true, controls: [{
  "scroll@common.scrolling_panel": {
    ...box(0, 0, 1, 1), size: ["100%", "100%"],
    $show_background: false, $scrolling_content: `chest.${signsContent(index)}`,
    $scroll_size: [scrollBar - 1, "100%"], $scroll_size_touch: [scrollBar - 1, "100%"],
    $scroll_bar_left_padding_size: [0, 0], $scroll_bar_right_padding_size: [0, 0],
    $scroll_bar_left_padding_size_touch: [0, 0], $scroll_bar_right_padding_size_touch: [0, 0],
    $scroll_bar_contained_touch: false, $view_port_size_touch: ["fill", "100%"],
    $scroll_box_visible_touch: true, $scroll_track_image_control: "common.empty_panel",
    $scroll_box_mouse_image_control: "chest.graph_scroll_thumb", $scroll_box_touch_image_control: "chest.graph_scroll_thumb",
    $scrolling_pane_size: ["100%", "100%"], $scrolling_pane_offset: [0, 0],
  } as UiControl,
}] } });

export function bountySignsUi(board: BountyBoard, metadataStart: number,
  { width, height, innerX, innerWidth, top, full }: { full?: UiControl["size"]; width: number; height: number; innerX: number; innerWidth: number; top: number },
  releaseTextures: ReadonlyMap<string, string>, language: LangPack | undefined, index: number): { root: UiControl; content: UiControl } {
  const count = Math.min(BOUNTY_SLOT_LIMIT, boardSlots(board));
  const side = { x: 7, y: 7, width: innerX - 11, height: height - 14 };
  const portHeight = height - top - 7;
  const layout = signLayout(innerWidth, portHeight, count);
  const cost = board.reroll?.cost;
  const inset = 5, textWidth = side.width - 2 * inset;
  const dark = inks.dark;
  // Planks keep their proportions and run one unit under the next; the last one is cut to the space left.
  const plankHeight = side.width * 10 / 14;
  // A full-screen board can be any height, so its planks run past the bottom and are clipped there.
  const wood = full ? 1100 : side.height;
  const across = (value: number) => boardLength(full, width, value), down = (value: number) => boardLength(full, height, value);
  /** The same inside the wooden side. */
  const sideDown = (value: number) => boardLength(full, side.height, value);
  const boards = Array.from({ length: Math.ceil(wood / plankHeight) }, (_, i): Group =>
  {
    const part = Math.min(1, (wood - i * plankHeight) / plankHeight);
    return { [`plank_${i}`]: { ...image(assets + "hanging_sign_oak_no_chains", 0, i * plankHeight, side.width, part < 1 ? plankHeight * part : Math.min(plankHeight + 1, wood - i * plankHeight), 1),
      ...(part < 1 ? { uv: [0, 0], uv_size: [14, Math.max(1, Math.round(10 * part))] } : {}) } };
  });
  const planks = full ? [{ planks: panel({ ...box(0, 0, "100%", "100%"), layer: 0, clips_children: true, controls: boards }) }] : boards;
  const edge = (x: number, y: number | string, w: number, h: number | string): UiControl => ({ ...image(shade, x, y, w, h, 2), alpha: 0.5 });
  // Caption on the left, value on the right, all in one size. The captions are kept short for this in every language.
  const datum = (name: string, caption: string, y: number, value: Group[]): Group => ({ [`side_${name}`]: panel({
    ...box(inset, y, textWidth, 11), layer: 4, controls: [{ caption: { ...label(caption, 0, 1, textWidth), ...dark } }, ...value],
  }) });
  const right = (width: number) => ({ ...label("#hover_text", 0, 1, width), ...dark, text_alignment: "right" as const, localize: false });
  const prices = cost ? rerollPrices(board) : [];
  const { art: priceArt, text: priceText } = rerollPrice(cost, textWidth - 40, releaseTextures);
  const data = [
    datum("reputation", "tzgq.ui.bounty_reputation", 7, [{ reputation: keyed(17, right(textWidth)) }]),
    datum("refresh", "tzgq.ui.bounty_next", 21, [{ refresh_time: keyed(18, right(textWidth)) }]),
    ...(cost ? [datum("cost", "tzgq.ui.bounty_price", 35, [
      ...(priceArt ? [{ price_icon: image(priceArt, textWidth - 10, 0, 10, 10, 1) }] : []),
      ...prices.flatMap(amount => ([["price", dark], ["need", { color: [0.66, 0.06, 0.04] as Color, shadow: false }]] as const).map(([mode, tone]): Group => ({
        [`${mode}_${amount}`]: keyed(19, { ...right(textWidth - (priceArt ? 12 : 0)), text: priceText(amount), ...tone }, `|${mode}:${amount}|`),
      }))),
    ])] : []),
  ];
  const price = () => costTooltip(prices, 160, index, language, 19);
  const command = (name: string, slot: number, caption: string, at: number | string, gated = false): Group => {
    const size = [textWidth, 17] as const;
    const face = image(assets + "sign_button", 0, 0, ...size);
    const text: UiControl = { ...label(caption, 0, 4, size[0], true), layer: 8, shadow: true };
    return { [name]: panel({ ...box(inset, at, ...size), layer: 4, controls: [
      { face: gated ? keyed(slot, face, "|enabled|") : face },
      { caption: gated ? keyed(slot, text, "|enabled|") : text },
      ...(gated ? [
        { inactive_face: keyed(slot, image(assets + "sign_button_disabled", 0, 0, ...size), "|disabled|") },
        { inactive_caption: keyed(slot, { ...text, color: [0.72, 0.7, 0.66], shadow: false }, "|disabled|") },
      ] : []),
      { press: { ...button(slot, 0, 0, ...size, [
        { highlight: panel({ ...box(0, 0, ...size), allow_clipping: false, controls: [
          { surface: image(assets + "sign_button_hover", 0, 0, ...size) },
          ...(gated ? [{ tooltip: price() }] : []),
        ] }) },
        { pressed: image(assets + "sign_button_pressed", 0, 0, ...size) },
      ], gated ? "|enabled|" : undefined), pressed_control: "pressed" } },
      // A button without a press action, so the price also shows while it can't be paid.
      ...(gated ? [{ inactive: keyed(slot, {
        ...box(0, 0, ...size), type: "button", layer: 6, consume_hover_events: true, hover_control: "highlight", controls: [{ highlight: price() }],
      }, "|disabled|") }] : []),
    ] }) };
  };
  // The buttons stand at the bottom, counted from the last one.
  const bottom = (nth: number) => sideDown(side.height - 5 - 17 - nth * 20);
  const commands = [
    ...(cost ? [command("reroll", 19, "tzgq.ui.bounty_reroll", bottom(2), true)] : []),
    command("campaigns", 20, "tzgq.ui.switch_campaign", bottom(1)),
    command("return", 30, "tzgq.ui.back", bottom(0)),
  ];
  const closeX = width - 7 - 16;
  const cards = Array.from({ length: count }, (_, position): Group => ({ [`bounty_slot_${position + 1}`]: card(board, position, metadataStart, layout, language) }));
  const content: UiControl = {
    ...box(0, 0, 1, layout.contentHeight), size: ["100%", layout.contentHeight], type: "collection_panel", collection_name: "container_items",
    controls: full ? [{ bounty_grid: panel({ anchor_from: "top_middle", anchor_to: "top_middle", size: [innerWidth - 2, layout.contentHeight], controls: cards }) }] : cards,
  };
  const root: UiControl = {
    ...keyed(0, panel({
      anchor_from: "center", anchor_to: "center", size: full ?? [width, height], layer: 2,
      controls: [
        { frame: image("textures/tzgq/start_canvas", 0, 0, across(width), down(height), 0) },
        { heading: { ...label(board.titleKey, innerX, 8, across(innerWidth - 20), true), color: [0.16, 0.16, 0.16], shadow: false } },
        { sidebar: panel({ ...box(side.x, side.y, side.width, down(side.height)), layer: 1, controls: [
          ...planks,
          { edge_top: edge(0, 0, side.width, 2) }, { edge_bottom: edge(0, sideDown(side.height - 2), side.width, 2) },
          { edge_left: edge(0, 2, 2, sideDown(side.height - 4)) }, { edge_right: edge(side.width - 2, 2, 2, sideDown(side.height - 4)) },
          ...data, ...commands,
        ] }) },
        { inner: panel({ ...box(innerX, top, across(innerWidth), down(portHeight)), layer: 1, controls: [
          // It reaches the wooden side, or a strip of the frame would show between them.
          { canvas_shade: image("textures/tzgq/chest_panel_shade", side.x + side.width - innerX, 0, full ? `100% + ${innerX - side.x - side.width}px` : innerWidth + innerX - side.x - side.width, full ? "100%" : portHeight) },
          signsPort(index, { ...box(1, 1, full ? "100% - 2px" : innerWidth - 2, full ? "100% - 2px" : portHeight - 2) }),
        ] }) },
        { close: button(29, across(closeX), 4, 16, 16, [{ highlight: closeHighlight(false) }, { icon: image("textures/tzgq/start_close", 5, 5, 6, 6, 2) }]) },
      ],
    }), bountyPage(index)),
    bindings: [details, hover, view(hasTag(bountyPage(index)), "#visible"), view(active, "#enabled")],
  };
  return { root, content };
}

