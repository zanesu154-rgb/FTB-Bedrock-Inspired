import type { CSSProperties, ReactNode } from "react";
import { catalogLocale, type SiteLocale } from "../i18n/registry";
import { publicUrl } from "../publicUrl";
import { resolveProjectText } from "../schema/projectText";
import type { Recipe, RecipeCell } from "../schema/quest";
import { message } from "../i18n/messages";
import { potionName } from "../schema/potions";
import { cellAt, itemKey, itemOf, type CellSlot, slotCarousel, stationLayouts } from "../schema/recipe";
import { editorIconUrl } from "../skin/itemArt";
import { useEditor } from "../store/editorStore";
import { useAnimatedIconSequence } from "./entityArtMotion";
import { useReleaseArt } from "./releaseArt";
import { describeResource } from "./resourceCatalog";
import { ResourceArt } from "./ResourcePicker";
import { useResourceNames } from "./useResourceNames";
import "./recipe.css";

/** The station's picture with its slots, in GUI units times `scale`. */
export function RecipePicture({ recipe, scale = 1, children }: {
  recipe: Recipe; scale?: number;
  /** Draws one slot. `frames` are the pictures taking turns in it. */
  children: (slot: CellSlot, cell: RecipeCell | null, style: CSSProperties, place: number, frames?: string[]) => ReactNode;
}) {
  const { art, size, inputs, output } = stationLayouts[recipe.station];
  const at = ([x, y]: readonly [number, number]): CSSProperties =>
    ({ left: x * scale, top: y * scale, width: 16 * scale, height: 16 * scale });
  return <div className="recipe-picture" data-recipe-station={recipe.station} style={{ width: size[0] * scale, height: size[1] * scale }}>
    <img className="recipe-art" alt="" src={publicUrl(`template/Quests_RP/textures/tzgq/recipe/${art}.png`)} />
    {inputs.flatMap((places, i) => places.map((place, j) => children(i, cellAt(recipe, i), at(place), j, slotCarousel(recipe, i)?.ids)))}
    {children("output", recipe.output, at(output), 0, slotCarousel(recipe, "output")?.ids)}
  </div>;
}

export function useItemDescription() {
  const { locale, lang, itemNames, iconUrls, uploadedIconIds } = useEditor();
  const release = useReleaseArt();
  const lookup = useResourceNames(locale);
  /** Takes an item ID or a filled bottle ("minecraft:potion@swiftness"). */
  return (key: string) => {
    const { itemId, potion } = itemOf(key);
    const filled = potion && potionName(itemId, potion, locale, plain => message(locale as SiteLocale, "ui.recipe.longPotion", { potion: plain }));
    if (filled) return { icon: editorIconUrl(key), name: filled };
    const entry = describeResource("item", itemId, { locale, lang, itemNames }, iconUrls, release, uploadedIconIds);
    return { icon: entry.icon, name: lookup("item", itemId, entry[catalogLocale(locale)]) };
  };
}

export function useCellName() {
  const { locale, lang } = useEditor();
  const describe = useItemDescription();
  return (cell: RecipeCell, names?: Record<string, string>) =>
    cell.textKey && (names?.[cell.textKey] ?? resolveProjectText(lang, locale, cell.textKey).value).trim() || describe(itemKey(cell.items[0])).name;
}

/** The item in a slot. Items that can stand in for each other, and the ways to make something, take turns. */
export function CellArt({ cell, frames }: { cell: RecipeCell | null; frames?: string[] }) {
  const describe = useItemDescription();
  const animate = useEditor(state => state.animateIconSequences);
  const key = useAnimatedIconSequence(frames ?? [], animate) ?? (cell && itemKey(cell.items[0]));
  if (!key) return null;
  const { icon, name } = describe(key);
  return <>
    <ResourceArt icon={icon} entityId={key} label={name} />
    {cell?.count && cell.count > 1 ? <b className="recipe-count">{cell.count}</b> : null}
  </>;
}
