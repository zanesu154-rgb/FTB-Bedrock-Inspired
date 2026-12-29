import { gate, unless } from "../export/detailUi";
import type { UiBinding, UiControl } from "../export/jsonUi";
import { NORMALIZED_HOVER } from "../export/statusBadge";
import { GUIDE_SLOTS as slots } from "./slots";
import { GUIDE_LIMITS } from "./schema";

type Pair = NonNullable<UiControl["size"]>;
type Group = Record<string, UiControl>;
const collection = "container_items";
const full: Pair = ["100%", "100%"];
const details: UiBinding = { binding_type: "collection_details", binding_collection_name: collection, binding_condition: "once" };
const hover: UiBinding = { binding_type: "collection", binding_collection_name: collection, binding_name: "#hover_text" };
const view = (source_property_name: string, target_property_name: string): UiBinding => ({ binding_type: "view", source_property_name, target_property_name });
const at = (x: number | string, y: number | string, w: number | string, h: number | string, layer = 0): UiControl =>
  ({ anchor_from: "top_left", anchor_to: "top_left", offset: [x, y], size: [w, h], layer });
/** Controls that read a slot need a collection panel as their direct parent. */
const panel = (place: UiControl, controls: Group[]): UiControl => ({ ...place, type: "collection_panel", collection_name: collection, controls });
export const GUIDE_TEXTURES = "textures/tzgq_guide/";
const art = (name: string, place: UiControl): UiControl => ({ ...place, type: "image", texture: GUIDE_TEXTURES + name, keep_ratio: false });
const INK = [0.24, 0.16, 0.07] as [number, number, number], SOFT = [0.51, 0.38, 0.23] as [number, number, number];
const label = (place: UiControl, more: UiControl = {}): UiControl =>
  ({ ...place, type: "label", localize: true, shadow: false, color: INK, layer: (place.layer ?? 0) + 2, ...more });
/** A slot holds "%" and the key of a text, which the game translates. */
const slotLabel = (slot: number, place: UiControl, more: UiControl = {}): UiControl =>
  label(place, { text: "#hover_text", collection_index: slot, bindings: [{ ...hover, binding_condition: "always" }], ...more });

const press = (slot: number, place: UiControl, more: UiControl): UiControl => ({
  ...place, type: "button", collection_index: slot, bindings: [details], consume_hover_events: true, sound_name: "random.click",
  button_mappings: ["button.menu_select", "button.menu_ok"].map(from_button_id => ({ from_button_id, to_button_id: "button.container_auto_place", mapping_type: "pressed" })),
  ...more,
});
/** An arrow with its three faces. The space around it can be pressed too. */
function arrow(name: string, slot: number, place: UiControl, size: Pair): UiControl {
  const face = (state: string): UiControl => art(name + state, { anchor_from: "center", anchor_to: "center", size });
  return panel(place, [{ press: press(slot, at(0, 0, ...full, 5), {
    default_control: "default", hover_control: "hover", pressed_control: "pressed",
    controls: [{ default: face("") }, { hover: face("_hover") }, { pressed: face("_pressed") }],
  }) }]);
}
const dot = (index: number, place: UiControl): UiControl => gate(`|n${index}|`, slots.unread + Math.floor(index / 24), art("dot", place));
const icon = (index: number, place: UiControl): Group => ({
  "icon@common.item_renderer": { ...place, $item_collection_name: collection, collection_index: slots.icons + index },
});
const highlight = { hover_control: "highlight", controls: [{ highlight: art("highlight", at(0, 0, ...full)) }] };

/**
 * Pressing a row takes its item for a moment. A row therefore stays as it is until its slot says |blank|,
 * and the script gives every unused slot such an item.
 */
const kept = (slot: number, height: number, controls: Group[]): UiControl => unless("|blank|", slot, panel(at(0, 0, "100%", height), controls));

const LIST_ROW = 14;
function listRow(index: number): UiControl {
  const slot = slots.names + index;
  return panel(at(0, 0, "100%", "100%cm"), [{ row: kept(slot, LIST_ROW, [
    { press: press(slot, at(0, 0, "100%", LIST_ROW - 1), highlight) },
    icon(index, at(4, 3, 8, 8, 3)),
    { name: slotLabel(slot, at(17, 3, "100% - 28px", 10)) },
    { dot: dot(index, at("100% - 8px", 5, 4, 4, 3)) },
  ]) }]);
}

