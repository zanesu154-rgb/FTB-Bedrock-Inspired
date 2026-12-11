import { biomeItem, dimensionItems, representativeTextures, spawnEggTextures } from "../schema/conditionArt";
import { lootTableName } from "../editor/lootTables";
import { entityReleaseKey, nodeReleaseKey } from "./releaseIcons";
import { resolveIconControl, type IconStripRegistry, type UsedFlipAnimations } from "./iconSequence";
import { LOTTERY_RARITIES, lotteryAnimated, rarityCode } from "./lottery";
import { carouselKey, carouselMembers, conditionTargets, groupName } from "../schema/anyOf";
import { isConditionTextKey } from "../schema/conditionText";
import { whenClause, whenIsActive } from "./whenText";
import type { ItemNames } from "../editor/mainPack";
import { normalizeLootTable, type Condition, type LeafReward, type Quest, type Reward } from "../schema/quest";
import type { LangPack } from "../schema/lang";
import { type SkinId } from "../skin/frames";
import { BTB_TEXTURES } from "../skin/btb";
import type { UiControl } from "./jsonUi";
import { wrapTooltipText } from "./tooltipText";
import { formatCooldown } from "../editor/preview";
import { GENERATED_VANILLA_NAMES } from "../skin/vanilla-icons.generated";
import { releaseIdFor, resolveForeground, VANILLA_ICONS } from "../skin/vanilla-icons";
import { ENTITY_NAME_OVERRIDES } from "../skin/vanillaNameOverrides";
import { bountyDetailId, bountyQuest, bountyWood } from "../schema/bounty";
import type { Bounty } from "../schema/quest";

export const DETAIL_SLOTS = 38;
export const DETAIL_PREV_SLOT = 3;
export const DETAIL_NEXT_SLOT = 37;
export const DETAIL_PROGRESS_START = 31;
/** Side border of start_canvas.png (nine-slice left/right). */
const START_CANVAS_SIDE = 8;
export const DETAIL_LIMIT = 6;
export const DESCRIPTION_LIMIT = 1000;
export const CHEST_UI_WARNING_BYTES = 1024 * 1024;
export const DETAIL_PANEL_MARKER = "|panel:01|";
export const DETAIL_SHARED_UNDERLAY = "tzgq_shared_detail_underlay";
export const DETAIL_SHARED_OVERLAY = "tzgq_shared_detail_overlay";
export const detailMarker = (id: string) => `|detail:${id}${DETAIL_PANEL_MARKER}`;
const collection = "container_items";
const hover = { binding_type: "collection", binding_collection_name: collection, binding_name: "#hover_text" };
const details = { binding_type: "collection_details", binding_collection_name: collection, binding_condition: "once" };
export const hasTag = (tag: string) => `(not ((#hover_text - '${tag}') = #hover_text))`;
const view = (source_property_name: string, target_property_name = "#visible") => ({
  binding_type: "view", source_property_name, target_property_name,
});
const box = (x: number, y: number, w: number | string, h: number | string): UiControl => ({
  anchor_from: "top_left", anchor_to: "top_left", offset: [x, y], size: [w, h],
});
const image = (texture: string, alpha = 1): UiControl => ({
  ...box(0, 0, "100%", "100%"), type: "image", texture: `textures/tzgq/${texture}`, alpha,
});
export const OVERLAY_TEXTURE = "textures/ui/Black";

export function fullScreenOverlay(skin: SkinId): UiControl {
  // Legacy books use an inset data root, so expand equally on both sides.
  const dimension = skin === "btb" ? "100%" : "100% + 16px";
  return { anchor_from: "center", anchor_to: "center", size: [dimension, dimension] };
}

export function scrollBlocker(layer = 0): UiControl {
  return {
    ...box(0, 0, "100%", "100%"),
    type: "scroll_view",
    layer,
    touch_mode: "$touch",
    scrollbar_touch_button: "button.scrollbar_touch",
    always_listen_to_input: false,
    always_handle_pointer: true,
    allow_scroll_even_when_content_fits: true,
    scroll_content: "shield_scroll_content",
    scroll_view_port: "shield_scroll_viewport",
    button_mappings: [{
      from_button_id: "button.menu_select",
      to_button_id: "button.scrollbar_touch",
      mapping_type: "pressed",
      button_up_right_of_first_refusal: true,
    }],
    controls: [{
      shield_scroll_viewport: {
        type: "panel",
        size: ["100%", "100%"],
        clips_children: true,
        controls: [{
          shield_scroll_content: {
            type: "panel",
            size: ["100%", "100%"],
          },
        }],
      },
    }],
  } as UiControl;
}

export function overlayShield(skin: SkinId): UiControl {
  return {
    ...box(0, 0, "100%", "100%"), type: "input_panel", consume_hover_events: true,
    controls: [
      { dim: { ...box(0, 0, "100%", "100%"), type: "image", texture: OVERLAY_TEXTURE, alpha: skin === "btb" ? 0.6 : 0.7 } },
      { shield_scroll: scrollBlocker(0) },
    ],
  };
}

const label = (text: string, x: number, y: number, w: number, h = 14): UiControl => ({
  ...box(x, y, w, h), type: "label", text, localize: true, layer: 3,
});
function gate(marker: string, slot: number, control: UiControl): UiControl {
  return { ...control, collection_index: slot, bindings: [details, hover, view(hasTag(marker))] };
}
export const VANILLA_TOOLTIP = "textures/ui/purpleBorder";
const enabled = "|enabled|";

export type TooltipViewport = { minX: number; maxX: number; minY: number; maxY: number };
export const DEFAULT_TOOLTIP_VIEWPORT: TooltipViewport = { minX: -132, maxX: 482, minY: -50, maxY: 274 };

export function tooltipBounds(
  x: number,
  y: number,
  text: readonly string[],
  viewport: TooltipViewport = DEFAULT_TOOLTIP_VIEWPORT,
  iconWidth = 20,
  _iconHeight = 20,
  extraLines = 0,
) {
  const widths = text.map(line => [...line.replace(/§./g, "")].reduce((length, char) =>
    length + (/[^\u0000-\u00ff]/u.test(char) ? 8 : char === " " ? 3 : 5), 0));
  const contentWidth = Math.max(20, Math.min(165, Math.max(0, ...widths)));
  const rows = Math.max(1, ...widths.map(width => Math.ceil(width / contentWidth))) + extraLines;
  const width = contentWidth + 10;
  const maxHeight = Math.max(20, viewport.maxY - viewport.minY);
  const titleHeight = Math.min(maxHeight - 10, rows * 11);
  const height = 9 + titleHeight;
  const flipLeft = x + iconWidth + 2 + width > viewport.maxX;
  const anchor = flipLeft ? "top_right" : "top_left";
  const offsetX = flipLeft ? -2 : iconWidth + 2;
  let offsetY = -8;
  if (y + offsetY < viewport.minY) offsetY = viewport.minY - y;
  if (y + offsetY + height > viewport.maxY) offsetY = Math.max(viewport.minY - y, viewport.maxY - height - y);
  const bodyOffsetX = flipLeft ? -4 : 4;
  const bodyOffsetY = 4;
  return { flipLeft, anchor, offsetX, offsetY, bodyOffsetX, bodyOffsetY, width, height };
}

function wrappedTooltipKey(key: string, width: number, language: LangPack) {
  const english = language.en_US[key];
  const chinese = language.zh_CN[key];
  const wrappedEnglish = english === undefined ? undefined : wrapTooltipText(english, width);
  const wrappedChinese = chinese === undefined ? undefined : wrapTooltipText(chinese, width);
  if (wrappedEnglish === english && wrappedChinese === chinese) return key;
  const wrappedKey = `tzgq.hover.${width}.${key}`;
  if (wrappedEnglish !== undefined) language.en_US[wrappedKey] = wrappedEnglish;
  if (wrappedChinese !== undefined) language.zh_CN[wrappedKey] = wrappedChinese;
  return wrappedKey;
}

/** Size the frame and wrapping from the same text column. The native stack measures height. */
export function tooltipContents(rows: Record<string, UiControl>[], anchor = "top_left", contentWidth?: number, language?: LangPack): Record<string, UiControl>[] {
  const left = anchor.endsWith("left");
  const top = anchor.startsWith("top");
  const boundedRows = contentWidth === undefined ? rows : rows.map(row => Object.fromEntries(
    Object.entries(row).map(([name, control]): [string, UiControl] => {
      const label: UiControl = { ...control, size: ["100%", "default"] };
      delete label.max_size;
      if (language && label.localize && label.text) label.text = wrappedTooltipKey(label.text, contentWidth, language);
      return [name, label];
    })));
  return [
    { background: { ...image("chest_panel_shade"), texture: VANILLA_TOOLTIP,
      size: [contentWidth === undefined ? "100%sm + 8px" : contentWidth + 8, "100%sm + 8px"],
      anchor_from: anchor, anchor_to: anchor, offset: [0, 0], layer: 0 } },
    { body_text: {
      ...box(left ? 4 : -4, top ? 4 : -4, contentWidth ?? "100%c", "100%c"),
      anchor_from: anchor, anchor_to: anchor, type: "stack_panel", orientation: "vertical", layer: 1,
      collection_name: collection, controls: boundedRows,
    } },
  ];
}

