import type { ExportIdentity } from "../store/progressMode";
import { gameLocales } from "../export/gameLanguages";
import { packVersions } from "../export/packVersions";
import { encodePNG } from "../export/png";
import { zipBytes } from "../export/mcaddon";
import { checkControlTree } from "../export/checkChestUi";
import type { UiControl } from "../export/jsonUi";
import type { SiteLocale } from "../i18n/registry";
import { renderLang, type LangPack } from "../schema/lang";
import { resolveProjectText } from "../schema/projectText";
import type { Stations } from "../schema/recipe";
import gameText from "./gameText.json";
import { blockWords, placeBlocks, potionOf, type BlockItem } from "./blocks";
import { guideLines, wideTitle } from "./layout";
import { guidePictures } from "./pictures";
import { GUIDE_LIMITS, guideKeys, guideParagraphs, guideProblems, isBlock, type Guide } from "./schema";
import { GUIDE_BAR_STEPS, GUIDE_PAGE_ICONS, GUIDE_SLOTS } from "./slots";
import { blockTag, buildGuideUi, GUIDE_TEXTURES, pieceTag, type GuidePiece } from "./ui";

export type GuideInput = { guide: Guide; lang: LangPack; identity: ExportIdentity; template: ReadonlyMap<string, Uint8Array>; starterBook?: boolean;
  stations?: Stations; /** Pictures of the author's. */ backgrounds?: ReadonlyMap<string, Uint8Array> };

/** Everything of a book that the world sees carries this, so several books and a quest book can be in one world. */
export const guideId = (identity: Pick<ExportIdentity, "bpHeader">) => identity.bpHeader.replaceAll("-", "").slice(0, 8).toLowerCase();
/** The game compares the title of the window. Colour codes stay unseen if another pack shows it. */
export const guideTitle = (id: string) => "\u00a7r" + [...id].map(digit => "\u00a7" + digit).join("") + "\u00a7r";

const json = (value: unknown) => JSON.stringify(value, null, 2) + "\n";
const rgba = (color: [number, number, number, number?]) => [color[0], color[1], color[2], color[3] ?? 255];
const plain = (width: number, height: number, color: [number, number, number, number?]) =>
  encodePNG(Uint8Array.from(Array.from({ length: width * height }, () => rgba(color)).flat()), width, height);

function art(template: ReadonlyMap<string, Uint8Array>) {
  const files = new Map<string, Uint8Array>([
    ["line", plain(4, 1, [196, 170, 122])], ["dot", plain(4, 4, [214, 120, 30])], ["highlight", plain(4, 4, [214, 170, 90, 70])],
  ]);
  // The book in front of the player is not to be seen.
  files.set("none", plain(1, 1, [0, 0, 0, 0]));
  for (const arrow of ["prev", "next", "back"]) for (const state of ["", "_hover", "_pressed"]) {
    const path = `Quests_RP/textures/tzgq/journal/pat_${arrow}${state}.png`, bytes = template.get(path);
    if (!bytes) throw Error(path);
    files.set(arrow + state, bytes);
  }
  return files;
}

type PageData = { tags: string; texts: [slot: number, key: string][]; items: [slot: number, turns: BlockItem[]][] };

/** What the script fills in for every page, what the window needs for them, and the texts that belong to recipes and pictures. */
function pagesOf(guide: Guide, lang: LangPack, stations: Stations, own: (key: string) => string) {
  const written = (key: string) => gameLocales.some(locale => resolveProjectText(lang, locale, key).value);
  const { holders, placed } = placeBlocks(guide, stations, part => gameLocales.some(locale => blockWords(part, lang, locale, stations).caption.length), GUIDE_SLOTS.end);
  const pieces = new Map<string, GuidePiece>(), texts = new Map<string, (locale: string) => string>();
  const pages = guide.entries.map((entry, number) => entry.pages.map(({ parts }, page): PageData => {
    const data: PageData = { tags: "", texts: [], items: [] }, side = page % 2;
    let group = 0, count = 0;
    for (const part of parts) {
      if (isBlock(part)) {
        const { spot, look, cells } = placed.get(part)!, holder = holders.find(item => item.side === side && item.spot === spot)!;
        const key = `block.${number}.${page}.${spot}`, line = (kind: "title" | "caption") => (locale: string) => blockWords(part, lang, locale, stations)[kind].join("\n");
        for (const [kind, slot] of [["title", holder.first], ["caption", holder.first + 1]] as const) {
          if (kind === "title" ? part.kind !== "recipe" : !holder.looks[look].caption) continue;
          texts.set(`${key}.${kind}`, line(kind));
          data.texts.push([slot, own(`${key}.${kind}`)]);
        }
        for (const [i, { items }] of cells.entries()) if (items.some(Boolean)) data.items.push([holder.first + 2 + i, items.map(item => {
          if (!item) return null;
          const { textKey, ...rest } = item;
          if (item.potion) texts.set(`potion.${item.id.split(":")[1]}.${item.potion}`, locale => potionOf({ itemId: item.id, potion: item.potion }, locale));
          return { ...rest, ...(textKey && written(textKey) ? { name: own(textKey) } : {}), ...(item.potion ? { bottle: own(`potion.${item.id.split(":")[1]}.${item.potion}`) } : {}) };
        })]);
        data.tags += blockTag(side, spot, look);
        group = spot + 1;
        continue;
      }
      // An empty text would be shown as its key.
      if (part.kind === "text" && !written(part.textKey)) continue;
      const piece: GuidePiece = { index: side * GUIDE_LIMITS.parts + count, code: part.kind === "line" ? "r" : part.align ? "c" : "l", group };
      if (part.kind === "text") data.texts.push([(side ? GUIDE_SLOTS.right : GUIDE_SLOTS.left) + count, own(part.textKey)]);
      pieces.set(pieceTag(piece), piece);
      data.tags += pieceTag(piece);
      count++;
    }
    return data;
  }));
  return { pages, texts, holders, pieces: [...pieces.values()] };
}

