import JSZip from "jszip";
import { expect, it } from "vitest";
import { buildPack, buildPackFiles } from "../../src/export/mcaddon";
import { conditionTextKey } from "../../src/schema/conditionText";
import { parseLang } from "../../src/schema/lang";
import { newIdentity } from "../../src/store/progressMode";
import { context, loadPublicFrame, loadSampleConfig, loadTemplate } from "../helpers";

it.each([undefined, "   "])("falls back to authored Chinese in preview and export when English text is %j", async english => {
  const config = loadSampleConfig();
  const campaign = config.campaigns[0];
  const quest = campaign.quests[0];
  const conditionId = quest.conditions[0].id;
  const key = conditionTextKey(campaign.id, quest.id, conditionId);
  quest.conditions[0] = { id: conditionId, type: "collect", itemId: "minecraft:torch", count: 3, textKey: key };

  const { lang, skin } = context();
  const localized = {
    en_US: { ...lang.en_US, ...(english === undefined ? {} : { [key]: english }) },
    zh_CN: { ...lang.zh_CN, [key]: "为营地准备火把" },
  };
  const input = {
    config, lang: localized, skin, identity: newIdentity(), template: loadTemplate(), loadFrame: loadPublicFrame,
  };
  const preview = await buildPackFiles(input, true);
  const en = parseLang(new TextDecoder().decode(preview.files.get("Quests_RP/texts/en_US.lang")));
  expect(en[key]).toBe(localized.zh_CN[key]);
  expect(Object.entries(en).some(([k, v]) => k.endsWith(".condition.0") && v === localized.zh_CN[key])).toBe(true);
  const { bytes } = await buildPack(input);
  const zip = await JSZip.loadAsync(bytes);
  const read = async (locale: string) => parseLang(await zip.file(`Quests_RP/texts/${locale}.lang`)!.async("string"));
  expect((await read("en_US"))[key]).toBe(localized.zh_CN[key]);
  expect((await read("zh_CN"))[key]).toBe("为营地准备火把");
  expect(localized.en_US[key]).toBe(english);
});