export function tooltipContentWidth(text: readonly string[], maxWidth = 165) {
  if (!text.length) return maxWidth;
  return Math.min(maxWidth, tooltipBounds(0, 0, text.flatMap(value => value.split(/\r?\n/))).width - 6);
}

function tooltipButton(
  actionSlot: number,
  x: number,
  y: number,
  title: string,
  hint: string,
  language?: LangPack,
  progressSlot?: number,
  viewport: TooltipViewport = DEFAULT_TOOLTIP_VIEWPORT,
  /** Extra lines under the name, such as a choice reward's options. */
  extra: { lines?: { text: string }[]; fitText?: boolean } = {},
): UiControl {
  const size = 20;
  const localized = (key: string) => [language?.en_US[key], language?.zh_CN[key]].filter((value): value is string => value !== undefined);
  const text = localized(title);
  const hints = [language?.en_US[hint], language?.zh_CN[hint]].filter((value): value is string => !!value);
  const lines = extra.lines ?? [];
  const extraLines = (progressSlot !== undefined ? 1 : 0) + (hints.length > 0 ? 1 : 0) + lines.length;
  const { anchor, offsetX, offsetY } = tooltipBounds(
    x, y, [...text, ...hints, ...lines.flatMap(entry => localized(entry.text))], viewport, size, size, extraLines,
  );
  const active = button("claim", actionSlot, x, y, size, enabled).controls![2].press;
  active.size = [size, size];
  const line = (key: string): UiControl => ({
    type: "label", text: key, localize: true,
    max_size: [165, 180],
    allow_clipping: false,
  });
  const progress: UiControl | undefined = progressSlot === undefined ? undefined : {
    ...line(title), text: "#tzgq_progress", localize: false, collection_index: progressSlot,
    bindings: [details, { ...hover, binding_name_override: "#tzgq_progress" }],
  };
  const content = (hint?: string) => {
    const width = extra.fitText ? tooltipContentWidth([...text, ...lines.flatMap(entry => localized(entry.text)),
      ...(hint ? localized(hint) : [])]) : undefined;
    return tooltipContents([
      { name: line(title) },
      ...lines.map((entry, i) => ({ [`line_${i}`]: line(entry.text) })),
      ...(progress ? [{ count: progress }] : []),
      ...(hint ? [{ hint: { ...line(hint), color: [1, 0.75, 0.2] as [number, number, number] } }] : []),
    ], anchor, width, language);
  };
  const highlight = {
    ...box(offsetX, offsetY, 1, 1), type: "panel", layer: 90, allow_clipping: false,
  } satisfies UiControl;
  active.controls = [{ highlight: { ...highlight, controls: content(hint) } }];
  // A separate hover target omits container button mappings until the action is available.
  const passive = { ...active };
  delete passive.button_mappings;
  delete passive.sound_name;
  passive.controls = [{ highlight: { ...highlight, controls: content() } }];
  return {
    ...box(x, y, size, size), type: "collection_panel", collection_name: collection, layer: 6,
    controls: [
      { hover_only: {
        ...box(0, 0, size, size), type: "collection_panel", collection_name: collection,
        collection_index: actionSlot, bindings: [details, hover, view(`(not ${hasTag(enabled)})`)],
        controls: [{ hint_target: passive }],
      } },
      { usable: gate(enabled, actionSlot, {
        ...box(0, 0, size, size), type: "collection_panel", collection_name: collection,
        controls: [{ press: active }],
      }) },
    ],
  };
}

/** A choice reward's tooltip lists one "- option" line per option (§5); rarity colours live in the text. */
function rewardTooltipExtra(reward: Reward, key: string) {
  if (reward.type === "choice") return { fitText: true,
    lines: reward.options.map((_, k) => ({ text: `${key}.option.${k}.line` })) };
  return { fitText: reward.type === "random" };
}

function hoverTooltip(
  slot: number,
  x: number,
  y: number,
  width: number,
  height: number,
  title: string,
  language?: LangPack,
  viewport: TooltipViewport = DEFAULT_TOOLTIP_VIEWPORT,
): UiControl {
  const text = [language?.en_US[title], language?.zh_CN[title]].filter((value): value is string => value !== undefined);
  const { anchor, offsetX, offsetY, bodyOffsetX, bodyOffsetY } = tooltipBounds(
    x, y, text.length ? text : [title], viewport, width, height,
  );
  const line: UiControl = { type: "label", text: title, localize: true, max_size: [165, 180], allow_clipping: false };
  const highlight: UiControl = {
    ...box(offsetX, offsetY, 1, 1), type: "panel", layer: 90, allow_clipping: false,
    controls: [
      { background: { ...image("chest_panel_shade"), texture: VANILLA_TOOLTIP, size: ["100%sm + 8px", "100%sm + 8px"],
        anchor_to: anchor, offset: [0, 0], layer: 0 } },
      { body_text: {
        ...box(bodyOffsetX, bodyOffsetY, "100%c", "100%c"), anchor_to: anchor, type: "stack_panel", orientation: "vertical", layer: 1,
        collection_name: collection,
        controls: [{ name: line }],
      } },
    ],
  };
  return {
    ...box(x, y, width, height), type: "button", collection_index: slot, layer: 6,
    consume_hover_events: true, hover_control: "highlight",
    controls: [{ highlight }],
  };
}

function titleClose(slot: number): UiControl {
  const control = button("close", slot, 325, 4, 18, enabled);
  const press = control.controls![2].press;
  control.controls = [
    { close_icon: { ...box(5, 4, 8, 8), type: "image", texture: "textures/tzgq/start_close", layer: 2 } },
    { press },
  ];
  return control;
}

export const iconX = (center: number, index: number, count: number) => center - (count * 24 - 4) / 2 + index * 24;

function button(text: string, slot: number, x: number, y: number, width: number, marker?: string): UiControl {
  const control: UiControl = {
    ...box(x, y, width, 16), type: "collection_panel", collection_name: collection, layer: 6,
    controls: [
      { face: image("start_hover", 0.35) },
      { caption: { ...label(`tzgq.ui.${text}`, 1, 2, width - 2), text_alignment: "center" } },
      { press: {
        ...box(0, 0, width, 16), type: "button", collection_index: slot, layer: 5,
        bindings: [details], consume_hover_events: true, sound_name: "random.click", hover_control: "highlight",
        button_mappings: ["button.menu_select", "button.menu_ok"].map(from_button_id => ({
          from_button_id, to_button_id: "button.container_auto_place", mapping_type: "pressed",
        })),
        controls: [{ highlight: image("start_hover", 0.25) }],
      } },
    ],
  };
  return marker ? gate(marker, slot, control) : control;
}
const states = ["locked", "active", "claimable", "complete"];

const defaultConditionArt = "textures/tzgq/detail_check_incomplete";

function conditionArt(condition: Condition, release?: ReadonlyMap<string, string>) {
  const members = carouselMembers(condition);
  const carousel = members ? release?.get(carouselKey(members.kind, members.ids)) : undefined;
  if (carousel) return carousel;
  if ((condition.type === "kill" && condition.entityId) || condition.type === "interact_entity") {
    const id = condition.entityId!;
    const egg = id + "_spawn_egg";
    const originalEgg = VANILLA_ICONS[egg] ?? spawnEggTextures[egg];
    return release?.get(entityReleaseKey(id)) ?? release?.get(egg) ?? originalEgg ?? defaultConditionArt;
  }
  const item = condition.type === "kill" ? "minecraft:iron_sword"
    : condition.type === "collect" || condition.type === "use_item" ? condition.itemId
    : condition.type === "break_block" || condition.type === "place_block" ? condition.blockId
    : condition.type === "reach_dimension" ? dimensionItems[condition.dimensionId]
    : condition.type === "reach_area" ? dimensionItems[condition.dimensionId] ?? "minecraft:compass"
    : condition.type === "reach_biome" ? biomeItem(condition.biomeId)
    : condition.type === "reach_height" ? "minecraft:elytra"
    : condition.type === "has_tag" ? "minecraft:name_tag"
    : condition.type === "scoreboard" ? "minecraft:oak_sign"
    : condition.type === "script_event" ? "minecraft:command_block"
    : undefined;
  return item ? release?.get(releaseIdFor(item) ?? item) ?? representativeTextures[item] ??
    (VANILLA_ICONS[item] ? resolveForeground(item, false).texture : defaultConditionArt) : defaultConditionArt;
}

