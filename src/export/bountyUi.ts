import { textWidth as glyphs, TOOLTIP_MAX_WIDTH } from "./tooltipText";
import { BOUNTY_SLOT_LIMIT, boardRarities, boardSlots, bountyDetailId, bountyPage, bountyQuest, bountyToastId, bountyUrgency, bountyWood } from "../schema/bounty";
import { bountyWoods, type Bounty, type BountyBoard } from "../schema/quest";
import { BTB_CLOSE, btbTexture } from "../skin/btb";
import { blueprintRow, BLUEPRINT_HEAD, BLUEPRINT_SIDE, BLUEPRINT_TOOL, BLUEPRINT_TOOLS, type BlueprintTool } from "../skin/blueprint";
import { darkSkin, type SkinId } from "../skin/frames";
import { blueprintBook, toolHighlight, toolIcon, toolIconY, toolName, toolY } from "./blueprintUi";
import { canonQuest } from "./configJs";
import { MODAL_SLOTS, OVERLAY_MARKER } from "./contract";
import { DETAIL_SLOTS, detailName, hasTag, tooltipContents, tooltipContentWidth, OVERLAY_TEXTURE, rewardArt } from "./detailUi";
import type { ItemNames } from "../editor/mainPack";
import type { LangPack } from "../schema/lang";
import { rarityCode } from "./lottery";
import { TOAST_TITLE_KEY_PREFIX } from "./toastUi";
import type { UiControl } from "./jsonUi";
import { NORMALIZED_HOVER } from "./statusBadge";
import { bountyCards } from "./bountyCards";
import { signInk, signKey, signsContent, slotThresholds, unlockKey } from "./bountySigns";

export const bountyAssets = "textures/tzgq/bounty/";
const assets = bountyAssets;
export const hover = { binding_type: "collection", binding_collection_name: "container_items", binding_name: "#hover_text" };
export const details = { binding_type: "collection_details", binding_collection_name: "container_items", binding_condition: "once" };
type Length = number | string;
export const box = (x: Length, y: Length, w: Length, h: Length): UiControl => ({
  offset: [x, y], size: [w, h], anchor_from: "top_left", anchor_to: "top_left",
});
export const view = (source_property_name: string, target_property_name: string) => ({ binding_type: "view", source_property_name, target_property_name });
export const keyed = (slot: number, control: UiControl, marker?: string): UiControl => ({
  ...control, collection_index: slot, bindings: [details, hover, ...(marker ? [view(hasTag(marker), "#visible")] : [])],
});
export const label = (text: string, x: Length, y: Length, width: Length, centered = false): UiControl => ({
  ...box(x, y, width, 12), type: "label", text, localize: true, layer: 5,
  text_alignment: centered ? "center" : "left",
});
export const image = (texture: string, x: Length, y: Length, w: Length, h: Length, layer = 1): UiControl => ({
  ...box(x, y, w, h), type: "image", texture, layer, keep_ratio: false,
});
export const panel = (ctrl: UiControl): UiControl => ({ type: "collection_panel", collection_name: "container_items", ...ctrl });
export const active = `(not ${hasTag(OVERLAY_MARKER)})`;
const pressMappings = ["button.menu_select", "button.menu_ok"].map(from_button_id => ({
  from_button_id, to_button_id: "button.container_auto_place", mapping_type: "pressed",
}));
export const texture = (slot: number, control: UiControl, expression = NORMALIZED_HOVER, marker = "textures/"): UiControl => ({
  ...keyed(slot, control), bindings: [details, hover, view(expression, "#texture"), view(hasTag(marker), "#visible")],
});

export function button(slot: number, x: Length, y: Length, w: Length, h: Length, controls: Record<string, UiControl>[] = [], marker?: string): UiControl {
  return keyed(slot, {
    ...box(x, y, w, h), type: "button", layer: 6, consume_hover_events: true,
    ...(controls.some(child => child.highlight) ? { hover_control: "highlight" } : {}), sound_name: "random.click",
    button_mappings: pressMappings, controls,
  }, marker);
}

