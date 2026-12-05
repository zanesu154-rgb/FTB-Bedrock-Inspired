import { expect, it } from "vitest";
import { conditionTextKey } from "../../src/schema/conditionText";
import { isLangKey } from "../../src/schema/quest";
import { detailLanguage } from "../../src/export/detailUi";
import { validate } from "../../src/schema/validate";
import { useEditor } from "../../src/store/editorStore";
import { context, loadSampleConfig } from "../helpers";

it("edits only the current language, exports a default for an unset locale, and clears the key when empty", () => {
  const config = loadSampleConfig();
  const ctx = context();
  const quest = config.campaigns[0].quests[0];
  useEditor.setState({ config, lang: ctx.lang, campaignId: "trail", projectId: null, editLocale: "zh_CN" });
  const state = useEditor.getState();
  const read = () => useEditor.getState().config.campaigns[0].quests[0];
  const condition = quest.conditions[0].id;
  const key = conditionTextKey("trail", quest.id, condition);

  state.setConditionText(quest.id, condition, "自定义目标");
  const authored = useEditor.getState();
  expect(isLangKey(key)).toBe(true);
  expect(read().conditions[0].textKey).toBe(key);
  expect(authored.lang.zh_CN[key]).toBe("自定义目标");
  expect(authored.lang.en_US[key]).toBeUndefined();
  expect(validate(authored.config, { ...ctx, lang: authored.lang }).some(entry => entry.code === "lang.missing")).toBe(false);
  const generated = detailLanguage([{ id: "sample", quest: read() }], {
    en_US: { ...authored.lang.en_US, "tzgq.ui.checkmark": "Default English" },
    zh_CN: authored.lang.zh_CN,
  });
  expect(generated.en_US["tzgq.detail.sample.condition.0"]).toBe("Default English");
  expect(generated.zh_CN["tzgq.detail.sample.condition.0"]).toBe("自定义目标");

  useEditor.setState({ editLocale: "en_US" });
  state.setConditionText(quest.id, condition, "Custom goal");
  state.setConditionText(quest.id, condition, "");
  expect(read().conditions[0].textKey).toBe(key);
  useEditor.setState({ editLocale: "zh_CN" });
  state.setConditionText(quest.id, condition, " ");
  expect(read().conditions[0]).not.toHaveProperty("textKey");
  expect(useEditor.getState().lang.zh_CN).not.toHaveProperty([key]);
});

it("moves both localized values when either the condition or quest ID changes", () => {
  const config = loadSampleConfig();
  const quest = config.campaigns[0].quests[0];
  const id = quest.conditions[0].id;
  useEditor.setState({ config, lang: context().lang, campaignId: "trail", projectId: null, editLocale: "zh_CN" });
  const state = useEditor.getState();
  state.setConditionText(quest.id, id, "目标");
  useEditor.setState({ editLocale: "en_US" });
  state.setConditionText(quest.id, id, "Goal");
  state.rename("condition", id, "objective", quest.id);
  state.rename("quest", quest.id, "departure");
  const { config: renamed, lang } = useEditor.getState();
  const key = "tzgq.campaign.trail.quest.departure.cond.objective";
  expect(renamed.campaigns[0].quests[0].conditions[0]).toMatchObject({ id: "objective", textKey: key });
  expect(lang.en_US[key]).toBe("Goal");
  expect(lang.zh_CN[key]).toBe("目标");
  expect(lang.en_US[conditionTextKey("trail", quest.id, id)]).toBeUndefined();
  expect(lang.zh_CN[conditionTextKey("trail", quest.id, "objective")]).toBeUndefined();
});
