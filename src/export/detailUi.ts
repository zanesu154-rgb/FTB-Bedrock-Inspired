import { enchantKey, enchantLevel } from "../schema/enchant";
import { contentTitle, formatBuckets, formatEnergy, knownContents, type StoredResource } from "../schema/energy";
import { NORMALIZED_HOVER } from "./statusBadge";
import type { SiteLocale } from "../i18n/registry";
import { message } from "../i18n/messages";
import baseline from "../i18n/legacyNames.json";
import dimensionNamesData from "../i18n/dimensionNames.json";
import fallbackItemNamesData from "../i18n/fallbackItemNames.json";
import biomeNamesData from "../i18n/biomeNames.json";
import entityNamesData from "../i18n/entityNames.json";
import { conditionIconItem, representativeTextures, spawnEggTextures } from "../schema/conditionArt";
import { lootTableName } from "../editor/lootTables";
import { entityReleaseKey, nodeReleaseKey } from "./releaseIcons";
import { resolveIconControl, type IconStripRegistry, type UsedFlipAnimations } from "./iconSequence";
import { LOTTERY_RARITIES, lotteryAnimated, rarityCode } from "./lottery";
import { carouselKey, carouselMembers, conditionTargets, groupName, isAnyOf } from "../schema/anyOf";
import { isConditionTextKey } from "../schema/conditionText";
import { withWhen } from "./whenText";
import type { ItemNames } from "../editor/mainPack";
import { normalizeLootTable, type Condition, type LeafReward, type Quest, type Reward } from "../schema/quest";
import type { LangPack } from "../schema/lang";
import { darkSkin, type SkinId } from "../skin/frames";
import { BTB_TEXTURES } from "../skin/btb";
import { blueprintTexture } from "../skin/blueprint";
import { DARK_HEADING, GOALS_COLOR, REWARDS_COLOR } from "../skin/colors";
import type { UiControl } from "./jsonUi";
import { textWidth, TOOLTIP_MAX_WIDTH, wrapTooltipText } from "./tooltipText";
import { formatCooldown } from "../editor/preview";
import { GENERATED_VANILLA_NAMES } from "../skin/vanilla-icons.generated";
import { releaseIdFor, resolveForeground, VANILLA_ICONS } from "../skin/vanilla-icons";
import { ENTITY_NAME_OVERRIDES } from "../skin/vanillaNameOverrides";
import { bountyDetailId, bountyQuest, bountyWood } from "../schema/bounty";
import { JOURNAL_BOOK } from "./journal";
import { recipeFluids } from "../schema/recipe";
import { fluidText, recipeMaterialsText, recipeTitle } from "./recipeText";
import { COLUMN, DESCRIPTION_WIDTH, recipeContentName } from "./recipeUi";
import { RELATED_SLOTS } from "../schema/related";
import { potionName, potionTexture } from "../schema/potions";
import type { Bounty, RecipeCell, Station } from "../schema/quest";

export const DETAIL_PIN_SLOT = 38;
export const DETAIL_SLOTS = DETAIL_PIN_SLOT + 1;
export const DETAIL_PREV_SLOT = 3;
export const DETAIL_NEXT_SLOT = 37;
export const DETAIL_PROGRESS_START = 31;
/** Side border of start_canvas.png (nine-slice left/right). */
const START_CANVAS_SIDE = 8;
export const DETAIL_LIMIT = 12;
/** Entries per row, and the most a book can have before its details take the wider slot range. */
export const DETAIL_ROW = 6;
/** Entries 7-12 use slots of their own after the pin slot, so the first six keep theirs (docs/spec/twelve-entries.md §5). */
export const DETAIL_WIDE_SLOTS = DETAIL_SLOTS + 5 * DETAIL_ROW;
export const ENTRY_SLOTS = { condition: 5, reward: 11, submit: 17, claim: 23, progress: DETAIL_PROGRESS_START } as const;
const entryRanges = Object.values(ENTRY_SLOTS);
/** Offset of one entry from the start of the detail. Mirrors entrySlot in ui/chestDetail.js. */
export const entrySlot = (kind: keyof typeof ENTRY_SLOTS, index: number) => index < DETAIL_ROW ? ENTRY_SLOTS[kind] + index :
  DETAIL_SLOTS + entryRanges.indexOf(ENTRY_SLOTS[kind]) * DETAIL_ROW + index - DETAIL_ROW;
/** Which reward a claim slot belongs to, or -1. */
export const claimIndex = (offset: number) => Array.from({ length: DETAIL_LIMIT }, (_, i) => entrySlot("claim", i)).indexOf(offset);

type Entries = Pick<Quest, "conditions" | "rewards" | "related">;
const wideEntries = (entry: Pick<Quest, "conditions" | "rewards">) => entry.conditions.length > DETAIL_ROW || entry.rewards.length > DETAIL_ROW;
/** Slots every detail of this book gets: all pages share one range. */
export const detailSlotCount = (config: { campaigns: { quests: Entries[] }[]; bounties?: { pools: { bounties: Pick<Quest, "conditions" | "rewards">[] }[] }[] }) =>
  (config.campaigns.some(campaign => campaign.quests.some(wideEntries)) ||
  config.bounties?.some(board => board.pools.some(pool => pool.bounties.some(wideEntries))) ? DETAIL_WIDE_SLOTS : DETAIL_SLOTS) +
  // The rows of the related section come last (relatedUi.ts).
  (config.campaigns.some(campaign => campaign.quests.some(quest => quest.related)) ? RELATED_SLOTS : 0);
export const DETAIL_SLOT_COUNTS = [DETAIL_SLOTS, DETAIL_WIDE_SLOTS].flatMap(count => [count, count + RELATED_SLOTS]);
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
  const dimension = darkSkin(skin) ? "100%" : "100% + 16px";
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
      { dim: { ...box(0, 0, "100%", "100%"), type: "image", texture: OVERLAY_TEXTURE, alpha: darkSkin(skin) ? 0.6 : 0.7 } },
      { shield_scroll: scrollBlocker(0) },
    ],
  };
}

