import { expect, it } from "vitest";
import { loadSampleConfig, sampleLang } from "../../src/schema/sample";
import type { Recipe } from "../../src/schema/quest";
import { useEditor } from "../../src/store/editorStore";

const state = () => useEditor.getState();
const quests = () => state().config.campaigns[0].quests;

it("saves recipes with their names in one step, and copies them with texts of their own", () => {
  const config = loadSampleConfig();
  const page = config.campaigns[0].chapters[0].pages[0];
  Object.assign(page, { width: 900, height: 500, edges: [] });
  config.campaigns[0].quests = config.campaigns[0].quests.filter(quest => quest.id === "ready");
  useEditor.setState({ config, lang: sampleLang, projectId: null, campaignId: "trail", chapterId: config.campaigns[0].chapters[0].id, pageId: page.id,
    history: [{ config, lang: sampleLang }], historyIndex: 0 });
  const key = "tzgq.campaign.trail.quest.ready.recipe.x";
  const textKey = "tzgq.campaign.trail.quest.ready.recipe.text";
  const recipe: Recipe = { id: "one", station: "furnace", textKey, inputs: [{ items: [{ itemId: "minecraft:raw_iron" }], textKey: key }, null], output: { items: [{ itemId: "minecraft:iron_ingot" }] } };
  state().setRecipes("ready", [recipe], { en_US: { [key]: "Ore", [textKey]: "Smelt" } });
  expect(quests()[0].recipes).toEqual([recipe]);
  expect(state().lang.en_US[key]).toBe("Ore");
  state().undo();
  expect(quests()[0].recipes).toBeUndefined();
  expect(state().lang.en_US[key]).toBeUndefined();
  state().redo();

  state().select({ kind: "quest", id: "ready" });
  state().copyNodes();
  expect(state().pasteNodes()).toBe(true);
  const copied = quests()[1].recipes![0].inputs[0]!.textKey!;
  expect(copied).not.toBe(key);
  expect(state().lang.en_US[copied]).toBe("Ore");

  expect(quests()[1].recipes![0].textKey).not.toBe(textKey);
  expect(state().lang.en_US[quests()[1].recipes![0].textKey!]).toBe("Smelt");

  // Removing the recipe takes its unused text along.
  state().setRecipes("ready", [], {});
  expect("recipes" in quests()[0]).toBe(false);
  expect(state().lang.en_US[key]).toBeUndefined();
  expect(state().lang.en_US[copied]).toBe("Ore");
});

it("does the same for block pictures", () => {
  const titleKey = "tzgq.campaign.trail.quest.ready.structure.x";
  state().setStructures("ready", [{ size: [1, 1, 1], blockIds: ["minecraft:stone"], cells: [1], titleKey }], { en_US: { [titleKey]: "Kiln" } });
  state().select({ kind: "quest", id: "ready" });
  state().copyNodes();
  expect(state().pasteNodes()).toBe(true);
  const copied = quests().at(-1)!.structures![0].titleKey!;
  expect(copied).not.toBe(titleKey);
  state().setStructures("ready", [], {});
  expect("structures" in quests()[0]).toBe(false);
  expect(state().lang.en_US[titleKey]).toBeUndefined();
  expect(state().lang.en_US[copied]).toBe("Kiln");
});
