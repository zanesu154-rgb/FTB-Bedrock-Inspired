import { expect, it } from "vitest";
import { context, loadPublicFrame, loadSampleConfig, loadTemplate } from "../helpers";
import { buildPackFiles } from "../../src/export/mcaddon";
import { newIdentity } from "../../src/store/progressMode";
import { conditionSummary } from "../../src/editor/forms/summaries";
import { defaultConditionText } from "../../src/export/detailUi";

it("injects breeding independently of taming", async () => {
  const config = loadSampleConfig();
  const input = { config, ...context(), template: loadTemplate(), loadFrame: loadPublicFrame, identity: newIdentity() };
  const scripts = async () => {
    const { files } = await buildPackFiles(input);
    return ["main.js", "config/index.js", "conditions/index.js"].map(path =>
      new TextDecoder().decode(files.get("Quests_BP/scripts/" + path)));
  };
  expect((await scripts()).join("")).not.toContain("subscribeBreeding");
  config.campaigns[0].quests[0].conditions = [{ type: "breed", id: "pet", count: 2, when: { held: { itemIds: ["minecraft:wheat"] } } }];
  const [main, index, conditions] = await scripts();
  expect(main).toContain("subscribeBreeding");
  expect(main).not.toContain("subscribeTaming");
  expect(main).toContain("{ hand: item }");
  expect(index).toContain("breed:");
  expect(conditions).toContain('type === "breed"');
  expect(conditions).not.toContain("@breed");
  config.campaigns[0].quests[0].conditions.push({ type: "tame", id: "wolf", count: 1 });
  const [both] = await scripts();
  expect(both).toContain("subscribeTaming");
  expect(both).toContain("subscribeBreeding");
});

it("localizes untargeted breed conditions and respects authored text", () => {
  const condition = { type: "breed", id: "pet", count: 2 } as const;
  const locales = ["zh_CN","en_US","fr_FR","ja_JP","ko_KR","pt_BR","vi_VN","ru_RU"] as const;
  const summaries = locales.map(locale => {
    const text = conditionSummary(condition, { locale });
    expect(text).toContain("2");
    expect(defaultConditionText(condition, locale, () => "")).toBe(text);
    return text;
  });
  expect(new Set(summaries).size).toBe(8);
  expect(conditionSummary({ ...condition, textKey: "pets" }, { locale: "en_US", lang: { en_US: { pets: "My pets" }, zh_CN: {} } })).toBe("My pets");
});
