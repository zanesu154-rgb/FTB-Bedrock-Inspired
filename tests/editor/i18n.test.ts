import { expect, it, vi } from "vitest";
import { audit, dictionaries, message, resolveMessage } from "../../src/i18n/messages";
import { initialSiteLocale, languages, matchLocale, registered, siteLanguages } from "../../src/i18n/registry";
import locales from "../../src/i18n/locales.json";
import { indexNames, resolveName } from "../../src/i18n/names";
import { languagePaths } from "../../scripts/name-shards";

it("publishes only reviewed menus and audits keys, controls and repeated parameters", () => {
  expect(siteLanguages.map(row => row.id)).toEqual(Object.keys(locales));
  for (const row of siteLanguages) expect(audit(dictionaries[row.id])).toEqual({ missing: [], extra: [], invalid: [] });
  expect(audit({ a: "{n}", b: "a\nb", c: "  ", x: "?" }, { a: "{n} {n}", b: "b", c: "c" }))
    .toEqual({ missing: ["c"], extra: ["x"], invalid: ["a","b"] });
});

it("keeps the bounty timer command, minute limit and zero refill option in every language", () => {
  for (const { id } of siteLanguages) {
    const usage = dictionaries[id]["tzgq.ui.bounty_timer_usage"];
    expect(usage, id).toContain("{bountyCommand}");
    expect(usage, id).toMatch(/(?:^|\D)1440(?!\d)/);
    expect(usage, id).toMatch(/(?:^|\D)0(?!\d)/);
  }
});

it("uses browser preference order, aliases and exact tags before regional defaults", () => {
  expect(matchLocale(["!", "de-DE", "pt_PT", "ja"], registered)).toBe("pt_BR");
  expect(matchLocale(["zh-Hant-TW"], registered)).toBe("zh_CN");
  expect(matchLocale(["fr-FR"], siteLanguages)).toBe("fr_FR");
  expect(matchLocale(["ja-JP-u-ca-japanese"], registered)).toBe("ja_JP");
  expect(initialSiteLocale()).toBe("zh_CN");
  const rows = languages({ ...locales, pt_PT: { ...locales.pt_BR, tag: "pt-PT", primary: "", aliases: [], published: true } });
  const id = matchLocale(["pt-PT"], rows.filter(r => r.published));
  expect(id).toBe("pt_PT");
  const tables = { pt_PT: { a: "Olá", b: "bad" }, en_US: { b: "Hi {n}" }, zh_CN: { a: "你好", b: "好 {n}", c: "三" } };
  expect(resolveMessage("a", id, tables).value).toBe("Olá");
  expect(resolveMessage("b", id, tables).source).toBe("en_US");
  expect(resolveMessage("c", id, tables).source).toBe("zh_CN");
  expect(resolveMessage("missing", id, tables).source).toBeUndefined();
});

it("separates approved sources and reports fallback without attributing English to Vietnamese", () => {
  expect(languagePaths).toHaveLength(7);
  expect(languagePaths).not.toContain("texts/vi_VN.lang");
  const catalog = { items: { diamond: { key: "item.diamond.name" }, stone: { key: "tile.stone.stone.name" } }, entities: { cow: { key: "entity.cow.name" } } };
  const base = { origin: "fixture", sha256: "test" };
  const en_US = indexNames(catalog, { "item.diamond.name": "Diamond", "tile.stone.stone.name": "Stone" }, { ...base, source: "official", locale: "en_US" });
  const vi_VN = indexNames(catalog, { "entity.cow.name": "fixture" }, { ...base, source: "community", locale: "vi_VN" });
  expect(vi_VN.missing).toEqual(["item/diamond","item/stone"]);
  expect(resolveName({ en_US, vi_VN }, "vi_VN", "entity/cow").source).toBe("community");
  expect(resolveName({ en_US, vi_VN }, "vi_VN", "item/diamond")).toEqual({ name: "Diamond", locale: "en_US", source: "official", fallback: true });
});

it("keeps the editor rarity scale distinct from the upstream uncommon label", () => {
  expect(["common", "uncommon", "rare", "epic", "legend"].map(key => dictionaries.zh_CN["ui.rarity." + key]))
    .toEqual(["普通", "优秀", "稀有", "史诗", "传说"]);
});

