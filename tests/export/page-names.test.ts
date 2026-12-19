import { it, expect } from "vitest";
import { buildPackFiles } from "../../src/export/mcaddon";
import { pageHintKey, pageHeadingKey } from "../../src/export/pageTitles";
import { parseLang } from "../../src/schema/lang";
import { validate } from "../../src/schema/validate";
import { newIdentity } from "../../src/store/progressMode";
import { context, loadPublicFrame, loadSampleConfig, loadTemplate } from "../helpers";

it("localizes headings and next/previous hover captions, omitting blank page names", async () => {
  const config = loadSampleConfig();
  const { lang, skin } = context();
  const chapter = config.campaigns[0].chapters[0];
  const first = chapter.pages[0];
  const key = first.titleKey = "tzgq.campaign.trail.page.start.first.title";
  const blank = "tzgq.campaign.trail.page.start.second.title";
  chapter.pages.push({ id: "extra_page", titleKey: blank, width: first.width, height: first.height });
  lang.en_US[key] = "New Paths";
  lang.zh_CN[blank] = " ";
  const pack = await buildPackFiles({ config, lang, skin, template: loadTemplate(), loadFrame: loadPublicFrame, identity: newIdentity() });
  const read = (path: string) => new TextDecoder().decode(pack.files.get(path));
  const ui = read("Quests_RP/ui/chest_screen.json");
  const heading = pageHeadingKey(pack.built.pages[0].layoutId);
  expect(ui).toContain(heading);
  expect(ui).toContain(pageHintKey(key));
  expect(ui).not.toContain(blank);
  expect(read("Quests_BP/scripts/config/quests_config.js")).toContain(key);
  expect(read("Quests_BP/scripts/config/quests_config.js")).not.toContain(blank);
  for (const locale of ["en_US", "zh_CN", "fr_FR"]) {
    const strings = parseLang(read(`Quests_RP/texts/${locale}.lang`));
    expect(strings[heading]).toBe(strings[chapter.titleKey] + " · New Paths");
    expect(strings[pageHintKey(key)]).toBe("New Paths");
    expect(strings[blank]).toBeUndefined();
  }
});

it("counts the chapter and separator in the page nameTag warning", () => {
  const config = loadSampleConfig();
  const ctx = context();
  const chapter = config.campaigns[0].chapters[0];
  const key = chapter.pages[0].titleKey = "tzgq.campaign.trail.page.start.first.title";
  for (const table of Object.values(ctx.lang)) table[chapter.titleKey] = "Book";
  const warning = () => validate(config, ctx).find(issue => issue.code === "page.title.too_long");
  ctx.lang.en_US[key] = "a".repeat(248);
  expect(warning()).toBeUndefined();
  ctx.lang.en_US[key] += "b";
  expect(warning()).toMatchObject({ severity: "warning", loc: { pageId: chapter.pages[0].id } });
});
