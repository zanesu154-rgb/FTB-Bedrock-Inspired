import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { isTechnical, qualityIssue } from "../../scripts/i18n-quality.mjs";
import { dictionaries, message } from "../../src/i18n/messages";
import { siteLanguages } from "../../src/i18n/registry";
import technical from "../../src/i18n/technical.json";
import { parseLang } from "../../src/schema/lang";

it("checks every editor dictionary and game language against its English source", () => {
  const problems: string[] = [];
  const game = (id: string) => parseLang(readFileSync(`public/template/Quests_RP/texts/${id}.lang`, "utf8"));
  const base = game("en_US");
  for (const { id } of siteLanguages) {
    for (const [file, source, table] of [
      ["json", dictionaries.en_US, dictionaries[id]], ["lang", base, game(id)],
    ] as const) {
      for (const [key, value] of Object.entries(table)) {
        const reason = qualityIssue(id, source[key] ?? "", value);
        if (reason) problems.push(`${id}.${file} ${key}: ${reason}`);
        if (file === "json" && (isTechnical(value) || Object.values(technical).some(token =>
          token.length > 1 && value.includes(token)))) problems.push(`${id} ${key}: literal technical value`);
      }
    }
  }
  expect(problems).toEqual([]);
});

it("protects filenames, identifiers, commands and protocol prefixes at render time", () => {
  for (const { id } of siteLanguages) {
    expect(message(id, "validation.missingNighttimeClockImageEditorArtItemsClock")).toContain("editor-art/items/clock_32.png");
    expect(message(id, "validation.missingDaytimeClockImageEditorArtItemsClock")).toContain("editor-art/items/clock.png");
    expect(message(id, "validation.campaignTitleKeysMustStartWithTzgqCampaign", { p0: "demo" })).toContain("tzgq.campaign.demo.");
    expect(message(id, "tzgq.ui.bounty_timer_usage")).toContain("/tzgq:bounty_settings <refresh|failed|abandon>");
    expect(message(id, "ui.enterAnItemIdentifierSuchAsMinecraftTorch")).toContain("minecraft:torch");
    expect(message(id, "ui.acceptsChestsXLootTablesChestsXOr")).toContain("loot_tables/chests/x");
  }
});

it("catches introduced punctuation and technical changes without rejecting localized prose", () => {
  for (const token of ["editor-art/items/clock.png", "minecraft:torch", "https://example.com/test", ".mcaddon", "base_size"]) {
    expect(qualityIssue("ja_JP", token, "translated")).toBeTruthy();
    expect(qualityIssue("ja_JP", token, token)).toBeUndefined();
  }
  for (const prefix of ["- ", "-", "'", "•", "*"]) expect(qualityIssue("vi_VN", "Done", prefix + "Xong")).toBeTruthy();
  expect(qualityIssue("pt_BR", "Hint", "Dica .")).toBeTruthy();
  expect(qualityIssue("fr_FR", "Done!", "Terminé !")).toBeUndefined();
  for (const locale of ["ja_JP", "zh_CN"]) {
    expect(qualityIssue(locale, "Text", "句,句")).toBeTruthy();
    expect(qualityIssue(locale, "Text", "句.")).toBeTruthy();
    expect(qualityIssue(locale, "Text", "版本 1.0.0、layout.js、a/b.png。")).toBeUndefined();
  }
});
