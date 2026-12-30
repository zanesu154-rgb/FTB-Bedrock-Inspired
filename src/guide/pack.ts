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
import gameText from "./gameText.json";
import { wideTitle } from "./layout";
import { GUIDE_LIMITS, guideKeys, guideProblems, type Guide } from "./schema";
import { GUIDE_BAR_STEPS, GUIDE_PAGE_ICONS, GUIDE_SLOTS } from "./slots";
import { buildGuideUi, GUIDE_TEXTURES } from "./ui";

export type GuideInput = { guide: Guide; lang: LangPack; identity: ExportIdentity; template: ReadonlyMap<string, Uint8Array>; starterBook?: boolean };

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
    // The crease between the pages.
    ["fold", encodePNG(Uint8Array.from([[222, 205, 170], [222, 205, 170], [222, 205, 170], [190, 165, 120], [190, 165, 120], [222, 205, 170], [222, 205, 170], [222, 205, 170]]
      .flatMap((color, i) => rgba([color[0], color[1], color[2], i < 2 || i > 5 ? 90 : 255]))), 8, 1)],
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

const kindCode = { text: "l", line: "r" } as const;

function runtimeData(guide: Guide, lang: LangPack, own: (key: string) => string) {
  const written = (key: string) => gameLocales.some(locale => resolveProjectText(lang, locale, key).value);
  const wide = (key: string) => wideTitle(lang, gameLocales, key) ? { wide: true } : {};
  const heading = (key?: string) => key && written(key) ? { heading: own(key) } : {};
  return {
    title: own(guide.titleKey), ...wide(guide.titleKey), ...(written(guide.introKey) ? { intro: own(guide.introKey) } : {}), ...heading(guide.headingKey), contents: guide.contents,
    categories: guide.categories.map(({ id, titleKey, introKey, headingKey, icon, contents }) => ({ id, title: own(titleKey), ...wide(titleKey), ...(written(introKey) ? { intro: own(introKey) } : {}), ...heading(headingKey), icon, contents })),
    entries: guide.entries.map(({ id, categoryId, titleKey, icon, pages }) => ({ id, category: categoryId, title: own(titleKey), ...wide(titleKey), icon,
      // An empty text would be shown as its key.
      pages: pages.map(page => page.parts.flatMap((part): { kind: string; text?: string }[] => part.kind !== "text" ? [{ kind: kindCode[part.kind] }]
        : written(part.textKey) ? [{ kind: part.align ? "c" : kindCode.text, text: own(part.textKey) }] : [])) })),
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
  const { guide, lang, identity, template } = input;
  const problems = guideProblems(guide, key => gameLocales.some(locale => resolveProjectText(lang, locale, key).value));
  if (problems.length) throw Error(problems.map(({ code, id }) => id ? `${code}: ${id}` : code).join("\n"));
  const id = guideId(identity), root = "tzgq_guide_" + id;
  // All packs of a world share one table of texts. Two books may use the same keys, above all a copy of a project.
  const own = (key: string) => `tzgq.g${id}.${key}`;
  const names = { bookItem: "tzgq:guide_" + id, buttonItem: "tzgq:guide_button_" + id, viewEntity: "tzgq:guide_view_" + id };
  const files = new Map<string, Uint8Array>();
  const put = (path: string, text: string) => files.set(path, new TextEncoder().encode(text));

  const { bp, rp } = manifests(input);
  put("Guide_BP/manifest.json", json(bp));
  put("Guide_RP/manifest.json", json(rp));
  for (const [path, bytes] of template) if (path.startsWith("Guide_BP/")) files.set(path, bytes);
  put("Guide_BP/scripts/generated/guide.js", `export const guide = ${JSON.stringify(runtimeData(guide, lang, own))};\n`);
  put("Guide_BP/scripts/generated/window.js", Object.entries({ bookId: id, ...names, viewTitle: guideTitle(id), starterBook: input.starterBook !== false,
    slots: GUIDE_SLOTS, barSteps: GUIDE_BAR_STEPS, partsPerPage: GUIDE_LIMITS.parts, pageIcons: GUIDE_PAGE_ICONS, pageNames: GUIDE_LIMITS.pageNames, pageRows: GUIDE_LIMITS.pageRows, rowIcons: GUIDE_LIMITS.rowIcons, freeRowIcons: GUIDE_LIMITS.freeRowIcons,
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

  const ui = buildGuideUi(root, guideTitle(id));
  put("Guide_RP/ui/chest_screen.json", JSON.stringify(ui));
  put("Guide_RP/ui/_ui_defs.json", json({ ui_defs: ["ui/chest_screen.json"] }));
  for (const [name, bytes] of art(template)) files.set(`Guide_RP/${GUIDE_TEXTURES}${name}.png`, bytes);

  put("Guide_RP/texts/languages.json", json(gameLocales));
  for (const locale of gameLocales) {
    const table: Record<string, string> = {};
    for (const [key, text] of Object.entries(gameText[locale as SiteLocale])) table["tzgq.guide." + key] = text;
    for (const key of guideKeys(guide)) {
      const { value } = resolveProjectText(lang, locale, key);
      if (value) table[own(key)] = value;
    }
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
    });
  }
  return errors;
}
