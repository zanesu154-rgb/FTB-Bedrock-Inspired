import { expect, it } from "vitest";
import { pageEdges, exportedEdges } from "../../src/schema/edges";
import { parseConfig } from "../../src/schema/quest";
import { validate } from "../../src/schema/validate";
import { useEditor } from "../../src/store/editorStore";
import { context, loadSampleConfig } from "../helpers";

function setup() {
  const config = loadSampleConfig();
  const campaign = config.campaigns[0],
    chapter = campaign.chapters[0],
    page = chapter.pages[0];
  const ids = [campaign.id, chapter.id, page.id] as const;
  delete page.edges;
  page.width = 512;
  page.height = 320;
  const { lang } = context();
  useEditor.setState({
    config,
    lang,
    campaignId: campaign.id,
    chapterId: chapter.id,
    pageId: page.id,
    history: [{ config, lang }],
    historyIndex: 0,
    projectId: null,
  });
  const current = () => useEditor.getState().config;
  const edges = () => pageEdges(current(), ...ids);
  const index = edges().findIndex((e) => e.from === "ready" && e.to === "supplies");
  expect(index).toBeGreaterThanOrEqual(0);
  return {
    ...useEditor.getState(),
    current,
    edges,
    index,
    drawn: () => exportedEdges(current(), ...ids),
    target: () => current().campaigns[0].quests.find((q) => q.id === "supplies")!,
    issues: () => validate(current(), context()).filter((i) => i.code.startsWith("edge.")),
  };
}

it("preserves implicit edges on undo, independent visibility flags on paste and round trip", async () => {
  const s = setup();
  s.toggleEdge(s.index, "hidden");
  expect(s.target().deps).toEqual(["ready"]);
  expect(s.issues()).toContainEqual(expect.objectContaining({ code: "edge.allHidden", severity: "info" }));
  s.undo();
  expect(s.edges()[s.index].hidden).toBeUndefined();
  s.redo();
  await s.updateQuest("supplies", { hideIncomingEdges: true });
  s.toggleEdge(s.index, "hidden");
  expect(s.drawn().some((e) => e.to === "supplies")).toBe(false);
  s.toggleEdge(s.index, "hidden");
  s.select({ kind: "quests", ids: ["ready", "supplies"] });
  s.copyNodes();
  expect(s.pasteNodes()).toBe(true);
  const campaign = parseConfig(JSON.parse(JSON.stringify(s.current()))).campaigns[0];
  expect(campaign.quests.filter((q) => q.hideIncomingEdges)).toHaveLength(2);
  expect(s.edges().filter((e) => e.hidden)).toHaveLength(2);
  s.removeDep("ready", "supplies");
  s.addDep("ready", "supplies");
  expect(s.edges().find((e) => e.to === "supplies")?.hidden).toBeUndefined();
});

it("keeps decoration through dependency sync and copy, rejects cyclic conversion atomically", () => {
  const s = setup();
  s.toggleEdge(s.index, "decorative");
  expect(s.target().deps).toEqual([]);
  s.removeDep("ready", "supplies");
  expect(s.edges()[s.index].decorative).toBe(true);
  expect(s.issues()).toEqual([]);
  s.select({ kind: "quests", ids: ["ready", "supplies"] });
  s.copyNodes();
  expect(s.pasteNodes(false)).toBe(true);
  expect(s.edges().filter((e) => e.decorative)).toHaveLength(2);
  s.addDep("supplies", "ready");
  const previous = s.current();
  s.toggleEdge(s.index, "decorative");
  expect(s.current()).toBe(previous);
  expect(useEditor.getState().placementMessage).toBeTruthy();
  s.removeDep("supplies", "ready");
  s.toggleEdge(s.index, "decorative");
  expect(s.target().deps).toEqual(["ready"]);
  expect(s.edges()[s.index].decorative).toBeUndefined();
});

it("flags conflicting flags and retains a moved decoration without exporting it", async () => {
  const s = setup();
  s.toggleEdge(s.index, "decorative");
  const invalid = structuredClone(s.current());
  invalid.campaigns[0].chapters[0].pages[0].edges![s.index].hidden = true;
  expect(validate(invalid, context())).toContainEqual(expect.objectContaining({ severity: "error", code: "edge.flags" }));
  await s.updateQuest("supplies", { pageId: "other" });
  expect(s.edges()[s.index].decorative).toBe(true);
  expect(s.drawn().some((e) => e.decorative)).toBe(false);
  expect(s.issues()).toContainEqual(expect.objectContaining({ severity: "warning", code: "edge.illegal" }));
});
