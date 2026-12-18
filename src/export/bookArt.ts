import { decode } from "fast-png";
import { pngSize } from "../editor/nineSlice";
import { decodeTexture } from "../editor/textureAsset";
import { uiText } from "../i18n/messages";
import { LOGICAL_VANILLA, releaseIdFor, VANILLA_ICONS } from "../skin/vanilla-icons";
import { importedIconBytes, importedIconTexture } from "./importedIcons";
import type { PackInput } from "./mcaddon";
import { encodePNG } from "./png";

export function validateBookPng(bytes: Uint8Array, kind: "book" | "pack"): void {
  const [min, max, kib] = kind === "book" ? [16, 64, 64] : [64, 512, 256];
  try {
    // Check dimensions before allocating a decoded image, including when restoring a backup.
    const [w, h] = pngSize(bytes);
    if (bytes.length <= kib * 1024 && w === h && w >= min && w <= max) {
      const png = decode(bytes, { checkCrc: true });
      if (png.width === w && png.height === h) return;
    }
  } catch { /* Invalid signature, truncated stream or corrupt PNG. */ }
  throw Error(uiText(kind === "book" ? "ui.bookItem.invalidBookPng" : "ui.bookItem.invalidPackPng"));
}

export function bookVanillaTexture(icon: string, texturePaths?: Readonly<Record<string, string>>) {
  if (Object.hasOwn(LOGICAL_VANILLA, icon)) return LOGICAL_VANILLA[icon];
  const id = releaseIdFor(icon);
  if (!id) return;
  if (id === "minecraft:magma_block") return "textures/blocks/magma";
  return VANILLA_ICONS[id] ?? texturePaths?.[id];
}

export function generatePackIcon(bytes: Uint8Array) {
  const { width, height, rgba } = decodeTexture(bytes);
  const size = 128, margin = 16, inner = size - margin * 2;
  const background = [0x2b, 0x2a, 0x27, 255];
  const pixels = new Uint8Array(size * size * 4);
  for (let i = 0; i < pixels.length; i += 4) pixels.set(background, i);
  for (let y = 0; y < inner; y++) {
    for (let x = 0; x < inner; x++) {
      const src = 4 * (Math.floor(y * height / inner) * width + Math.floor(x * width / inner));
      const dst = 4 * ((y + margin) * size + x + margin);
      const alpha = rgba[src + 3] / 255;
      for (let channel = 0; channel < 3; channel++) {
        pixels[dst + channel] = Math.round(rgba[src + channel] * alpha + background[channel] * (1 - alpha));
      }
    }
  }
  return encodePNG(pixels, size, size);
}

const atlasPath = "Quests_RP/textures/item_texture.json";
const bookPath = "textures/items/tzgq_quest_book";

export function bookIconId(input: Pick<PackInput, "config" | "importedResources">): string {
  const icon = input.config.bookItem?.icon;
  const imported = icon && input.importedResources?.[releaseIdFor(icon) ?? icon];
  // Community submissions can strip third-party artwork but keep the catalog.
  return !icon || (imported && !imported.icon) ? "minecraft:written_book" : icon;
}

export async function applyBookArt(files: Map<string, Uint8Array>, input: PackInput) {
  const book = input.config.bookItem;
  if (!book?.icon && !book?.packIcon) return;

  const missing = (id: string): never => {
    throw Error(uiText("ui.bookItem.missingTexture", { id }, input.siteLocale));
  };
  const icon = bookIconId(input);
  const id = releaseIdFor(icon) ?? icon;
  const imported = icon === book.icon ? input.importedResources?.[id]?.icon : undefined;
  let bytes = input.uploads?.get(icon);
  let texture: string;
  if (bytes) {
    validateBookPng(bytes, "book");
    texture = bookPath;
    files.set(`Quests_RP/${texture}.png`, bytes);
  } else if (imported) {
    // Reuse the same RP entry (or external reference) as a quest using this icon.
    texture = !input.copyImportedTextures && imported.path ? imported.path : importedIconTexture(id);
    bytes = files.get(`Quests_RP/${texture}.png`) ?? importedIconBytes(imported.url);
  } else {
    const vanilla = bookVanillaTexture(icon, input.releaseArt?.texturePaths);
    bytes = input.releaseIcons?.get(id);
    // Render-only variants, such as dyed eggs, may not have a native flat texture.
    texture = vanilla ?? bookPath;
    if (!vanilla) files.set(`Quests_RP/${texture}.png`, bytes ?? missing(icon));
  }

  if (book.icon === icon) {
    const atlas = JSON.parse(new TextDecoder().decode(files.get(atlasPath)));
    atlas.texture_data.tzgq_quest_book.textures = texture;
    files.set(atlasPath, new TextEncoder().encode(JSON.stringify(atlas, null, 2) + "\n"));
  }

  if (!book.packIcon) return;
  let pack: Uint8Array;
  if (book.packIcon.kind === "upload") {
    pack = input.uploads?.get(book.packIcon.asset) ?? missing(book.packIcon.asset);
    validateBookPng(pack, "pack");
  } else {
    if (!bytes && texture === "textures/items/book_written") {
      bytes = await input.loadFrame?.("skin/vanilla/book_written.png");
    }
    pack = generatePackIcon(bytes ?? missing(icon));
  }
  for (const folder of ["Quests_BP", "Quests_RP"]) files.set(folder + "/pack_icon.png", pack);
}