const rerollPricesLabels = { price: "cost", need: "need" } as const;
/** What another round of bounties costs, as a picture and a short text. A score has no picture; its name shows if it fits. */
export function rerollPrice(cost: NonNullable<BountyBoard["reroll"]>["cost"] | undefined, room: number, releaseTextures?: ReadonlyMap<string, string>) {
  return {
    art: cost && cost.type !== "scoreboard" ? rewardArt(cost.type === "item" ? { type: "item", itemId: cost.itemId, count: 1 } :
      { type: "xp", amount: 1, unit: "points" }, releaseTextures) : undefined,
    text: (amount: number) => cost?.type === "scoreboard" ? glyphs(`${amount} ${cost.objective}`) < room ? `${amount} ${cost.objective}` : String(amount) :
      cost?.type === "xp" && cost.unit === "levels" ? `Lv.${amount}` : `${amount}x`,
  };
}

const rerollPriceModes = ["price", "need"] as const;
// Boards can charge different items, so each has its own texts. The first keeps the keys it had as the only board.
const rerollCostKey = (mode: typeof rerollPriceModes[number], amount: number, index: number) => `tzgq.bounty.reroll_${rerollPricesLabels[mode]}${index ? "_" + index : ""}.${amount}`;
const offerTooltipKey = (offer: Bounty) => `tzgq.bounty.tooltip.${offer.id}`;

export function rerollPrices(board: BountyBoard) {
  const cost = board.reroll?.cost;
  if (!cost) return [];
  const total = cost.type === "item" ? cost.count : cost.amount;
  return [...new Set([total, ...(board.reputation?.unlocks.map(entry =>
    Math.ceil(total * (100 - (entry.rerollDiscount ?? 0)) / 100)) ?? [])])];
}

function tooltip(slot: number, marker: string, x: number, y: number, anchor: string, maxWidth: number, keys: string[], language?: LangPack): UiControl {
  const width = tooltipContentWidth(keys.flatMap(key => Object.values(language ?? {}).map(strings => strings[key])
    .filter((text): text is string => text !== undefined)), maxWidth);
  const rows = keys.map((key, index) => ({
    [`line_${index}`]: { type: "label", text: key, localize: true, max_size: [maxWidth, 100], allow_clipping: false },
  }));
  return keyed(slot, panel({ ...box(x, y, 1, 1), layer: 90, allow_clipping: false,
    controls: tooltipContents(rows, anchor, width, language),
  }), marker);
}

export function costTooltip(prices: number[], buttonWidth: number, index: number, language?: LangPack, slot = 30, beside = false): UiControl {
  return panel({ ...box(0, 0, 1, 1), allow_clipping: false, controls: rerollPriceModes.flatMap(mode => prices.map(amount => ({
    [`${mode}_${amount}`]: tooltip(slot, `|${mode}:${amount}|`, beside ? 0 : 2, beside ? 0 : -2, beside ? "top_right" : "bottom_left", buttonWidth - 12, [...(beside ? ["tzgq.ui.bounty_reroll"] : []), rerollCostKey(mode, amount, index)], language),
  }))) });
}

export const bountyBoardAssets = [
  ...bountyWoods.flatMap(wood => ["no_chains", "backing"].map(kind => `bounty/hanging_sign_${wood}_${kind}.png`)),
  ...["barrier", "empty_backing", "empty_no_chains", "map_marker", "icon_exclamation_point_orange", "icon_exclamation_point_red"].map(name => `bounty/${name}.png`),
];

export const BOUNTY_FAILED_TEXTURE = "textures/ui/redX1";
export const bountyMetadataStart = (detailStart: number, detailSlots: number = DETAIL_SLOTS) => detailStart + detailSlots + MODAL_SLOTS;

export function goalTooltip(offers: Bounty[], slot: number, side: Length, y: Length, opensUp: boolean, maxWidth: number, language?: LangPack, toLeft = Number(side) < 0): UiControl {
  const anchor = `${opensUp ? "bottom" : "top"}_${toLeft ? "right" : "left"}`;
  return panel({ ...box(side, y, 1, 1), layer: 90, allow_clipping: false, controls: offers.map(offer => {
    const key = offerTooltipKey(offer);
    const rows = [`${key}.heading`, `${key}.details`];
    if (offer.timeLimitMinutes || offer.noDeath) rows.push(`${key}.extra`);
    return { [`offer_${offer.id}`]: tooltip(slot, `|offer:${offer.id}|`, 0, 0, anchor, maxWidth, rows, language) };
  }) });
}

