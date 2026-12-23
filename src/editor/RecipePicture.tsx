import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { catalogLocale, type SiteLocale } from "../i18n/registry";
import { publicUrl } from "../publicUrl";
import { resolveProjectText } from "../schema/projectText";
import type { Recipe, RecipeCell } from "../schema/quest";
import { message } from "../i18n/messages";
import { potionName } from "../schema/potions";
import { cellAt, itemKey, itemOf, type CellSlot, slotCarousel, stationLayouts } from "../schema/recipe";
import { editorIconUrl } from "../skin/itemArt";
import { useEditor } from "../store/editorStore";
import { useAnimatedIconSequence, useIconFrame } from "./entityArtMotion";
import { releaseItemIcons, useReleaseArt } from "./releaseArt";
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

const pictures = new Map<string, Promise<HTMLImageElement>>();
function picture(url: string) {
  let pending = pictures.get(url);
  if (!pending) {
    pending = new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = reject;
      image.src = url;
    });
    pictures.set(url, pending);
    pending.catch(() => pictures.delete(url));
  }
  return pending;
}

/** Item art is 64 pixels for 16 units. */
const DETAIL = 4;
export type PictureLayer = { url: string; x: number; y: number; width: number; height: number; crop?: { x: number; size: number } };

/**
 * Several textures painted into one bitmap. As separate images the browser rounds each to whole screen pixels by
 * itself, and at some zoom levels the items sit a pixel beside their slots.
 */
export function LayeredPicture({ width, height, layers }: { width: number; height: number; layers: PictureLayer[] }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawn = JSON.stringify(layers);
  useEffect(() => {
    let current = true;
    const parts = JSON.parse(drawn) as PictureLayer[];
    void Promise.all(parts.map(({ url }) => url ? picture(url).catch(() => undefined) : undefined)).then(images => {
      const context = canvas.current?.getContext("2d");
      if (!current || !context) return;
      context.imageSmoothingEnabled = false;
      context.clearRect(0, 0, context.canvas.width, context.canvas.height);
      images.forEach((image, i) => {
        const { x, y, width, height, crop } = parts[i];
        const place = [x * DETAIL, y * DETAIL, width * DETAIL, height * DETAIL] as const;
        if (image && crop) context.drawImage(image, crop.x, 0, crop.size, crop.size, ...place);
        else if (image) context.drawImage(image, ...place);
      });
    });
    return () => { current = false; };
  }, [drawn]);
  return <canvas ref={canvas} className="recipe-art" data-recipe-canvas="" width={width * DETAIL} height={height * DETAIL} style={{ width, height }} />;
}

/** A recipe to look at, for the journal. */
export function RecipeCanvas({ recipe }: { recipe: Recipe }) {
  const describe = useItemDescription();
  const release = useReleaseArt();
  const animate = useEditor(state => state.animateIconSequences);
  const { art, size, inputs, output } = stationLayouts[recipe.station];
  const slots: [CellSlot, readonly (readonly [number, number])[]][] = [...inputs.map((places, i): [CellSlot, typeof places] => [i, places]), ["output", [output]]];
  const items = slots.flatMap(([slot, places]) => {
    const cell = cellAt(recipe, slot);
    const keys = slotCarousel(recipe, slot)?.ids ?? (cell ? [itemKey(cell.items[0])] : []);
    const looks = keys.length === 1 ? releaseItemIcons(release, keys[0]) : [];
    const frames = looks.length > 1 ? looks : keys.map(key => key ? describe(key).icon ?? "" : "");
    return places.map(at => ({ at, cell, frames }));
  });
  const frame = useIconFrame(animate && items.some(item => item.frames.length > 1));
  return <div className="recipe-picture" data-recipe-station={recipe.station} style={{ width: size[0], height: size[1] }}>
    <LayeredPicture width={size[0]} height={size[1]} layers={[
      { url: publicUrl(`template/Quests_RP/textures/tzgq/recipe/${art}.png`), x: 0, y: 0, width: size[0], height: size[1] },
      ...items.map(({ at: [x, y], frames }) => ({ url: frames.length ? frames[frame % frames.length] : "", x, y, width: 16, height: 16 })),
    ]} />
    {items.map(({ at: [x, y], cell }, i) => cell?.count && cell.count > 1
      ? <span key={i} className="recipe-cell-art" style={{ left: x, top: y, width: 16, height: 16 }}><b className="recipe-count">{cell.count}</b></span> : null)}
  </div>;
}
