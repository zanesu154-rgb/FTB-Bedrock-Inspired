import { expect, it } from "vitest";
import { buildPackFiles } from "../../src/export/mcaddon";
import { gameLocales, translationReport } from "../../src/export/gameLanguages";
import { sidebarKey } from "../../src/export/sidebarText";
import { parseLang } from "../../src/schema/lang";
import { validate } from "../../src/schema/validate";
import { newIdentity } from "../../src/store/progressMode";
import { context, loadPublicFrame, loadTemplate, minimal } from "../helpers";

function sample() {
  const config = minimal();
  const { lang, skin } = context();
  return { config, lang, skin, identity: newIdentity(), loadFrame: loadPublicFrame, template: loadTemplate() };
}

it("resolves sparse translations before generating localized navigation, tooltips, toasts and manifests", async () => {
  const input = sample();
  const { lang, config } = input;
  const campaign = config.campaigns[0];
  const quest = campaign.quests[0];
  const label = "tzgq.campaign.trail.quest.ready.cond.confirm";
  quest.conditions[0].textKey = label;
  lang.en_US[label] = "Confirm";
  lang.en_US["pack.name"] = "Quest pack";
  delete lang.en_US[quest.descriptionKey];
  lang.ja_JP = {
    "pack.name": "冒険",
    [campaign.titleKey]: "旅",
    [quest.titleKey]: "出発",
    [quest.descriptionKey]: "",
    [label]: "準備完了",
  };
  const before = structuredClone(lang);
  const { files } = await buildPackFiles(input);
  const read = (path: string) => new TextDecoder().decode(files.get(path)!);
  for (const locale of gameLocales) {
    const text = parseLang(read(`Quests_RP/texts/${locale}.lang`));
    const bp = parseLang(read(`Quests_BP/texts/${locale}.lang`));
    expect(bp["pack.name"]).toBe(locale === "ja_JP" ? "冒険" : "Quest pack");
    expect(text["pack.name"]).toBe(bp["pack.name"]);
    expect(text[quest.descriptionKey]).toBe(lang.zh_CN[quest.descriptionKey]);
    expect(text["tzgq.toast.q0001"]).toBe(text[quest.titleKey]);
    if (locale === "ja_JP") {
      expect(text[quest.titleKey]).toBe("出発");
      expect(text[sidebarKey(campaign.titleKey, "campaign", 0)]).toBe("旅");
      expect(Object.entries(text).some(([key, value]) => key.endsWith(".condition.0") && value === "準備完了")).toBe(true);
    }
  }
  expect(lang).toEqual(before);
});

it("rejects a literal backslash-n even in descriptions and checks non-base placeholders", async () => {
  const input = sample();
  const { config, lang, skin } = input;
  const { descriptionKey, titleKey } = config.campaigns[0].quests[0];
  lang.fr_FR = { [descriptionKey]: "A\\nB", [titleKey]: "Titre %1" };
  const issues = validate(config, { lang, skin });
  expect(issues.find(i => i.code === "lang.escape")?.message).toContain(descriptionKey);
  expect(issues.find(i => i.code === "lang.placeholder")?.message).toContain("fr_FR");
  await expect(buildPackFiles(input)).rejects.toThrow(descriptionKey);
  lang.fr_FR = { [descriptionKey]: "A\nB" };
  expect(validate(config, { lang, skin }).filter(i => i.severity === "error")).toEqual([]);
});

it("lets the author preview a third-language draft but requires an explicit base before publishing", async () => {
  const input = sample();
  const { lang, config } = input;
  const key = config.campaigns[0].quests[0].titleKey;
  delete lang.zh_CN[key];
  delete lang.en_US[key];
  lang.ko_KR = { [key]: "출발" };
  await expect(buildPackFiles(input)).rejects.toThrow(key);
  const { files } = await buildPackFiles(input, true);
  expect(parseLang(new TextDecoder().decode(files.get("Quests_RP/texts/ko_KR.lang")))[key]).toBe("출발");
});


it("distinguishes direct, fallback and blocked rows without writing resolved values", () => {
  const { lang, config } = sample();
  const { titleKey, descriptionKey } = config.campaigns[0].quests[0];
  delete lang.en_US[titleKey];
  delete lang.zh_CN[titleKey];
  lang.ja_JP = { [titleKey]: "出発" };
  const report = translationReport(config, lang);
  expect(report).toContainEqual({ locale: "ja_JP", key: titleKey, source: "ja_JP", status: "blocked" });
  expect(report).toContainEqual({ locale: "ja_JP", key: descriptionKey, source: "en_US", status: "fallback" });
  expect(report).toContainEqual({ locale: "zh_CN", key: descriptionKey, source: "zh_CN", status: "direct" });
  expect(lang.ja_JP[descriptionKey]).toBeUndefined();
});
