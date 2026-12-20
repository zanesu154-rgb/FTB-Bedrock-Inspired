import { expect, it } from "vitest";
import { buildPackFiles } from "../../src/export/mcaddon";
import { defaultFontSafe, generatedFontSafe } from "../../src/export/fontSafe";
import { parseLang } from "../../src/schema/lang";
import { projectKeys } from "../../src/schema/projectText";
import { sampleLang } from "../../src/schema/sample";
import { newIdentity } from "../../src/store/progressMode";
import { context, loadPublicFrame, loadSampleConfig, loadTemplate } from "../helpers";

const authorKey = (key: string, authored: ReadonlySet<string>) =>
  authored.has(key) || key.includes(".sidebar_") || key.startsWith("tzgq.nav.page.");

function scriptCopy(source: string) {
  const withoutComments = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
  return [...withoutComments.matchAll(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`/g)].map(match => match[0].slice(1, -1));
}

async function exported(locale: "en" | "zh") {
  const config = loadSampleConfig();
  const lang = structuredClone(sampleLang);
  const source = locale === "en" ? lang.en_US : lang.zh_CN;
  lang.en_US = { ...source };
  lang.zh_CN = { ...source };
  const pack = await buildPackFiles({
    config, lang, skin: context().skin, template: loadTemplate(), loadFrame: loadPublicFrame, identity: newIdentity(),
  });
  return { config, lang, pack };
}

it.each(["en", "zh"] as const)("keeps generated %s game text on characters the default font can draw", async locale => {
  const { config, lang, pack } = await exported(locale);
  const authored = new Set(projectKeys(config, lang));
  const read = (path: string) => new TextDecoder().decode(pack.files.get(path));
  const problems: string[] = [];
  for (const path of [...pack.files.keys()].filter(name => /^Quests_RP\/texts\/.+\.lang$/.test(name))) {
    for (const [key, value] of Object.entries(parseLang(read(path)))) {
      if (authorKey(key, authored) || !value.trim()) continue;
      const safe = path.endsWith("/en_US.lang") ? defaultFontSafe(value) : generatedFontSafe(value);
      if (!safe || /[…]/.test(value)) problems.push(`${path} ${key}: ${value}`);
    }
  }
  for (const path of [...pack.files.keys()].filter(name => name.startsWith("Quests_BP/scripts/") && name.endsWith(".js"))) {
    for (const value of scriptCopy(read(path))) {
      if (value && !generatedFontSafe(value)) problems.push(`${path}: ${value}`);
    }
  }
  expect(problems).toEqual([]);
});

it("warns when an English title or page name contains a fallback character", async () => {
  const { validate } = await import("../../src/schema/validate");
  const config = loadSampleConfig();
  const ctx = context();
  const chapter = config.campaigns[0].chapters[0];
  const pageKey = "tzgq.campaign.trail.page.start.first.title";
  chapter.pages[0].titleKey = pageKey;
  ctx.lang.en_US[chapter.titleKey] = "Camp•fire";
  ctx.lang.en_US[config.campaigns[0].quests[0].titleKey] = "Ready：now";
  ctx.lang.en_US[pageKey] = "Paths｜ahead";
  const issues = validate(config, ctx).filter(issue => issue.code === "font.fallback");
  expect(issues).toHaveLength(3);
  expect(issues.every(issue => issue.severity === "warning")).toBe(true);
  expect(issues[0].message).toBe("此字符会让游戏内整段文字变细");
});
