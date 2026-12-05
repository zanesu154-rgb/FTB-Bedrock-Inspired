import { expect, it } from "vitest";
import { loadSampleConfig, sampleLang } from "../../src/schema/sample";
import { useEditor } from "../../src/store/editorStore";

it("creates a quest with its chosen condition defaults before the initial form is submitted", () => {
  const config = loadSampleConfig();
  useEditor.setState({ config, lang: sampleLang, projectId: null, campaignId: "trail", chapterId: "start", pageId: "route",
    history: [{ config, lang: sampleLang }], historyIndex: 0 });
  const condition = { id: "confirm", type: "kill", entityId: "minecraft:zombie", count: 1 } as const;
  const id = useEditor.getState().addQuest(200, 120, condition);
  expect(id).toBeTruthy();
  expect(useEditor.getState().config.campaigns[0].quests.find(quest => quest.id === id)?.conditions).toEqual([condition]);
});
