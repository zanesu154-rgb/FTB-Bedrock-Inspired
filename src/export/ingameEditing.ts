import { gameLocales } from "./gameLanguages";
import type { ItemNames } from "../editor/mainPack";
import type { SiteLocale } from "../i18n/registry";
import type { LangPack } from "../schema/lang";
import { resolveProjectText } from "../schema/projectText";
import type { QuestConfig } from "../schema/quest";

/** What the editing window in the game needs besides its scripts (docs/spec/ingame-editor.md). */
export const EDIT_DATA_SCRIPT = "Quests_BP/scripts/generated/edit.js";
/** locale -> "item/minecraft:stone" or "entity/minecraft:cow" -> name */
export type ResourceNames = Partial<Record<SiteLocale, Record<string, string>>>;

const plain = (text: string) => text.replace(/\u00a7./g, "").replace(/\s+/g, " ").trim().toLowerCase();

/** Scripts cannot read translations: the names to search by, and the texts to start editing from. */
export function editDataSource(config: QuestConfig, lang: LangPack, vanilla: ResourceNames = {}, imported: ItemNames = {}) {
  const words = { item: new Map<string, Set<string>>(), entity: new Map<string, Set<string>>() };
  const add = (kind: "item" | "entity", id: string, name?: string) => {
    if (!name?.trim()) return;
    const key = id.replace(/^minecraft:/, "");
    if (!words[kind].has(key)) words[kind].set(key, new Set());
    words[kind].get(key)!.add(plain(name));
  };
  for (const locale of gameLocales) {
    for (const [key, name] of Object.entries(vanilla[locale] ?? {})) {
      const [, kind, id] = /^(item|entity)\/(.+)$/.exec(key) ?? [];
      if (kind) add(kind as "item" | "entity", id, name);
    }
  }
  for (const [key, names] of Object.entries(imported)) {
    const [, kind, id] = /^(?:(entity):)?([a-z0-9_]+:[a-z0-9_./]+)$/.exec(key) ?? [];
    if (id) for (const name of Object.values(names)) add(kind === "entity" ? "entity" : "item", id, name);
  }
  const table = (kind: "item" | "entity") => Object.fromEntries([...words[kind]].map(([id, names]) => [id, [...names].join("\n")]));

  const textsOf = (locale: SiteLocale) => Object.fromEntries(config.campaigns.map(campaign => [campaign.id,
    Object.fromEntries(campaign.quests.map(quest => [quest.id,
      [quest.titleKey, quest.descriptionKey].map(key => resolveProjectText(lang, locale, key).value ?? "")]))]));
  const english = JSON.stringify(textsOf("en_US"));
  const texts = Object.fromEntries(gameLocales.map(locale => [locale, textsOf(locale)] as const)
    .filter(([locale, table]) => locale === "en_US" || JSON.stringify(table) !== english));
  return `export const searchNames = ${JSON.stringify({ item: table("item"), entity: table("entity") })};\nexport const questTexts = ${JSON.stringify(texts)};\n`;
}

/** What the lists of goals and rewards say. */
const LISTED = /^(tzgq\.detail\.[^.=]+\.(?:condition|reward)\.\d+|tzgq\.ui\.(?:collect|kill|break_block|place_block|interact_entity|item|points|levels))=(.*)$/gm;

/** The words of the window, only in packs that have it. */
export async function addEditingTexts(files: Map<string, Uint8Array>) {
  const texts: Record<string, Record<string, string>> = (await import("./ingameEditText.json")).default;
  for (const locale of gameLocales) {
    const path = `Quests_RP/texts/${locale}.lang`;
    const known = new TextDecoder().decode(files.get(path));
    const own = Object.entries({ ...texts.en_US, ...texts[locale] }).map(([key, text]) => `${key}=${text}\n`);
    // The buttons of the window show color codes as they are written, and one line only.
    const uncolored = [...known.matchAll(LISTED)].map(([, key, text]) => `${key}.plain=${text.replace(/\u00a7./g, "").replace(/\\n/g, " ")}\n`);
    files.set(path, new TextEncoder().encode(known + own.join("") + uncolored.join("")));
  }
}
