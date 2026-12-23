import { beforeEach, expect, it } from "vitest";
import { loadSampleConfig, sampleLang } from "../../src/schema/sample";
import { pageEdges } from "../../src/schema/edges";
import { pageNodes } from "../../src/schema/links";
import { questConfigSchema } from "../../src/schema/quest";
import { moveOutline } from "../../src/store/outline";
import { useEditor } from "../../src/store/editorStore";

const state = () => useEditor.getState();
const campaign = () => state().config.campaigns[0];
const quest = (id: string) => campaign().quests.find(entry => entry.id === id)!;
const here = () => pageNodes(campaign(), state().chapterId, state().pageId);
const lines = (chapterId = state().chapterId, pageId = state().pageId) => pageEdges(state().config, campaign().id, chapterId, pageId).map(edge => edge.from + ">" + edge.to);
const beyond = { chapterId: "beyond", pageId: "expedition" };

beforeEach(() => {
  const config = loadSampleConfig();
  for (const chapter of config.campaigns[0].chapters) for (const page of chapter.pages) Object.assign(page, { width: 900, height: 500 });
  useEditor.setState({ config, lang: sampleLang, projectId: null, campaignId: "trail", chapterId: "start", pageId: "route", clipboard: null, selection: null,
    skinId: "adrift", history: [{ config, lang: sampleLang }], historyIndex: 0 });
});

it("links a quest to another page and moves, resizes and reshapes only the link", () => {
  const before = quest("ready");
  expect(state().addLinks([before], beyond)).toBe(true);
  expect([state().chapterId, state().pageId]).toEqual(["beyond", "expedition"]);
  expect(here().map(node => node.id)).toContain("ready");
  expect(quest("ready").links).toHaveLength(1);
  // Once per page.
  expect(state().addLinks([before], beyond)).toBe(false);
  expect(state().addLinks([before], { chapterId: "start", pageId: "route" })).toBe(false);

  expect(state().moveQuest("ready", 400, 300)).toBe(true);
  state().select({ kind: "quest", id: "ready" });
  state().applyAppearancePreset({ name: "x", shape: "square", frameSize: 26 });
  void state().updateQuest("ready", { x: 420 });
  expect(quest("ready").links![0]).toEqual({ ...beyond, x: 420, y: 300, shape: "square", frameSize: 26 });
  expect(quest("ready")).toMatchObject({ x: before.x, y: before.y });
  expect(quest("ready").shape).toBe(before.shape);
  state().resizePage(950, 550, { x: 10, y: 20 });
  expect(quest("ready").links![0]).toMatchObject({ x: 430, y: 320 });
  expect(quest("ready").x).toBe(before.x);
  state().updateLink("ready", { hideUntilOriginal: true });
  expect(quest("ready").links![0].hideUntilOriginal).toBe(true);
  state().updateLink("ready", { hideUntilOriginal: undefined });
  expect("hideUntilOriginal" in quest("ready").links![0]).toBe(false);
  expect(questConfigSchema.safeParse(state().config).success).toBe(true);
});

it("treats lines to and from a link as the quest's own prerequisites", () => {
  state().addLinks([quest("ready")], beyond);
  state().addDep("ready", "wastes");
  expect(quest("wastes").deps).toContain("ready");
  expect(lines()).toContain("ready>wastes");
  // Both ends on the first page as well: the line shows on both, and goes from both.
  state().addLinks([quest("supplies")], beyond);
  expect(lines()).toContain("ready>supplies");
  state().removeDep("ready", "supplies");
  expect(lines()).not.toContain("ready>supplies");
  expect(lines("start", "route")).not.toContain("ready>supplies");
  expect(quest("supplies").deps).not.toContain("ready");
});

it("deletes a link without touching the quest, and a quest together with its links", () => {
  state().addLinks([quest("ready")], beyond);
  state().addDep("ready", "wastes");
  state().select({ kind: "quest", id: "ready" });
  state().deleteSelection();
  expect(quest("ready").links).toBeUndefined();
  expect(quest("wastes").deps).toContain("ready");
  expect(lines()).not.toContain("ready>wastes");
  state().undo();
  expect(quest("ready").links).toHaveLength(1);
  state().openPage("trail", "start", "route");
  state().select({ kind: "quest", id: "ready" });
  state().deleteSelection();
  expect(quest("ready")).toBeUndefined();
  expect(lines("beyond", "expedition").join()).not.toContain("ready");
  expect(state().placementMessage).toMatch(/1/);
});

it("pastes copies as links or as new quests, and drops links with their page", () => {
  state().select({ kind: "quests", ids: ["ready", "supplies"] });
  state().copyNodes();
  expect(state().linkable()).toEqual([]);
  state().openPage("trail", "beyond", "expedition");
  expect(state().linkable()).toHaveLength(2);
  expect(state().pasteLinks()).toBe(true);
  expect(lines()).toContain("ready>supplies");
  expect(state().linkable()).toEqual([]);
  const count = campaign().quests.length;
  state().copyNodes();
  expect(state().pasteNodes()).toBe(true);
  const copies = campaign().quests.slice(count);
  expect(copies.map(copy => [copy.chapterId, "links" in copy, "link" in copy])).toEqual([["beyond", false, false], ["beyond", false, false]]);
  state().rename("page", "expedition", "voyage");
  expect(quest("ready").links![0].pageId).toBe("voyage");
  state().deleteTreeEntry("chapter");
  expect(quest("ready").links).toBeUndefined();
});

it("carries links along with a moved page, and never across series", () => {
  state().addLinks([quest("ready")], beyond);
  const config = state().config;
  const within = moveOutline(config, { kind: "page", parent: "trail/beyond", id: "expedition" }, { kind: "chapter", parent: "trail", id: "start" }, "inside", [])!;
  const moved = within.config.campaigns[0].quests.find(entry => entry.id === "ready")!;
  expect(moved.links![0]).toMatchObject({ chapterId: "start", pageId: "expedition" });
  const other = config.campaigns[1].id;
  const cut = structuredClone(config);
  for (const entry of cut.campaigns[0].quests) { entry.deps = []; delete entry.reveal; }
  for (const chapter of cut.campaigns[0].chapters) { delete chapter.requires; for (const page of chapter.pages) delete page.edges; }
  const across = moveOutline(cut, { kind: "chapter", parent: "trail", id: "beyond" }, { kind: "campaign", parent: "", id: other }, "inside", [])!;
  expect(across.config.campaigns[0].quests.find(entry => entry.id === "ready")!.links).toBeUndefined();
  expect(questConfigSchema.safeParse(across.config).success).toBe(true);
});
