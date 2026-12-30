import { gate, tooltipContents, unless } from "../export/detailUi";
import type { UiBinding, UiControl } from "../export/jsonUi";
import { GUIDE_BAR_STEPS, GUIDE_PAGE_ICONS, GUIDE_SLOTS as slots } from "./slots";
import { GUIDE_LIMITS } from "./schema";

type Pair = NonNullable<UiControl["size"]>;
type Group = Record<string, UiControl>;
const collection = "container_items";
const full: Pair = ["100%", "100%"];
const details: UiBinding = { binding_type: "collection_details", binding_collection_name: collection, binding_condition: "once" };
const hover: UiBinding = { binding_type: "collection", binding_collection_name: collection, binding_name: "#hover_text" };
const at = (x: number | string, y: number | string, w: number | string, h: number | string, layer = 0): UiControl =>
  ({ anchor_from: "top_left", anchor_to: "top_left", offset: [x, y], size: [w, h], layer });
/** Controls that read a slot need a collection panel as their direct parent. */
const panel = (place: UiControl, controls: Group[]): UiControl => ({ ...place, type: "collection_panel", collection_name: collection, controls });
export const GUIDE_TEXTURES = "textures/tzgq_guide/";
const art = (name: string, place: UiControl): UiControl => ({ ...place, type: "image", texture: GUIDE_TEXTURES + name, keep_ratio: false });
const INK = [0.24, 0.16, 0.07] as [number, number, number], SOFT = [0.51, 0.38, 0.23] as [number, number, number];
const label = (place: UiControl, more: UiControl = {}): UiControl =>
  ({ ...place, type: "label", localize: true, shadow: false, color: INK, layer: (place.layer ?? 0) + 2, ...more });
/** A slot holds "§r%" and the key of a text, which the game translates. Without "§r" the name of an item is white and slanted. */
const slotLabel = (slot: number, place: UiControl, more: UiControl = {}): UiControl =>
  label(place, { text: "#hover_text", collection_index: slot, bindings: [{ ...hover, binding_condition: "always" }], ...more });

const press = (slot: number, place: UiControl, more: UiControl): UiControl => ({
  ...place, type: "button", collection_index: slot, bindings: [details], consume_hover_events: true, sound_name: "random.click",
  button_mappings: ["button.menu_select", "button.menu_ok"].map(from_button_id => ({ from_button_id, to_button_id: "button.container_auto_place", mapping_type: "pressed" })),
  ...more,
});
/** An arrow with its three faces. The space around it can be pressed too. */
function arrow(faces: [string, string, string], slot: number, place: UiControl, size: Pair): UiControl {
  const face = (index: number): UiControl => ({ type: "image", texture: faces[index], anchor_from: "center", anchor_to: "center", size });
  return panel(place, [{ press: press(slot, at(0, 0, ...full, 5), {
    default_control: "default", hover_control: "hover", pressed_control: "pressed",
    controls: [{ default: face(0) }, { hover: face(1) }, { pressed: face(2) }],
  }) }]);
}
const dot = (index: number, place: UiControl): UiControl => gate(`|n${index}|`, slots.unread + Math.floor(index / GUIDE_PAGE_ICONS), art("dot", place));
const icon = (index: number, place: UiControl): Group => ({
  "icon@common.item_renderer": { ...place, $item_collection_name: collection, collection_index: slots.icons + index },
});
const glow = (): UiControl => art("highlight", at(0, 0, ...full));

/**
 * Pressing a name takes its item for a moment. It therefore stays as it is until its slot says |blank|,
 * and the script gives every unused slot such an item.
 */
const kept = (slot: number, controls: UiControl): UiControl => unless("|blank|", slot, controls);

const LIST_ROW = 14;
function listRow(index: number, y: number): UiControl {
  const slot = slots.names + index;
  return kept(slot, panel(at(0, y, "100%", LIST_ROW), [
    { press: press(slot, at(0, 0, "100%", LIST_ROW - 1), { hover_control: "highlight", controls: [{ highlight: glow() }] }) },
    icon(index, at(4, 3, 8, 8, 3)),
    { name: slotLabel(slot, at(17, 3, "100% - 28px", 10)) },
    { dot: dot(index, at("100% - 8px", 5, 4, 4, 3)) },
  ]));
}

const CELL = 25, ICON_ROW = 26;
/** The name shows above the icon while the pointer or a finger is on it. */
const nameTip = (slot: number): UiControl => ({ anchor_from: "top_middle", anchor_to: "top_middle", offset: [0, -2], size: [1, 1], type: "panel", layer: 90, allow_clipping: false,
  controls: tooltipContents([{ name: { type: "label", text: "#hover_text", localize: true, max_size: [125, 60], allow_clipping: false, collection_index: slot,
    bindings: [{ ...hover, binding_condition: "always" }] } }], "bottom_middle") });
