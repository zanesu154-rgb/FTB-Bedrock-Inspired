import { gameLocales } from "./gameLanguages";
import type { ItemNames } from "../editor/mainPack";
import type { SiteLocale } from "../i18n/registry";
import { hasPictures } from "../schema/questStructures";
import { conditionTargets } from "../schema/anyOf";
import { parseLang, type LangPack } from "../schema/lang";
import { resolveProjectText } from "../schema/projectText";
import type { QuestConfig } from "../schema/quest";
import { conditionArt, rewardArt } from "./detailUi";
import { bookPrint, questPrints } from "./questPrint";

/** What the editing window in the game needs besides its scripts (docs/spec/ingame-editor.md). */
export const EDIT_DATA_SCRIPT = "Quests_BP/scripts/generated/edit.js";
/** locale -> "item/minecraft:stone" or "entity/minecraft:cow" -> name */
export type ResourceNames = Partial<Record<SiteLocale, Record<string, string>>>;

const plain = (text: string) => text.replace(/\u00a7./g, "").replace(/\s+/g, " ").trim().toLowerCase();

/**
 * What changes are mostly made of. The codes of the game point back to it, so the web editor must keep every version
 * it ever used: a new text needs a new format number in edit/codes.js and src/store/editCodes.ts.
 */
export const PACK_WORDS = '"optional":true,"autoClaim":true,"repeatable":{"cooldownSec":3600},"deps":[],"depMode":"any","depMode":"count","depCount":2,"gone":true},' +
  '"aboutIn":"ja_JP","aboutIn":"en_US","aboutIn":"zh_CN","about":"minecraft:interact_entity","type":"place_block","blockId":"minecraft:' +
  '"type":"break_block","blockId":"minecraft:"type":"checkmark"}],"type":"xp","unit":"points","amount":"type":"xp","unit":"levels","amount":' +
  '"consume":true},{"id":"e","type":"kill","entityId":"minecraft:zombie","count":1}],"type":"collect","itemId":"minecraft:diamond","count":10}],' +
  '"rewards":[{"id":"e","type":"item","itemId":"minecraft:iron_ingot","count":5},"conditions":[{"id":"e' +
  '"titleIn":"en_US","titleIn":"zh_CN",{"p":"","n":"BTB","e":{"":{"v":1,"build":"","base":"","title":"';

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
  return `export const searchNames = ${JSON.stringify({ item: table("item"), entity: table("entity") })};\n` +
    `export const questPrints = ${JSON.stringify(questPrints(config, lang))};\nexport const bookPrint = ${JSON.stringify(bookPrint(config, lang))};\nexport const questTexts = ${JSON.stringify(texts)};\n`;
}

const STRIP = "textures/tzgq/strips/";
/** Entities whose spawn egg has another name. */
const EGGS: Record<string, string> = { villager_v2: "villager", zombie_villager_v2: "zombie_villager", evocation_illager: "evoker", zombie_pigman: "zombie_pigman" };
const TEMPLATES = ["collect", "kill", "break_block", "place_block", "interact_entity", "checkmark", "item", "points", "levels"];

/**
 * What the book needs to draw a changed quest: a flat picture for every item and mob, the pictures the goals and
 * rewards have now, and the sentences in every language. Slots cannot hold the moving pictures of the exported details.
 */
export async function editArtSource(config: QuestConfig, textures: ReadonlyMap<string, string>, files: ReadonlyMap<string, Uint8Array>) {
  const vanilla: Record<string, string> = (await import("../skin/vanillaTextures.json")).default;
  const item: Record<string, string> = {}, entity: Record<string, string> = {};
  for (const [id, path] of Object.entries(vanilla)) {
    item[id] = `textures/${path}`;
    const egg = /^(.+)_spawn_egg$/.exec(id);
    if (egg) entity[egg[1]] = item[id];
  }
  for (const [id, egg] of Object.entries(EGGS)) if (entity[egg]) entity[id] = entity[egg];
  // Pictures that are in the pack anyway, among them those of other add-ons.
  for (const [key, path] of textures) {
    if (path.startsWith(STRIP)) continue;
    if (/^[a-z0-9_]+:[a-z0-9_./]+$/.test(key)) item[key.replace(/^minecraft:/, "")] = path;
  }
  const still = (path: string, id: string | undefined, table: Record<string, string>, none: string) =>
    path.startsWith(STRIP) ? table[(id ?? "").replace(/^minecraft:/, "")] ?? none : path;
  const quests = config.campaigns.flatMap(campaign => campaign.quests.map(quest => ({ key: `${campaign.id}/${quest.id}`, quest })));
  const entries = Object.fromEntries(quests.map(({ key, quest }) => [key, [
    quest.conditions.map(condition => still(conditionArt(condition, textures), conditionTargets(condition)[0] ?? ("entityId" in condition ? condition.entityId : undefined),
      /^(kill|tame|breed|interact_entity)$/.test(condition.type) ? entity : item, "textures/tzgq/detail_check_incomplete")),
    quest.rewards.map(reward => still(rewardArt(reward, textures), reward.type === "item" ? reward.itemId : undefined, item, "textures/tzgq/start_badge_claimable")),
  ]]));
  const lines = Object.fromEntries(gameLocales.map(locale => {
    const strings = parseLang(new TextDecoder().decode(files.get(`Quests_RP/texts/${locale}.lang`)));
    return [locale, Object.fromEntries(TEMPLATES.map(key => [key, strings[`tzgq.ui.${key}`]]))];
  }));
  return `export const icons = ${JSON.stringify({ item, entity })};\nexport const entryIcons = ${JSON.stringify(entries)};\nexport const lines = ${JSON.stringify(lines)};\n` +
    `export const recipeQuests = ${JSON.stringify(quests.filter(({ quest }) => hasPictures(quest)).map(({ key }) => key))};\n`;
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