function runtimeData(guide: Guide, lang: LangPack, own: (key: string) => string, pages: PageData[][]) {
  const written = (key: string) => gameLocales.some(locale => resolveProjectText(lang, locale, key).value);
  const wide = (key: string) => wideTitle(lang, gameLocales, key) ? { wide: true } : {};
  const heading = (key?: string) => key && written(key) ? { heading: own(key) } : {};
  return {
    title: own(guide.titleKey), ...wide(guide.titleKey), ...(written(guide.introKey) ? { intro: own(guide.introKey) } : {}), ...heading(guide.headingKey), contents: guide.contents,
    categories: guide.categories.map(({ id, titleKey, introKey, headingKey, icon, contents }) => ({ id, title: own(titleKey), ...wide(titleKey), ...(written(introKey) ? { intro: own(introKey) } : {}), ...heading(headingKey), icon, contents })),
    entries: guide.entries.map(({ id, categoryId, titleKey, icon }, i) => ({ id, category: categoryId, title: own(titleKey), ...wide(titleKey), icon, pages: pages[i] })),
  };
}

function manifests({ identity }: GuideInput) {
  const versions = packVersions(false), { name, version } = identity;
  const header = (uuid: string) => ({ name, description: "Guide book for Minecraft Bedrock", version, min_engine_version: versions.engine, uuid });
  return {
    bp: { format_version: 2, metadata: { product_type: "addon" }, header: header(identity.bpHeader), modules: [
      { type: "data", uuid: identity.bpData, version }, { type: "script", language: "javascript", entry: "scripts/main.js", uuid: identity.bpScript, version },
    ], dependencies: [{ uuid: identity.rpHeader, version }, { module_name: "@minecraft/server", version: versions.server }] },
    rp: { format_version: 2, metadata: { product_type: "addon" }, header: header(identity.rpHeader), modules: [{ type: "resources", uuid: identity.rpModule, version }] },
  };
}

