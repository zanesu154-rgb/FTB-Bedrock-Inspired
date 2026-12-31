import type { Quest, Recipe, Station } from "../schema/quest";
import { carouselKey } from "../schema/anyOf";
import { structureView } from "../guide/structure";
import { allStructures, shownBlocks, structureRoom, type PictureStyle } from "../schema/questStructures";
import type { QuestStructure } from "../schema/structureShape";
import { cellAt, isOutput, layoutOf, layoutSlots, recipeArt, recipeWays, slotCarousel, type CellSlot, type Stations } from "../schema/recipe";
import { gate, itemTexture, unless } from "./detailUi";
import { editedAbout } from "./editedUi";
import { resolveIconControl, type IconStripRegistry, type UsedFlipAnimations } from "./iconSequence";
import type { UiControl } from "./jsonUi";
import { MATERIAL_SCALE, RECIPE_WIDTH } from "./recipeText";
import { isBuiltinFluid, tankOverlay } from "../schema/station";
import { textWidth } from "./tooltipText";

/** A picture of the author's that is drawn by itself. */
export const imageTexture = (assetId: string) => `textures/tzgq/recipe/${assetId}`;
export const fluidTexture = (picture: string) => isBuiltinFluid(picture) ? imageTexture("fluid_" + picture) : imageTexture(picture);
export const FRONT = "_front";

type Group = Record<string, UiControl>;
type Art = { /** The first slot of the blocks in block pictures. */ blocksAt: number; stations?: readonly Station[]; textures?: ReadonlyMap<string, string>; strips?: IconStripRegistry; animations?: UsedFlipAnimations };

export const RECIPE_CONTENT = "detail_recipes_";
export const recipeContentName = (id: string) => RECIPE_CONTENT + id.replaceAll("-", "_");

const TITLE = 10;
const MATERIALS = 17;
const GAP = 6;
/** The description keeps to the left of the divider at x 175; the scroll area starts at x 9. */
export const DESCRIPTION_WIDTH = 160;
export const COLUMN = 170;

const box = (x: number, y: number, width: number | string, height: number | string): UiControl => ({
  anchor_from: "top_left", anchor_to: "top_left", offset: [x, y], size: [width, height],
});

export const recipeHeight = (recipe: Recipe, stations?: Stations) => TITLE + layoutOf(recipe, stations).size[1] + 1 + MATERIALS;

/** Icons only: no slots, buttons or hover boxes, so a recipe adds little to the time a book takes to open. */
function recipePanel(recipe: Recipe, key: string, width: number, { stations, textures, strips, animations }: Art, ink?: UiControl["color"]): UiControl {
  const layout = layoutOf(recipe, stations);
  const [artWidth, artHeight] = layout.size;
  const left = Math.floor((width - artWidth) / 2);
  const text = { type: "label", localize: true, text_alignment: "center", layer: 3, ...(ink ? { color: ink, shadow: false } : {}) } satisfies UiControl;
  const icon = (name: string, slot: CellSlot, [x, y]: readonly [number, number]): Group[] => {
    const cell = cellAt(recipe, slot), carousel = slotCarousel(recipe, slot);
    const texture = (carousel && textures?.get(carouselKey(carousel.kind, carousel.ids))) ?? (cell && itemTexture(cell.items[0], textures));
    const hint = layout.hints?.[slot];
    if (!texture) return !cell && hint ? [{ [name]: { ...box(left + x, TITLE + y, 16, 16), type: "image", texture: imageTexture(hint), layer: 3 } }] : [];
    // A number cannot change with the picture, so it shows only when every way uses the same.
    const fixed = isOutput(slot) || recipeWays(recipe).every(inputs => inputs[slot]?.count === cell?.count);
    const count = fixed && cell?.count && cell.count > 1 ? String(cell.count) : undefined;
    const advance = count ? textWidth(count) : 0;
    return [
      { [name]: resolveIconControl(texture, box(left + x, TITLE + y, 16, 16), strips, animations, { layer: 3 }) },
      ...(count ? [{ [`${name}_count`]: {
        // Bottom right of the slot like the game's own item counts, one unit outside the icon.
        ...box(left + x + 17 - advance, TITLE + y + 8, advance + 1, 9), type: "label", text: count, localize: false,
        color: [1, 1, 1] as [number, number, number], shadow: true, layer: 6,
      } }] : []),
    ];
  };
  return {
    ...box(0, 0, width, recipeHeight(recipe, stations)), type: "panel",
    controls: [
      { station: { ...text, ...box(0, 0, width, 10), text: `${key}.title` } },
      { picture: { ...box(left, TITLE, artWidth, artHeight), type: "image", texture: recipeArt(layout), layer: 2 } },
      ...(layout.tanks ?? []).flatMap((tank, i): Group[] => {
        const fluid = recipe.fluids?.[i];
        return fluid ? [{ [`picture_fluid_${i}`]: { ...box(left + tank.x, TITLE + tank.y, tank.width, tank.height), type: "image", texture: fluidTexture(fluid.picture), layer: 3 } }] : [];
      }),
      // The tank's own marks go over the liquid.
      ...(recipe.fluids && layout.custom && tankOverlay(layout.custom).length
        ? [{ picture_front: { ...box(left, TITLE, artWidth, artHeight), type: "image", texture: recipeArt(layout) + FRONT, layer: 4 } as UiControl }] : []),
      ...layoutSlots(layout).flatMap(([slot, places]) => places.flatMap((place, j) => icon(`item_${slot}${j ? `_${j}` : ""}`, slot, place))),
      { materials: { ...text, ...box(0, TITLE + artHeight + 1, width, MATERIALS), text: `${key}.materials`,
        // No allow_clipping: false here: such labels stay visible outside the scroll area.
        font_scale_factor: MATERIAL_SCALE } },
    ],
  };
}

