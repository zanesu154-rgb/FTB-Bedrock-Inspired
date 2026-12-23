import type { Quest, Recipe, RecipeCell } from "../schema/quest";
import { cellCarouselKey, recipeArt, stationLayouts } from "../schema/recipe";
import { rewardArt } from "./detailUi";
import { resolveIconControl, type IconStripRegistry, type UsedFlipAnimations } from "./iconSequence";
import type { UiControl } from "./jsonUi";
import { MATERIAL_SCALE, RECIPE_WIDTH } from "./recipeText";
import { textWidth } from "./tooltipText";

type Group = Record<string, UiControl>;
type Art = { textures?: ReadonlyMap<string, string>; strips?: IconStripRegistry; animations?: UsedFlipAnimations };

export const RECIPE_CONTENT = "detail_recipes_";
export const recipeContentName = (id: string) => RECIPE_CONTENT + id.replaceAll("-", "_");

const TITLE = 10;
const MATERIALS = 17;
const GAP = 6;
/** The description keeps to the left of the divider at x 175; the scroll area starts at x 9. */
const DESCRIPTION_WIDTH = 160;
const COLUMN = 170;

const box = (x: number, y: number, width: number | string, height: number | string): UiControl => ({
  anchor_from: "top_left", anchor_to: "top_left", offset: [x, y], size: [width, height],
});

export const recipeHeight = (recipe: Recipe) => TITLE + stationLayouts[recipe.station].size[1] + 1 + MATERIALS;

/** Icons only: no slots, buttons or hover boxes, so a recipe adds little to the time a book takes to open. */
function recipePanel(recipe: Recipe, key: string, width: number, { textures, strips, animations }: Art, ink?: UiControl["color"]): UiControl {
  const { inputs, output, size: [artWidth, artHeight] } = stationLayouts[recipe.station];
  const left = Math.floor((width - artWidth) / 2);
  const text = { type: "label", localize: true, text_alignment: "center", layer: 3, ...(ink ? { color: ink, shadow: false } : {}) } satisfies UiControl;
  const icon = (name: string, cell: RecipeCell, [x, y]: readonly [number, number]): Group[] => {
    const carousel = cellCarouselKey(cell);
    const texture = (carousel && textures?.get(carousel)) ?? rewardArt({ type: "item", itemId: cell.items[0].itemId, count: 1 }, textures);
    const count = cell.count && cell.count > 1 ? String(cell.count) : undefined;
    const advance = count ? textWidth(count) : 0;
    return [
      { [name]: resolveIconControl(texture, box(left + x, TITLE + y, 16, 16), strips, animations, { layer: 3 }) },
      ...(count ? [{ [`${name}_count`]: {
        // Bottom right of the slot like the game's own item counts, one unit outside the icon.
        ...box(left + x + 17 - advance, TITLE + y + 8, advance + 1, 9), type: "label", text: count, localize: false,
        color: [1, 1, 1] as [number, number, number], shadow: true, layer: 6, allow_clipping: false,
      } }] : []),
    ];
  };
  return {
    ...box(0, 0, width, recipeHeight(recipe)), type: "panel",
    controls: [
      { station: { ...text, ...box(0, 0, width, 10), text: `${key}.title` } },
      { picture: { ...box(left, TITLE, artWidth, artHeight), type: "image", texture: recipeArt(recipe.station), layer: 2 } },
      ...inputs.flatMap((places, i) => {
        const cell = recipe.inputs[i];
        return cell ? places.flatMap((place, j) => icon(`item_${i}${j ? `_${j}` : ""}`, cell, place)) : [];
      }),
      ...(recipe.output ? icon("item_output", recipe.output, output) : []),
      { materials: { ...text, ...box(0, TITLE + artHeight + 1, width, MATERIALS), text: `${key}.materials`,
        font_scale_factor: MATERIAL_SCALE, allow_clipping: false } },
    ],
  };
}

const recipeKey = (id: string, index: number) => `tzgq.detail.${id}.recipe.${index}`;

/** One row per recipe for the journal's scrolling page. */
export function recipeRows(quest: Quest, id: string, width: number, art: Art, ink: UiControl["color"]): Group[] {
  return (quest.recipes ?? []).flatMap((recipe, i) => [
    { [`recipe_gap_${i}`]: { type: "panel", size: [width, GAP] } as UiControl },
    { [`recipe_${i}`]: recipePanel(recipe, recipeKey(id, i), width, art, ink) },
  ]);
}

/** The description and the recipes side by side; both columns scroll together. */
export function recipeDetailContent(quest: Quest, id: string, art: Art): UiControl {
  let y = 0;
  const rows = (quest.recipes ?? []).map((recipe, i): Group => {
    const row = recipePanel(recipe, recipeKey(id, i), RECIPE_WIDTH, art);
    row.offset = [0, y];
    y += recipeHeight(recipe) + GAP;
    return { [`recipe_${i}`]: row };
  });
  return {
    // The taller column sets the height.
    ...box(0, 0, "100%", "100%cm"), type: "panel",
    controls: [
      { description: { ...box(0, 0, DESCRIPTION_WIDTH, "default"), type: "label", text: quest.descriptionKey,
        localize: true, text_alignment: "center", layer: 3 } },
      { recipes: { ...box(COLUMN, 0, RECIPE_WIDTH, Math.max(0, y - GAP)), type: "panel", controls: rows } },
    ],
  };
}
