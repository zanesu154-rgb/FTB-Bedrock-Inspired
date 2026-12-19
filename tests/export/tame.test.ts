import { expect, it } from "vitest";
import { context, loadPublicFrame, loadSampleConfig, loadTemplate } from "../helpers";
import { buildPackFiles } from "../../src/export/mcaddon";
import { newIdentity } from "../../src/store/progressMode";
import { conditionSummary } from "../../src/editor/forms/summaries";
import { defaultConditionText } from "../../src/export/detailUi";

it("injects the two mutually exclusive tame paths only for books using tame", async () => {
  const config = loadSampleConfig();
  const input = { config, ...context(), template: loadTemplate(), loadFrame: loadPublicFrame, identity: newIdentity() };
  const scripts = async () => {
    const { files } = await buildPackFiles(input);
    return ["main.js", "config/index.js", "conditions/index.js"].map(path =>
      new TextDecoder().decode(files.get("Quests_BP/scripts/" + path)));
  };
  expect((await scripts()).join("")).not.toContain("subscribeTaming");
  config.campaigns[0].quests[0].conditions = [{ type: "tame", id: "pet", count: 2, when: { held: { itemIds: ["minecraft:bone"] } } }];
  const [main, index, conditions] = await scripts();
  expect(main).toContain("entityTamed");
  expect(main).toContain("minecraft:on_tame");
  expect(index).toContain("tame:");
  expect(conditions).toContain("current.tamed");
  expect(conditions).toContain('type === "tame"');
  expect(conditions).not.toContain("@tame");
});

it("localizes untargeted tame conditions and respects authored text", () => {
  const condition = { type: "tame", id: "pet", count: 2 } as const;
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