const CELL = 31, ICON_ROW = 42;
function iconCell(index: number): UiControl {
  const slot = slots.names + index;
  return { ...at(0, 0, "100%cm", ICON_ROW), type: "collection_panel", collection_name: collection, controls: [
    { cell: unless("|blank|", slot, panel(at(0, 0, CELL, ICON_ROW), [
      { press: press(slot, at(0, 0, CELL, ICON_ROW - 1), highlight) },
      icon(index, at(6, 1, 20, 20, 3)),
      { name: slotLabel(slot, at(0, 23, CELL, 18), { text_alignment: "center" }) },
      { dot: dot(index, at(26, 1, 4, 4, 4)) },
    ])) },
  ] };
}
const iconRow = (row: number): UiControl => panel(at(0, 0, "100%", "100%cm"), [{ row: unless("|blank|", slots.names + row * GUIDE_LIMITS.rowIcons,
  panel(at(0, 0, "100%", ICON_ROW), [{ cells: {
    type: "stack_panel", orientation: "horizontal", size: ["100%c", ICON_ROW], anchor_from: "top_middle", anchor_to: "top_middle",
    controls: Array.from({ length: GUIDE_LIMITS.rowIcons }, (_, column) => ({ [`cell_${column}`]: iconCell(row * GUIDE_LIMITS.rowIcons + column) })),
  } }])) }]);

function scroll(root: string, content: string): UiControl {
  return { ...at(0, 0, ...full), $show_background: false, $scrolling_content: `chest.${root}_${content}`,
    $scroll_size: [3, "100%"], $scroll_size_touch: [3, "100%"], $scroll_bar_left_padding_size: [0, 0], $scroll_bar_right_padding_size: [0, 0],
    $scroll_bar_left_padding_size_touch: [0, 0], $scroll_bar_right_padding_size_touch: [0, 0], $scroll_bar_contained_touch: false,
    $view_port_size_touch: ["fill", "100%"], $scroll_box_visible_touch: true, $scroll_track_image_control: "common.empty_panel",
    $scroll_box_mouse_image_control: `chest.${root}_thumb`, $scroll_box_touch_image_control: `chest.${root}_thumb`,
    $scrolling_pane_size: full, $scrolling_pane_offset: [0, 0] };
}

const when = (tag: string, control: UiControl) => gate(tag, slots.marker, control);
/** Texts in the middle of a page, as wide as the page. */
const heading = (key: string): UiControl => label(at(0, 4, "100%", 10), { text: "tzgq.guide." + key, text_alignment: "center" });
const rule = (place: UiControl): UiControl => art("line", place);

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
        { title: slotLabel(slots.title, at(0, 2, "100%", 16), { text_alignment: "center", font_scale_factor: 1.5 }) },
        { rule: rule(at(2, 20, "100% - 4px", 1)) },
      ])) }]) }] : []),
      ...Array.from({ length: GUIDE_LIMITS.parts }, (_, i) => ({ [`part_${i}`]: part(first + i, slots[side] + i) })),
    ],
  } }]);
}

