import JSZip from "jszip";
import { isResourceId } from "../schema/quest";
import { parseLang, type LangPack } from "../schema/lang";

export type ItemNames = Record<string, Partial<Record<keyof LangPack, string>>>;
export const ITEM_CATALOG = "tzgq/main-pack-items.json";
const locales = ["zh_CN", "en_US"] as const;
export const isItemIdentifier = isResourceId;
export const cleanItemName = (name: string) => name.replace(/§./g, "").split(/\t|\r|\n/)[0].trim();

export async function readMainPack(...archives: (ArrayBuffer | Uint8Array)[]): Promise<ItemNames> {
  const definitions = new Map<string, { key?: string; kind: string }>();
  const language: LangPack = { zh_CN: {}, en_US: {} };

  async function scan(zip: JSZip, nested = false) {
    for (const entry of Object.values(zip.files)) {
      if (entry.dir) continue;
      if (!nested && /\.mcpack$/i.test(entry.name)) {
        await scan(await JSZip.loadAsync(await entry.async("uint8array")), true);
        continue;
      }
      const locale = locales.find(value => entry.name.endsWith(`texts/${value}.lang`));
      if (locale) {
        Object.assign(language[locale], parseLang((await entry.async("string")).replace(/^\uFEFF/, "")));
        continue;
      }
      if (!/(?:^|\/)(items|blocks)\/.+\.json$/i.test(entry.name)) continue;
      try {
        const data = JSON.parse((await entry.async("string")).replace(/^\uFEFF/, ""));
        const kind = data["minecraft:item"] ? "item" : "block";
        const definition = data[`minecraft:${kind}`];
        const id = definition?.description?.identifier;
        if (typeof id !== "string" || !isItemIdentifier(id)) continue;
        const name = definition.components?.["minecraft:display_name"];
        const key = typeof name === "string" ? name : name?.value;
        definitions.set(id, { key: typeof key === "string" ? key : undefined, kind });
      } catch {
        // Ignore malformed definitions and non-JSON metadata.
      }
    }
  }

  for (const archive of archives) await scan(await JSZip.loadAsync(archive));
  const entries = [...definitions].map(([id, { key, kind }]) => {
    const prefix = kind === "block" ? "tile" : "item";
    const names: ItemNames[string] = {};
    for (const locale of locales) {
      const strings = language[locale];
      const value = (key && strings[key]) || strings[`${prefix}.${id}.name`] || strings[`${prefix}.${id}`] ||
        (key && !/^(?:item|tile|block)\./.test(key) ? key : undefined);
      if (value) names[locale] = cleanItemName(value);
    }
    return [id, names] as const;
  });
  return Object.fromEntries(entries);
}

export async function readStoredItemNames(blob?: Blob): Promise<ItemNames> {
  if (!blob) return {};
  try {
    const parsed = JSON.parse(await blob.text());
    return Object.fromEntries(Object.entries(parsed).flatMap(([id, names]) => {
      if (!isItemIdentifier(id) || !names || typeof names !== "object") return [];
      const entry = names as Record<string, unknown>;
      return [[id, Object.fromEntries(locales.flatMap(locale => typeof entry[locale] === "string" ?
        [[locale, cleanItemName(entry[locale])]] : []))]];
    }));
  } catch {
    return {};
  }
}