/** A length that grows with a full-screen frame; the numbers describe the frame's smallest size. */
export const boardLength = (full: UiControl["size"], frame: number, value: number): Length =>
  !full ? value : value === frame ? "100%" : `100% - ${frame - value}px`;
/** The bounties keep one size and stay in the middle of a full-screen board. */
const centred = (full: UiControl["size"], width: number, height: number, controls: Record<string, UiControl>[]) =>
  !full ? controls : [{ bounty_grid: panel({ anchor_from: "center", anchor_to: "center", size: [width, height], layer: 2, allow_clipping: false, controls }) }];

export const closeHighlight = (tiny: boolean): UiControl => tiny
  ? image(btbTexture("btn_hover"), 0, 0, "100%", "100%")
  : { ...image("textures/tzgq/start_hover", 0, 0, "100%", "100%"), alpha: 0.2 };

export function bountyBoardUi(board: BountyBoard, skin: SkinId, metadataStart: number,
  { width, height, inset, innerX, innerWidth, top, footer, footerY, full }: {
    /** Size of the frame of a full-screen book; the numbers then describe the smallest screen. */
    full?: UiControl["size"]; width: number; height: number; inset: number; innerX: number; innerWidth: number; top: number; footer: number; footerY: number;
  }, language?: LangPack, index = 0, releaseTextures?: ReadonlyMap<string, string>, scrollContents: Record<string, UiControl> = {}): UiControl {
  // The game never opens more slots than this (scripts/bounty/board.js).
  const count = Math.min(BOUNTY_SLOT_LIMIT, boardSlots(board));
  const offers = board.pools.flatMap(pool => pool.bounties);
  const prices = rerollPrices(board);
  const columns = Math.min(count, 4), rows = Math.ceil(count / columns);
  const innerHeight = footerY - top;
  const stepX = innerWidth / columns, stepY = innerHeight / rows;
  const scale = Math.max(1, Math.min(4, (stepX - 10) / 16, (stepY - 18) / 16));
  const size = 16 * scale;
  const tiny = darkSkin(skin);
  const face = tiny ? btbTexture("btn_default") : "textures/tzgq/start_hover";
  const hoverFace = tiny ? btbTexture("btn_hover") : face;
  const left = inset + 6, w = (width - left * 2) / 2;
  const reputationX = innerX + 65, reputationWidth = 40;
  const closeX = width - inset - 16;
  const refreshTimeX = closeX - 47;
  const refreshLabelWidth = Math.min(90, Math.max(0, refreshTimeX - inset - 3));
  const refreshLabelX = refreshTimeX - 3 - refreshLabelWidth;
  const headingX = Math.max(width * .27, reputationX + reputationWidth + 4);
  const headingEnd = Math.min(width * .73, refreshLabelX - 4);
  // Everything on the right and at the bottom keeps its distance from that edge.
  const across = (value: number) => boardLength(full, width, value), down = (value: number) => boardLength(full, height, value);
  const face100: Length = full ? "100%" : w;
  const footerButton = (slot: number, side: 0 | 1, caption: string, showCost = false) => {
    const buttonFace = image(face, 0, 0, face100, footer);
    const buttonLabel = { ...label(caption, 0, (footer - 12) / 2, face100, true), layer: 8 };
    const place = full ? box(side ? "50%" : left, down(footerY), `50% - ${left}px`, footer) : box(left + side * w, footerY, w, footer);
    return panel({ ...place, controls: [
      { face: showCost ? keyed(slot, buttonFace, "|enabled|") : buttonFace },
      { caption: showCost ? keyed(slot, buttonLabel, "|enabled|") : buttonLabel },
      { press: button(slot, 0, 0, face100, footer, [
        { highlight: panel({ ...box(0, 0, face100, footer), allow_clipping: false, controls: [
          { surface: image(hoverFace, 0, 0, face100, footer) },
          ...(showCost ? [{ tooltip: costTooltip(prices, w, index, language) }] : []),
        ] }) },
      ], showCost ? "|enabled|" : undefined) },
      ...(showCost ? [
        { inactive_face: keyed(slot, { ...buttonFace, alpha: 0.55 }, "|disabled|") },
        { inactive_caption: keyed(slot, { ...buttonLabel, color: [0.58, 0.58, 0.58] }, "|disabled|") },
        { inactive: keyed(slot, {
          ...box(0, 0, face100, footer), type: "button", layer: 6, consume_hover_events: true, hover_control: "highlight",
          controls: [{ highlight: costTooltip(prices, w, index, language) }],
        }, "|disabled|") },
      ] : []),
    ] });
  };
  // Blueprint has no title bar or footer: the board's standing is in the left column, its actions in the tools.
  const tool = (slot: number, name: BlueprintTool | "reroll", caption: string, index: number, tip?: UiControl, enabled?: string, height: number = BLUEPRINT_TOOL): UiControl =>
    panel({ ...box(0, toolY(index), BLUEPRINT_TOOLS, height), layer: 33, allow_clipping: false,
      anchor_from: "top_right", anchor_to: "top_right", controls: [
        { tool: toolIcon(name) },
        { press: button(slot, 0, 0, BLUEPRINT_TOOLS, height, [{ highlight: toolHighlight(tip ? [{ tooltip: tip }] : toolName(caption), 0, toolIconY(name)) }], enabled) },
        ...(enabled ? [
          { inactive_shade: keyed(slot, { ...image(OVERLAY_TEXTURE, 1, 0, BLUEPRINT_TOOL, BLUEPRINT_TOOL, 8), alpha: 0.5 }, "|disabled|") },
          { inactive: keyed(slot, {
            ...box(0, 0, BLUEPRINT_TOOLS, BLUEPRINT_TOOL), type: "button", layer: 9, consume_hover_events: true, hover_control: "highlight",
            controls: [{ highlight: tip! }],
          }, "|disabled|") },
        ] : []),
      ] });
  const small = (control: UiControl): UiControl => ({ ...control, font_scale_factor: 0.8 });
  const column = BLUEPRINT_SIDE - 7;
  const datum = (name: string, caption: string, row: number, value: Record<string, UiControl>[]): Record<string, UiControl> => ({ [`side_${name}`]: panel({
    ...box(3, blueprintRow(row), column, 26), layer: 3, controls: [{ caption: small(label(caption, 4, 3, column - 8)) }, ...value],
  }) });
  const price = board.reroll && rerollPrice(board.reroll.cost, column - 8, releaseTextures);
  const blueprint = (): Record<string, UiControl>[] => [
    ...blueprintBook(!!full),
    { side_title: panel({ ...box(3, 3, column, 16), layer: 3, controls: [{ heading: small(label(board.titleKey, 4, 4, column - 8)) }] }) },
    datum("reputation", "tzgq.ui.bounty_reputation", 0, [{ reputation: keyed(17, { ...label("#hover_text", 4, 13, column - 8), localize: false }) }]),
    datum("refresh", "tzgq.ui.bounty_refresh", 1, [{ refresh_time: keyed(18, { ...label("#hover_text", 4, 13, column - 8), localize: false }) }]),
    ...(price ? [datum("cost", "tzgq.ui.bounty_price", 2, [
      // The amount, then its picture. Red while the player has too little.
      ...prices.flatMap(amount => (["price", "need"] as const).map(mode => ({ [`${mode}_${amount}`]: keyed(19, panel({
        ...box(4, 13, column - 8, 12), layer: 1, controls: [
          { amount: { ...label(price.text(amount), 0, 0, column - (price.art ? 20 : 8)), localize: false,
            ...(mode === "need" ? { color: [1, 0.42, 0.38] as [number, number, number] } : {}) } },
          ...(price.art ? [{ price_icon: image(price.art, glyphs(price.text(amount)) + 2, 0, 10, 10, 5) }] : []),
        ],
      }), `|${mode}:${amount}|`) }))),
    ])] : []),
    datum("accepted", "tzgq.ui.bounty_accepted", price ? 3 : 2, [{ accepted: keyed(30, { ...label("#hover_text", 4, 13, column - 8), localize: false }) }]),
    { close: tool(29, "close", "tzgq.ui.close", 0, undefined, undefined, BLUEPRINT_HEAD) },
    { campaigns: tool(20, "back", "tzgq.ui.switch_campaign", 1) },
    ...(board.reroll ? [{ reroll: tool(19, "reroll", "tzgq.ui.bounty_reroll", 2, costTooltip(prices, 172, index, language, 19, true), "|enabled|") }] : []),
  ];
  const chrome = skin === "blueprint" ? blueprint() : undefined;
  const cards = chrome && bountyCards(board, metadataStart, innerWidth, index, language);
  if (cards) scrollContents[signsContent(index)] = cards.content;
  return {
    ...keyed(0, panel({
      anchor_from: "center", anchor_to: "center", size: full ?? [width, height], layer: 2,
      controls: [
        ...(chrome ?? [{ frame: image(tiny ? btbTexture("panel_bg") : "textures/tzgq/start_canvas", 0, 0, across(width), down(height), 0) },
        { heading: label(board.titleKey, headingX, 5, across(Math.max(0, headingEnd - headingX)), true) },
        { reputation_label: label("tzgq.ui.bounty_reputation", innerX + 5, 5, 56) },
        { reputation: keyed(17, { ...label("#hover_text", reputationX, 5, reputationWidth), localize: false }) },
        { refresh_label: label("tzgq.ui.bounty_refresh", across(refreshLabelX), 5, refreshLabelWidth) },
        { refresh_time: keyed(18, { ...label("#hover_text", across(refreshTimeX), 5, 42), localize: false }) }]),
        { inner: panel({
          ...box(innerX, top, across(innerWidth), down(innerHeight)), allow_clipping: false, controls: [
            ...(cards ? [cards.port] : [{ canvas_shade: image(tiny ? btbTexture("panel_bg") : "textures/tzgq/chest_panel_shade", 0, 0, full ? "100%" : innerWidth, full ? "100%" : innerHeight) }]),
            ...(cards ? [] : centred(full, innerWidth, innerHeight, Array.from({ length: count }, (_, position) => {
              const slot = position + 1;
              const x = position % columns * stepX + (stepX - size) / 2;
              const y = Math.floor(position / columns) * stepY + (stepY - size - 12) / 2;
              const metadata = metadataStart + position;
              const tooltipWidth = Math.min(TOOLTIP_MAX_WIDTH, Math.floor(innerWidth / 2 - 16));
              const tooltipSide = position % columns < columns / 2 ? 14 * scale + 5 : -5;
              const opensUp = position >= columns;
              const signSlot = 20 + slot;
              // The backing and face share the same pixels and the same persistent texture slot.
              // Only the foreground hover surface and button depend on the clickable slot.
              const plate = image(assets + "hanging_sign_oak_no_chains", scale, 6 * scale, 14 * scale, 10 * scale, 2);
              return { [`bounty_slot_${slot}`]: panel({ ...box(x, y, size, size + 13), layer: 3, allow_clipping: false, controls: [
                { backing: texture(signSlot, image(assets + "hanging_sign_oak_backing", 0, 0, size, size),
                  `((${NORMALIZED_HOVER} - '_no_chains') + '_backing')`, '_no_chains') },
                { sign: texture(signSlot, plate, NORMALIZED_HOVER, "_no_chains") },
                { offer_icon: texture(8 + slot, image("textures/tzgq/start_concealed_hidden", 5 * scale, 8 * scale, 6 * scale, 6 * scale, 4)) },
                { barrier: keyed(slot, image(assets + "barrier", 3.5 * scale, 3.25 * scale, 9 * scale, 9 * scale, 4), "|barrier|") },
                { sign_timer: keyed(slot, panel({ ...box(0, size + 1, size, 12), controls: [
                  { time: keyed(metadata, { ...label("#hover_text", 0, 0, size, true), localize: false }) },
                ] }), "|bty:active|") },
                { refill_timer: keyed(slot, panel({ ...box(0, 12.25 * scale + 3, size, 12), controls: [
                  { time: keyed(metadata, { ...label("#hover_text", 0, 0, size, true), localize: false }) },
                ] }), "|slot_empty|") },
                { reputation_locked: keyed(slot, { ...label("tzgq.ui.bounty_reputation_locked",
                  (size - stepX) / 2, 12.25 * scale + 3, stepX, true), font_scale_factor: 0.85 }, "|rep_locked|") },
                { failed: keyed(slot, image(BOUNTY_FAILED_TEXTURE, 2.1 * scale, 8 * scale, 3.3 * scale, 3.3 * scale, 5), "|bty:failed|") },
                ...["red", "orange"].map(urgency => ({ [`urg_${urgency}`]: keyed(slot,
                  image(assets + `icon_exclamation_point_${urgency}`, 3 * scale, 8 * scale, scale, 4 * scale, 5), `|urg:${urgency}|`) })),
                { accepted: keyed(slot, image(assets + "map_marker", 11.5 * scale, 8 * scale, 2.5 * scale, 3 * scale, 5), "|bty:active|") },
                { ready: keyed(slot, image("textures/tzgq/start_badge_claimable", 11.5 * scale, 8 * scale, 2.5 * scale, 2.5 * scale, 5), "|bty:ready|") },
                { select: button(slot, scale, 6 * scale, 14 * scale, 10 * scale, [
                  { highlight: panel({ ...box(0, 0, 14 * scale, 10 * scale), allow_clipping: false, controls: [
                    { face: texture(signSlot, { ...plate, offset: [0, 0], alpha: 0.2 }) },
                    { goal_tooltip: goalTooltip(offers, metadata + BOUNTY_SLOT_LIMIT, tooltipSide, opensUp ? 10 * scale : -7, opensUp, tooltipWidth, language) },
                  ] }) },
                ], "|bty:") },
              ] }) };
            }))),
          ],
        }) },
        ...(chrome ? [] : [{ campaigns: footerButton(20, 0, "tzgq.ui.switch_campaign") },
        ...(board.reroll ? [{ reroll: footerButton(19, 1, "tzgq.ui.bounty_reroll", true) }] : []),
        { close: button(29, across(closeX), 1, 16, 16, [
          { highlight: closeHighlight(tiny) },
          { icon: image(tiny ? BTB_CLOSE : "textures/tzgq/start_close", tiny ? 1 : 5, tiny ? 1 : 5, tiny ? 14 : 6, tiny ? 14 : 6, 2) },
        ]) }]),
      ],
    }), bountyPage(index)),
    bindings: [details, hover, view(hasTag(bountyPage(index)), "#visible"), view(active, "#enabled")],
  };
}

