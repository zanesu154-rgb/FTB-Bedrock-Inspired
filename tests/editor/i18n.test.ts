import { expect, it, vi } from "vitest";
import { audit, dictionaries, resolveMessage } from "../../src/i18n/messages";
import { initialSiteLocale, languages, matchLocale, registered, siteLanguages } from "../../src/i18n/registry";
import locales from "../../src/i18n/locales.json";
import { indexNames, resolveName } from "../../src/i18n/names";
import { languagePaths } from "../../scripts/name-shards";

it("publishes only reviewed menus and audits keys, controls and repeated parameters", () => {
  expect(siteLanguages.map(row => row.id)).toEqual(["zh_CN", "en_US"]);
  for (const row of siteLanguages) expect(audit(dictionaries[row.id])).toEqual({ missing: [], extra: [], invalid: [] });
  expect(audit({ a: "{n}", b: "a\nb", c: "  ", x: "?" }, { a: "{n} {n}", b: "b", c: "c" }))
    .toEqual({ missing: ["c"], extra: ["x"], invalid: ["a","b"] });
});

it("uses browser preference order, aliases and exact tags before regional defaults", () => {
  expect(matchLocale(["!", "de-DE", "pt_PT", "ja"], registered)).toBe("pt_BR");
  expect(matchLocale(["zh-Hant-TW"], registered)).toBe("zh_CN");
  expect(matchLocale(["fr-FR"], siteLanguages)).toBe("en_US");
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
    vi.stubGlobal("localStorage", { getItem: () => "vi_VN" });
    expect(initialSiteLocale()).toBe("zh_CN");
    vi.stubGlobal("localStorage", { getItem: () => { throw new Error("blocked"); } });
    expect(initialSiteLocale()).toBe("zh_CN");
  } finally {
    vi.unstubAllGlobals();
  }
});