export async function buildGuidePack(input: GuideInput) {
  const { guide, lang, identity, template, stations, backgrounds = new Map() } = input;
  const problems = guideProblems(guide, key => gameLocales.some(locale => resolveProjectText(lang, locale, key).value));
  if (problems.length) throw Error(problems.map(({ code, id }) => id ? `${code}: ${id}` : code).join("\n"));
  const id = guideId(identity), root = "tzgq_guide_" + id;
  // All packs of a world share one table of texts. Two books may use the same keys, above all a copy of a project.
  const own = (key: string) => `tzgq.g${id}.${key}`;
  const names = { bookItem: "tzgq:guide_" + id, buttonItem: "tzgq:guide_button_" + id, viewEntity: "tzgq:guide_view_" + id };
  const { pages, texts, holders, pieces } = pagesOf(guide, lang, stations, own);
  const files = new Map<string, Uint8Array>();
  const put = (path: string, text: string) => files.set(path, new TextEncoder().encode(text));

  const { bp, rp } = manifests(input);
  put("Guide_BP/manifest.json", json(bp));
  put("Guide_RP/manifest.json", json(rp));
  for (const [path, bytes] of template) if (path.startsWith("Guide_BP/")) files.set(path, bytes);
  put("Guide_BP/scripts/generated/guide.js", `export const guide = ${JSON.stringify(runtimeData(guide, lang, own, pages))};\n`);
  put("Guide_BP/scripts/generated/window.js", Object.entries({ bookId: id, ...names, viewTitle: guideTitle(id), starterBook: input.starterBook !== false,
    slots: GUIDE_SLOTS, barSteps: GUIDE_BAR_STEPS, pageIcons: GUIDE_PAGE_ICONS, pageNames: GUIDE_LIMITS.pageNames, pageRows: GUIDE_LIMITS.pageRows, rowIcons: GUIDE_LIMITS.rowIcons, freeRowIcons: GUIDE_LIMITS.freeRowIcons,
  }).map(([name, value]) => `export const ${name} = ${JSON.stringify(value)};\n`).join(""));

  const texture = "tzgq_guide_" + id;
  put("Guide_BP/items/book.json", json({ format_version: "1.21.70", "minecraft:item": {
    description: { identifier: names.bookItem, menu_category: { category: "items" } },
    components: { "minecraft:display_name": { value: "item." + names.bookItem }, "minecraft:icon": texture, "minecraft:max_stack_size": 1 } } }));
  put("Guide_BP/items/button.json", json({ format_version: "1.21.70", "minecraft:item": {
    description: { identifier: names.buttonItem, menu_category: { category: "none", is_hidden_in_commands: true } }, components: { "minecraft:icon": texture } } }));
  put("Guide_BP/recipes/book.json", json({ format_version: "1.26.0", "minecraft:recipe_shapeless": { description: { identifier: names.bookItem }, tags: ["crafting_table"],
    unlock: [{ item: "minecraft:book" }], ingredients: [{ item: "minecraft:book" }, { item: "minecraft:paper" }], result: { item: names.bookItem, count: 1 } } }));
  put("Guide_RP/textures/item_texture.json", json({ resource_pack_name: "tzgq_guide", texture_name: "atlas.items", texture_data: { [texture]: { textures: "textures/items/book_portfolio" } } }));

  const rename = (path: string) => new TextDecoder().decode(template.get(path)).replaceAll("tzgq:quest_book_view", names.viewEntity)
    .replaceAll("geometry.tzgq_quest_book_view", "geometry." + root).replaceAll("textures/tzgq_entity/quest_book_view", GUIDE_TEXTURES + "none");
  put("Guide_BP/entities/view.json", rename("Quests_BP/entities/quest_book_view.json"));
  put("Guide_RP/entity/view.entity.json", rename("Quests_RP/entity/quest_book_view.entity.json"));
  put("Guide_RP/models/entity/view.geo.json", rename("Quests_RP/models/entity/quest_book_view.geo.json"));

  // Two books can have different pictures under one name.
  const folder = `${GUIDE_TEXTURES}${id}/`;
  const ui = buildGuideUi(root, guideTitle(id), { pieces, holders, folder });
  put("Guide_RP/ui/chest_screen.json", JSON.stringify(ui));
  put("Guide_RP/ui/_ui_defs.json", json({ ui_defs: ["ui/chest_screen.json"] }));
  for (const [name, bytes] of art(template)) files.set(`Guide_RP/${GUIDE_TEXTURES}${name}.png`, bytes);
  for (const [name, bytes] of guidePictures(holders, template, backgrounds)) files.set(`Guide_RP/${folder}${name}.png`, bytes);

  put("Guide_RP/texts/languages.json", json(gameLocales));
  for (const locale of gameLocales) {
    const table: Record<string, string> = {};
    for (const [key, text] of Object.entries(gameText[locale as SiteLocale])) table["tzgq.guide." + key] = text;
    const paragraphs = new Set(guideParagraphs(guide));
    for (const key of guideKeys(guide)) {
      const { value } = resolveProjectText(lang, locale, key);
      if (value) table[own(key)] = paragraphs.has(key) ? guideLines(value).join("\n") : value;
    }
    // Without a text the game would show the key.
    for (const [key, text] of texts) table[own(key)] = text(locale) || "\u00a7r";
    table["item." + names.bookItem] = table[own(guide.titleKey)];
    put(`Guide_RP/texts/${locale}.lang`, renderLang("", table));
  }
  for (const pack of ["Guide_BP", "Guide_RP"]) {
    const icon = template.get("Quests_BP/pack_icon.png");
    if (icon) files.set(pack + "/pack_icon.png", icon);
  }
  const errors = checkGuideFiles(files, ui);
  if (errors.length) throw Error(errors.join("\n"));
  return { files, bytes: await zipBytes(files) };
}

/** Finds what the game would drop in silence. */
export function checkGuideFiles(files: ReadonlyMap<string, Uint8Array>, ui: Record<string, unknown>) {
  const errors: string[] = [];
  for (const [key, control] of Object.entries(ui)) if (control && typeof control === "object" && key !== "small_chest_screen") {
    checkControlTree(key, control as UiControl, reason => errors.push(reason), child => {
      if (child.texture?.startsWith(GUIDE_TEXTURES) && !files.has(`Guide_RP/${child.texture}.png`)) errors.push(`${key}: ${child.texture}`);
      // A button shows and hides its faces itself. With a condition of its own a face would always be seen.
      if (child.type === "button") for (const [name, face] of (child.controls ?? []).flatMap(group => Object.entries(group))) {
        if (face.bindings?.some(binding => binding.target_property_name === "#visible")) errors.push(`${key}: button/${name}`);
      }
    });
  }
  return errors;
}