const COLLECTION = "container_items";
export const structureHeight = (part: QuestStructure, style: PictureStyle) => (part.titleKey ? TITLE : 0) + structureView(part, structureRoom(part, style)).height + 1 + MATERIALS;
/** Blocks as the game draws them. The items lie in slots without buttons, so nobody can take them. */
function structurePanel(part: QuestStructure, key: string, width: number, style: PictureStyle, blocks: readonly string[], first: number, ink?: UiControl["color"]): UiControl {
  const view = structureView(part, structureRoom(part, style)), top = part.titleKey ? TITLE : 0;
  const text = { type: "label", localize: true, text_alignment: "center", layer: 3, ...(ink ? { color: ink, shadow: false } : {}) } satisfies UiControl;
  return { ...box(0, 0, width, structureHeight(part, style)), type: "panel", controls: [
    ...(part.titleKey ? [{ station: { ...text, ...box(0, 0, width, 10), text: `${key}.title` } }] : []),
    { structure_art: { ...box((width - view.width) / 2, top, view.width, view.height), type: "collection_panel", collection_name: COLLECTION,
      controls: view.cells.map(({ block, x, y, depth = 0 }, i): Group => ({ [`block_${i}@common.item_renderer`]: { ...box(x, y, view.size, view.size), layer: 1 + depth,
        $item_collection_name: COLLECTION, collection_index: first + blocks.indexOf(part.blockIds[block]) } })) } },
    { materials: { ...text, ...box(0, top + view.height + 1, width, MATERIALS), text: `${key}.blocks`, font_scale_factor: MATERIAL_SCALE } },
  ] };
}
const structureKey = (id: string, index: number) => `tzgq.detail.${id}.structure.${index}`;

const recipeKey = (id: string, index: number) => `tzgq.detail.${id}.recipe.${index}`;

/** One row per recipe and block picture for the journal's scrolling page. */
export function recipeRows(quest: Quest, id: string, width: number, art: Art, ink: UiControl["color"]): Group[] {
  const blocks = shownBlocks(quest);
  return [...(quest.recipes ?? []).flatMap((recipe, i) => [
    { [`recipe_gap_${i}`]: { type: "panel", size: [width, GAP] } as UiControl },
    { [`recipe_${i}`]: recipePanel(recipe, recipeKey(id, i), width, art, ink) },
  ]), ...allStructures(quest).flatMap((part, i) => [
    { [`structure_gap_${i}`]: { type: "panel", size: [width, GAP] } as UiControl },
    { [`structure_${i}`]: structurePanel(part, structureKey(id, i), width, "journal", blocks, art.blocksAt, ink) },
  ])];
}

/** The description and the recipes and block pictures side by side; both columns scroll together. Related quests go below the description. */
export function recipeDetailContent(quest: Quest, id: string, art: Art, related?: Group[], editedAt?: number): UiControl {
  let y = 0;
  const rows = (quest.recipes ?? []).map((recipe, i): Group => {
    const row = recipePanel(recipe, recipeKey(id, i), RECIPE_WIDTH, art);
    row.offset = [0, y];
    y += recipeHeight(recipe, art.stations) + GAP;
    return { [`recipe_${i}`]: row };
  });
  const blocks = shownBlocks(quest);
  for (const [i, part] of allStructures(quest).entries()) {
    rows.push({ [`structure_${i}`]: { ...structurePanel(part, structureKey(id, i), RECIPE_WIDTH, "dark", blocks, art.blocksAt), offset: [0, y] } });
    y += structureHeight(part, "dark") + GAP;
  }
  const description: Group = { description: { ...box(0, 0, DESCRIPTION_WIDTH, "default"), type: "label", text: quest.descriptionKey,
    localize: true, text_alignment: "center", layer: 3 } };
  const gap: Group = { related_gap: { type: "panel", size: [DESCRIPTION_WIDTH, GAP] } };
  // A description written in the game takes the place of this one, beside the same recipes.
  const left: UiControl | undefined = editedAt !== undefined ? { ...box(0, 0, DESCRIPTION_WIDTH, "100%c"), type: "stack_panel", orientation: "vertical", controls: [
    { own_about: { ...box(0, 0, DESCRIPTION_WIDTH, "100%cm"), type: "collection_panel", collection_name: "container_items", controls: [
      { line: unless("|about_", editedAt + 4, { ...box(0, 0, DESCRIPTION_WIDTH, "100%cm"), type: "panel", controls: [description] }) },
    ] } },
    { edited_about: { ...box(0, 0, DESCRIPTION_WIDTH, "100%cm"), type: "collection_panel", collection_name: "container_items", controls: [
      { line: gate("|about_", editedAt + 4, { ...box(0, 0, DESCRIPTION_WIDTH, "100%c"), type: "stack_panel", orientation: "vertical", controls: editedAbout(editedAt, DESCRIPTION_WIDTH) }) },
    ] } },
    ...(related ? [gap, ...related] : []),
  ] } : related && { ...box(0, 0, DESCRIPTION_WIDTH, "100%c"), type: "stack_panel", orientation: "vertical",
    controls: [description, gap, ...related] } satisfies UiControl;
  return {
    // The taller column sets the height.
    ...box(0, 0, "100%", "100%cm"), type: "panel",
    controls: [
      left ? { left } : description,
      { recipes: { ...box(COLUMN, 0, RECIPE_WIDTH, Math.max(0, y - GAP)), type: "panel", controls: rows } },
    ],
  };
}