/** Boards that show texts without a tooltip: signs, or the orders of the Blueprint skin. */
type BoardText = boolean | "cards";

export function addBountyLanguage(boards: readonly BountyBoard[], lang: LangPack, itemNames?: ItemNames, signs: BoardText = false) {
  let offset = 0;
  boards.forEach((board, index) => {
    addBoardLanguage(board, index, offset, lang, itemNames, signs);
    offset += board.pools.reduce((total, pool) => total + pool.bounties.length, 0);
  });
}

function addBoardLanguage(board: BountyBoard, boardIndex: number, offset: number, lang: LangPack, itemNames?: ItemNames, signs: BoardText = false) {
  const cost = board.reroll?.cost;
  for (const [index, locale] of (["en_US", "zh_CN"] as const).entries()) {
    if (cost) {
      const name = cost.type === "item" ? detailName(cost.itemId, "item", itemNames)?.[index] ?? cost.itemId :
        cost.type === "scoreboard" ? cost.objective : "";
      const unit = cost.type === "xp" ? cost.unit : cost.type;
      for (const mode of rerollPriceModes) {
        const format = lang[locale][`tzgq.ui.bounty_${rerollPricesLabels[mode]}_${unit}`];
        for (const amount of rerollPrices(board)) {
          lang[locale][rerollCostKey(mode, amount, boardIndex)] = format.replace(/%[12]/g, token => token === "%1" ? String(amount) : name);
        }
      }
    }
    if (signs) for (const at of slotThresholds(board)) lang[locale][unlockKey(at)] = lang[locale]["tzgq.ui.bounty_unlock"].replace("%1", String(at));
    let sequence = offset;
    for (const pool of board.pools) for (const bounty of pool.bounties) {
      const detail = `tzgq.detail.${bountyDetailId(bounty.id)}`;
      const key = offerTooltipKey(bounty);
      const quality = bounty.rarity ?? "common";
      const title = lang[locale][bounty.titleKey] ?? lang.en_US[bounty.titleKey] ?? bounty.titleKey;
      const rarity = lang[locale][`tzgq.ui.bounty_rarity_${quality}`];
      lang[locale][`${key}.heading`] = `[${rarityCode(quality) ?? "§f"}${rarity}§r] ${title.replace(/§o/gi, "")}`;
      const fallback = bounty.conditions.map((_, i) => lang[locale][`${detail}.condition.${i}`] ??
        lang.en_US[`${detail}.condition.${i}`]).filter(Boolean).join("§r · ");
      const description = lang[locale][bounty.descriptionKey]?.trim() || lang.en_US[bounty.descriptionKey]?.trim() || fallback;
      lang[locale][`${key}.details`] = `§o${description.replace(/§r/gi, "§r§o").replace(/(?:§[or])+$/gi, "")}§r`;
      if (signs) {
        // One line for the name, a short stretch of description: line breaks would waste the space.
        const plain = (text: string) => text.replace(/§./g, "").replace(/\s+/g, " ").trim();
        lang[locale][signKey(bounty.id, "name")] = plain(title);
        lang[locale][signKey(bounty.id, "about")] = plain(description);
        lang[locale][signKey(bounty.id, "rarity")] = `${rarityCode(quality) ?? "§f"}${rarity}`;
        if (signs === "cards") lang[locale][signKey(bounty.id, "foot")] = cardFoot(quality, rarity, lang[locale]["tzgq.ui.bounty_reputation"], bounty.reputation);
      }
      if (bounty.timeLimitMinutes || bounty.noDeath) {
        const kind = bounty.timeLimitMinutes && bounty.noDeath ? "both" : bounty.timeLimitMinutes ? "timed" : "no_death";
        lang[locale][`${key}.extra`] = `§4§o${lang[locale][`tzgq.ui.bounty_extra_${kind}`]}§r`;
      }
      const id = bountyToastId(++sequence);
      lang[locale][TOAST_TITLE_KEY_PREFIX + id] = title;
      lang[locale][TOAST_TITLE_KEY_PREFIX + id.replace(/^b/, "f")] = title;
    }
  }
}

