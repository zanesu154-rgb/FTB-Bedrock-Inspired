import JSZip from "jszip";
import { expect, it } from "vitest";
import { buildPack } from "../../src/export/mcaddon";
import { conditionTextKey } from "../../src/schema/conditionText";
import { parseLang } from "../../src/schema/lang";
import { newIdentity } from "../../src/store/progressMode";
import { context, loadPublicFrame, loadSampleConfig, loadTemplate } from "../helpers";

it.each([undefined, "   "])("exports the condition summary when English text is %j", async english => {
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
  const { bytes } = await buildPack({
    config, lang: localized, skin, identity: newIdentity(), template: loadTemplate(), loadFrame: loadPublicFrame,
  });
  const zip = await JSZip.loadAsync(bytes);
  const read = async (locale: string) => parseLang(await zip.file(`Quests_RP/texts/${locale}.lang`)!.async("string"));
  expect((await read("en_US"))[key]).toBe("Collect 3 × §eTorch§r");
  expect((await read("zh_CN"))[key]).toBe("为营地准备火把");
  expect(localized.en_US[key]).toBe(english);
});
