import { expect, it, vi } from "vitest";
import { buildLayouts } from "../../src/export/layout";
import { parseConfig } from "../../src/schema/quest";
import { minimal } from "../helpers";
import { ItemStack, loadRuntime, mockContainer } from "./chest-harness";

it("conceals secret/hidden quest slots, hides connected edges, excludes optional claimable badge, and blocks showQuest", async () => {
  const config = parseConfig(minimal());
  const campaign = config.campaigns[0];
  const base = campaign.quests[0];
  campaign.chapters[0].pages[0].edges = undefined;
  campaign.quests = [
    { ...structuredClone(base), id: "a", deps: [], x: 40, y: 40 },
    { ...structuredClone(base), id: "b_secret", deps: ["a"], visibility: "secret", x: 90, y: 40 },
    { ...structuredClone(base), id: "c_hidden", deps: ["a"], visibility: "hidden", x: 90, y: 85 },
    { ...structuredClone(base), id: "d_opt", deps: [], optional: true, x: 40, y: 85, rewards: [{ id: "r1", type: "xp", amount: 5, unit: "points" }] },
  ];
  const built = await buildLayouts(config);
  const model = { ...campaign, questsById: new Map(campaign.quests.map(q => [q.id, q])) };
  const store = loadRuntime<{
    createProgressSnapshot: (scope: unknown, c: unknown, r: (s: unknown, q: { id: string }) => unknown) => unknown;
    questVisibility: (q: unknown, snap: unknown, page?: unknown) => string;
    requiredQuest: (q: { optional?: boolean }) => boolean;
  }>("progress/store.js", ["createProgressSnapshot", "questVisibility", "requiredQuest"], { world: {} });
  const { chestSlots } = loadRuntime<{
    chestSlots: (...args: unknown[]) => { action?: unknown; text?: string }[];
  }>("ui/chestSlots.js", ["chestSlots"], {});

  const scope = { id: "p1", parts: ["solo", campaign.id], revision: 0 };
  const snap = store.createProgressSnapshot(scope, model, (_: unknown, q: { id: string }) => ({
    complete: q.id === "d_opt", rewards: {}, revision: 0,
  }));
  const layout = (built.tree as Record<string, Record<string, Record<string, { token: string; actions: unknown[]; edges: unknown[] }>>>)[campaign.id][campaign.chapters[0].id][campaign.chapters[0].pages[0].id];
  const slots = chestSlots(
    layout,
    model.questsById,
    (q: { id: string }) => q.id === "d_opt" ? "claimable" : q.id === "a" ? "active" : "locked",
    () => "locked",
    () => ({ locked: false, progress: "0/3" }),
    store.requiredQuest,
    (q: unknown) => store.questVisibility(q, snap, campaign.chapters[0].pages[0]),
  );
  // Chapter 0 slot should NOT have |chapter_claimable| because only optional quest d_opt is claimable.
  expect(slots[1].text).toBe("|y:00|0/3");
  const secretSlot = slots.find(s => s.text?.includes("start_concealed_secret_"));
  const hiddenSlot = slots.find(s => s.text === "n|textures/tzgq/start_concealed_hidden");
  expect(secretSlot).toBeDefined();
  expect(secretSlot!.action).toBeUndefined();
  expect(hiddenSlot).toBeDefined();
  expect(hiddenSlot!.action).toBeUndefined();
  // Edge a -> c_hidden must be edge_hidden; edge a -> b_secret stays visible.
  expect(slots.filter(s => s.text === "textures/tzgq/edge_hidden")).toHaveLength(1);

  // Server-side showQuest refuses hidden and secret quests, allows visible quest.
  const container = mockContainer(500);
  const player = { id: "p1", getComponent: () => undefined };
  const runtime = loadRuntime<{
    showQuest: (view: { detail?: unknown }, questId: string, returnModal?: string, snapshot?: unknown) => void;
    openModal: (view: { modal?: { entries: { action: { id?: string }; text?: string; disabled?: boolean }[] } }, tag: string, returnTo?: string, snapshot?: unknown) => void;
  }>("ui/chest.js", ["showQuest", "openModal"], {
    ItemStack, campaigns: new Map([[campaign.id, model]]), layouts: built.tree, bookModals: built.modals, modalStart: built.modalStart,
    key: () => "prefs", scopeFor: () => scope, chapterForScope: () => true,
    createProgressSnapshot: store.createProgressSnapshot,
    questVisibility: store.questVisibility,
    requiredQuest: store.requiredQuest,
    stateFor: (_s: unknown, _c: unknown, q: { id: string }) => q.id === "a" ? "active" : "locked",
    dependencyState: () => "locked",
    inspect: vi.fn(), detailSlots: () => [], detailPageTag: (t: string) => t,
    recordFor: (_: unknown, q: { id: string }) => ({ complete: q.id === "d_opt", rewards: {}, revision: 0 }),
    progressRevision: () => 0,
  });
  const view = {
    player, campaign: model, scope, chapter: campaign.chapters[0], page: campaign.chapters[0].pages[0],
    container, slots: [{ text: "page:test" }], detail: undefined as unknown, modal: undefined as unknown,
  };
  runtime.showQuest(view, "b_secret", undefined, snap);
  expect(view.detail).toBeUndefined();
  runtime.showQuest(view, "c_hidden", undefined, snap);
  expect(view.detail).toBeUndefined();
  runtime.showQuest(view, "a", undefined, snap);
  expect(view.detail).toBeDefined();

  // List modal disables hidden and secret rows (quantity 1).
  runtime.openModal(view as never, `|modal:list:${campaign.id}:${campaign.chapters[0].id}|`, undefined, snap);
  const modal = view.modal as { entries: { action: { kind: string; id?: string }; offset: number; text?: string; disabled?: boolean }[] };
  const secretEntry = modal.entries.find(e => e.action.id === "b_secret")!;
  const hiddenEntry = modal.entries.find(e => e.action.id === "c_hidden")!;
  expect(secretEntry).toMatchObject({ text: "n|secret|", disabled: true });
  expect(hiddenEntry).toMatchObject({ text: "n|hidden|", disabled: true });
  expect(container.getItem(built.modalStart + secretEntry.offset)).toMatchObject({ amount: 1, nameTag: "n|secret|" });
  expect(container.getItem(built.modalStart + hiddenEntry.offset)).toMatchObject({ amount: 1, nameTag: "n|hidden|" });
});