const label = (text: string, x: number, y: number, w: number, h = 14): UiControl => ({
  ...box(x, y, w, h), type: "label", text, localize: true, layer: 3,
});
export function gate(marker: string, slot: number, control: UiControl): UiControl {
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
  const widths = text.flatMap(value => value.split(/\r\n?|\n/).map(textWidth));
  const contentWidth = columnWidth(widths, TOOLTIP_MAX_WIDTH);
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

const HOVER_KEY = "tzgq.hover.";
/** Wrapped copies for a language that was not part of the layout, from its own text instead of the English copy. */
export function wrapTooltipKeys(strings: Record<string, string>, keys: Iterable<string>) {
  for (const key of keys) {
    const [, width, source] = key.startsWith(HOVER_KEY) && /^(\d+)\.(.+)$/.exec(key.slice(HOVER_KEY.length)) || [];
    if (source && strings[source]?.trim()) strings[key] = wrapTooltipText(strings[source], Number(width));
  }
}

function wrappedTooltipKey(key: string, width: number, language: LangPack) {
  const rows = Object.values(language).filter(strings => strings[key] !== undefined);
  const wrapped = rows.map(strings => wrapTooltipText(strings[key], width));
  if (rows.every((strings, i) => wrapped[i] === strings[key])) return key;
  const wrappedKey = `${HOVER_KEY}${width}.${key}`;
  rows.forEach((strings, i) => { strings[wrappedKey] = wrapped[i]; });
  return wrappedKey;
}

/**
 * The column limits the lines of every language; the game then fits the frame to the lines of the language in use.
 * A fixed width would leave a gap after the shorter ones.
 */
export function tooltipContents(rows: Record<string, UiControl>[], anchor = "top_left", contentWidth?: number, language?: LangPack): Record<string, UiControl>[] {
  const left = anchor.endsWith("left");
  const side = anchor.endsWith("middle") ? 0 : left ? 4 : -4;
  const top = anchor.startsWith("top");
  const boundedRows = contentWidth === undefined ? rows : rows.map(row => Object.fromEntries(
    Object.entries(row).map(([name, control]): [string, UiControl] => {
      const label: UiControl = { ...control, max_size: [contentWidth, 400] };
      if (language && label.localize && label.text) label.text = wrappedTooltipKey(label.text, contentWidth, language);
      return [name, label];
    })));
  return [
    { background: { ...image("chest_panel_shade"), texture: VANILLA_TOOLTIP,
      size: ["100%sm + 8px", "100%sm + 8px"],
      anchor_from: anchor, anchor_to: anchor, offset: [0, 0], layer: 0 } },
    { body_text: {
      ...box(side, top ? 4 : -4, "100%c", "100%c"),
      anchor_from: anchor, anchor_to: anchor, type: "stack_panel", orientation: "vertical", layer: 1,
      collection_name: collection, controls: boundedRows,
    } },
  ];
}

export function tooltipContentWidth(text: readonly string[], maxWidth = TOOLTIP_MAX_WIDTH) {
  if (!text.length) return maxWidth;
  const widths = text.flatMap(value => value.split(/\r\n?|\n/).map(textWidth));
  return columnWidth(widths, maxWidth);
}

function columnWidth(widths: number[], maxWidth: number) {
  return Math.min(maxWidth, TOOLTIP_MAX_WIDTH, Math.max(20, ...widths) + 4);
}

export function tooltipButton(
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
  /** Journal tooltips show the passive hint from a positive tag instead of a negated enabled check. */
  hintTag?: string,
  /** Centres the tooltip under the target, so a row of targets stays visible while one is read. */
  below = false,
): UiControl {
  const size = 20;
  const localized = (key: string) => Object.values(language ?? {}).map(strings => strings[key]).filter((value): value is string => value !== undefined);
  const text = localized(title);
  const hints = Object.values(language ?? {}).map(strings => strings[hint]).filter((value): value is string => !!value);
  const lines = extra.lines ?? [];
  const bundleRows = (key: string) => key.endsWith(".bundle")
    ? Math.max(0, ...localized(key).map(value => value.split("\n").length - 1)) : 0;
  const extraLines = (progressSlot !== undefined ? 1 : 0) + (hints.length > 0 ? 1 : 0)
    + bundleRows(title) + lines.reduce((n, row) => n + 1 + bundleRows(row.text), 0);
  const bounds = tooltipBounds(
    x, y, [...text, ...hints, ...lines.flatMap(entry => localized(entry.text))], viewport, size, size, extraLines,
  );
  const { anchor, offsetX, offsetY } = !below ? bounds
    : { anchor: "top_middle", offsetX: size / 2, offsetY: Math.min(size + 2, viewport.maxY - bounds.height - y) };
  const active = button("claim", actionSlot, x, y, size, enabled).controls![2].press;
  active.size = [size, size];
  const line = (key: string): UiControl => ({
    type: "label", text: key, localize: true,
    max_size: [TOOLTIP_MAX_WIDTH, 180],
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
        collection_index: actionSlot, bindings: [details, hover, view(hintTag ? hasTag(hintTag) : `((not ${hasTag(enabled)}) and (not ${hasTag("|e_")}))`)],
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
export function rewardTooltipExtra(reward: Reward, key: string) {
  if (reward.type === "choice") return { fitText: true,
    lines: reward.options.map((_, k) => ({ text: `${key}.option.${k}.line` })) };
  // A stationary target also lets players read the contents before the reel moves past.
  if (reward.type === "random" && reward.pool.some(e => e.reward.type === "bundle")) {
    return { lines: reward.pool.map(({ reward }, i) => ({ text: leafTooltipKey(`${key}.pool.${i}`, reward) })) };
  }
  return { fitText: reward.type === "random" };
}

function leafTooltipKey(key: string, reward: LeafReward) {
  return reward.type === "bundle" ? `${key}.bundle` : key;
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
  const text = Object.values(language ?? {}).map(strings => strings[title]).filter((value): value is string => value !== undefined);
  const rows = title.endsWith(".bundle") ? Math.max(0, ...text.map(value => value.split("\n").length - 1)) : 0;
  const { anchor, offsetX, offsetY, bodyOffsetX, bodyOffsetY } = tooltipBounds(
    x, y, text.length ? text : [title], viewport, width, height, rows,
  );
  const line: UiControl = { type: "label", text: title, localize: true, max_size: [TOOLTIP_MAX_WIDTH, 180], allow_clipping: false };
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

/** Top-left of an entry icon. More than six take two rows, both between the headings and the line above the description. */
export function entryPosition(center: number, index: number, count: number): { x: number; y: number } {
  if (count <= DETAIL_ROW) return { x: iconX(center, index, count), y: 65 };
  return index < DETAIL_ROW ? { x: iconX(center, index, DETAIL_ROW), y: 57 }
    : { x: iconX(center, index - DETAIL_ROW, count - DETAIL_ROW), y: 80 };
}

/** Dialog buttons: 8px side padding, 6px gap. A lone button stays 84 wide and centred.
 * The 210-wide graph dialog keeps its previous coordinates, which already sit within 1 of this layout for a single button. */
export function dialogButtonLayout(dialogWidth: number, count: 1 | 2) {
  if (dialogWidth === 210) return count === 1 ? { width: 84, xs: [62] } : { width: 84, xs: [12, 113] };
  if (count === 1) return { width: 84, xs: [(dialogWidth - 84) / 2] };
  const width = (dialogWidth - 16 - 6) / 2;
  return { width, xs: [8, 8 + width + 6] };
}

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

export function conditionArt(condition: Condition, release?: ReadonlyMap<string, string>) {
  const members = carouselMembers(condition);
  const carousel = members ? release?.get(carouselKey(members.kind, members.ids)) : undefined;
  if (carousel) return carousel;
  if (((condition.type === "kill" || condition.type === "tame" || condition.type === "breed") && condition.entityId) || condition.type === "interact_entity") {
    const id = condition.entityId!;
    const egg = id + "_spawn_egg";
    const originalEgg = VANILLA_ICONS[egg] ?? spawnEggTextures[egg];
    return release?.get(entityReleaseKey(id)) ?? release?.get(egg) ?? originalEgg ?? defaultConditionArt;
  }
  const item = conditionIconItem(condition);
  return item ? release?.get(releaseIdFor(item) ?? item) ?? representativeTextures[item] ??
    (VANILLA_ICONS[item] ? resolveForeground(item, false).texture : defaultConditionArt) : defaultConditionArt;
}

const COUNTABLE_CONDITIONS = new Set<Condition["type"]>([
  "collect", "kill", "tame", "breed", "break_block", "place_block", "nearby_block", "interact_entity", "use_item", "enchanted_item", "scoreboard",
]);

export const signed = (amount: number) => amount < 0 ? String(amount) : `+${amount}`;

export function rewardCountText(reward: { type: string; count?: number | string; amount?: number; unit?: "points" | "levels" }): string | undefined {
  // Like Java FTB, a single item still shows "1" (docs/spec/ftb-parity.md §4).
  if (reward.type === "item") return String(reward.count ?? 1);
  if (reward.type === "xp") return reward.unit === "levels" ? `Lv${reward.amount}` : String(reward.amount);
  if (reward.type === "scoreboard") return String(reward.amount);
  if (reward.type === "random") return "?";
  return undefined;
}

/** A recipe's item. Filled bottles use the game's own texture for their potion. */
export function itemTexture({ itemId, potion }: RecipeCell["items"][number], releaseTextures?: ReadonlyMap<string, string>): string {
  return (potion && potionTexture(itemId, potion)) || rewardArt({ type: "item", itemId, count: 1 }, releaseTextures);
}

export function rewardArt(reward: Reward | LeafReward, releaseTextures?: ReadonlyMap<string, string>): string {
  if (reward.type === "bundle" && !reward.icon) {
    return rewardArt({ type: "item", ...reward.items[0] }, releaseTextures);
  }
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
  if (reward.type === "scoreboard") {
    return releaseTextures?.get("minecraft:oak_sign") ?? resolveForeground("minecraft:oak_sign", false).texture;
  }
  if (reward.type === "loot_table") {
    return releaseTextures?.get("minecraft:chest") ?? resolveForeground("minecraft:chest", false).texture;
  }
  if (reward.type === "choice") return "textures/ui/icon_blackfriday";
  return "textures/ui/random_dice";
}

export function countBadgeBase(x: number, y: number): UiControl {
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

/** The scrolling area between the goals and the buttons. */
function detailScroll(x: number, width: number, content: string, variables: Partial<UiControl> = {}): UiControl {
  return {
    ...box(x, 104, width, 88), type: "panel", layer: 2, clips_children: true,
    controls: [{
      "scroll@common.scrolling_panel": {
        ...box(0, 0, "100%", "100%"),
        $show_background: false,
        $scrolling_content: `chest.${content}`,
        $scrolling_content_anchor_from: "top_left",
        $scrolling_content_anchor_to: "top_left",
        $allow_scrolling_even_when_content_fits: false,
        ...variables,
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
  };
}

/** One section for every quest without recipes: the script fills in the rows, so a book pays for its controls once. */
export const RELATED_CONTENT = "detail_recipes_related";
const relatedSection = (slot: number): UiControl => gate("|side|", slot, detailScroll(9 + COLUMN, 332 - COLUMN, RELATED_CONTENT));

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
  language: LangPack | undefined, releaseTextures: ReadonlyMap<string, string> | undefined, iconStrips: IconStripRegistry | undefined, usedAnims: UsedFlipAnimations | undefined,
): UiControl {
  const state = d + 4;
  const n = reward.pool.length;
  const pad = (value: number) => String(value).padStart(2, "0");
  const centerY = 48;
  const dialogWidth = skin === "journal" ? Math.round(JOURNAL_BOOK[0] * 0.6) : 210;
  const pair = dialogButtonLayout(dialogWidth, 2);
  const single = dialogButtonLayout(dialogWidth, 1);
  const center = dialogWidth / 2;
  const windowX = center - LOTTERY_WINDOW / 2;
  const middle = LOTTERY_WINDOW / 2;
  const panelColor: [number, number, number] = skin === "blueprint" ? [0.184, 0.196, 0.231] : skin === "btb" ? [0.118, 0.129, 0.157] : [0.776, 0.776, 0.776];
  const fade = (side: "left" | "right"): UiControl => skin === "journal"
    ? { ...image(`journal/journal_lot_fade_${side}`), ...box(side === "left" ? 0 : LOTTERY_WINDOW - LOTTERY_FADE, 0, LOTTERY_FADE, 34), layer: 8, keep_ratio: false }
    : { ...tinted(`lot_fade_${side}`, 1, panelColor), ...box(side === "left" ? 0 : LOTTERY_WINDOW - LOTTERY_FADE, 0, LOTTERY_FADE, 34), layer: 8, keep_ratio: false };
  const tinted = (texture: string, alpha: number, color: [number, number, number]): UiControl => ({ ...image(texture, alpha), color });
  const panel = (controls: Record<string, UiControl>[], layer = 1): UiControl => ({
    type: "collection_panel", collection_name: collection, size: ["100%", "100%"], layer, controls,
  });
  const resultCounts = reward.pool.flatMap(({ reward: entry }, j) =>
    entry.type === "item" && typeof entry.count === "string" ? [{
      [`lottery_count_${j}`]: gate(`|lot:${pad(j)}|`, state, {
        ...countBadgeBase(center - 10, centerY - 10), text: entry.count,
      }),
    }] : []);
  // Cells carry icons only; the rarity frame sits fixed on the middle cell.
  const bundleTip = (j: number, x: number, y: number) =>
    hoverTooltip(state, x - 10, y - 10, 20, 20, `${prefix}.reward.${r}.pool.${j}.bundle`, language);
  const staticCell = (j: number, x: number): UiControl =>
    resolveIconControl(rewardArt(reward.pool[j].reward, releaseTextures), box(x - 10, 7, 20, 20), iconStrips, usedAnims, { layer: 4 });
  const boundCell = (k: number, x: number): UiControl => ({
    ...box(x - 10, 7, 20, 20), type: "image", layer: 4, collection_index: d + LOTTERY_CELL_SLOT + k + 2,
    bindings: [hover, view(NORMALIZED_HOVER, "#texture")],
  });
  return gate(`|lottery:${r}|`, state, {
    type: "collection_panel", collection_name: collection, size: ["100%", "100%"], layer: 80,
    controls: [
      { lottery_shield: overlayShield(skin) },
      { dialog: {
        type: "collection_panel", collection_name: collection, size: [dialogWidth, 108], layer: 1,
        controls: [
          { frame: image("start_canvas") },
          { lottery_text_title: { ...label(`${prefix}.reward.${r}`, 12, 8, dialogWidth - 24), text_alignment: "center", color: [0.16, 0.16, 0.16] } },
          // One solid colour behind the reel, matched by the fades, so their edges vanish into it.
          // (BTB's panel texture is slightly translucent, so there the whole inside of the dialog gets it.)
          // Journal paper is the dialog itself, so the reel has no separate strip.
          ...(skin === "journal" ? [] : [{ reel_bg: { ...tinted("lot_solid", 1, panelColor),
            ...(skin === "blueprint" ? box(1, 1, 208, 106) : skin === "btb" ? box(3, 3, 204, 102) : box(windowX, centerY - 18, LOTTERY_WINDOW, 36)), layer: 1 } }]),
          { reel: {
            type: "collection_panel", collection_name: collection, ...box(windowX, centerY - 17, LOTTERY_WINDOW, 34), clips_children: true, layer: 3,
            controls: [
              { idle_strip: gate("|lot_idle|", state, {
                ...box(0, 0, LOTTERY_WINDOW, 34), type: "collection_panel", collection_name: collection,
                anims: [`@chest.tzgq_lot_slide_${n}`],
                controls: Array.from({ length: n + 6 }, (_, i) => i - 3).flatMap(i => {
                  const j = ((i % n) + n) % n;
                  const x = middle + i * LOTTERY_PITCH;
                  return [
                    { [`idle_${i + 3}`]: staticCell(j, x) },
                    ...(reward.pool[j].reward.type === "bundle"
                      ? [{ [`idle_bundle_${i + 3}`]: bundleTip(j, x, 17) }] : []),
                  ];
                }),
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
              { fade_left: fade("left") },
              { fade_right: fade("right") },
            ],
          } },
          // Middle frame: common while scrolling, the win's rarity once stopped (drawn over common).
          { frame_common: {
            ...box(center - 16, centerY - 16, 32, 32), type: "image", texture: skin === "journal" ? "textures/tzgq/journal/journal_lot_frame" : lotteryFrameTexture(0), layer: 9,
            // Journal gates only test for a tag. The rarity frames draw over this one.
            ...(skin === "journal" ? {} : { collection_index: state, bindings: [details, hover, view(`(not ${hasTag("|rar:")})`)] }),
          } },
          ...LOTTERY_RARITIES.slice(1).map((_, i) => ({
            [`frame_${LOTTERY_RARITIES[i + 1]}`]: gate(`|rar:${i + 1}|`, state, {
              ...box(center - 16, centerY - 16, 32, 32), type: "image", texture: lotteryFrameTexture(i + 1), layer: 10,
            }),
          })),
          { names: gate("|lot_done|", state, panel(reward.pool.map((_, j) => ({
            [`lottery_text_${j}`]: gate(`|lot:${pad(j)}|`, state, {
              ...label(`${prefix}.reward.${r}.pool.${j}`, 12, 68, dialogWidth - 24, 12), text_alignment: "center", color: [0.16, 0.16, 0.16],
            }),
          })), 4)) },
          ...reward.pool.flatMap(({ reward: entry }, j) => entry.type === "bundle" ? [{
            [`won_bundle_${j}`]: gate("|lot_done|", state, panel([{
              tip: gate(`|lot:${pad(j)}|`, state, bundleTip(j, center, centerY)),
            }], 12)),
          }] : []),
          ...(resultCounts.length > 0 ? [{ result_counts: gate("|lot_done|", state, panel(resultCounts, 11)) }] : []),
          { can_spin: gate("|lot_can|", state, panel([
            { spin: button("lottery_spin", d + 29, pair.xs[0], 85, pair.width, enabled) },
            { back: button("back", d + 30, pair.xs[1], 85, pair.width, enabled) },
          ])) },
          { view_only: gate("|lot_view|", state, panel([{ back: button("back", d + 30, single.xs[0], 86, single.width, enabled) }])) },
          { spinning: gate("|lot_spin|", state, panel([
            { lottery_text_hint: { ...label("tzgq.ui.lottery_skip", 12, 86, dialogWidth - 24, 12), text_alignment: "center", color: [0.35, 0.35, 0.35] } },
            // The whole panel skips while rolling.
            { skip: gate(enabled, d + 23, {
              ...box(0, 0, dialogWidth, 108), type: "button", layer: 20,
              consume_hover_events: true, sound_name: "random.click",
              button_mappings: ["button.menu_select", "button.menu_ok"].map(from_button_id => ({
                from_button_id, to_button_id: "button.container_auto_place", mapping_type: "pressed",
              })),
            }) },
          ])) },
          { finished: gate("|lot_done|", state, panel([{ ok: button("lottery_ok", d + 24, single.xs[0], 86, single.width, enabled) }])) },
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
  const frameInsetLeft = skin === "blueprint" ? 1 : skin === "btb" ? BTB_TEXTURES.panel_bg : START_CANVAS_SIDE;
  const frameInsetRight = frameInsetLeft;
  const dividerX = frameInsetLeft;
  const dividerWidth = 350 - frameInsetLeft - frameInsetRight;
  const dividerTexture = skin === "blueprint" ? blueprintTexture("line") : skin === "btb" ? "textures/tzgq/detail_divider" : OVERLAY_TEXTURE;
  const dividerAlpha = skin === "blueprint" ? 1 : skin === "btb" ? 0.25 : 0.28;
  const divider = (x: number, y: number, w: number, h: number): UiControl => ({
    ...box(x, y, w, h), type: "image", texture: dividerTexture, alpha: dividerAlpha, layer: 1, keep_ratio: false,
  });
  return {
    shield: overlayShield(skin),
    underlay: [
      { frame: image("start_canvas") },
      ...(skin === "blueprint" ? [{ paper_grid: { ...box(1, 1, 348, 222), type: "image", texture: blueprintTexture("grid"), tiled: true, keep_ratio: false } as UiControl }] : []),
      { divider_top: divider(dividerX, 39, dividerWidth, 1) },
      { divider_mid_v: divider(175, 40, 1, 61) },
      { divider_mid_h: divider(dividerX, 101, dividerWidth, 1) },
      { divider_bottom: divider(dividerX, 195, dividerWidth, 1) },
      ...states.map(state => ({ [`state_${state}`]: gate(`|${state}|`, d + 4, label(`tzgq.ui.${state}`, 16, 28, 318)) })),
      { goals: { ...label("tzgq.ui.detail_goals", 16, 44, 150), text_alignment: "center", color: GOALS_COLOR } },
      { rewards: { ...label("tzgq.ui.detail_rewards", 184, 44, 150), text_alignment: "center", color: REWARDS_COLOR } },
    ],
    overlay: [
      { close: titleClose(d) },
      ...navArrows("left", d + DETAIL_PREV_SLOT, d + 4, 8, 43, viewport),
      ...navArrows("right", d + DETAIL_NEXT_SLOT, d + 4, 326, 43, viewport),
      { inspect: button("inspect", d + 1, 16, DETAIL_FOOTER_Y, 80, "|inspect|") },
      { claim_all_quest: button("claim_all_quest", d + 1, 16, DETAIL_FOOTER_Y, 80, "|claim_all_quest|") },
      { pin: button("pin", d + DETAIL_PIN_SLOT, 115, DETAIL_FOOTER_Y, 120, "|pin|") },
      { unpin: button("unpin", d + DETAIL_PIN_SLOT, 115, DETAIL_FOOTER_Y, 120, "|unpin|") },
      { pin_limit: button("pin", d + DETAIL_PIN_SLOT, 115, DETAIL_FOOTER_Y, 120, "|pin_limit|") },
      { back: button("back", d, 254, DETAIL_FOOTER_Y, 80, "|enabled|") },
      // Prototype: what an edited quest shows, from free slots.
      { edit: button("edit", d + 29, 284, 21, 50, "|edit|") },
      { edited_title: gate("|retitled|", d + 4, {
        ...box(0, 0, 350, 24), type: "collection_panel", collection_name: collection, layer: 3,
        controls: [{ text: { ...label("#hover_text", 28, 6, 294), localize: false, text_alignment: "center", color: DARK_HEADING, collection_index: d + 10, bindings: [details, hover] } }],
      }) },
      ...([[32, 118, true, "a"], [34, 130, false, "b"], [35, 150, false, "c"], [12, 150, false, "d"]] as const).map(([slot, y, localize, name]) => ({
        [`edited_test_${name}`]: gate("|edited|", d + 4, { ...box(name === "d" ? 180 : 12, y, 160, 40), type: "collection_panel", collection_name: collection, layer: 7, controls: [{
          text: { ...label("#hover_text", 0, 0, 160, 40), localize, collection_index: d + slot, bindings: [details, hover] },
        }] }),
      })),
      ...editedEntry(d, "goal", entryPosition(91, 0, 1), { icon: 22, name: 28, count: 31, status: 5, press: 17 }, viewport),
      ...editedEntry(d, "gift", entryPosition(259, 0, 1), { icon: 33, name: 16, count: 36, status: 11, press: 23 }, viewport),
      { confirmation: detailConfirmation(d, skin) },
    ],
  };
}

/** Prototype: an entry whose picture, name and count come from slots, placed and drawn like the exported ones. */
function editedEntry(d: number, id: string, { x, y }: { x: number; y: number }, slots: Record<"icon" | "name" | "count" | "status" | "press", number>, viewport: TooltipViewport): Record<string, UiControl>[] {
  const icon = (alpha: number): UiControl => ({ ...box(0, 0, 20, 20), type: "image", layer: 2, alpha, keep_ratio: true, collection_index: d + slots.icon, bindings: [details, hover, view(NORMALIZED_HOVER, "#texture")] });
  const at = (control: UiControl): UiControl => ({ ...box(x, y, 20, 20), type: "collection_panel", collection_name: collection, layer: 2, controls: [{ icon: control }] });
  const bounds = tooltipBounds(x, y, ["A".repeat(20)], viewport, 20, 20, 1);
  const line = (control: Partial<UiControl>): UiControl => ({ type: "label", max_size: [TOOLTIP_MAX_WIDTH, 180], allow_clipping: false, ...control });
  const tip = (hint?: string): UiControl => ({ ...box(bounds.offsetX, bounds.offsetY, 1, 1), type: "panel", layer: 90, allow_clipping: false, controls: tooltipContents([
    { name: line({ text: "#edited_name", localize: true, collection_index: d + slots.name, bindings: [details, hover, view(NORMALIZED_HOVER, "#edited_name")] }) },
    { count: line({ text: "#edited_count", localize: false, collection_index: d + slots.count, bindings: [details, { ...hover, binding_name_override: "#edited_count" }] }) },
    ...(hint ? [{ hint: line({ text: hint, localize: true, color: [1, 0.75, 0.2] }) }] : []),
  ], bounds.anchor) });
  const press = button("claim", d + slots.press, 0, 0, 20, enabled).controls![2].press;
  press.size = [20, 20];
  const passive: UiControl = { ...press, controls: [{ highlight: tip() }] };
  delete passive.button_mappings;
  delete passive.sound_name;
  const statuses: [string, number, string?][] = id === "goal" ? [["|e_incomplete|", 0.6], ["|e_pending|", 0.6], ["|e_ready|", 1, "detail_check_ready"], ["|e_done|", 1, "start_badge_complete"]]
    : [["|e_available|", 1, "start_badge_claimable"], ["|e_claimed|", 1, "start_badge_complete"], ["|e_reward|", 1], ["|e_locked|", 1]];
  return [
    ...statuses.flatMap(([tag, alpha, badge], i) => [
      { [`edited_${id}_${i}`]: gate(tag, d + slots.status, at(icon(alpha))) },
      ...(badge ? [{ [`edited_${id}_badge_${i}`]: gate(tag, d + slots.status, { ...box(x + 12, y - 2, 9, 9), type: "image", layer: 4, texture: `textures/tzgq/${badge}` }) }] : []),
    ]),
    { [`edited_${id}_count`]: gate("|edited|", d + 4, { ...box(x - 6, y + 13, 26, 8), type: "collection_panel", collection_name: collection, layer: 5, controls: [{
      text: { ...box(0, 0, "100%", "100%"), type: "label", text: "#hover_text", localize: false, color: [1, 1, 1], shadow: true, text_alignment: "right", font_scale_factor: 0.5, allow_clipping: false,
        collection_index: d + slots.count, bindings: [details, hover] },
    }] }) },
    ...[["|e_hover|", passive], ["|e_press|", { ...press, controls: [{ highlight: tip(id === "goal" ? "tzgq.ui.detail_click_submit" : "tzgq.ui.detail_click_claim") }] }]].map(([tag, control]) => ({
      [`edited_${id}_${tag === "|e_hover|" ? "hover" : "press"}`]: gate(tag as string, d + slots.press, { ...box(x, y, 20, 20), type: "collection_panel", collection_name: collection, layer: 6, controls: [{ target: control as UiControl }] }),
    })),
  ];
}

export function detailConfirmation(d: number, skin: SkinId): UiControl {
  const dialogWidth = skin === "journal" ? Math.round(JOURNAL_BOOK[0] * 0.6) : 210;
  const pair = dialogWidth === 210 ? { width: 85, xs: [12, 110] } : dialogButtonLayout(dialogWidth, 2);
  return gate("|confirm|", d + 4, {
    type: "collection_panel", collection_name: collection, size: ["100%", "100%"], layer: 80,
    controls: [
      { confirmation_shield: overlayShield(skin) },
      { dialog: {
        type: "collection_panel", collection_name: collection, size: [dialogWidth, 84], layer: 1,
        controls: [
          { frame: image("start_canvas") },
          ...["claim", "consume", "claim_all_quest"].map(kind => ({ [kind]: gate(`|${kind}|`, d + 4, label(`tzgq.ui.${kind}_prompt`, 12, 35, dialogWidth - 24)) })),
          { accept: button("confirm", d + 29, pair.xs[0], 61, pair.width) },
          { cancel: button("back", d + 30, pair.xs[1], 61, pair.width) },
        ],
      } },
    ],
  });
}

// Both layouts share the exact same choice/lottery buttons and slot contract.
export function detailRewardDialogs(
  quest: Quest, prefix: string, d: number, language: LangPack | undefined, releaseTextures: ReadonlyMap<string, string> | undefined,
  skin: SkinId, viewport: TooltipViewport, iconStrips?: IconStripRegistry, usedAnims?: UsedFlipAnimations,
): Record<string, UiControl>[] {
  return [
    ...quest.rewards.slice(0, DETAIL_LIMIT).flatMap((reward, r) => reward.type !== "choice" ? [] : [{
      [`choice_dialog_${r}`]: gate(`|choice:${r}|`, d + 4, {
        type: "collection_panel", collection_name: collection, size: ["100%", "100%"], layer: 80,
        controls: [
          { choice_shield: overlayShield(skin) },
          { dialog: {
            type: "collection_panel", collection_name: collection, size: [skin === "journal" ? Math.round(JOURNAL_BOOK[0] * 0.6) : 210, 108], layer: 1,
            controls: [
              { frame: image("start_canvas") },
              { prompt: { ...label("tzgq.ui.choice_prompt", 12, 12, (skin === "journal" ? Math.round(JOURNAL_BOOK[0] * 0.6) : 210) - 24), text_alignment: "center", color: [0.16, 0.16, 0.16] } },
              ...reward.options.flatMap((option, k) => {
                const ox = iconX((skin === "journal" ? Math.round(JOURNAL_BOOK[0] * 0.6) : 210) / 2, k, reward.options.length);
                const oy = 40;
                const optCount = rewardCountText(option);
                // Coordinates start at the dialog, which is centred on the whole book in the journal and on the detail elsewhere.
                const bookX = (JOURNAL_BOOK[0] - Math.round(JOURNAL_BOOK[0] * 0.6)) / 2, bookY = (JOURNAL_BOOK[1] - 108) / 2;
                const choiceViewport: TooltipViewport = skin === "journal" ? {
                  minX: -bookX, maxX: JOURNAL_BOOK[0] - bookX, minY: -bookY, maxY: JOURNAL_BOOK[1] - bookY,
                } : {
                  minX: viewport.minX - 70, maxX: viewport.maxX - 70,
                  minY: viewport.minY - 58, maxY: viewport.maxY - 58,
                };
                return [
                  { [`option_icon_${k}`]: resolveIconControl(rewardArt(option, releaseTextures), box(ox, oy, 20, 20), iconStrips, usedAnims, { layer: 3 }) },
                  ...(optCount !== undefined ? [{ [`option_count_${k}`]: { ...countBadgeBase(ox, oy), text: optCount } }] : []),
                  { [`option_target_${k}`]: tooltipButton(d + 23 + k, ox, oy, leafTooltipKey(`${prefix}.reward.${r}.option.${k}`, option), "tzgq.ui.detail_click_choose", language, undefined, choiceViewport, undefined, undefined, skin === "journal") },
                ];
              }),
              { cancel: (() => {
                const width = skin === "journal" ? Math.round(JOURNAL_BOOK[0] * 0.6) : 210;
                const back = width === 210 ? { width: 86, xs: [62] } : dialogButtonLayout(width, 1);
                return button("back", d + 30, back.xs[0], 82, back.width);
              })() },
            ],
          } },
        ],
      }),
    }]),
    ...quest.rewards.slice(0, DETAIL_LIMIT).flatMap((reward, r) => reward.type !== "random" || !lotteryAnimated(reward) ? [] : [{
      [`lottery_dialog_${r}`]: lotteryDialog(reward, r, d, prefix, skin, language, releaseTextures, iconStrips, usedAnims),
    }]),
  ];
}

export function sharedDetailLayers(d: number, skin: SkinId, viewport: TooltipViewport, relatedSlot?: number) {
  const { shield, underlay, overlay } = sharedDetailControls(d, skin, viewport);
  return {
    underlay: detailLayer(DETAIL_PANEL_MARKER, skin, underlay, shield),
    overlay: detailLayer(DETAIL_PANEL_MARKER, skin, relatedSlot === undefined ? overlay : [{ related_scroll: relatedSection(relatedSlot) }, ...overlay]),
  };
}

export function questDetailUi(quest: Quest, id: string, d: number, language?: LangPack, releaseTextures?: ReadonlyMap<string, string>, skin: SkinId = "prototype", viewport: TooltipViewport = DEFAULT_TOOLTIP_VIEWPORT, iconStrips?: IconStripRegistry, usedAnims?: UsedFlipAnimations, includeShared = true, timeIcons?: { day: boolean; night: boolean }, routes?: { rivals?: Quest[]; closable?: boolean; related?: boolean }): UiControl {
  const columns = quest.recipes || routes?.related;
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
  // Right end of the status row: "choose only one" until a route is taken, then why this one is shut.
  const route = (text: string): UiControl => ({ ...label(text, 334 - ROUTE_WIDTH, 28, ROUTE_WIDTH), text_alignment: "right" });
  return detailLayer(detailMarker(id), skin, [
    ...(shared?.underlay ?? []),
    { heading: { ...label(quest.titleKey, headingMargin, 6, headingWidth), text_alignment: "center", color: DARK_HEADING,
      collection_index: d + 4, bindings: [details, hover, view(`(not ${hasTag("|retitled|")})`)] } },
    ...headerTags,
    ...(routes?.rivals ? [{ route_pick: gate("|pick|", d + 4, { ...route(`${prefix}.route`), color: [1, 0.83, 0.35] }) }] : []),
    ...(routes?.closable ? [{ route_closed: gate("|closed|", d + 4, route("tzgq.ui.route_closed")) }] : []),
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
    // The line between goals and rewards goes on between the description and the recipes or related quests.
    ...(columns ? [{ recipe_divider: {
      ...box(175, 102, 1, 93), type: "image", texture: skin === "blueprint" ? blueprintTexture("line") : skin === "btb" ? "textures/tzgq/detail_divider" : OVERLAY_TEXTURE,
      alpha: skin === "blueprint" ? 1 : skin === "btb" ? 0.25 : 0.28, layer: 1, keep_ratio: false,
    } }] : []),
    // Beside related quests the text keeps to the left; the scroll bar takes 7 units.
    { description_scroll: detailScroll(9, quest.recipes || !routes?.related ? 332 : DESCRIPTION_WIDTH + 7,
      quest.recipes ? recipeContentName(id) : DETAIL_DESC_CONTENT, quest.recipes ? {} : { $desc_text: quest.descriptionKey }) },
    ...quest.conditions.slice(0, DETAIL_LIMIT).flatMap((condition, i) => {
      const { x, y } = entryPosition(91, i, quest.conditions.length);
      const slot = d + entrySlot("condition", i);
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
        ...("when" in condition && condition.when?.time && (!timeIcons || timeIcons[condition.when.time]) ? [{ [`condition_time_${i}`]: {
          ...box(x + 10, y - 4, 10, 10), type: "image", layer: 6,
          texture: `textures/tzgq/${condition.when.time === "day" ? "time_day" : "time_night"}`,
          collection_index: slot,
          bindings: [details, hover, view("((#hover_text - '|done|') = #hover_text)")],
        } }] : []),
        ...(countable ? [{ [`condition_count_${i}`]: gate("|plain|", d + 4, {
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
              collection_index: d + entrySlot("progress", i),
              bindings: [{
                binding_name: "#hover_text",
                binding_type: "collection",
                binding_collection_name: collection,
                binding_condition: "always",
              }],
            },
          }],
        }) }] : []),
        { [`condition_target_${i}`]: tooltipButton(d + entrySlot("submit", i), x, y, `${prefix}.condition.${i}`, "tzgq.ui.detail_click_submit", language, d + entrySlot("progress", i), viewport) },
      ];
    }),
    ...quest.rewards.slice(0, DETAIL_LIMIT).flatMap((reward, i) => {
      const { x, y } = entryPosition(259, i, quest.rewards.length);
      const slot = d + entrySlot("reward", i);
      const texture = rewardArt(reward, releaseTextures);
      const countText = rewardCountText(reward);
      return [
        { [`reward_icon_${i}`]: gate("|plain|", d + 4, resolveIconControl(texture, box(x, y, 20, 20), iconStrips, usedAnims, { layer: 3 })) },
        ...["available", "claimed"].map(status => ({ [`reward_badge_${i}_${status}`]: gate(`|${status}|`, slot, {
          ...(status === "available" ? box(x + 12, y - 2, 10, 10) : box(x + 12, y - 2, 9, 9)),
          type: "image", layer: 4,
          texture: `textures/tzgq/start_badge_${status === "available" ? "claimable" : "complete"}`,
        }) })),
        ...(countText !== undefined ? [{ [`reward_count_${i}`]: gate("|plain|", d + 4, { ...countBadgeBase(x, y), text: countText }) }] : []),
        { [`reward_target_${i}`]: tooltipButton(d + entrySlot("claim", i), x, y, `${prefix}.reward.${i}`,
          reward.type === "choice" ? "tzgq.ui.detail_click_choose" : lotteryAnimated(reward) ? "tzgq.ui.detail_click_lottery" : "tzgq.ui.detail_click_claim",
          language, undefined, viewport, rewardTooltipExtra(reward, `${prefix}.reward.${i}`)) },
      ];
    }),
    ...detailRewardDialogs(quest, prefix, d, language, releaseTextures, skin, viewport, iconStrips, usedAnims),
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
  body.controls = groups.filter(group => !("inspect" in group) && !("claim_all_quest" in group) &&
    !("pin" in group || "unpin" in group || "pin_limit" in group) &&
    !Object.keys(group).some(key => key.startsWith("nav_") || key.startsWith("state_")));
  const heading = body.controls.find(group => group.heading)!.heading;
  heading.size = [238, 14];
  heading.offset = [64, 7];
  const statusLabel = (text: string) => label(text, 16, 28, 318);
  body.controls.push(
    ...[["offered", "bounty_offered"], ["active", "active"], ["ready", "bounty_ready"], ["failed", "bounty_failed"]].map(([state, key]) =>
      ({ [`bounty_status_${state}`]: gate(`|bty_status_${state}|`, d + 4, statusLabel(`tzgq.ui.${key}`)) })),
    // The Blueprint skin has no wood: the bar of the order's rarity stands beside its name instead.
    skin === "blueprint" ? { bounty_rarity: { ...box(16, 5, 2, 14), type: "image", layer: 3, texture: blueprintTexture(`rarity_${bounty.rarity ?? "common"}`) } } :
      { bounty_sign: { ...box(16, 4, 22, 16), type: "image", layer: 3, texture: `textures/tzgq/bounty/hanging_sign_${bountyWood(bounty)}_no_chains` } },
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

const entityNames = entityNamesData as Record<string, string[]>;
// Bedrock biome registry IDs and existing aliases accepted by the editor.
const biomeNames = biomeNamesData as Record<string, string[]>;
const fallbackItemNames = fallbackItemNamesData as Record<string, string[]>;
const dimensionNames = dimensionNamesData as Record<string, string[]>;

export const vanillaItemNameIds = [...new Set([
  ...Object.keys(fallbackItemNames),
  ...Object.keys(VANILLA_ICONS),
  ...Object.keys(GENERATED_VANILLA_NAMES).filter(key => key.startsWith("item/")).map(key => key.slice(5)),
])];

const isEntityType = (type: string) => (type === "kill" || type === "tame" || type === "breed") || type === "interact_entity";
const isItemType = (type: string) => type === "item" || type === "collect" || type === "break_block" || type === "place_block" || type === "nearby_block" || type === "nearby_energy" || type === "enchanted_item" || type === "use_item";

export function detailName(id: string, type: string, itemNames?: ItemNames) {
  const imported = isEntityType(type) ? itemNames?.["entity:" + id] : isItemType(type) ? itemNames?.[id] :
    itemNames?.[(type === "reach_biome" ? "biome:" : "dimension:") + id];
  if (imported?.en_US || imported?.zh_CN) return [imported.en_US ?? imported.zh_CN!, imported.zh_CN ?? imported.en_US!];
  if (isItemType(type) && id === "minecraft:netherrack") return fallbackItemNames[id];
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
export function anyOfName(condition: Condition, locale: SiteLocale, itemNames?: ItemNames, name?: (id: string) => string) {
  const group = groupName(condition);
  if (group) return (group as Partial<Record<SiteLocale, string>>)[locale] ?? group.en_US;
  const index = locale === "zh_CN" ? 1 : 0;
  const names = conditionTargets(condition).map(id => name?.(id) ?? detailName(id, condition.type, itemNames)?.[index] ?? id);
  const separator = locale === "zh_CN" ? "/" : " / ";
  if (names.length <= 3) return names.join(separator);
  if (locale !== "en_US" && locale !== "zh_CN") {
    return `${names.slice(0, 2).join(separator)} ... (${message(locale, "ui.nKinds", { n: names.length })})`;
  }
  return locale === "zh_CN"
    ? `${names.slice(0, 2).join(separator)}${baseline.more}${names.length}${baseline.kinds}`
    : `${names.slice(0, 2).join(separator)} or ${names.length - 2} more`;
}

export function nearbyText(entry: Extract<Condition, { type: "nearby_block" }>, locale: SiteLocale, name: string, dimension?: string) {
  const text = message(locale, "ui.nearbyText", { name, count: entry.count, radius: entry.radius });
  return dimension ? dimension + " · " + text : text;
}

/** The names the editor brings along are translated. Others show as the author typed them. */
export function contentName(resource: StoredResource, content: string | undefined, locale: SiteLocale) {
  if (!content) return message(locale, `ui.storage.any.${resource}`);
  return knownContents[resource].includes(content) ? message(locale, `ui.${resource}.${content}`) : contentTitle(content);
}

/** "Any weapon with Sharpness III and Fire Aspect II" (docs/spec/enchanted-item-condition.md §5). */
export function enchantedText(entry: Extract<Condition, { type: "enchanted_item" }>, locale: SiteLocale, name?: string) {
  const enchants = entry.enchantments.map(need => `${message(locale, enchantKey(need.id))} ${enchantLevel(need)}`.trim())
    .join(entry.match ? message(locale, "ui.sameItem.or") : message(locale, "ui.enchanted.and"));
  // Chinese sets a space between a level and the words after it.
  const gap = locale === "zh_CN" && /[A-Z0-9]$/.test(enchants) ? " " : "";
  return message(locale, entry.count === 1 ? "ui.enchanted.textOne" : "ui.enchanted.text", {
    name: name ?? message(locale, "ui.enchanted." + entry.target), count: entry.count, enchants: enchants ? enchants + gap : message(locale, "ui.enchanted.anyEnchant"),
  });
}

/** Tanks of liquids and gases have names of their own; machines and generators are the same as for energy. */
export const storageTarget = (resource: StoredResource | undefined, target: string) =>
  resource && target === "any" ? "ui.storage.any" : resource && target === "tank" ? `ui.storage.tank.${resource}` : "ui.energy." + target;

export function energyText(entry: Extract<Condition, { type: "nearby_energy" }>, locale: SiteLocale, name?: string, dimension?: string) {
  const values = { name: name ?? message(locale, storageTarget(entry.resource, entry.target)), radius: entry.radius };
  const text = entry.resource
    ? message(locale, entry.amount === 1000 ? "ui.storage.textOne" : "ui.storage.text", { ...values, amount: formatBuckets(entry.amount), content: contentName(entry.resource, entry.content, locale) })
    : message(locale, "ui.energy.text", { ...values, amount: formatEnergy(entry.amount) });
  return dimension ? dimension + " · " + text : text;
}

export function conditionWithWhen(text: string, entry: Condition, locale: SiteLocale, itemNames?: ItemNames, custom = false) {
  if (custom) return text;
  const use = entry.type === "use_item" && entry.when?.onBlock?.sneaking
    ? { item: `§e${anyOfName(entry, locale, itemNames)}§r`, n: entry.count }
    : undefined;
  return withWhen(text, "when" in entry ? entry.when : undefined, locale, (id, kind) =>
    detailName(id, kind === "item" ? "item" : kind === "dimension" ? "reach_dimension" : "reach_biome", itemNames)?.[locale === "zh_CN" ? 1 : 0] ?? id, use);
}

export function sameItemText(entry: Extract<Condition, { type: "collect" }>, locale: SiteLocale, name: (id: string) => string) {
  const names = conditionTargets(entry).map(name);
  if (entry.itemTag) names.push("#" + entry.itemTag);
  const amount = (name: string) => message(locale, "ui.sameItem.amount", { count: entry.count, name });
  const items = names.length > 3 || groupName(entry)
    ? amount(anyOfName(entry, locale, undefined, name)) + " · " + message(locale, "ui.sameItem.only")
    : names.map(amount).join(message(locale, "ui.sameItem.or"));
  return message(locale, entry.consume ? "ui.sameItem.submit" : "ui.sameItem.collect", { items });
}

export function defaultConditionText(entry: Condition, locale: SiteLocale, format: (key: string, args: string[]) => string, itemNames?: ItemNames, targetLocale?: SiteLocale) {
  const index = locale === "zh_CN" ? 1 : 0;
  const count = String("count" in entry ? entry.count : 1);
  const group = groupName(entry) as Partial<Record<SiteLocale, string>> | undefined;
  const localizedGroup = group?.[targetLocale ?? locale];
  if (entry.type === "collect" && entry.sameItem && isAnyOf(entry)) {
    return sameItemText(entry, targetLocale ?? locale, id => detailName(id, entry.type, itemNames)?.[index] ?? id);
  }
  if (entry.type === "nearby_block") {
    const dimension = entry.dimensionId && (detailName(entry.dimensionId, "reach_dimension", itemNames)?.[index] ?? entry.dimensionId);
    return nearbyText(entry, targetLocale ?? locale, anyOfName(entry, targetLocale ?? locale, itemNames), dimension);
  }
  if (entry.type === "enchanted_item") {
    return enchantedText(entry, targetLocale ?? locale, entry.itemId && anyOfName(entry, targetLocale ?? locale, itemNames));
  }
  if (entry.type === "nearby_energy") {
    const dimension = entry.dimensionId && (detailName(entry.dimensionId, "reach_dimension", itemNames)?.[index] ?? entry.dimensionId);
    return energyText(entry, targetLocale ?? locale, entry.blockId && anyOfName(entry, targetLocale ?? locale, itemNames), dimension);
  }
  if (entry.type === "tame" || entry.type === "breed") {
    const language = targetLocale ?? locale;
    const name = entry.family ? localizedGroup ?? entry.family : entry.entityId
      ? anyOfName(entry, language, itemNames) : message(language, "ui.tame.any");
    return message(language, entry.type === "breed" ? "ui.breed.summary" : "ui.tame.summary", { name, count });
  }
  if (entry.type === "kill" && entry.family) {
    return format("tzgq.ui.kill_family", [localizedGroup ?? group?.en_US ?? entry.family, count]);
  } else if (conditionTargets(entry).length > 1 || groupName(entry)) {
    return format(`tzgq.ui.${entry.type}`, [localizedGroup ?? anyOfName(entry, targetLocale ?? locale, itemNames), count]);
  } else if (entry.type === "reach_height") {
    return format(`tzgq.ui.reach_height_${entry.direction}`, [String(entry.y)]);
  } else if (entry.type === "enter_structure") {
    const names = itemNames?.["structure:" + entry.structureId];
    return message(targetLocale ?? locale, "ui.structure.summary", {
      name: names?.[locale] ?? names?.en_US ?? names?.zh_CN ?? entry.structureId, radius: entry.radius ?? 32,
    });
  } else if (entry.type === "reach_area") {
    const dim = detailName(entry.dimensionId, "reach_dimension", itemNames)?.[index] ?? entry.dimensionId;
    return format("tzgq.ui.reach_area", [dim, entry.min.join(", "), entry.max.join(", ")]);
  } else if (entry.type === "has_tag") {
    return format("tzgq.ui.has_tag", [entry.tag]);
  } else if (entry.type === "scoreboard") {
    return format("tzgq.ui.scoreboard", [entry.objective, String(entry.min)]);
  } else if (entry.type === "script_event") {
    return format("tzgq.ui.script_event", [entry.eventId]);
  } else {
    const target = "itemId" in entry ? entry.itemId : "blockId" in entry ? entry.blockId :
      "entityId" in entry && entry.entityId ? entry.entityId :
      "biomeId" in entry ? entry.biomeId : "dimensionId" in entry ? entry.dimensionId : "";
    return format(`tzgq.ui.${entry.type}`, [detailName(target, entry.type, itemNames)?.[index] ?? target, count]);
  }
}

/** Fit whole rows, reserving room for the omitted-item count. Never split a surrogate or a colour code. */
function bundleTooltip(title: string, lines: string[], locale: SiteLocale): string {
  const limit = 255;
  for (let keep = lines.length; keep > 0; keep--) {
    const rows = [title, ...lines.slice(0, keep)];
    if (keep < lines.length) rows.push(message(locale, "ui.bundle.more", { n: lines.length - keep }).replaceAll("…", "..."));
    const text = rows.join("\n");
    if (text.length <= limit) return text;
  }
  const suffix = "\n" + message(locale, "ui.bundle.more", { n: lines.length }).replaceAll("…", "...");
  if (title.length + suffix.length <= limit) return title + suffix;
  return title.slice(0, limit - suffix.length - 3).replace(/[§\uD800-\uDBFF]$/, "") + "...§r" + suffix;
}

export const ROUTE_WIDTH = 236;

/** Up to three names on one line. Quests that may still be concealed are only counted. */
function routeNames(rivals: Quest[], quest: Quest, title: (key: string) => string, more: (count: number) => string, separator: string, lead: string) {
  const open = rivals.filter(entry => (entry.visibility ?? "visible") === "visible" &&
    (!entry.deps.length || entry.deps.some(dep => quest.deps.includes(dep))))
    .map(entry => title(entry.titleKey).replace(/§./g, "").replace(/\s+/g, " ").trim());
  for (let shown = Math.min(3, open.length); shown > 0; shown--) {
    const names = [...open.slice(0, shown), ...(shown < rivals.length ? [more(rivals.length - shown)] : [])].join(separator);
    if (textWidth(lead + names) <= ROUTE_WIDTH) return names;
  }
  if (!open.length || rivals.length > 1) return more(rivals.length);
  let name = open[0];
  while (name && textWidth(`${lead}${name}...`) > ROUTE_WIDTH) name = [...name].slice(0, -1).join("");
  return `${name}...`;
}

export function detailLanguage(quests: { id: string; quest: Quest; rivals?: Quest[] }[], lang: LangPack, itemNames?: ItemNames, target?: SiteLocale, stations?: readonly Station[]): LangPack {
  const result: LangPack = { en_US: { ...lang.en_US }, zh_CN: { ...lang.zh_CN } };
  for (const [index, locale] of (["en_US", "zh_CN"] as const).entries()) {
    if (target && index !== 0) continue;
    const strings = result[locale];
    function format(key: string, args: string[]) {
      return (strings[key] ?? result.en_US[key] ?? key).replace(/%(\d+)/g, (match, n) => args[Number(n) - 1] ?? match);
    }
    for (const { id, quest, rivals } of quests) {
      const prefix = `tzgq.detail.${id}`;
      if (rivals?.length) strings[`${prefix}.route`] = format("tzgq.ui.route_pick", [routeNames(rivals, quest,
        key => strings[key] ?? result.en_US[key] ?? key, count => format("tzgq.ui.route_more", [String(count)]),
        message(target ?? locale, "validation.separator"), format("tzgq.ui.route_pick", [""]))]);
      if (quest.repeatable) {
        const duration = formatCooldown(quest.repeatable.cooldownSec * 1000);
        strings[`${prefix}.repeatable`] = locale === "zh_CN"
          ? `${baseline.cooldown}${duration}`
          : message(target ?? locale, "game.cooldown", { duration });
      }
      quest.conditions.forEach((entry, i) => {
        const count = String("count" in entry ? entry.count : 1);
        const key = entry.textKey;
        let text: string;
        const custom = key && (!isConditionTextKey(key) || strings[key]?.trim());
        if (key && custom) {
          text = format(key, [count]);
        } else {
          text = defaultConditionText(entry, locale, format, itemNames, target);
          if (key) strings[key] = text;
        }
        strings[`${prefix}.condition.${i}`] = conditionWithWhen(text, entry, target ?? locale, itemNames, !!custom);
      });
      quest.recipes?.forEach((recipe, i) => {
        const name = (cell: RecipeCell) => {
          const { itemId, potion } = cell.items[0];
          return ((cell.textKey && strings[cell.textKey]?.trim() ? format(cell.textKey, []) : undefined)
            ?? (potion && potionName(itemId, potion, target ?? locale, plain => message(target ?? locale, "ui.recipe.longPotion", { potion: plain })))
            ?? detailName(itemId, "item", itemNames)?.[index] ?? itemId).replace(/[\r\n]+/g, " ");
        };
        strings[`${prefix}.recipe.${i}.title`] = recipeTitle(recipe, target ?? locale, name, recipe.station === "custom" ? format(stations?.find(station => station.id === recipe.stationId)?.titleKey ?? "", []) : undefined);
        strings[`${prefix}.recipe.${i}.materials`] = recipeMaterialsText(recipe, target ?? locale, name,
          recipe.textKey && strings[recipe.textKey]?.trim() ? format(recipe.textKey, []) : undefined,
          recipeFluids(recipe, stations).map(fluid => fluidText(fluid, target ?? locale, fluid.textKey && format(fluid.textKey, []))).filter(Boolean));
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
        if (entry.type === "scoreboard") {
          const name = entry.textKey && strings[entry.textKey]?.trim() ? format(entry.textKey, []) : entry.objective.trim();
          return `${key(name)} ${signed(entry.amount)}`;
        }
        if (entry.type === "command" || entry.type === "bundle") return own(format(entry.textKey, []));
        return entry.textKey ? own(format(entry.textKey, [])) : format("tzgq.ui.loot_table", [key(lootTableName(normalizeLootTable(entry.table), target ?? locale) ?? normalizeLootTable(entry.table))]);
      };
      const writeLeaf = (entry: LeafReward, key: string) => {
        strings[key] = formatLeaf(entry);
        if (entry.type === "item" && typeof entry.count === "string") {
          strings[`${key}.received`] = formatLeaf(entry, "%1");
        }
        if (entry.type === "bundle") {
          // Keep the receipt and the winning label short. Only hover controls use the multiline key.
          const lines = entry.items.map(({ itemId, count }) => {
            const name = detailName(itemId, "item", itemNames)?.[index] ?? itemId;
            return `${name.replace(/[\r\n]+/g, " ")} ×${String(count).replace("-", "–")}`;
          });
          strings[leafTooltipKey(key, entry)] = bundleTooltip(strings[key].replace(/[\r\n]+/g, " "), lines, target ?? locale);
        }
      };
      quest.rewards.forEach((entry, i) => {
        if (entry.type === "random") {
          strings[`${prefix}.reward.${i}`] = entry.textKey
            ? format(entry.textKey, [])
            : format("tzgq.ui.random_reward", [String(entry.pool.length)]);
          entry.pool.forEach((option, j) => {
            const key = `${prefix}.reward.${i}.pool.${j}`;
            writeLeaf(option.reward, key);
          });
        } else if (entry.type === "choice") {
          strings[`${prefix}.reward.${i}`] = entry.textKey
            ? format(entry.textKey, [])
            : format("tzgq.ui.choice_reward", [String(entry.options.length)]);
          entry.options.forEach((option, k) => {
            const key = `${prefix}.reward.${i}.option.${k}`;
            writeLeaf(option, key);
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
