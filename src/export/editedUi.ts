import { subtractAll } from "./uiExpression";
import { NORMALIZED_HOVER } from "./statusBadge";
import {
  DETAIL_ROW, EDITED_ABOUT, EDITED_ABOUT_LINES, EDITED_SLOT, button, countBadgeBase, detailScroll, entrySlot, gate,
  tooltipBounds, tooltipContents, unless, type TooltipViewport,
} from "./detailUi";
import type { UiBinding, UiControl } from "./jsonUi";
import { DARK_HEADING } from "../skin/colors";
import { TOOLTIP_MAX_WIDTH } from "./tooltipText";

/**
 * Quests changed in the game (docs/spec/ingame-editor.md §5). The exported details know only the exported texts, so
 * one set of controls for the whole book draws what changed from slots of its own, in the same places. The script
 * says which parts changed with tags on the state slot: |heads|, |about| or |about_side|, |entries|.
 */
type Group = Record<string, UiControl>;
const collection = "container_items";
const details: UiBinding = { binding_type: "collection_details", binding_collection_name: collection, binding_condition: "once" };
const hover: UiBinding = { binding_type: "collection", binding_collection_name: collection, binding_name: "#hover_text" };
const always: UiBinding = { ...hover, binding_condition: "always" };
const view = (source_property_name: string, target_property_name: string): UiBinding => ({ binding_type: "view", source_property_name, target_property_name });
const place = (x: number, y: number, w: number | string, h: number | string): UiControl => ({ anchor_from: "top_left", anchor_to: "top_left", offset: [x, y], size: [w, h] });
/** Slot-bound controls need a collection panel as their direct parent. */
const panel = (position: UiControl, controls: Group[], layer = 0): UiControl => ({ ...position, type: "collection_panel", collection_name: collection, layer, controls });

/** The picture slot of an entry: texture path, tags, the kind of the click hint and the count, each of a fixed width. Mirrors edit/display.js. */
export const EDITED_FIELDS = { icon: 96, tags: 20, hint: 10, count: 8 } as const;
const PAD = "'$'";
/** The text of one field without its padding. */
export function editedField(name: keyof typeof EDITED_FIELDS) {
  const names = Object.keys(EDITED_FIELDS) as (keyof typeof EDITED_FIELDS)[];
  const start = names.slice(0, names.indexOf(name)).reduce((sum, key) => sum + EDITED_FIELDS[key], 0);
  const upTo = (length: number) => `('%.${length}s' * ${NORMALIZED_HOVER})`;
  return start ? subtractAll(upTo(start + EDITED_FIELDS[name]), upTo(start), PAD) : subtractAll(upTo(EDITED_FIELDS[name]), PAD);
}

/** The text of a whole slot, translated: it may hold %keys%. */
export const slotText = (slot: number, control: UiControl): UiControl => ({
  ...control, type: "label", text: "#hover_text", localize: true, collection_index: slot, bindings: [{ ...always }],
});
export const editedIcon = (slot: number, position: UiControl, alpha = 1): UiControl => ({
  ...position, type: "image", texture: "textures/tzgq/detail_check_incomplete", keep_ratio: true, alpha, layer: 3,
  collection_index: slot, bindings: [hover, view(editedField("icon"), "#texture")],
});
/** A number: a text that begins with a digit would stay empty. */
export const editedCount = (slot: number, control: UiControl): UiControl => ({
  ...control, text: "#text", collection_index: slot, bindings: [hover, view(`('\u00a7r' + ${editedField("count")})`, "#text")],
});

/** The description in up to five pieces, which the script cuts between lines. */
export function editedAbout(d: number, width: number | string, look: UiControl = {}): Group[] {
  return Array.from({ length: EDITED_ABOUT_LINES }, (_, i) => ({ [`about_${i}`]: panel(place(0, 0, width, "100%cm"), [{
    line: unless("|blank|", d + EDITED_ABOUT + i, panel(place(0, 0, "100%", "100%cm"), [{
      description: slotText(d + EDITED_ABOUT + i, { ...place(0, 0, "100%", "default"), layer: 3, text_alignment: "center", ...look }),
    }])),
  }]) }));
}
// Named like the other contents that hold more than one text (chestTemplates.ts).
export const EDITED_CONTENT = "detail_recipes_edited";
export const editedAboutContent = (d: number): UiControl =>
  ({ ...place(0, 0, "100%", "100%c"), type: "stack_panel", orientation: "vertical", controls: editedAbout(d, "100%") });

