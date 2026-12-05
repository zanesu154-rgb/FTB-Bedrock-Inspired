import type { LangPack } from "../../src/schema/lang";
import { expect, it } from "vitest";
import { loadSampleConfig, sampleLang } from "../../src/schema/sample";
import { useEditor } from "../../src/store/editorStore";

it.each(["chapter", "page"] as const)("deletes only unreferenced quest translations when deleting a %s", kind => {
  const config = loadSampleConfig();
  const campaign = config.campaigns[0];
  const deleted = campaign.quests.find(quest => quest.id === "ready")!;
  const remaining = campaign.quests.find(quest => quest.chapterId !== deleted.chapterId)!;
  const [condition] = deleted.conditions;
  deleted.conditions = [{ ...condition, textKey: "tzgq.removed.condition" }];
  remaining.descriptionKey = deleted.descriptionKey;
  const lang: LangPack = {
    en_US: { ...sampleLang.en_US, "tzgq.removed.condition": "Test" },
    zh_CN: { ...sampleLang.zh_CN, "tzgq.removed.condition": "测试" },
  };
  useEditor.setState({ config, lang, projectId: null, campaignId: campaign.id, chapterId: deleted.chapterId, pageId: deleted.pageId,
    history: [{ config, lang }], historyIndex: 0 });
  const store = useEditor.getState();
  store.deleteTreeEntry(kind);
  for (const locale of ["en_US", "zh_CN"] as const) {
    const strings = useEditor.getState().lang[locale];
    expect(strings[deleted.titleKey]).toBeUndefined();
    expect(strings["tzgq.removed.condition"]).toBeUndefined();
    expect(strings[deleted.descriptionKey]).toBe(lang[locale][deleted.descriptionKey]);
  }
  store.undo();
  expect(useEditor.getState().lang).toEqual(lang);
});
