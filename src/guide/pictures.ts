import { paintStation } from "../export/stationArt";

import { isBuiltinFluid, tankOverlay } from "../schema/station";
import type { BlockHolder } from "./blocks";

export const FRONT = "_front";
export const fluidTexture = (picture: string) => isBuiltinFluid(picture) ? "fluid_" + picture : picture;

/** Every picture that the pages of a book show, by its name in the folder of the book. */
export function guidePictures(holders: readonly BlockHolder[], template: ReadonlyMap<string, Uint8Array>, backgrounds: ReadonlyMap<string, Uint8Array>) {
  const files = new Map<string, Uint8Array>();
  const drawn = (name: string) => {
    const path = `Quests_RP/textures/tzgq/recipe/${name}.png`, bytes = template.get(path);
    if (!bytes) throw Error(path);
    return bytes;
  };
  const own = (id: string) => {
    const bytes = backgrounds.get(id);
    if (bytes) files.set(id, bytes);
  };
  for (const look of holders.flatMap(holder => holder.looks)) {
    if (look.kind === "image") { own(look.assetId); continue; }
    if (look.kind === "structure") continue;
    const { layout, fluids, front, hints } = look, { custom, art } = layout;
    if (!custom) files.set(art, drawn(art));
    else {
      const paint = (layers?: Parameters<typeof paintStation>[3]) => paintStation(custom, name => drawn("parts/" + name), id => backgrounds.get(id), layers);
      if (!files.has(art)) files.set(art, paint());
      if (front && !files.has(art + FRONT)) files.set(art + FRONT, paint(tankOverlay(custom)));
    }
    for (const fluid of fluids) if (fluid) { if (isBuiltinFluid(fluid)) files.set(fluidTexture(fluid), drawn("parts/" + fluid)); else own(fluid); }
    for (const { assetId } of hints) own(assetId);
  }
  return files;
}