const COUNTABLE_CONDITIONS = new Set<Condition["type"]>([
  "collect", "kill", "break_block", "place_block", "interact_entity", "use_item", "scoreboard",
]);

export function rewardCountText(reward: { type: string; count?: number | string; amount?: number; unit?: "points" | "levels" }): string | undefined {
  // Like Java FTB, a single item still shows "1" (docs/spec/ftb-parity.md §4).
  if (reward.type === "item") return String(reward.count ?? 1);
  if (reward.type === "xp") return reward.unit === "levels" ? `Lv${reward.amount}` : String(reward.amount);
  if (reward.type === "random") return "?";
  return undefined;
}

function rewardArt(reward: Reward | LeafReward, releaseTextures?: ReadonlyMap<string, string>): string {
  if (reward.type === "item") {
    return releaseTextures?.get(reward.itemId) ?? releaseTextures?.get(releaseIdFor(reward.itemId) ?? reward.itemId) ??
      (VANILLA_ICONS[reward.itemId] ? resolveForeground(reward.itemId, false).texture : "textures/tzgq/start_badge_claimable");
  }
  if (reward.type === "xp") return VANILLA_ICONS["minecraft:experience_bottle"];
  if (reward.icon) {
    const releaseId = nodeReleaseKey(reward.icon);
    return releaseTextures?.get(reward.icon) ?? (releaseId ? releaseTextures?.get(releaseId) : undefined) ?? resolveForeground(reward.icon, false).texture;
  }
  if (reward.type === "command") {
    return releaseTextures?.get("minecraft:command_block") ?? resolveForeground("minecraft:command_block", false).texture;
  }
  if (reward.type === "loot_table") {
    return releaseTextures?.get("minecraft:chest") ?? resolveForeground("minecraft:chest", false).texture;
  }
  if (reward.type === "choice") return "textures/ui/icon_blackfriday";
  return "textures/ui/random_dice";
}

function countBadgeBase(x: number, y: number): UiControl {
  return {
    ...box(x - 6, y + 13, 26, 8),
    type: "label",
    localize: false,
    color: [1, 1, 1],
    shadow: true,
    text_alignment: "right",
    font_scale_factor: 0.5,
    layer: 5,
    allow_clipping: false,
  };
}

export const DETAIL_DESC_CONTENT = "detail_desc_content";

export function detailDescContentTemplate(): UiControl {
  return {
    ...box(0, 0, "100%", "100%c"),
    type: "stack_panel",
    orientation: "vertical",
    controls: [{
      description: {
        ...box(0, 0, "100%", "default"),
        type: "label",
        text: "$desc_text",
        localize: true,
        text_alignment: "center",
        layer: 3,
      },
    }],
  };
}

/**
 * Prerequisite / follow-up arrows (docs/spec/ftb-parity.md §3). The hover text is a fixed localized line:
 * "view prerequisites" while the arrow has targets (|nav_prev| / |nav_next| on the state slot) and
 * "no prerequisites" on a dark arrow with no action when it has none (|no_prev| / |no_next|).
 */
function navArrows(direction: "left" | "right", actionSlot: number, gateSlot: number, x: number, y: number, viewport: TooltipViewport = DEFAULT_TOOLTIP_VIEWPORT): Record<string, UiControl>[] {
  const kind = direction === "left" ? "prev" : "next";
  const { anchor, offsetX, offsetY, bodyOffsetX, bodyOffsetY } = tooltipBounds(x, y, ["A".repeat(30)], viewport, 16, 16);
  const variant = (tag: string, text: string, dark: boolean): UiControl => gate(tag, gateSlot, {
    ...box(x, y, 16, 16),
    type: "collection_panel",
    collection_name: collection,
    layer: 6,
    controls: [
      { arrow_icon: {
        ...box(direction === "left" ? 3 : 4, 1, 9, 13), type: "image", texture: `textures/tzgq/detail_arrow_${direction}`, layer: 2,
        ...(dark ? { color: [0.12, 0.12, 0.12] } : {}),
      } },
      { press: {
        ...box(0, 0, 16, 16), type: "button", collection_index: actionSlot, layer: 5,
        bindings: [details], consume_hover_events: true, hover_control: "highlight",
        ...(dark ? {} : {
          sound_name: "random.click",
          button_mappings: ["button.menu_select", "button.menu_ok"].map(from_button_id => ({
            from_button_id, to_button_id: "button.container_auto_place", mapping_type: "pressed",
          })),
        }),
        controls: [{
          highlight: {
            ...box(offsetX, offsetY, 1, 1), type: "panel", layer: 90, allow_clipping: false,
            controls: [
              { background: { ...image("chest_panel_shade"), texture: VANILLA_TOOLTIP, size: ["100%sm + 8px", "100%sm + 8px"],
                anchor_to: anchor, offset: [0, 0], layer: 0 } },
              { body_text: {
                ...box(bodyOffsetX, bodyOffsetY, "100%c", "100%c"), anchor_to: anchor, type: "stack_panel", orientation: "vertical", layer: 1,
                controls: [{ name: { type: "label", text, localize: true, max_size: [150, 40], allow_clipping: false } }],
              } },
            ],
          },
        }],
      } },
    ],
  });
  // Siblings in the detail body: gated controls need the collection panel as their direct parent.
  return [
    { [`nav_${kind}`]: variant(`|nav_${kind}|`, `tzgq.ui.nav_view_${kind}`, false) },
    { [`nav_${kind}_none`]: variant(`|no_${kind}|`, `tzgq.ui.nav_none_${kind}`, true) },
  ];
}

const LOTTERY_PITCH = 34;
const LOTTERY_WINDOW = 170;
const LOTTERY_SECONDS_PER_CELL = 1;
const LOTTERY_FADE = 56;

/** Looping slides for the idle strip, one per pool size: one cell a second. */
export function lotterySlideAnimations(): Record<string, Record<string, unknown>> {
  return Object.fromEntries(Array.from({ length: 8 }, (_, i) => i + 1).map(n => [`tzgq_lot_slide_${n}`, {
    anim_type: "offset", easing: "linear", from: [0, 0], to: [-n * LOTTERY_PITCH, 0],
    duration: n * LOTTERY_SECONDS_PER_CELL, next: `@chest.tzgq_lot_slide_${n}`,
  }]));
}

/** Rarity frame texture (lot_frame_0 common … lot_frame_4 legend). */
export const lotteryFrameTexture = (index: number) => `textures/tzgq/lot_frame_${index}`;
/** Detail slots that carry the six rolling cells (the condition submit buttons, unused while the panel is open). */
export const LOTTERY_CELL_SLOT = 17;

/** What the runtime writes into a cell slot for a pool entry: its icon texture. */
export function lotteryCellText(entry: LeafReward, releaseTextures?: ReadonlyMap<string, string>) {
  return rewardArt(entry, releaseTextures);
}

/** generated/lottery.js: cell texts per random reward that plays the lottery, keyed campaign/quest/reward. */
export function lotteryArtSource(campaigns: readonly { id: string; quests: readonly Quest[] }[], releaseTextures?: ReadonlyMap<string, string>) {
  const art: Record<string, string[]> = {};
  for (const campaign of campaigns) for (const quest of campaign.quests) for (const reward of quest.rewards) {
    if (reward.type === "random" && lotteryAnimated(reward)) {
      art[`${campaign.id}/${quest.id}/${reward.id}`] = reward.pool.map(entry => lotteryCellText(entry.reward, releaseTextures));
    }
  }
  return `export const lotteryArt = ${JSON.stringify(art)};\n`;
}

/**
 * Lottery panel for a random reward (docs/spec/lottery.md); its state arrives as tags on the detail state slot.
 * The idle strip slides by UI animation. While rolling, six cells show what the script writes into six slots
 * (frame and icon textures bound from the slot text), and four copies of the row, a quarter cell apart, take
 * turns by the `|lot_q<n>|` tag, so the row slides without any icon changing visibility.
 */