/** Hover target and button of an entry; the words come from the slots. */
export function editedTarget(d: number, kind: "condition" | "reward", index: number, atX: number, atY: number, viewport: TooltipViewport, hintTag?: string): Group[] {
  const press = d + entrySlot(kind === "condition" ? "submit" : "claim", index);
  const picture = d + EDITED_SLOT[kind].picture + index, name = d + EDITED_SLOT[kind].name + index;
  const bounds = tooltipBounds(atX, atY, ["A".repeat(20)], viewport, 20, 20, 2);
  const line = (control: UiControl): UiControl => ({ type: "label", max_size: [TOOLTIP_MAX_WIDTH, 180], allow_clipping: false, ...control });
  const words = (hint?: string): Group => ({ highlight: {
    ...place(bounds.offsetX, bounds.offsetY, 1, 1), type: "panel", layer: 90, allow_clipping: false,
    controls: tooltipContents([
      { name: { ...line({}), ...slotText(name, {}) } },
      ...(kind === "condition" ? [{ count: { ...line({}), ...slotText(d + entrySlot("progress", index), {}), localize: false } }] : []),
      ...(hint ? [{ hint: line({ text: `tzgq.ui.detail_click_${hint}`, localize: true, color: [1, 0.75, 0.2] }) }] : []),
    ], bounds.anchor),
  } });
  // The game does not translate a key that is put together from a slot, so every kind of hint is a button of its own.
  const active = (hint: string): UiControl => ({ ...button("claim", press, 0, 0, 20).controls![2].press, size: [20, 20], controls: [words(hint)] });
  const passive: UiControl = { ...active(""), controls: [words()] };
  delete passive.button_mappings;
  delete passive.sound_name;
  const area = place(0, 0, 20, 20);
  return [
    { hover_only: (hintTag ? gate.bind(undefined, hintTag) : unless.bind(undefined, "|enabled|"))(press, panel(area, [{ hint_target: passive }], 6)) },
    ...(kind === "condition" ? ["submit"] : ["claim", "choose", "lottery"]).map(hint => ({ [`usable_${hint}`]:
      gate(`|${hint}|`, picture, panel(area, [{ enabled: gate("|enabled|", press, panel(area, [{ press: active(hint) }], 6)) }])) })),
  ];
}

function entry(d: number, kind: "condition" | "reward", index: number, viewport: TooltipViewport, time?: { day: boolean; night: boolean }): UiControl {
  const slot = d + EDITED_SLOT[kind].picture + index, status = d + entrySlot(kind, index);
  // The row is centred in the game, so the tooltip is placed for the outermost entry.
  const atX = kind === "condition" ? 151 : 319;
  const badge = (texture: string, size = 9): UiControl => ({ ...place(12, -2, size, size), type: "image", layer: 4, texture: `textures/tzgq/${texture}` });
  // Layers add up: the picture has to stay under the badge.
  const picture = (tag: string, alpha: number): Group => ({ [`picture_${tag.replaceAll("|", "")}`]: gate(tag, status, panel(place(0, 0, 20, 20), [{ icon: editedIcon(slot, place(0, 0, 20, 20), alpha) }])) });
  const inside: Group[] = [
    ...(kind === "condition" ? [
      picture("|incomplete|", 0.6), picture("|pending|", 0.6), picture("|ready|", 1), picture("|done|", 1),
      // The box of a manual check is its own badge.
      picture("|shown|", 1),
      { badge_ready: gate("|ready|", status, badge("detail_check_ready")) },
      { badge_done: gate("|done|", status, badge("start_badge_complete")) },
      ...(["day", "night"] as const).filter(name => time?.[name]).map(name => ({ [`time_${name}`]: gate(`|${name}|`, slot, {
        ...place(10, -4, 10, 10), type: "image", layer: 6, texture: `textures/tzgq/time_${name}`,
      }) })),
      { amount: gate("|count|", slot, panel(place(-6, 13, 26, 8), [{ text: { ...slotText(d + entrySlot("progress", index), { ...countBadgeBase(6, -13) }), localize: false } }], 5)) },
    ] : [
      { icon: editedIcon(slot, place(0, 0, 20, 20)) },
      { badge_available: gate("|available|", status, badge("start_badge_claimable", 10)) },
      { badge_claimed: gate("|claimed|", status, badge("start_badge_complete")) },
      { amount: editedCount(slot, countBadgeBase(0, 0)) },
    ]),
    ...editedTarget(d, kind, index, atX, 65, viewport),
  ];
  return panel(place(0, 0, "100%cm", 20), [{ shown: gate("|e|", slot, panel(place(0, 0, 24, 20), inside)) }]);
}

