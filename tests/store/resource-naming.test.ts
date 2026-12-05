import { expect, it } from "vitest";
import { loadSampleConfig, sampleLang } from "../../src/schema/sample";
import { useEditor } from "../../src/store/editorStore";

it("names a new quest in both languages and preserves manually edited fields", async () => {
  const config = loadSampleConfig();
  useEditor.setState({ config, lang: sampleLang, projectId: null, campaignId: "trail", chapterId: "start", pageId: "route",
    questNaming: {}, automaticQuestIds: [], frozenQuestIds: [], history: [{ config, lang: sampleLang }], historyIndex: 0 });
  const store = useEditor.getState();
  const condition = { id: "confirm", type: "collect", itemId: "minecraft:oak_log", count: 1 } as const;
  const id = store.addQuest(200, 120, condition)!;
  await store.updateQuest(id, { conditions: [condition] }, true);
  const current = () => {
    const state = useEditor.getState();
    if (state.selection?.kind !== "quest") throw new Error("Expected a quest");
    return state.config.campaigns[0].quests.find(quest => quest.id === (state.selection as { id: string }).id)!;
  };
  const quest = current();
  expect(quest).toMatchObject({ id: "xiang_mu_yuan_mu", icon: "minecraft:oak_log" });
  expect(useEditor.getState().lang.zh_CN[quest.titleKey]).toBe("橡木原木");
  expect(useEditor.getState().lang.en_US[quest.titleKey]).toBe("Oak Log");
  await store.setQuestTitle(quest.id, "zh_CN", "我的木材");
  await store.updateQuest(current().id, { icon: "book" });
  await store.updateQuest(current().id, { conditions: [{ ...condition, itemId: "minecraft:torch" }] });
  expect(useEditor.getState().lang.zh_CN[current().titleKey]).toBe("我的木材");
  expect(current().icon).toBe("book");
});

it("undoes and redoes the first condition, bilingual titles, icon and slug together", async () => {
  const config = loadSampleConfig();
  useEditor.setState({ config, lang: sampleLang, projectId: null, campaignId: "trail", chapterId: "start", pageId: "route",
    questNaming: {}, automaticQuestIds: [], frozenQuestIds: [], history: [{ config, lang: sampleLang }], historyIndex: 0 });
  const store = useEditor.getState();
  const condition = { id: "confirm", type: "collect", itemId: "minecraft:oak_planks", count: 1 } as const;
  const id = store.addQuest(200, 120, condition)!;
  const before = useEditor.getState();
  await store.updateQuest(id, { conditions: [{ ...condition, itemId: "minecraft:oak_log", count: 3 }] }, true);
  const after = useEditor.getState();
  expect(after.historyIndex).toBe(before.historyIndex + 1);
  expect(after.selection).toEqual({ kind: "quest", id: "xiang_mu_yuan_mu" });
  store.undo();
  const undone = useEditor.getState();
  expect(undone.config).toEqual(before.config);
  expect(undone.lang).toEqual(before.lang);
  expect(undone.selection).toEqual(before.selection);
  expect(undone.automaticQuestIds).toEqual(before.automaticQuestIds);
  store.redo();
  expect(useEditor.getState().config).toEqual(after.config);
  expect(useEditor.getState().lang).toEqual(after.lang);
  expect(useEditor.getState().selection).toEqual(after.selection);
});
