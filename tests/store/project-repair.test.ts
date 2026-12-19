import "fake-indexeddb/auto";
import { expect, it, vi } from "vitest";
import { useEditor } from "../../src/store/editorStore";
import { db } from "../../src/store/db";
import { repairProject } from "../../src/store/repairProject";
import { parseLocalDraft } from "../../src/schema/migrate";

const state = useEditor.getState;

async function damaged() {
  await state().createProject();
  const id = state().projectId!;
  const row = (await db.projects.get(id))!;
  row.config.campaigns[0].quests[0].rewards = [{
    id: "draw", type: "random", pool: [1, 2, 1e20].map(weight => ({
      weight, reward: { type: "xp", amount: 1, unit: "points" },
    })),
  }];
  await db.projects.put(row);
  return row;
}

it("repairs only after confirmation, including undo history, then saves and reopens", async () => {
  const row = await damaged();
  const { id, config, lang } = row;
  await db.sessions.put({ projectId: id, campaignId: "trail", chapterId: "start", pageId: "route",
    zoom: 1, panX: 0, panY: 0, preview: "derived", display: "graph", selection: null,
    historyIndex: 0, history: [{ config, lang }] });
  await state().selectProject(id);
  expect(state().corrupt).toBeTruthy();
  const { changes } = await repairProject(id);
  const field = "campaigns.0.quests.0.rewards.0.pool.2.weight";
  expect(changes).toEqual([field, "history.0.config." + field].map(path => ({
    path, before: String(1e20), after: 1_000_000,
  })));
  expect(await db.projects.get(id)).toEqual(row);
  expect((await repairProject(id, changes.slice(1))).saved).toBe(false);
  expect((await repairProject(id, changes)).saved).toBe(true);
  await state().selectProject(id);
  expect(state().corrupt).toBeNull();
  const quest = state().config.campaigns[0].quests[0];
  expect(quest.rewards[0]).toMatchObject({ pool: [{ weight: 1 }, { weight: 2 }, { weight: 1_000_000 }] });
  await state().updateQuest(quest.id, { x: quest.x + 1 });
  await vi.waitFor(() => expect(state().saveStates[id]).toBe("saved"));
  const saved = (await db.projects.get(id))!;
  expect(parseLocalDraft(saved.config).campaigns[0].quests[0].x).toBe(quest.x + 1);
  await state().selectProject(id);
  expect(state().corrupt).toBeNull();
  expect(state().config).toEqual(saved.config);
});

it("leaves unrelated failures untouched and allows switching or creating another project", async () => {
  const row = await damaged();
  row.config.campaigns[0].quests[0].id = "";
  await db.projects.put(row);
  await state().selectProject(row.id);
  await expect(repairProject(row.id)).rejects.toThrow();
  await state().createProject("other", "blank");
  const other = state().projectId!;
  await state().selectProject(row.id);
  expect(state().corrupt).toBeTruthy();
  await state().selectProject(other);
  expect(state().corrupt).toBeNull();
  expect(await db.projects.get(row.id)).toEqual(row);
});

it("clamps other invalid numbers and preserves valid legacy signed coordinates", async () => {
  const row = await damaged();
  row.config.campaigns[0].quests[0].conditions = [
    { id: "n", type: "nearby_block", blockId: "minecraft:stone", count: -4, radius: 99 },
    { id: "h", type: "reach_height", y: -12.5, direction: "above" },
    { id: "s", type: "enter_structure", structureId: "ms:ruin", radius: 1 },
  ];
  await db.projects.put(row);
  const { changes } = await repairProject(row.id);
  expect(changes.map(c => c.after).sort((a, b) => a-b)).toEqual([1,8,16,1_000_000]);
});

async function withBadHistory(historyIndex: number, onlyBad = false) {
  await state().createProject("history");
  const id = state().projectId!;
  const { config, lang } = (await db.projects.get(id))!;
  const entry = (itemId: string) => {
    const copy = structuredClone(config);
    copy.campaigns[0].quests[0].rewards = [{ id: "choice", type: "choice", options: [
      { type: "bundle", textKey: "tzgq.kit", items: [{ itemId, count: 1 }, { itemId: "minecraft:apple", count: 1 }] },
      { type: "xp", amount: 1, unit: "levels" },
    ] }];
    return { config: copy, lang };
  };
  const bad = [entry(""), entry("diamond")];
  await db.sessions.put({ projectId: id, campaignId: "trail", chapterId: "start", pageId: "route",
    zoom: 1, panX: 0, panY: 0, preview: "derived", display: "graph", selection: null,
    historyIndex, history: onlyBad ? bad : [entry("minecraft:stone"), ...bad, { config, lang }, entry("minecraft:iron_ingot")] });
  return { id, config };
}

it("discards only invalid snapshots and remaps the cursor without writing on open", async () => {
  const { id, config } = await withBadHistory(3);
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  try {
    await state().selectProject(id);
    expect(state().corrupt).toBeNull();
    expect(state().config).toEqual(config);
    expect(state().history).toHaveLength(3);
    expect(state().historyIndex).toBe(1);
    expect(warn).toHaveBeenCalled();
    expect((await db.sessions.get(id))!.history).toHaveLength(5);
    state().undo();
    expect(state().config.campaigns[0].quests[0].rewards[0]).toMatchObject({ id: "choice" });
    state().redo();
    expect(state().config).toEqual(config);
  } finally { warn.mockRestore(); }
});

it("keeps the project as the current state when the selected snapshot is invalid", async () => {
  const { id, config } = await withBadHistory(2);
  await state().selectProject(id);
  expect(state().corrupt).toBeNull();
  expect(state().historyIndex).toBe(1);
  expect(state().history).toHaveLength(3);
  expect(state().config).toEqual(config);
  expect(state().history[state().historyIndex].config).toEqual(config);
});

it("resets entirely invalid history and can repair it without modifying project data", async () => {
  const { id, config } = await withBadHistory(0, true);
  const row = await db.projects.get(id);
  await state().selectProject(id);
  expect(state().corrupt).toBeNull();
  expect(state().history).toHaveLength(1);
  expect(state().historyIndex).toBe(0);
  expect(state().config).toEqual(config);
  expect(await repairProject(id)).toEqual({ changes: [], saved: true });
  expect(await db.projects.get(id)).toEqual(row);
  expect(await db.sessions.get(id)).toMatchObject({ history: [], historyIndex: 0 });
});

it("rejects incomplete bundle changes before pushing undo history, including a lone blank ID", async () => {
  const { id } = await withBadHistory(3);
  const session = (await db.sessions.get(id))!;
  const [before, blank, bare, current] = session.history;
  await db.sessions.put({ ...session, history: [before, blank, current], historyIndex: 2 });
  await state().selectProject(id);
  expect(state().corrupt).toBeNull();
  const { config, history, historyIndex } = state();
  expect(history).toHaveLength(2);
  expect(historyIndex).toBe(1);
  for (const entry of [blank, bare]) {
    const { id, rewards } = entry.config.campaigns[0].quests[0];
    await state().updateQuest(id, { rewards });
    expect(state().config).toBe(config);
    expect(state().history).toBe(history);
    expect(state().historyIndex).toBe(historyIndex);
  }
});