/** One or two rows under a heading, each centred whatever its length. */
function entries(d: number, kind: "condition" | "reward", viewport: TooltipViewport, time?: { day: boolean; night: boolean }): UiControl {
  const row = (from: number): UiControl => ({ ...place(0, 0, "100%", 20), type: "panel", controls: [{ line: {
    // Every entry brings a gap of four, also the last.
    type: "stack_panel", orientation: "horizontal", size: ["100%c", 20], anchor_from: "top_middle", anchor_to: "top_middle", offset: [2, 0],
    controls: Array.from({ length: DETAIL_ROW }, (_, i) => ({ [`entry_${from + i}`]: entry(d, kind, from + i, viewport, time) })),
  } }] });
  return { ...place(kind === "condition" ? 1 : 169, 57, 180, 43), type: "stack_panel", orientation: "vertical", controls: [
    // A single row lies between the places of two.
    { lower: panel(place(0, 0, "100%", "100%cm"), [{ space: gate(`|one_${kind}|`, d + 4, { ...place(0, 0, "100%", 8), type: "panel" }) }]) },
    { first: row(0) },
    { between: { type: "panel", size: ["100%", 3] } },
    { second: row(DETAIL_ROW) },
  ] };
}

function heading(d: number, viewport: TooltipViewport): Group[] {
  const title = (tag: string, x: number): Group => ({ [`edited_${tag}`]: gate(`|${tag}|`, d + 4, panel(place(x, 6, 350 - 2 * x, 14), [{
    heading: slotText(d + EDITED_SLOT.title, { ...place(0, 0, "100%", "100%"), layer: 3, text_alignment: "center", color: DARK_HEADING }),
  }])) });
  const tag = (name: string, x: number, y: number, w: number, h: number, texture: string): Group =>
    ({ [`edited_${name}`]: gate(`|${name}|`, d + 4, { ...place(x, y, w, h), type: "image", texture, layer: 3 }) });
  const { anchor, offsetX, offsetY } = tooltipBounds(309, 8, ["A".repeat(20)], viewport, 12, 9);
  return [
    title("heads_wide", 28), title("heads_narrow", 59),
    tag("tag_repeat", 309, 8, 12, 9, "textures/ui/refresh_hover"),
    { edited_repeat_tip: gate("|tag_repeat|", d + 4, panel(place(309, 8, 12, 9), [{ target: {
      ...place(0, 0, 12, 9), type: "button", collection_index: d + 4, bindings: [details], consume_hover_events: true, hover_control: "highlight",
      controls: [{ highlight: { ...place(offsetX, offsetY, 1, 1), type: "panel", layer: 90, allow_clipping: false,
        controls: tooltipContents([{ name: slotText(d + EDITED_SLOT.repeat, { max_size: [TOOLTIP_MAX_WIDTH, 180], allow_clipping: false }) }], anchor) } }],
    } }], 6)) },
    tag("tag_optional", 309, 7, 12, 11, "textures/ui/trade_icon"),
    tag("tag_optional_left", 294, 7, 12, 11, "textures/ui/trade_icon"),
    // The waiting time of a quest that could not be repeated before.
    { edited_wait_icon: gate("|new_wait|", d + 4, { ...place(16, 29, 10, 10), type: "image", texture: "textures/ui/timer", layer: 3 }) },
    { edited_wait: gate("|new_wait|", d + 4, panel(place(29, 30, 90, 8), [{ text: {
      ...slotText(d + 2, { ...place(0, 0, 90, 8), color: [1, 1, 1], shadow: true, font_scale_factor: 0.8 }), localize: false,
    } }], 3)) },
  ];
}

/** Everything a changed quest shows, over the parts of the exported detail that hide themselves. */
export function editedDetail(d: number, viewport: TooltipViewport, sideWidth: number, time?: { day: boolean; night: boolean }): Group[] {
  return [
    ...heading(d, viewport),
    { edited_about: gate("|about|", d + 4, detailScroll(9, 332, EDITED_CONTENT)) },
    { edited_about_side: gate("|about_side|", d + 4, detailScroll(9, sideWidth, EDITED_CONTENT)) },
    { edited_entries: gate("|entries|", d + 4, panel(place(0, 0, "100%", "100%"), [
      { edited_goals: entries(d, "condition", viewport, time) },
      { edited_rewards: entries(d, "reward", viewport, time) },
    ])) },
  ];
}