it("honours explicit choices and handles inaccessible storage or unpublished languages", () => {
  vi.stubGlobal("window", { navigator: { languages: [], language: "zh_TW" } });
  try {
    vi.stubGlobal("localStorage", { getItem: () => "en_US" });
    expect(initialSiteLocale()).toBe("en_US");
    vi.stubGlobal("localStorage", { getItem: () => "xx_YY" });
    expect(initialSiteLocale()).toBe("zh_CN");
    vi.stubGlobal("localStorage", { getItem: () => { throw new Error("blocked"); } });
    expect(initialSiteLocale()).toBe("zh_CN");
  } finally {
    vi.unstubAllGlobals();
  }
});

it("protects generated game strings and refuses to export a missing required key", async () => {
  const { fillLanguage } = await import("../../src/export/gameLanguages");
  expect(fillLanguage({ a: " " }, { a: "English" }, { a: "一", b: "二" }, ["a","b"])).toEqual({ a: "English", b: "二" });
  expect(() => fillLanguage({}, {}, {}, ["tzgq.ui.missing"])).toThrow("tzgq.ui.missing");
});

it("checks untranslated files before fallback, including key uniqueness, formatting and controls", async () => {
  const { readFileSync } = await import("node:fs");
  const { parseLang } = await import("../../src/schema/lang");
  const base = dictionaries.zh_CN;
  const keys = Object.keys(base).filter(key => /^(tzgq\.ui\.|ba\.)/.test(key));
  for (const row of siteLanguages) {
    const raw = readFileSync("src/i18n/messages/" + row.id + ".json", "utf8");
    expect(raw.match(/^\s*"[\w./-]+":/gm)?.length, row.id).toBe(Object.keys(base).length);
    const text = readFileSync("public/template/Quests_RP/texts/" + row.id + ".lang","utf8");
    const table = parseLang(text);
    const lines = text.split(/\r?\n/).filter(line => line && !line.startsWith("#"));
    expect(lines.length).toBe(Object.keys(table).length);
    for (const key of keys) {
      expect(table[key], row.id + " " + key).toBe(message(row.id, key));
      // English highlights overflow counts, Chinese highlights scoreboard objectives. New dictionaries follow English.
      const source = row.id === "zh_CN" ? base : dictionaries.en_US;
      expect(table[key].match(/§./g) ?? []).toEqual(source[key].match(/§./g) ?? []);
      expect(table[key]).not.toMatch(/[\x00-\x1f\ufffd]/);
    }
  }
});

it("keeps defaults in their own language buckets while localizing import errors", async () => {
  const { useEditor } = await import("../../src/store/editorStore");
  const { decodeBackup } = await import("../../src/store/backup");
  const { defaultText } = await import("../../src/i18n/messages");
  const original = useEditor.getState().siteLocale;
  try {
    for (const { id } of siteLanguages) {
      useEditor.setState({ siteLocale: id });
      for (const key of ["project", "book", "chapter", "description", "speed"]) {
        for (const bucket of ["zh_CN", "en_US"] as const) {
          expect(defaultText(key, bucket)).toBe(dictionaries[bucket]["default." + key]);
        }
      }
      await expect(decodeBackup("{")).rejects.toThrow(dictionaries[id]["error.backup.invalidJson"]);
      await expect(decodeBackup("{", "ja_JP")).rejects.toThrow(dictionaries.ja_JP["error.backup.invalidJson"]);
      expect(defaultText("book", "en_US")).toBe("Quest Book");
    }
  } finally {
    useEditor.setState({ siteLocale: original });
  }
});

it("provides a dictionary label for every generated entity family", async () => {
  const { OFFICIAL_ENTITY_FAMILIES } = await import("../../src/skin/itemFamilies");
  for (const { id } of siteLanguages) {
    for (const [family, { name }] of Object.entries(OFFICIAL_ENTITY_FAMILIES)) {
      expect(name[id]).toBe(dictionaries[id]["entityFamily." + family]);
    }
  }
});
