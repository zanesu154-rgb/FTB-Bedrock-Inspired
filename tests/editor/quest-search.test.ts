import { expect, it } from "vitest";
import { searchQuests } from "../../src/editor/questSearch";
import { loadSampleConfig, sampleLang } from "../../src/schema/sample";

it("finds quests across pages by both titles and condition item names", () => {
  const campaign = loadSampleConfig().campaigns[0];
  const find = (query: string) => searchQuests(campaign, query, { lang: sampleLang, locale: "zh_CN" }).map(quest => quest.id);
  expect(find("field supplies")).toContain("supplies");
  expect(find("远征补给")).toContain("supplies");
  expect(find("oak planks")).toContain("supplies");
  expect(find("demo")).not.toHaveLength(0);
});
