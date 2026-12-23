import { expect, it } from "vitest";
import { loadSampleConfig, sampleLang } from "../../src/schema/sample";
import { useEditor } from "../../src/store/editorStore";

const state = () => useEditor.getState();
const groups = () => Object.fromEntries(state().config.campaigns[0].quests.flatMap(quest => quest.exclusiveGroup ? [[quest.id, quest.exclusiveGroup]] : []));

it("adds, copies, trims and undoes a choice as single steps", () => {
  const config = loadSampleConfig();
  const page = config.campaigns[0].chapters[0].pages[0];
  page.width = 900;
  page.height = 500;
  config.campaigns[0].quests = config.campaigns[0].quests.filter(quest => quest.id === "ready");
  page.edges = [];
  Object.assign(config.campaigns[0].quests[0], { x: 200, y: 200 });
  useEditor.setState({ config, lang: sampleLang, projectId: null, campaignId: "trail", chapterId: config.campaigns[0].chapters[0].id, pageId: page.id,
    history: [{ config, lang: sampleLang }], historyIndex: 0 });
  expect(state().addFork("ready", 40, 40)).toBe(true);
  const [, a, b] = state().config.campaigns[0].quests;
  expect([a.deps, b.deps]).toEqual([["ready"], ["ready"]]);
  expect([a.x, a.y, b.x, b.y]).toEqual([240, 160, 240, 240]);
  expect(a.conditions[0].type).toBe("checkmark");
  expect(groups()).toEqual({ [a.id]: "route_1", [b.id]: "route_1" });
  state().undo();
  expect(state().config.campaigns[0].quests).toHaveLength(1);
  state().redo();

  // Copying the pair makes a second choice; copying one of them does not.
  state().select({ kind: "quests", ids: [a.id, b.id] });
  state().copyNodes();
  expect(state().pasteNodes()).toBe(true);
  expect(Object.values(groups())).toEqual(["route_1", "route_1", "route_2", "route_2"]);
  state().select({ kind: "quest", id: a.id });
  state().copyNodes();
  state().pasteNodes();
  expect(Object.values(groups())).toHaveLength(4);
  expect(state().config.campaigns[0].quests).toHaveLength(6);

  // Deleting one of two leaves nothing to choose between.
  state().select({ kind: "quest", id: a.id });
  state().deleteSelection();
  expect(Object.values(groups())).toEqual(["route_2", "route_2"]);
  state().undo();
  expect(groups()[b.id]).toBe("route_1");

  state().setExclusive([a.id, b.id, "ready"]);
  expect(groups()).toMatchObject({ [a.id]: "route_3", [b.id]: "route_3", ready: "route_3" });
  state().setExclusive(["ready"], null);
  expect(groups().ready).toBeUndefined();
  expect(groups()[a.id]).toBe("route_3");
});