/** The whole window of one book. `id` keeps books of the same world apart. */
export function buildGuideUi(root: string, title: string): Record<string, unknown> {
  const leftPage = at(22, 16, 126, "100% - 41px", 2), rightPage = at(172, 16, 126, "100% - 41px", 2);
  const caption = (tag: string, key: string) => ({ [key]: when(tag, panel(at(0, 0, "100%", 10), [{ text: label(at(0, 0, "100%", 10), { text: "tzgq.guide." + key, color: SOFT }) }])) });
  const contents = panel(at(0, 0, ...full), [
    { title: slotLabel(slots.title, at(0, 2, "100%", 16, 1), { text_alignment: "center", font_scale_factor: 1.5 }) },
    { rule: rule(at(2, 20, "100% - 4px", 1, 1)) },
    { intro_port: { ...panel(at(0, 30, "100%", "100% - 58px", 1), [{ intro: slotLabel(slots.intro, at(0, 0, "100%", "default")) }]), clips_children: true } },
    { progress: panel({ size: ["100%", 22], anchor_from: "bottom_left", anchor_to: "bottom_left", layer: 1 }, [
      caption("|home|", "progress"), caption("|category|", "category_progress"),
      { count: { ...slotLabel(slots.progress, at(0, 0, "100%", 10)), text_alignment: "right", localize: false, color: SOFT } },
      { bar: art("bar_aa", at(0, 13, "100%", 7, 1)) },
      { fill: { ...at(0, 13, "100%", 7, 2), type: "image", keep_ratio: false, texture: GUIDE_TEXTURES + "bar_aa", collection_index: slots.bar,
        bindings: [hover, view(`('${GUIDE_TEXTURES}bar_' + ('%.2s' * ${NORMALIZED_HOVER}))`, "#texture")] } },
    ]) },
  ]);
  const list = panel(at(0, 0, ...full), [
    { contents: when("|topics|", panel(at(0, 0, ...full), [{ text: heading("contents") }])) },
    { entries: when("|entries|", panel(at(0, 0, ...full), [{ text: heading("entries") }])) },
    { rule: rule(at(2, 18, "100% - 4px", 1, 1)) },
    { icons: when("|icons|", { ...panel(at(0, 24, "100%", "100% - 24px", 1), [{ "scroll@common.scrolling_panel": scroll(root, "icons") }]), clips_children: true }) },
    { list: when("|list|", { ...panel(at(0, 24, "100%", "100% - 24px", 1), [{ "scroll@common.scrolling_panel": scroll(root, "list") }]), clips_children: true }) },
  ]);
  const book: UiControl = panel(at(0, 0, "100%", "100% - 16px"), [
    // The paper of the vanilla book. It is never packed.
    { cover: { ...at(0, 0, ...full), type: "image", texture: "textures/ui/book_back" } },
    { fold: art("fold", at(156, 8, 8, "100% - 16px", 1)) },
    { contents_left: when("|contents|", panel(leftPage, [{ page: contents }])) },
    { contents_right: when("|contents|", panel(rightPage, [{ page: list }])) },
    { entry_left: when("|entry|", panel(leftPage, [{ page: readingPage("left") }])) },
    { entry_right: when("|entry|", panel(rightPage, [{ page: readingPage("right") }])) },
    { prev: when("|prev|", panel(at(14, "100% - 30px", 30, 21, 8), [{ arrow: arrow("prev", slots.prev, at(0, 0, ...full), [18, 11]) }])) },
    { next: when("|next|", panel(at(276, "100% - 30px", 30, 21, 8), [{ arrow: arrow("next", slots.next, at(0, 0, ...full), [18, 11]) }])) },
    { "close@common.close_button": { $close_button_offset: [2, -2], layer: 12 } },
  ]);
  const rows = (count: number, name: string, make: (index: number) => UiControl): UiControl => ({
    ...at(0, 0, "100%", "100%c"), type: "stack_panel", orientation: "vertical", controls: Array.from({ length: count }, (_, i) => ({ [`${name}_${i}`]: make(i) })),
  });
  return {
    namespace: "chest",
    [root + "_icons"]: rows(GUIDE_LIMITS.rows, "row", iconRow),
    [root + "_list"]: rows(GUIDE_LIMITS.categoryEntries, "row", listRow),
    [root + "_thumb"]: art("thumb", { size: full }),
    small_chest_screen: { "$new_container_title|default": "$container_title", modifications: [{ array_name: "variables", operation: "insert_back", value: [{
      requires: `($new_container_title = '${title}')`, $screen_content: `chest.${root}`, $screen_bg_content: "common.screen_background" }] }] },
    [root]: {
      type: "screen", gamepad_cursor: true, size: full,
      button_mappings: ["button.menu_cancel", "button.menu_inventory_cancel"].map(from_button_id => ({ from_button_id, to_button_id: "button.menu_exit", mapping_type: "global" })),
      controls: [{ data: panel({ anchor_from: "center", anchor_to: "center", size: [320, 224], max_size: full }, [
        { book },
        { back: when("|back|", { ...panel({ anchor_from: "bottom_middle", anchor_to: "bottom_middle", offset: [0, 0], size: [40, 20], layer: 9 },
          [{ arrow: arrow("back", slots.back, at(0, 0, ...full), [21, 14]) }]) }) },
      ]) }],
    },
  };
}