function lotteryDialog(
  reward: Extract<Reward, { type: "random" }>, r: number, d: number, prefix: string, skin: SkinId,
  releaseTextures: ReadonlyMap<string, string> | undefined, iconStrips: IconStripRegistry | undefined, usedAnims: UsedFlipAnimations | undefined,
): UiControl {
  const state = d + 4;
  const n = reward.pool.length;
  const pad = (value: number) => String(value).padStart(2, "0");
  const centerY = 48;
  const windowX = 105 - LOTTERY_WINDOW / 2;
  const middle = LOTTERY_WINDOW / 2;
  const panelColor: [number, number, number] = skin === "btb" ? [0.118, 0.129, 0.157] : [0.776, 0.776, 0.776];
  const tinted = (texture: string, alpha: number, color: [number, number, number]): UiControl => ({ ...image(texture, alpha), color });
  const panel = (controls: Record<string, UiControl>[], layer = 1): UiControl => ({
    type: "collection_panel", collection_name: collection, size: ["100%", "100%"], layer, controls,
  });
  const resultCounts = reward.pool.flatMap(({ reward: entry }, j) =>
    entry.type === "item" && typeof entry.count === "string" ? [{
      [`lottery_count_${j}`]: gate(`|lot:${pad(j)}|`, state, {
        ...countBadgeBase(105 - 10, centerY - 10), text: entry.count,
      }),
    }] : []);
  // Cells carry icons only; the rarity frame sits fixed on the middle cell.
  const staticCell = (j: number, x: number): UiControl =>
    resolveIconControl(rewardArt(reward.pool[j].reward, releaseTextures), box(x - 10, 7, 20, 20), iconStrips, usedAnims, { layer: 4 });
  const boundCell = (k: number, x: number): UiControl => ({
    ...box(x - 10, 7, 20, 20), type: "image", layer: 4, collection_index: d + LOTTERY_CELL_SLOT + k + 2,
    bindings: [hover, view("(#hover_text - '§f' - '§o' - '§r')", "#texture")],
  });
  return gate(`|lottery:${r}|`, state, {
    type: "collection_panel", collection_name: collection, size: ["100%", "100%"], layer: 80,
    controls: [
      { lottery_shield: overlayShield(skin) },
      { dialog: {
        type: "collection_panel", collection_name: collection, size: [210, 108], layer: 1,
        controls: [
          { frame: image("start_canvas") },
          { lottery_text_title: { ...label(`${prefix}.reward.${r}`, 12, 8, 186), text_alignment: "center", color: [0.16, 0.16, 0.16] } },
          // One solid colour behind the reel, matched by the fades, so their edges vanish into it.
          // (BTB's panel texture is slightly translucent, so there the whole inside of the dialog gets it.)
          { reel_bg: { ...tinted("lot_solid", 1, panelColor),
            ...(skin === "btb" ? box(3, 3, 204, 102) : box(windowX, centerY - 18, LOTTERY_WINDOW, 36)), layer: 1 } },
          { reel: {
            type: "collection_panel", collection_name: collection, ...box(windowX, centerY - 17, LOTTERY_WINDOW, 34), clips_children: true, layer: 3,
            controls: [
              { idle_strip: gate("|lot_idle|", state, {
                ...box(0, 0, LOTTERY_WINDOW, 34), type: "collection_panel", collection_name: collection,
                anims: [`@chest.tzgq_lot_slide_${n}`],
                controls: Array.from({ length: n + 6 }, (_, i) => i - 3).map(i => ({
                  [`idle_${i + 3}`]: staticCell(((i % n) + n) % n, middle + i * LOTTERY_PITCH),
                })),
              }) },
              ...Array.from({ length: 4 }, (_, quarter) => ({
                [`roll_${quarter}`]: gate(`|lot_q${quarter}|`, state, {
                  ...box(0, 0, LOTTERY_WINDOW, 34), type: "collection_panel", collection_name: collection,
                  controls: [-2, -1, 0, 1, 2, 3].map(k => ({
                    [`cell_${k + 2}`]: boundCell(k, middle + k * LOTTERY_PITCH - quarter * LOTTERY_PITCH / 4),
                  })),
                }),
              })),
              // Both edges fade into the panel.
              { fade_left: { ...tinted("lot_fade_left", 1, panelColor), ...box(0, 0, LOTTERY_FADE, 34), layer: 8, keep_ratio: false } },
              { fade_right: { ...tinted("lot_fade_right", 1, panelColor), ...box(LOTTERY_WINDOW - LOTTERY_FADE, 0, LOTTERY_FADE, 34), layer: 8, keep_ratio: false } },
            ],
          } },
          // Middle frame: common while scrolling, the win's rarity once stopped (drawn over common).
          { frame_common: {
            ...box(105 - 16, centerY - 16, 32, 32), type: "image", texture: lotteryFrameTexture(0), layer: 9,
            collection_index: state, bindings: [details, hover, view(`(not ${hasTag("|rar:")})`)],
          } },
          ...LOTTERY_RARITIES.slice(1).map((_, i) => ({
            [`frame_${LOTTERY_RARITIES[i + 1]}`]: gate(`|rar:${i + 1}|`, state, {
              ...box(105 - 16, centerY - 16, 32, 32), type: "image", texture: lotteryFrameTexture(i + 1), layer: 10,
            }),
          })),
          { names: gate("|lot_done|", state, panel(reward.pool.map((_, j) => ({
            [`lottery_text_${j}`]: gate(`|lot:${pad(j)}|`, state, {
              ...label(`${prefix}.reward.${r}.pool.${j}`, 12, 68, 186, 12), text_alignment: "center", color: [0.16, 0.16, 0.16],
            }),
          })), 4)) },
          ...(resultCounts.length > 0 ? [{ result_counts: gate("|lot_done|", state, panel(resultCounts, 11)) }] : []),
          { can_spin: gate("|lot_can|", state, panel([
            { spin: button("lottery_spin", d + 29, 12, 84, 85, enabled) },
            { back: button("back", d + 30, 113, 84, 85, enabled) },
          ])) },
          { view_only: gate("|lot_view|", state, panel([{ back: button("back", d + 30, 62, 84, 86, enabled) }])) },
          { spinning: gate("|lot_spin|", state, panel([
            { lottery_text_hint: { ...label("tzgq.ui.lottery_skip", 12, 86, 186, 12), text_alignment: "center", color: [0.35, 0.35, 0.35] } },
            // The whole panel skips while rolling.
            { skip: gate(enabled, d + 23, {
              ...box(0, 0, 210, 108), type: "button", layer: 20,
              consume_hover_events: true, sound_name: "random.click",
              button_mappings: ["button.menu_select", "button.menu_ok"].map(from_button_id => ({
                from_button_id, to_button_id: "button.container_auto_place", mapping_type: "pressed",
              })),
            }) },
          ])) },
          { finished: gate("|lot_done|", state, panel([{ ok: button("lottery_ok", d + 24, 62, 84, 86, enabled) }])) },
        ],
      } },
    ],
  });
}

/** Where the detail heading sits: centred between the close button and the header tags. */
export function detailHeading(quest: Pick<Quest, "repeatable" | "optional">) {
  let tagRight = 321;
  if (quest.repeatable) tagRight -= 12 + 3;
  if (quest.optional) tagRight -= 12 + 3;
  const headingMargin = tagRight < 321 ? Math.max(28, 350 - tagRight) : 28;
  return { headingMargin, headingWidth: Math.max(80, 350 - headingMargin * 2) };
}

const DETAIL_FOOTER_Y = 201;

function detailLayer(marker: string, skin: SkinId, controls: NonNullable<UiControl["controls"]>, shield?: UiControl): UiControl {
  return gate(marker, 0, {
    ...fullScreenOverlay(skin), type: "collection_panel", collection_name: collection, layer: 420,
    controls: [
      ...(shield ? [{ shield }] : []),
      { body: {
        type: "collection_panel", collection_name: collection, size: [350, 224], layer: 2, controls,
      } },
    ],
  });
}