function iconCell(index: number): UiControl {
  const slot = slots.names + index;
  return { ...at(0, 0, "100%cm", ICON_ROW), type: "collection_panel", collection_name: collection, controls: [
    { cell: kept(slot, panel(at(0, 0, CELL, ICON_ROW), [
      { press: press(slot, at(0, 0, CELL, ICON_ROW - 1), { hover_control: "highlight", controls: [
        { highlight: panel(at(0, 0, ...full), [{ glow: glow() }, { tip: nameTip(slot) }]) }] }) },
      icon(index, at(2, 2, 20, 20, 3)),
      { dot: dot(index, at(20, 1, 4, 4, 9)) },
    ])) },
  ] };
}
const iconRow = (first: number, y: number): UiControl => panel(at(0, y, "100%", ICON_ROW), [{ cells: {
  type: "stack_panel", orientation: "horizontal", size: ["100%c", ICON_ROW], anchor_from: "top_middle", anchor_to: "top_middle",
  controls: Array.from({ length: GUIDE_LIMITS.rowIcons }, (_, column) => ({ [`cell_${column}`]: iconCell(first + column) })),
} }]);

const when = (tag: string, control: UiControl) => gate(tag, slots.marker, control);
/** Texts in the middle of a page, as wide as the page. */
const heading = (key: string): UiControl => label(at(0, 4, "100%", 10), { text: "tzgq.guide." + key, text_alignment: "center" });
const rule = (place: UiControl): UiControl => art("line", place);

/** Large, or on up to two lines in the normal size when it is too long for that in some language. */
const bookTitle = (): Group[] => [
  { title: unless("|wide|", slots.marker, panel(at(0, 2, "100%", 16, 1), [{ text: slotLabel(slots.title, at(0, 0, ...full), { text_alignment: "center", font_scale_factor: 1.5 }) }])) },
  { wide_title: when("|wide|", panel(at(0, 0, "100%", 20, 1), [{ text: slotLabel(slots.title, { anchor_from: "center", anchor_to: "center", size: ["100%", "default"], layer: 0 }, { text_alignment: "center" }) }])) },
];

function part(index: number, slot: number): UiControl {
  const text = (align: string): UiControl => panel(at(0, 0, "100%", "100%cm"), [{ text: slotLabel(slot, at(0, 0, "100%", "default"), { text_alignment: align }) }]);
  const kind = (code: string, control: UiControl) => gate(`|${index}${code}|`, slots.kinds, control);
  return panel(at(0, 0, "100%", "100%cm"), [
    { left: kind("l", text("left")) }, { centred: kind("c", text("center")) },
    { line: kind("r", panel(at(0, 0, "100%", 7), [{ rule: rule(at(2, 3, "100% - 4px", 1)) }])) },
  ]);
}
function readingPage(side: "left" | "right"): UiControl {
  const first = side === "left" ? 0 : GUIDE_LIMITS.parts;
  return panel({ ...at(0, 0, ...full), clips_children: true }, [{ parts: {
    ...at(0, 0, "100%", "100%c"), type: "stack_panel", orientation: "vertical", controls: [
      // The name of the entry stands on its first page only.
      ...(side === "left" ? [{ heading: panel(at(0, 0, "100%", "100%cm"), [{ first: when("|first|", panel(at(0, 0, "100%", 28), [
        ...bookTitle(),
        { rule: rule(at(2, 20, "100% - 4px", 1)) },
      ])) }]) }] : []),
      ...Array.from({ length: GUIDE_LIMITS.parts }, (_, i) => ({ [`part_${i}`]: part(first + i, slots[side] + i) })),
    ],
  } }]);
}

