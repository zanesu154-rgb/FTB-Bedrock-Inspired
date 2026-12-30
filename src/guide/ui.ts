import { gate, tooltipContents, unless } from "../export/detailUi";
import type { UiBinding, UiControl } from "../export/jsonUi";
import { GUIDE_BAR_STEPS, GUIDE_PAGE_ICONS, GUIDE_SLOTS as slots } from "./slots";
import { BLOCK_SPACE, BLOCK_WIDTH, type BlockHolder, type BlockLook } from "./blocks";
import { fluidTexture, FRONT } from "./pictures";
import { GUIDE_BOOK } from "./layout";
import { GUIDE_LIMITS } from "./schema";
import { layoutSlots } from "../schema/recipe";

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
function arrow(name: string, slot: number, place: UiControl, size: Pair): UiControl {
  const face = (state: string): UiControl => art(name + state, { anchor_from: "center", anchor_to: "center", size });
  return panel(place, [{ press: press(slot, at(0, 0, ...full, 5), {
    default_control: "default", hover_control: "hover", pressed_control: "pressed",
    controls: [{ default: face("") }, { hover: face("_hover") }, { pressed: face("_pressed") }],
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

/** A page is wider than its texts, because the picture of a recipe may need more room. */
const MARGIN = (BLOCK_WIDTH - GUIDE_BOOK.page) / 2;
const row = (height: number | string, controls: Group[] = []): UiControl => ({ ...at(0, 0, "100%", height), type: "panel", controls });
const words = (slot: number, align: string, more: UiControl = {}): UiControl =>
  panel(at(0, 0, "100%", "100%cm"), [{ text: slotLabel(slot, at(MARGIN, 0, GUIDE_BOOK.page, "default"), { text_alignment: align, ...more }) }]);
const kinds: Record<string, (slot: number) => UiControl> = {
  l: slot => words(slot, "left"), c: slot => words(slot, "center"),
  r: () => row(7, [{ rule: rule(at(MARGIN + 2, 3, GUIDE_BOOK.page - 4, 1)) }]),
};

/** Nothing in a tooltip stops at the edge of the page. */
const unclipped = (control: UiControl): UiControl => ({ ...control, allow_clipping: false,
  ...(control.controls ? { controls: control.controls.map(group => Object.fromEntries(Object.entries(group).map(([name, child]) => [name, unclipped(child)]))) } : {}) });
/** An item as the game draws it, with its number. A finger or the pointer on it shows its name; nothing can be taken out. */
function item(slot: number, x: number, y: number, size: number): UiControl {
  const filled: UiBinding[] = [details, { ...hover, binding_condition: "always" }, { binding_type: "view", source_property_name: "(not (#hover_text = ''))", target_property_name: "#visible" }];
  return panel(at(x, y, size, size, 4), [
    { "item@common.item_renderer": { ...at(0, 0, size, size, 1), $item_collection_name: collection, collection_index: slot } },
    { count: { type: "label", text: "#inventory_stack_count", anchor_from: "bottom_right", anchor_to: "bottom_right", offset: [1, 1], layer: 12, color: [1, 1, 1], shadow: true,
      collection_index: slot, bindings: [{ binding_type: "collection", binding_collection_name: collection, binding_name: "#inventory_stack_count" }] } },
    { touch: { ...at(0, 0, size, size, 14), type: "button", collection_index: slot, bindings: [details], consume_hover_events: true, button_mappings: [],
      // The button shows and hides "name" itself. A condition on it would keep it open all the time, so that stands one level below.
      hover_control: "name", pressed_control: "name", controls: [{ name: panel(at(0, 0, ...full), [
        { filled: { ...panel(at(0, 0, ...full), [{ glow: glow() }, { tip: unclipped(nameTip(slot)) }]), collection_index: slot, bindings: filled } },
      ]) }] } },
  ]);
}
function drawing(look: BlockLook, first: number, folder: string): UiControl {
  const { width, height, scale } = look, whole = at((BLOCK_WIDTH - width) / 2, 0, width, height), exact = (value: number) => Math.round(value * scale * 100) / 100;
  const image = (name: string, place: UiControl): UiControl => ({ ...place, type: "image", texture: folder + name, keep_ratio: false });
  if (look.kind === "image") return image(look.assetId, whole);
  if (look.kind === "structure") {
    const { size, cells } = look.view;
    return panel(whole, cells.map(({ block, x, y, depth = 0 }, i) => ({ [`block_${i}@common.item_renderer`]: { ...at(x, y, size, size, 1 + depth), $item_collection_name: collection, collection_index: first + 2 + block } })));
  }
  const { layout } = look, small = (x: number, y: number, w: number, h: number, layer: number) => at(exact(x), exact(y), exact(w), exact(h), layer);
  return panel(whole, [
    { station: image(layout.art, at(0, 0, ...full)) },
    ...look.fluids.flatMap((fluid, i): Group[] => {
      const tank = layout.tanks![i];
      return fluid ? [{ [`fluid_${i}`]: image(fluidTexture(fluid), small(tank.x, tank.y, tank.width, tank.height, 1)) }] : [];
    }),
    ...(look.front ? [{ front: image(layout.art + FRONT, at(0, 0, ...full, 2)) }] : []),
    ...look.hints.map(({ assetId, at: [x, y] }, i) => ({ [`hint_${i}`]: image(assetId, small(x, y, 16, 16, 3)) })),
    ...layoutSlots(layout).flatMap(([, places], cell) => places.map(([x, y], i) => ({ [`item_${cell}_${i}`]: item(first + 2 + cell, exact(x), exact(y), exact(16)) }))),
  ]);
}
/** Where a page can have a recipe or a picture. It has one control for every look that the book needs here. */
const holderUi = ({ side, spot, looks, first }: BlockHolder, folder: string): UiControl => panel(at(0, 0, "100%", "100%cm"), looks.map((look, i) => ({
  [`look_${i}`]: gate(blockTag(side, spot, i), slots.kinds, panel(at(0, 0, "100%", "100%cm"), [{ rows: { ...at(0, 0, "100%", "100%c"), type: "stack_panel", orientation: "vertical", controls: [
    { above: row(BLOCK_SPACE.top) },
    ...(look.kind === "recipe" ? [{ title: words(first, "center") }] : []),
    { picture: row(look.height, [{ drawing: drawing(look, first, folder) }]) },
    ...(look.caption ? [{ between: row(BLOCK_SPACE.words) }, { caption: words(first + 1, "center", { color: SOFT }) }] : []),
    { below: row(BLOCK_SPACE.bottom) },
  ] } }])),
})));

/** Texts and lines, in the group before the first block, between two blocks or after the last one. `index` counts from the left page on. */
export type GuidePiece = { index: number; code: string; group: number };
export const pieceTag = ({ index, code, group }: GuidePiece) => `|${index}${code}${group}|`;
export const blockTag = (side: number, spot: number, look: number) => `|v${side}${spot}:${look}|`;
export type GuidePages = { pieces: GuidePiece[]; holders: BlockHolder[]; /** Textures of recipes and pictures. */ folder: string };

/** Only what stands somewhere in the book is made. */
function readingPage(side: 0 | 1, { pieces, holders, folder }: GuidePages): UiControl {
  const own = pieces.filter(({ index }) => Math.floor(index / GUIDE_LIMITS.parts) === side), blocks = holders.filter(holder => holder.side === side);
  const texts = (group: number): Group[] => {
    const here = own.filter(piece => piece.group === group), indexes = [...new Set(here.map(piece => piece.index))].sort((a, b) => a - b);
    return indexes.map(index => ({ [`part_${group}_${index}`]: panel(at(0, 0, "100%", "100%cm"), here.filter(piece => piece.index === index).map(piece => ({
      [piece.code]: gate(pieceTag(piece), slots.kinds, kinds[piece.code]((side ? slots.right : slots.left) + index % GUIDE_LIMITS.parts)) }))) }));
  };
  return panel({ ...at(-MARGIN, 0, BLOCK_WIDTH, "100%"), clips_children: true }, [{ parts: {
    ...at(0, 0, "100%", "100%c"), type: "stack_panel", orientation: "vertical", controls: [
      // The name of the entry stands on its first page only.
      ...(side ? [] : [{ heading: panel(at(0, 0, "100%", "100%cm"), [{ first: when("|first|", row(28, [{ title: panel(at(MARGIN, 0, GUIDE_BOOK.page, 28), [
        ...bookTitle(),
        { rule: rule(at(2, 20, "100% - 4px", 1)) },
      ]) }])) }]) }]),
      ...texts(0),
      ...blocks.flatMap(holder => [{ [`block_${holder.spot}`]: holderUi(holder, folder) }, ...texts(holder.spot + 1)]),
    ],
  } }]);
}

/** The whole window of one book. `root` and `title` keep books of the same world apart. */
export function buildGuideUi(root: string, title: string, pages: GuidePages): Record<string, unknown> {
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
  const book: UiControl = panel(at(0, 0, "100%", 207), [
    vanilla("back", at(0, 0, ...full)), vanilla("spine", at(156, 1, 8, 205, 1)),
    vanilla("pageedge_left", at(7, 7, 153, 191, 1)), vanilla("pageedge_right", at(160, 7, 153, 191, 1)),
    vanilla("pagecrease_left", at(40, 5, 120, 193, 2)), vanilla("pagecrease_right", at(160, 5, 120, 193, 2)),
    { contents_left: when("|contents|", panel(leftPage, [{ intro: when("|first|", intro) }, { more: when("|more|", names(0)) }])) },
    { contents_right: when("|contents|", panel(rightPage, [{ page: unless("|half|", slots.marker, names(1)) }])) },
    { entry_left: when("|entry|", panel(leftPage, [{ page: readingPage(0, pages) }])) },
    { entry_right: when("|entry|", panel(rightPage, [{ page: readingPage(1, pages) }])) },
    { prev: when("|prev|", panel(at(13, 192, 30, 21, 8), [{ arrow: arrow("prev", slots.prev, at(0, 0, ...full), [18, 11]) }])) },
    { next: when("|next|", panel(at(277, 192, 30, 21, 8), [{ arrow: arrow("next", slots.next, at(0, 0, ...full), [18, 11]) }])) },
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
          [{ arrow: arrow("back", slots.back, at(0, 0, ...full), [21, 14]) }]) }) },
      ]) }],
    },
  };
}