function sharedDetailControls(d: number, skin: SkinId, viewport: TooltipViewport): {
  shield: UiControl;
  underlay: NonNullable<UiControl["controls"]>;
  overlay: NonNullable<UiControl["controls"]>;
} {
  // Dividers stop at the frame's inner edge. The default frame (start_canvas, nine-slice 8/23/8/8) has an
  // 8-unit side border; its 3-unit outline alone let the lines run over the grey border.
  const frameInsetLeft = skin === "btb" ? BTB_TEXTURES.panel_bg : START_CANVAS_SIDE;
  const frameInsetRight = skin === "btb" ? BTB_TEXTURES.panel_bg : START_CANVAS_SIDE;
  const dividerX = frameInsetLeft;
  const dividerWidth = 350 - frameInsetLeft - frameInsetRight;
  const dividerTexture = skin === "btb" ? "textures/tzgq/detail_divider" : OVERLAY_TEXTURE;
  const dividerAlpha = skin === "btb" ? 0.25 : 0.28;
  const divider = (x: number, y: number, w: number, h: number): UiControl => ({
    ...box(x, y, w, h), type: "image", texture: dividerTexture, alpha: dividerAlpha, layer: 1, keep_ratio: false,
  });
  return {
    shield: overlayShield(skin),
    underlay: [
      { frame: image("start_canvas") },
      { divider_top: divider(dividerX, 39, dividerWidth, 1) },
      { divider_mid_v: divider(175, 40, 1, 61) },
      { divider_mid_h: divider(dividerX, 101, dividerWidth, 1) },
      { divider_bottom: divider(dividerX, 195, dividerWidth, 1) },
      ...states.map(state => ({ [`state_${state}`]: gate(`|${state}|`, d + 4, label(`tzgq.ui.${state}`, 16, 28, 318)) })),
      { goals: { ...label("tzgq.ui.detail_goals", 16, 44, 150), text_alignment: "center", color: [0.05, 0.9, 0.9] } },
      { rewards: { ...label("tzgq.ui.detail_rewards", 184, 44, 150), text_alignment: "center", color: [1, 0.65, 0.06] } },
    ],
    overlay: [
      { close: titleClose(d) },
      ...navArrows("left", d + DETAIL_PREV_SLOT, d + 4, 8, 43, viewport),
      ...navArrows("right", d + DETAIL_NEXT_SLOT, d + 4, 326, 43, viewport),
      { inspect: button("inspect", d + 1, 16, DETAIL_FOOTER_Y, 80, "|enabled|") },
      { back: button("back", d, 254, DETAIL_FOOTER_Y, 80, "|enabled|") },
      { confirmation: gate("|confirm|", d + 4, {
        type: "collection_panel", collection_name: collection, size: ["100%", "100%"], layer: 80,
        controls: [
          { confirmation_shield: overlayShield(skin) },
          { dialog: {
            type: "collection_panel", collection_name: collection, size: [210, 84], layer: 1,
            controls: [
              { frame: image("start_canvas") },
              ...["claim", "consume"].map(kind => ({ [kind]: gate(`|${kind}|`, d + 4, label(`tzgq.ui.${kind}_prompt`, 12, 35, 186)) })),
              { accept: button("confirm", d + 29, 12, 61, 85) },
              { cancel: button("back", d + 30, 110, 61, 85) },
            ],
          } },
        ],
      }) },
    ],
  };
}

export function sharedDetailLayers(d: number, skin: SkinId, viewport: TooltipViewport) {
  const { shield, underlay, overlay } = sharedDetailControls(d, skin, viewport);
  return {
    underlay: detailLayer(DETAIL_PANEL_MARKER, skin, underlay, shield),
    overlay: detailLayer(DETAIL_PANEL_MARKER, skin, overlay),
  };
}

export function questDetailUi(quest: Quest, id: string, d: number, language?: LangPack, releaseTextures?: ReadonlyMap<string, string>, skin: SkinId = "prototype", viewport: TooltipViewport = DEFAULT_TOOLTIP_VIEWPORT, iconStrips?: IconStripRegistry, usedAnims?: UsedFlipAnimations, includeShared = true): UiControl {
  const prefix = `tzgq.detail.${id}`;
  const shared = includeShared ? sharedDetailControls(d, skin, viewport) : undefined;
  const headerTags: Record<string, UiControl>[] = [];
  let tagRight = 321;
  const pushTag = (name: string, iconTexture: string, iconWidth: number, iconHeight: number, tooltipKey?: string) => {
    tagRight -= iconWidth;
    const tagY = 6 + Math.round((13 - iconHeight) / 2);
    headerTags.push({ [name]: {
      ...box(tagRight, tagY, iconWidth, iconHeight),
      type: "image", texture: iconTexture, layer: 3,
    } });
    if (tooltipKey) {
      headerTags.push({ [`${name}_tip`]: hoverTooltip(d + 4, tagRight, tagY, iconWidth, iconHeight, tooltipKey, language, viewport) });
    }
    tagRight -= 3;
  };
  if (quest.repeatable) pushTag("tag_repeatable", "textures/ui/refresh_hover", 12, 9, `${prefix}.repeatable`);
  if (quest.optional) pushTag("tag_optional", "textures/ui/trade_icon", 12, 11);
  const { headingMargin, headingWidth } = detailHeading(quest);
  return detailLayer(detailMarker(id), skin, [
    ...(shared?.underlay ?? []),
    { heading: { ...label(quest.titleKey, headingMargin, 6, headingWidth), text_alignment: "center", color: [0.16, 0.16, 0.16] } },
    ...headerTags,
    ...(quest.repeatable ? [
      { state_cooldown_icon: gate("|cooldown|", d + 4, { ...box(16, 29, 10, 10), type: "image", texture: "textures/ui/timer", layer: 3 }) },
      { state_cooldown_time: gate("|cooldown|", d + 4, {
        ...box(29, 30, 90, 8), type: "collection_panel", collection_name: collection, layer: 3,
        controls: [{
          text: {
            ...box(0, 0, 90, 8), type: "label", text: "#hover_text", localize: false,
            color: [1, 1, 1], shadow: true, font_scale_factor: 0.8,
            collection_index: d + 2,
            bindings: [{ binding_name: "#hover_text", binding_type: "collection", binding_collection_name: collection, binding_condition: "always" }],
          },
        }],
      }) },
    ] : []),
    { description_scroll: {
      ...box(9, 104, 332, 88), type: "panel", layer: 2, clips_children: true,
      controls: [{
        "scroll@common.scrolling_panel": {
          ...box(0, 0, "100%", "100%"),
          $show_background: false,
          $scrolling_content: `chest.${DETAIL_DESC_CONTENT}`,
          $scrolling_content_anchor_from: "top_left",
          $scrolling_content_anchor_to: "top_left",
          $allow_scrolling_even_when_content_fits: false,
          $desc_text: quest.descriptionKey,
          $scroll_size: [5, "100%"],
          $scroll_size_touch: [5, "100%"],
          $scroll_bar_left_padding_size: [2, 0],
          $scroll_bar_right_padding_size: [0, 0],
          $scroll_bar_left_padding_size_touch: [2, 0],
          $scroll_bar_right_padding_size_touch: [0, 0],
          $scroll_bar_contained_touch: false,
          $view_port_size_touch: ["fill", "100%"],
          $scroll_box_visible_touch: false,
          $scroll_track_image_control: "common.empty_panel",
          $scroll_box_mouse_image_control: "chest.graph_scroll_thumb",
          $scroll_box_touch_image_control: "chest.graph_scroll_thumb",
          $scrolling_pane_size: ["100%", "100%"],
          $scrolling_pane_offset: [0, 0],
        },
      }],
    } },
    ...quest.conditions.slice(0, DETAIL_LIMIT).flatMap((condition, i) => {
      const x = iconX(91, i, quest.conditions.length);
      const y = 65;
      const slot = d + 5 + i;
      const target = resolveIconControl(conditionArt(condition, releaseTextures), box(x, y, 20, 20), iconStrips, usedAnims, { layer: 2 });
      const badge = { ...box(x + 12, y - 2, 9, 9), type: "image", layer: 3 };
      const isCheckmark = condition.type === "checkmark";
      const countable = COUNTABLE_CONDITIONS.has(condition.type);
      return [
        { [`condition_icon_${i}`]: gate("|incomplete|", slot, { ...target, alpha: 0.6 }) },
        { [`condition_pending_${i}`]: gate("|pending|", slot, { ...target, alpha: 0.6 }) },
        ...["ready", "done"].flatMap(status => isCheckmark
          ? [{ [`condition_active_${i}_${status}`]: gate(`|${status}|`, slot, {
            ...target, alpha: 1, layer: 2,
            texture: `textures/tzgq/${status === "ready" ? "detail_check_ready" : "start_badge_complete"}`,
          }) }]
          : [
            { [`condition_active_${i}_${status}`]: gate(`|${status}|`, slot, { ...target, alpha: 1, layer: 2 }) },
            { [`condition_${status}_${i}`]: gate(`|${status}|`, slot, {
              ...badge, texture: `textures/tzgq/${status === "ready" ? "detail_check_ready" : "start_badge_complete"}`,
            }) },
          ]),
        // box() sets top-left anchors; without them the badge was placed from the panel centre.
        ...("when" in condition && condition.when?.time ? [{ [`condition_time_${i}`]: {
          ...box(x + 10, y - 4, 10, 10), type: "image", layer: 6,
          texture: `textures/tzgq/${condition.when.time === "day" ? "time_day" : "time_night"}`,
          collection_index: slot,
          bindings: [details, hover, view("((#hover_text - '|done|') = #hover_text)")],
        } }] : []),
        ...(countable ? [{ [`condition_count_${i}`]: {
          ...box(x - 6, y + 13, 26, 8),
          type: "collection_panel",
          collection_name: collection,
          layer: 5,
          controls: [{
            text: {
              ...box(0, 0, "100%", "100%"),
              type: "label",
              text: "#hover_text",
              localize: false,
              color: [1, 1, 1] as [number, number, number],
              shadow: true,
              text_alignment: "right",
              font_scale_factor: 0.5,
              allow_clipping: false,
              collection_index: d + DETAIL_PROGRESS_START + i,
              bindings: [{
                binding_name: "#hover_text",
                binding_type: "collection",
                binding_collection_name: collection,
                binding_condition: "always",
              }],
            },
          }],
        } }] : []),
        { [`condition_target_${i}`]: tooltipButton(d + 17 + i, x, y, `${prefix}.condition.${i}`, "tzgq.ui.detail_click_submit", language, d + DETAIL_PROGRESS_START + i, viewport) },
      ];
    }),
    ...quest.rewards.slice(0, DETAIL_LIMIT).flatMap((reward, i) => {
      const x = iconX(259, i, quest.rewards.length);
      const y = 65;
      const slot = d + 11 + i;
      const texture = rewardArt(reward, releaseTextures);
      const countText = rewardCountText(reward);
      return [
        { [`reward_icon_${i}`]: resolveIconControl(texture, box(x, y, 20, 20), iconStrips, usedAnims, { layer: 3 }) },
        ...["available", "claimed"].map(status => ({ [`reward_badge_${i}_${status}`]: gate(`|${status}|`, slot, {
          ...(status === "available" ? box(x + 12, y - 2, 10, 10) : box(x + 12, y - 2, 9, 9)),
          type: "image", layer: 4,
          texture: `textures/tzgq/start_badge_${status === "available" ? "claimable" : "complete"}`,
        }) })),
        ...(countText !== undefined ? [{ [`reward_count_${i}`]: { ...countBadgeBase(x, y), text: countText } }] : []),
        { [`reward_target_${i}`]: tooltipButton(d + 23 + i, x, y, `${prefix}.reward.${i}`,
          reward.type === "choice" ? "tzgq.ui.detail_click_choose" : lotteryAnimated(reward) ? "tzgq.ui.detail_click_lottery" : "tzgq.ui.detail_click_claim",
          language, undefined, viewport, rewardTooltipExtra(reward, `${prefix}.reward.${i}`)) },
      ];
    }),
    ...quest.rewards.slice(0, DETAIL_LIMIT).flatMap((reward, r) => reward.type !== "choice" ? [] : [{
      [`choice_dialog_${r}`]: gate(`|choice:${r}|`, d + 4, {
        type: "collection_panel", collection_name: collection, size: ["100%", "100%"], layer: 80,
        controls: [
          { choice_shield: overlayShield(skin) },
          { dialog: {
            type: "collection_panel", collection_name: collection, size: [210, 108], layer: 1,
            controls: [
              { frame: image("start_canvas") },
              { prompt: { ...label("tzgq.ui.choice_prompt", 12, 12, 186), text_alignment: "center", color: [0.16, 0.16, 0.16] } },
              ...reward.options.flatMap((option, k) => {
                const ox = iconX(105, k, reward.options.length);
                const oy = 40;
                const optCount = rewardCountText(option);
                const choiceViewport: TooltipViewport = {
                  minX: viewport.minX - 70, maxX: viewport.maxX - 70,
                  minY: viewport.minY - 58, maxY: viewport.maxY - 58,
                };
                return [
                  { [`option_icon_${k}`]: resolveIconControl(rewardArt(option, releaseTextures), box(ox, oy, 20, 20), iconStrips, usedAnims, { layer: 3 }) },
                  ...(optCount !== undefined ? [{ [`option_count_${k}`]: { ...countBadgeBase(ox, oy), text: optCount } }] : []),
                  { [`option_target_${k}`]: tooltipButton(d + 23 + k, ox, oy, `${prefix}.reward.${r}.option.${k}`, "tzgq.ui.detail_click_choose", language, undefined, choiceViewport) },
                ];
              }),
              { cancel: button("back", d + 30, 62, 82, 86) },
            ],
          } },
        ],
      }),
    }]),
    ...quest.rewards.slice(0, DETAIL_LIMIT).flatMap((reward, r) => reward.type !== "random" || !lotteryAnimated(reward) ? [] : [{
      [`lottery_dialog_${r}`]: lotteryDialog(reward, r, d, prefix, skin, releaseTextures, iconStrips, usedAnims),
    }]),
    ...(shared?.overlay ?? []),
  ], shared?.shield);
}

