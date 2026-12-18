import { readFile } from "node:fs/promises";
import { expect, it } from "vitest";
import { useEditor } from "../../src/store/editorStore";
import { pageEdges } from "../../src/schema/edges";
import { loadSampleConfig, sampleLang } from "../../src/schema/sample";
import { WIDE_PAGE } from "../../src/editor/editGeometry";
import { buildPack } from "../../src/export/mcaddon";
import { newIdentity } from "../../src/store/progressMode";
import { prototypeSkin } from "../../src/skin/vanilla-icons";
import { loadTemplate } from "../helpers";

it("builds three chains and a cross on an explicit wide page, and exports the result", async () => {
  const config = loadSampleConfig();
  const state = useEditor.getState();
  useEditor.setState({ config, lang: sampleLang, projectId: null, campaignId: "trail", chapterId: "start", pageId: "route",
    history: [{ config, lang: sampleLang }], historyIndex: 0 });
  state.addPage();
  state.resizePage(WIDE_PAGE.width, WIDE_PAGE.height);
  expect(state.generateChain(1, "x", undefined, { x: 30, y: 80 })).toBe(true);
  const selected = () => {
    const selection = useEditor.getState().selection;
    if (selection?.kind !== "quest") throw new Error("Expected a selected node");
    return selection.id;
  };
  const chain = [selected()];
  for (let step = 0; step < 8; step++) {
    expect(state.generateChain(1, "x", selected())).toBe(true);
    chain.push(selected());
  }
  const hub = chain[4];
  expect(state.generateChain(1, "y", hub)).toBe(true);
  const down = selected();
  expect(state.generateChain(1, "x", undefined, { x: 190, y: 40 })).toBe(true);
  const up = selected();
  state.addDep(hub, up);
  expect(state.generateChain(5, "x", undefined, { x: 30, y: 154 })).toBe(true);
  expect(state.generateChain(5, "x", undefined, { x: 260, y: 175 })).toBe(true);
  const result = useEditor.getState();
  const edges = pageEdges(result.config, "trail", "start", result.pageId);
  expect(edges.filter((edge) => edge.from === hub).map(({ to }) => to)).toEqual([chain[5], down, up]);
  for (let index = 1; index < chain.length; index++) {
    const node = result.config.campaigns[0].quests.find(({ id }) => id === chain[index]);
    expect(node?.deps).toEqual([chain[index - 1]]);
    expect(edges).toContainEqual({ from: chain[index - 1], to: chain[index] });
  }
  const pack = await buildPack({
    config: result.config, lang: result.lang, identity: newIdentity(), skin: prototypeSkin(),
    template: loadTemplate(), loadFrame: (path) => readFile(`public/${path}`),
  });
  expect(pack.bytes.length).toBeGreaterThan(0);

  state.select({ kind: "quests", ids: chain.slice(0, 2) });
  state.copyNodes();
  expect(state.pasteNodes()).toBe(true);
  const pasted = useEditor.getState().selection;
  if (pasted?.kind !== "quests") throw new Error("Expected pasted nodes");
  const nodes = useEditor.getState().config.campaigns[0].quests.filter(({ id }) => pasted.ids.includes(id));
  expect(nodes[1].deps).toEqual([nodes[0].id]);
  state.undo();
  expect(useEditor.getState().config).toEqual(result.config);
  expect(state.pasteNodes(false)).toBe(true);
  const independent = useEditor.getState();
  if (independent.selection?.kind !== "quests") throw new Error("Expected pasted nodes");
  const independentIds = independent.selection.ids;
  expect(independent.config.campaigns[0].quests.filter(({ id }) => independentIds.includes(id)).map(node => node.deps)).toEqual([[], []]);
  expect(pageEdges(independent.config, "trail", "start", independent.pageId)).toEqual(edges);

});

it("places five tasks vertically at the requested spacing and rejects invalid steps atomically", () => {
  const config = loadSampleConfig();
  useEditor.setState({ config, lang: sampleLang, projectId: null, campaignId: "trail", chapterId: "start", pageId: "route",
    history: [{ config, lang: sampleLang }], historyIndex: 0 });
  const state = useEditor.getState();
  state.addPage();
  state.resizePage(320, 320);
  const before = useEditor.getState();
  const origin = { x: 48, y: 32 };
  for (const step of [33, 257, 43.5]) expect(state.generateChain(1, "y", undefined, origin, step)).toBe(false);
  expect(state.generateChain(5, "y", undefined, origin, 90)).toBe(false);
  expect(useEditor.getState().config).toBe(before.config);
  expect(state.generateChain(5, "y", undefined, origin, 52)).toBe(true);
  const after = useEditor.getState();
  const tasks = after.config.campaigns[0].quests.filter(q => q.pageId === after.pageId && q.chapterId === after.chapterId);
  expect(tasks.map(({ x, y }) => [x, y])).toEqual([32, 84, 136, 188, 240].map(y => [48, y]));
  expect(after.historyIndex).toBe(before.historyIndex + 1);
});
