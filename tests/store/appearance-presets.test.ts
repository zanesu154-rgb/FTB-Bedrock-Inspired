import { expect, it } from "vitest";
import { loadSampleConfig, sampleLang } from "../../src/schema/sample";
import { useEditor } from "../../src/store/editorStore";

it("stores presets separately and applies them to the selection in one undoable change", () => {
  const config = loadSampleConfig();
  useEditor.setState({ config, lang: sampleLang, projectId: null, campaignId: "trail",
    selection: { kind: "quests", ids: ["ready", "supplies"] }, history: [{ config, lang: sampleLang }], historyIndex: 0 });
  const preset = { name: "Checkpoint", shape: "diamond", frameSize: 44 } as const;
  const store = useEditor.getState();
  store.setAppearancePresets([preset]);
  expect(useEditor.getState().config).toBe(config);
  store.applyAppearancePreset(preset);
  const result = useEditor.getState();
  expect(result.config.campaigns[0].quests.filter(quest => ["ready", "supplies"].includes(quest.id))
    .map(({ shape, frameSize }) => ({ shape, frameSize }))).toEqual(Array(2).fill({ shape: "diamond", frameSize: 44 }));
  store.undo();
  expect(useEditor.getState().config).toEqual(config);
  expect(useEditor.getState().appearancePresets).toEqual([preset]);
});