export function bountyDetailUi(bounty: Bounty, d: number, language: LangPack | undefined, textures: ReadonlyMap<string, string>,
  skin: SkinId, viewport: TooltipViewport, strips?: IconStripRegistry, animations?: UsedFlipAnimations): UiControl {
  const id = bountyDetailId(bounty.id);
  const root = questDetailUi(bountyQuest(bounty), id, d, language, textures, skin, viewport, strips, animations);
  const body = root.controls!.find(group => group.body)!.body;
  const groups = body.controls!;
  const confirmation = groups.find(group => group.confirmation)!.confirmation;
  const dialog = confirmation.controls!.find(group => group.dialog)!.dialog;
  dialog.controls!.push({ abandon: gate("|abandon|", d + 4, label("tzgq.ui.bounty_abandon_prompt", 12, 35, 186)) });
  body.controls = groups.filter(group => !("inspect" in group) &&
    !Object.keys(group).some(key => key.startsWith("nav_") || key.startsWith("state_")));
  const heading = body.controls.find(group => group.heading)!.heading;
  heading.size = [238, 14];
  heading.offset = [64, 7];
  const statusLabel = (text: string) => label(text, 16, 28, 318);
  body.controls.push(
    ...[["offered", "bounty_offered"], ["active", "active"], ["ready", "bounty_ready"], ["failed", "bounty_failed"]].map(([state, key]) =>
      ({ [`bounty_status_${state}`]: gate(`|bty_status_${state}|`, d + 4, statusLabel(`tzgq.ui.${key}`)) })),
    { bounty_sign: { ...box(16, 7, 22, 16), type: "image", layer: 3,
      texture: `textures/tzgq/bounty/hanging_sign_${bountyWood(bounty)}_no_chains` } },
    { bounty_accept: button("bounty_accept", d + 1, 16, 201, 86, "|bty_accept|") },
    { bounty_abandon: button("bounty_abandon", d + 1, 16, 201, 86, "|bty_abandon|") },
    { bounty_claim: button("bounty_claim", d + 1, 16, 201, 86, "|bty_claim|") },
    { bounty_cancel_failed: button("bounty_cancel_failed", d + 1, 16, 201, 86, "|bty_cancel_failed|") },
    { bounty_limit: gate("|bty_limit|", d + 4, label("tzgq.ui.bounty_limit", 16, 203, 122)) },
    { bounty_time: gate("|bty_status_time|", d + 4, {
      ...box(16, 28, 90, 12), type: "collection_panel", collection_name: collection, layer: 4,
      controls: [
        { icon: { ...box(0, 1, 10, 10), type: "image", texture: "textures/ui/timer", layer: 2 } },
        { time: { ...label("#hover_text", 13, 2, 77, 10), localize: false, font_scale_factor: 0.8, shadow: true,
          collection_index: d + 2, bindings: [{ ...hover, binding_condition: "always" }] } },
      ],
    }) },
  );
  return gate(`|detail:${id}|bounty_panel|`, 0, root);
}