/** The left end of an order's last line: its rarity, then the reputation it gives. */
export const cardFoot = (quality: string, rarity: string, reputation: string, gain: number) =>
  `${rarityCode(quality) ?? "§f"}${rarity}§r${gain ? `   §7${reputation} +${gain}` : ""}`;

export function bountySource(boards: readonly BountyBoard[], d: number, icon: (id: string) => string, journal = false, detailSlots?: number, signs: BoardText = false) {
  // Toast IDs run through all boards.
  let sequence = 0;
  return `export default ${JSON.stringify(boards.map((board, index) => ({
    ...board, page: bountyPage(index), ...(journal ? { journal: true, rarities: boardRarities(board) } : {}), ...(signs ? { signs: true } : {}), ...(signs === "cards" ? { cards: true } : {}), detailStart: d, metadataStart: bountyMetadataStart(d, detailSlots),
    pools: board.pools.map(({ name: _name, ...pool }) => ({ ...pool, bounties: pool.bounties.map(bounty => ({
      id: bounty.id, ...(journal ? { titleKey: bounty.titleKey, rarity: bounty.rarity ?? "common" } : {}), weight: bounty.weight, reputation: bounty.reputation,
      requires: bounty.requires, failReputation: bounty.failReputation, abandonReputation: bounty.abandonReputation,
      timeLimitMinutes: bounty.timeLimitMinutes, noDeath: bounty.noDeath,
      wood: bountyWood(bounty), urgency: bountyUrgency(bounty), ...(signs === "cards" ? { rarity: bounty.rarity ?? "common" } : {}), ...(signs ? { ink: signInk(bountyWood(bounty)) } : {}), detailId: bountyDetailId(bounty.id),
      iconTexture: icon(bounty.icon), toastId: bountyToastId(++sequence), quest: canonQuest(bountyQuest(bounty)),
    })) })),
  })))};\n`;
}