/** The whole window of one book. `id` keeps books of the same world apart. */
export function buildGuideUi(root: string, title: string): Record<string, unknown> {
  const leftPage = at(22, 16, 126, 167, 3), rightPage = at(172, 16, 126, 167, 3);
  const caption = (tag: string, key: string) => ({ [key]: when(tag, panel(at(0, 0, "100%", 10), [{ text: label(at(0, 0, "100%", 10), { text: "tzgq.guide." + key, color: SOFT }) }])) });
  const intro = panel(at(0, 0, ...full), [
    ...bookTitle(),
    { rule: rule(at(2, 20, "100% - 4px", 1, 1)) },
    { intro_port: { ...panel(at(0, 30, "100%", "100% - 58px", 1), [{ intro: slotLabel(slots.intro, at(0, 0, "100%", "default")) }]), clips_children: true } },
    { progress: panel({ size: ["100%", 22], anchor_from: "bottom_left", anchor_to: "bottom_left", layer: 1 }, [
      caption("|home|", "progress"), caption("|category|", "category_progress"),
      { count: { ...slotLabel(slots.progress, at(0, 0, "100%", 10)), text_alignment: "right", localize: false, color: SOFT } },
      // The experience bar of the game, uncovered from the left.
      { bar: { ...at(0, 14, "100%", 5, 1), type: "image", texture: "textures/ui/experiencebarempty" } },
      ...Array.from({ length: GUIDE_BAR_STEPS }, (_, i) => ({ [`fill_${i + 1}`]: gate(`|b${i + 1}|`, slots.bar, {
        ...at(0, 14, (i + 1) * 126 / GUIDE_BAR_STEPS, 5, 2), type: "panel", clips_children: true,
        controls: [{ full: { ...at(0, 0, 126, 5), type: "image", texture: "textures/ui/experiencebarfull" } }] }) })),
    ]) },
  ]);
  /** Names start on the right page. When there are more, the next pages hold them on both sides. */
  const names = (side: number): UiControl => panel(at(0, 0, ...full), [
    { own_heading: when("|named|", panel(at(0, 0, ...full), [{ text: slotLabel(slots.heading, at(0, 4, "100%", 10), { text_alignment: "center" }) }])) },
    { game_heading: unless("|named|", slots.marker, panel(at(0, 0, ...full), [
      { contents: when("|topics|", panel(at(0, 0, ...full), [{ text: heading("contents") }])) },
      { entries: when("|entries|", panel(at(0, 0, ...full), [{ text: heading("entries") }])) },
    ])) },
    { rule: rule(at(2, 18, "100% - 4px", 1, 1)) },
    { icons: when("|icons|", panel(at(0, 24, "100%", "100% - 24px", 1), Array.from({ length: GUIDE_LIMITS.pageRows }, (_, row) =>
      ({ [`row_${row}`]: iconRow(side * GUIDE_PAGE_ICONS + row * GUIDE_LIMITS.rowIcons, row * ICON_ROW) })))) },
    { list: when("|list|", panel(at(0, 24, "100%", "100% - 24px", 1), Array.from({ length: GUIDE_LIMITS.pageNames }, (_, row) =>
      ({ [`row_${row}`]: listRow(side * GUIDE_PAGE_ICONS + row, row * LIST_ROW) })))) },
  ]);
  // The open book and quill, with the places and sizes of its own window (book_screen.json). Its textures are never packed.
  const vanilla = (name: string, place: UiControl): Group => ({ [name]: { ...place, type: "image", texture: "textures/ui/book_" + name } });
  const turn = (side: string): [string, string, string] => ["default", "hover", "pressed"].map(state => `textures/ui/book_page${side}_${state}`) as [string, string, string];
  const book: UiControl = panel(at(0, 0, "100%", 207), [
    vanilla("back", at(0, 0, ...full)), vanilla("spine", at(156, 1, 8, 205, 1)),
    vanilla("pageedge_left", at(7, 7, 153, 191, 1)), vanilla("pageedge_right", at(160, 7, 153, 191, 1)),
    vanilla("pagecrease_left", at(40, 5, 120, 193, 2)), vanilla("pagecrease_right", at(160, 5, 120, 193, 2)),
    { contents_left: when("|contents|", panel(leftPage, [{ intro: when("|first|", intro) }, { more: when("|more|", names(0)) }])) },
    { contents_right: when("|contents|", panel(rightPage, [{ page: unless("|half|", slots.marker, names(1)) }])) },
    { entry_left: when("|entry|", panel(leftPage, [{ page: readingPage("left") }])) },
    { entry_right: when("|entry|", panel(rightPage, [{ page: readingPage("right") }])) },
    { prev: when("|prev|", panel(at(7, 174, 24, 24, 8), [{ arrow: arrow(turn("left"), slots.prev, at(0, 0, ...full), [24, 24]) }])) },
    { next: when("|next|", panel(at(289, 174, 24, 24, 8), [{ arrow: arrow(turn("right"), slots.next, at(0, 0, ...full), [24, 24]) }])) },
    { "close@common.close_button": { $close_button_offset: [-14, 7], layer: 12 } },
  ]);
  return {
    namespace: "chest",
    small_chest_screen: { "$new_container_title|default": "$container_title", modifications: [{ array_name: "variables", operation: "insert_back", value: [{
      requires: `($new_container_title = '${title}')`, $screen_content: `chest.${root}`, $screen_bg_content: "common.screen_background" }] }] },
    [root]: {
      type: "screen", gamepad_cursor: true, size: full,
      button_mappings: ["button.menu_cancel", "button.menu_inventory_cancel"].map(from_button_id => ({ from_button_id, to_button_id: "button.menu_exit", mapping_type: "global" })),
      controls: [{ data: panel({ anchor_from: "center", anchor_to: "center", size: [320, 224], max_size: full }, [
        { book },
        { back: when("|back|", { ...panel({ anchor_from: "bottom_middle", anchor_to: "bottom_middle", offset: [0, 0], size: [40, 20], layer: 9 },
          [{ arrow: arrow(["", "_hover", "_pressed"].map(state => GUIDE_TEXTURES + "back" + state) as [string, string, string], slots.back, at(0, 0, ...full), [21, 14]) }]) }) },
      ]) }],
    },
  };
}