const entityNames: Record<string, [string, string]> = {
  "minecraft:zombie": ["Zombie", "僵尸"],
  "minecraft:skeleton": ["Skeleton", "骷髅"],
  "minecraft:creeper": ["Creeper", "苦力怕"],
  "minecraft:warden": ["Warden", "监守者"],
};
// Bedrock biome registry IDs and existing aliases accepted by the editor.
const biomeNames: Record<string, [string, string]> = {
  "minecraft:badlands": ["Badlands", "恶地"],
  "minecraft:bamboo_jungle": ["Bamboo Jungle", "竹林"],
  "minecraft:bamboo_jungle_hills": ["Bamboo Jungle Hills", "竹林丘陵"],
  "minecraft:basalt_deltas": ["Basalt Deltas", "玄武岩三角洲"],
  "minecraft:beach": ["Beach", "沙滩"],
  "minecraft:birch_forest": ["Birch Forest", "桦木森林"],
  "minecraft:birch_forest_hills": ["Birch Forest Hills", "桦木森林丘陵"],
  "minecraft:birch_forest_hills_mutated": ["Tall Birch Hills", "高大桦木丘陵"],
  "minecraft:birch_forest_mutated": ["Tall Birch Forest", "高大桦木森林"],
  "minecraft:cherry_grove": ["Cherry Grove", "樱花树林"],
  "minecraft:cold_beach": ["Snowy Beach", "积雪沙滩"],
  "minecraft:cold_ocean": ["Cold Ocean", "冷水海洋"],
  "minecraft:cold_taiga": ["Snowy Taiga", "积雪针叶林"],
  "minecraft:cold_taiga_hills": ["Snowy Taiga Hills", "积雪针叶林丘陵"],
  "minecraft:cold_taiga_mutated": ["Snowy Taiga Mountains", "积雪针叶林山地"],
  "minecraft:crimson_forest": ["Crimson Forest", "绯红森林"],
  "minecraft:dappled_forest": ["Dappled Forest", "斑驳森林"],
  "minecraft:dark_forest": ["Dark Forest", "黑森林"],
  "minecraft:deep_cold_ocean": ["Deep Cold Ocean", "冷水深海"],
  "minecraft:deep_dark": ["Deep Dark", "深暗之域"],
  "minecraft:deep_frozen_ocean": ["Deep Frozen Ocean", "冰冻深海"],
  "minecraft:deep_lukewarm_ocean": ["Deep Lukewarm Ocean", "温水深海"],
  "minecraft:deep_ocean": ["Deep Ocean", "深海"],
  "minecraft:deep_warm_ocean": ["Deep Warm Ocean", "暖水深海"],
  "minecraft:desert": ["Desert", "沙漠"],
  "minecraft:desert_hills": ["Desert Hills", "沙漠丘陵"],
  "minecraft:desert_mutated": ["Desert Lakes", "沙漠湖泊"],
  "minecraft:dripstone_caves": ["Dripstone Caves", "溶洞"],
  "minecraft:extreme_hills": ["Windswept Hills", "风袭丘陵"],
  "minecraft:extreme_hills_edge": ["Mountain Edge", "山地边缘"],
  "minecraft:extreme_hills_mutated": ["Windswept Gravelly Hills", "风袭沙砾丘陵"],
  "minecraft:extreme_hills_plus_trees": ["Windswept Forest", "风袭森林"],
  "minecraft:extreme_hills_plus_trees_mutated": ["Gravelly Mountains+", "沙砾山地+"],
  "minecraft:flower_forest": ["Flower Forest", "繁花森林"],
  "minecraft:forest": ["Forest", "森林"],
  "minecraft:forest_hills": ["Wooded Hills", "繁茂丘陵"],
  "minecraft:frozen_ocean": ["Frozen Ocean", "冰冻海洋"],
  "minecraft:frozen_peaks": ["Frozen Peaks", "冰封山峰"],
  "minecraft:frozen_river": ["Frozen River", "冻河"],
  "minecraft:grove": ["Grove", "雪林"],
  "minecraft:hell": ["Nether Wastes", "下界荒地"],
  "minecraft:ice_caves": ["Ice Caves", "寒冰洞穴"],
  "minecraft:ice_mountains": ["Snowy Mountains", "雪山"],
  "minecraft:ice_plains": ["Snowy Plains", "雪原"],
  "minecraft:ice_plains_spikes": ["Ice Spikes", "冰刺之地"],
  "minecraft:jagged_peaks": ["Jagged Peaks", "尖峭山峰"],
  "minecraft:jungle": ["Jungle", "丛林"],
  "minecraft:jungle_edge": ["Sparse Jungle", "稀疏丛林"],
  "minecraft:jungle_edge_mutated": ["Modified Jungle Edge", "变异丛林边缘"],
  "minecraft:jungle_hills": ["Jungle Hills", "丛林丘陵"],
  "minecraft:jungle_mutated": ["Modified Jungle", "变异丛林"],
  "minecraft:legacy_frozen_ocean": ["Legacy Frozen Ocean", "旧版冰冻海洋"],
  "minecraft:lukewarm_ocean": ["Lukewarm Ocean", "温水海洋"],
  "minecraft:lush_caves": ["Lush Caves", "繁茂洞穴"],
  "minecraft:mangrove_swamp": ["Mangrove Swamp", "红树林沼泽"],
  "minecraft:meadow": ["Meadow", "草甸"],
  "minecraft:mega_taiga": ["Old Growth Pine Taiga", "原始松木针叶林"],
  "minecraft:mega_taiga_hills": ["Giant Tree Taiga Hills", "巨型针叶林丘陵"],
  "minecraft:mesa": ["Badlands", "恶地"],
  "minecraft:mesa_bryce": ["Eroded Badlands", "风蚀恶地"],
  "minecraft:mesa_plateau": ["Badlands Plateau", "恶地高原"],
  "minecraft:mesa_plateau_mutated": ["Modified Badlands Plateau", "变异恶地高原"],
  "minecraft:mesa_plateau_stone": ["Wooded Badlands", "疏林恶地"],
  "minecraft:mesa_plateau_stone_mutated": ["Modified Wooded Badlands Plateau", "变异疏林恶地高原"],
  "minecraft:mushroom_island": ["Mushroom Fields", "蘑菇岛"],
  "minecraft:mushroom_island_shore": ["Mushroom Field Shore", "蘑菇岛岸"],
  "minecraft:nether_wastes": ["Nether Wastes", "下界荒地"],
  "minecraft:ocean": ["Ocean", "海洋"],
  "minecraft:pale_garden": ["Pale Garden", "苍白之园"],
  "minecraft:plains": ["Plains", "平原"],
  "minecraft:redwood_taiga_hills_mutated": ["Giant Spruce Taiga Hills", "巨型云杉针叶林丘陵"],
  "minecraft:redwood_taiga_mutated": ["Old Growth Spruce Taiga", "原始云杉针叶林"],
  "minecraft:river": ["River", "河流"],
  "minecraft:roofed_forest": ["Dark Forest", "黑森林"],
  "minecraft:roofed_forest_mutated": ["Dark Forest Hills", "黑森林丘陵"],
  "minecraft:savanna": ["Savanna", "热带草原"],
  "minecraft:savanna_mutated": ["Windswept Savanna", "风袭热带草原"],
  "minecraft:savanna_plateau": ["Savanna Plateau", "热带高原"],
  "minecraft:savanna_plateau_mutated": ["Shattered Savanna Plateau", "破碎热带高原"],
  "minecraft:snowy_plains": ["Snowy Plains", "雪原"],
  "minecraft:snowy_slopes": ["Snowy Slopes", "积雪山坡"],
  "minecraft:soul_sand_valley": ["Soul Sand Valley", "灵魂沙峡谷"],
  "minecraft:soulsand_valley": ["Soul Sand Valley", "灵魂沙峡谷"],
  "minecraft:stone_beach": ["Stony Shore", "石岸"],
  "minecraft:stony_peaks": ["Stony Peaks", "裸岩山峰"],
  "minecraft:sulfur_caves": ["Sulfur Caves", "硫磺洞穴"],
  "minecraft:sunflower_plains": ["Sunflower Plains", "向日葵平原"],
  "minecraft:swamp": ["Swamp", "沼泽"],
  "minecraft:swampland": ["Swamp", "沼泽"],
  "minecraft:swampland_mutated": ["Swamp Hills", "沼泽丘陵"],
  "minecraft:taiga": ["Taiga", "针叶林"],
  "minecraft:taiga_hills": ["Taiga Hills", "针叶林丘陵"],
  "minecraft:taiga_mutated": ["Taiga Mountains", "针叶林山地"],
  "minecraft:the_end": ["The End", "末地"],
  "minecraft:warm_ocean": ["Warm Ocean", "暖水海洋"],
  "minecraft:warped_forest": ["Warped Forest", "诡异森林"],
};
const fallbackItemNames: Record<string, [string, string]> = {
  "minecraft:oak_planks": ["Oak Planks", "橡木木板"],
  "minecraft:torch": ["Torch", "火把"],
  "minecraft:coal": ["Coal", "煤炭"],
  "minecraft:netherrack": ["Netherrack", "下界岩"],
  "minecraft:book": ["Book", "书"],
  "minecraft:oak_log": ["Oak Log", "橡木原木"],
  "minecraft:iron_ingot": ["Iron Ingot", "铁锭"],
  "minecraft:netherite_sword": ["Netherite Sword", "下界合金剑"],
  "minecraft:diamond": ["Diamond", "钻石"],
  "minecraft:enchanted_golden_apple": ["Enchanted Golden Apple", "附魔金苹果"],
  "minecraft:dragon_egg": ["Dragon Egg", "龙蛋"],
  "minecraft:nether_star": ["Nether Star", "下界之星"],
};
const dimensionNames: Record<string, [string, string]> = {
  "minecraft:overworld": ["Overworld", "主世界"],
  "minecraft:nether": ["Nether", "下界"],
  "minecraft:the_end": ["The End", "末地"],
};

export const vanillaItemNameIds = [...new Set([
  ...Object.keys(fallbackItemNames),
  ...Object.keys(VANILLA_ICONS),
  ...Object.keys(GENERATED_VANILLA_NAMES).filter(key => key.startsWith("item/")).map(key => key.slice(5)),
])];

const isEntityType = (type: string) => type === "kill" || type === "interact_entity";
const isItemType = (type: string) => type === "item" || type === "collect" || type === "break_block" || type === "place_block" || type === "use_item";

export function detailName(id: string, type: string, itemNames?: ItemNames) {
  const imported = isEntityType(type) ? itemNames?.["entity:" + id] : isItemType(type) ? itemNames?.[id] : undefined;
  if (imported?.en_US || imported?.zh_CN) return [imported.en_US ?? imported.zh_CN!, imported.zh_CN ?? imported.en_US!];
  if (isEntityType(type) && ENTITY_NAME_OVERRIDES[id]) {
    return [ENTITY_NAME_OVERRIDES[id].en_US, ENTITY_NAME_OVERRIDES[id].zh_CN];
  }
  const category = isItemType(type) ? "item" : isEntityType(type) ? "entity" :
    type === "reach_biome" ? "biome" : "dimension";
  const generated = GENERATED_VANILLA_NAMES[`${category}/${id}`];
  if (generated) return [generated.en_US, generated.zh_CN];
  if (isItemType(type)) return fallbackItemNames[id];
  if (isEntityType(type)) return entityNames[id];
  if (type === "reach_biome") return biomeNames[id];
  return dimensionNames[id];
}

/** Name of an any-of target: the built-in group name, or the member names (shortened when long). */
export function anyOfName(condition: Condition, locale: "en_US" | "zh_CN", itemNames?: ItemNames, name?: (id: string) => string) {
  const group = groupName(condition);
  if (group) return group[locale];
  const index = locale === "zh_CN" ? 1 : 0;
  const names = conditionTargets(condition).map(id => name?.(id) ?? detailName(id, condition.type, itemNames)?.[index] ?? id);
  const separator = locale === "zh_CN" ? "/" : " / ";
  if (names.length <= 3) return names.join(separator);
  return locale === "zh_CN"
    ? `${names.slice(0, 2).join(separator)} 等 ${names.length} 种`
    : `${names.slice(0, 2).join(separator)} or ${names.length - 2} more`;
}

export function detailLanguage(quests: { id: string; quest: Quest }[], lang: LangPack, itemNames?: ItemNames): LangPack {
  const result: LangPack = { en_US: { ...lang.en_US }, zh_CN: { ...lang.zh_CN } };
  for (const [index, locale] of (["en_US", "zh_CN"] as const).entries()) {
    const strings = result[locale];
    function format(key: string, args: string[]) {
      return (strings[key] ?? result.en_US[key] ?? key).replace(/%(\d+)/g, (match, n) => args[Number(n) - 1] ?? match);
    }
    for (const { id, quest } of quests) {
      const prefix = `tzgq.detail.${id}`;
      if (quest.repeatable) {
        const duration = formatCooldown(quest.repeatable.cooldownSec * 1000);
        strings[`${prefix}.repeatable`] = locale === "zh_CN"
          ? `可重复 · 冷却 ${duration}`
          : `Repeatable · Cooldown ${duration}`;
      }
      quest.conditions.forEach((entry, i) => {
        const count = String("count" in entry ? entry.count : 1);
        const key = entry.textKey;
        let text: string;
        if (key && (!isConditionTextKey(key) || strings[key]?.trim())) {
          text = format(key, [count]);
        } else if (entry.type === "kill" && entry.family) {
          text = format("tzgq.ui.kill_family", [groupName(entry)?.[locale] ?? entry.family, count]);
          if (key) strings[key] = text;
        } else if (conditionTargets(entry).length > 1 || groupName(entry)) {
          text = format(`tzgq.ui.${entry.type}`, [anyOfName(entry, locale, itemNames), count]);
          if (key) strings[key] = text;
        } else if (entry.type === "reach_height") {
          text = format(`tzgq.ui.reach_height_${entry.direction}`, [String(entry.y)]);
          if (key) strings[key] = text;
        } else if (entry.type === "reach_area") {
          const dim = detailName(entry.dimensionId, "reach_dimension", itemNames)?.[index] ?? entry.dimensionId;
          text = format("tzgq.ui.reach_area", [dim, entry.min.join(", "), entry.max.join(", ")]);
          if (key) strings[key] = text;
        } else if (entry.type === "has_tag") {
          text = format("tzgq.ui.has_tag", [entry.tag]);
          if (key) strings[key] = text;
        } else if (entry.type === "scoreboard") {
          text = format("tzgq.ui.scoreboard", [entry.objective, String(entry.min)]);
          if (key) strings[key] = text;
        } else if (entry.type === "script_event") {
          text = format("tzgq.ui.script_event", [entry.eventId]);
          if (key) strings[key] = text;
        } else {
          const target = "itemId" in entry ? entry.itemId : "blockId" in entry ? entry.blockId :
            "entityId" in entry && entry.entityId ? entry.entityId :
            "biomeId" in entry ? entry.biomeId : "dimensionId" in entry ? entry.dimensionId : "";
          text = format(`tzgq.ui.${entry.type}`, [detailName(target, entry.type, itemNames)?.[index] ?? target, count]);
          if (key) strings[key] = text;
        }
        if ("when" in entry && whenIsActive(entry.when)) {
          const clause = whenClause(entry.when, locale, (id, kind) => detailName(id, kind === "dimension" ? "reach_dimension" : "reach_biome", itemNames)?.[index] ?? id);
          if (clause) text = `${text} · ${clause}`;
        }
        strings[`${prefix}.condition.${i}`] = text;
      });
      // With a rarity only the keyword takes its colour (docs/spec/ftb-parity.md §5): the item or loot table
      // name, the XP amount, or the whole text when it is the author's own. The rarity code follows any
      // template code before the keyword (§e%1), so it wins.
      const formatLeaf = (entry: LeafReward, itemCount?: string) => {
        const code = rarityCode(entry.rarity);
        const key = (value: string) => code ? `${code}${value}§r` : value;
        const own = (text: string) => code ? `${code}${text}§r` : text;
        if (entry.type === "item") {
          const count = itemCount ?? String(entry.count);
          return entry.textKey ? own(format(entry.textKey, [count]))
            : format("tzgq.ui.item", [key(detailName(entry.itemId, "item", itemNames)?.[index] ?? entry.itemId), count]);
        }
        if (entry.type === "xp") {
          return entry.textKey ? own(format(entry.textKey, [String(entry.amount)]))
            : format(`tzgq.ui.${entry.unit}`, ["", key(String(entry.amount))]);
        }
        if (entry.type === "command") return own(format(entry.textKey, []));
        return entry.textKey ? own(format(entry.textKey, [])) : format("tzgq.ui.loot_table", [key(lootTableName(normalizeLootTable(entry.table), locale) ?? normalizeLootTable(entry.table))]);
      };
      quest.rewards.forEach((entry, i) => {
        if (entry.type === "random") {
          strings[`${prefix}.reward.${i}`] = entry.textKey
            ? format(entry.textKey, [])
            : format("tzgq.ui.random_reward", [String(entry.pool.length)]);
          entry.pool.forEach((option, j) => {
            const key = `${prefix}.reward.${i}.pool.${j}`;
            strings[key] = formatLeaf(option.reward);
            if (option.reward.type === "item" && typeof option.reward.count === "string") {
              strings[`${key}.received`] = formatLeaf(option.reward, "%1");
            }
          });
        } else if (entry.type === "choice") {
          strings[`${prefix}.reward.${i}`] = entry.textKey
            ? format(entry.textKey, [])
            : format("tzgq.ui.choice_reward", [String(entry.options.length)]);
          entry.options.forEach((option, k) => {
            const key = `${prefix}.reward.${i}.option.${k}`;
            strings[key] = formatLeaf(option);
            if (option.type === "item" && typeof option.count === "string") {
              strings[`${key}.received`] = formatLeaf(option, "%1");
            }
            // The choice reward's tooltip lists every option, Java FTB style (docs/spec/ftb-parity.md §5).
            strings[`${key}.line`] = `- ${strings[key]}`;
          });
        } else {
          strings[`${prefix}.reward.${i}`] = formatLeaf(entry);
        }
      });
    }
  }
  return result;
}
