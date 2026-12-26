import { expect, it, vi } from "vitest";
import { ItemStack, loadRuntime, mockContainer } from "./chest-harness";

type Snapshot = {
  record: (id: string) => { revision: number; complete: boolean };
  chapter: (id: string) => boolean;
};

function setup() {
  const chapters = Array.from({ length: 10 }, (_, i) => ({
    id: `chapter_${i}`, pages: [{ id: "page" }],
    ...(i ? { requires: { previousChapter: true } } : {}),
  }));
  const quests = chapters.flatMap(chapter => Array.from({ length: 20 }, (_, i) => ({
    id: `${chapter.id}_${i}`, chapterId: chapter.id, deps: [], rewards: [], conditions: [],
  })));
  const quest = quests.at(-1)!;
  const chapter = chapters.at(-1)!;
  const campaign = { id: "trail", progressMode: "solo", chapters, quests, questsById: new Map(quests.map(q => [q.id, q])) };
  const complete = JSON.stringify({ version: 1, complete: true, revision: 0, rewards: {}, conditions: {} });
  const values = new Map(quests.map(q => [`tzgq:v1:solo:trail:${q.id}`, complete]));
  const owner = {
    getDynamicProperty: vi.fn((key: string) => values.get(key)),
    setDynamicProperty: (key: string, value: string) => values.set(key, value),
  };
  const world = { ...owner, getDynamicProperty: vi.fn((key: string) => key === "tzgq:v1:campaign:trail" ? '{"version":1,"mode":"solo"}' : undefined) };
  const scope = { id: "player", owner, parts: ["solo", "trail"] };
  const progress = loadRuntime<{
    chapterForScope: (...args: unknown[]) => boolean;
    createProgressSnapshot: (scope: unknown, campaign: unknown) => Snapshot;
    transact: (scope: unknown, campaign: unknown, quest: unknown, operation: (record: { complete: boolean }, save: () => void) => void) => void;
  } & Record<string, unknown>>("progress/store.js",
    ["key", "chapterForScope", "createProgressSnapshot", "progressRevision", "stateFor", "requiredQuest", "transact"], { world });
  const chapterForScope = vi.fn(progress.chapterForScope);
  const { chestSlots } = loadRuntime<{ chestSlots: unknown }>("ui/chestSlots.js", ["chestSlots"], {});
  const system = { currentTick: 0 };
  const player = { getComponent: () => undefined };
  const container = mockContainer(500);
  const actions = chapters.map(ch => ({ kind: "chapter", id: ch.id }));
  const view = { campaign, chapter, page: chapter.pages[0], player, scope, container, slots: [],
    detail: { id: "test", quest, start: 50 } };
  const detailPageTag = (page: string, id: string) => `${page}|detail:${id}|`;
  const runtime = loadRuntime<{
    refreshGraph: (view: unknown) => void;
    pollDetail: (view: unknown) => void;
    updateDetail: (view: unknown) => void;
  }>("ui/chest.js", ["refreshGraph", "pollDetail", "updateDetail"], {
    ...progress, chapterForScope, chestSlots, ItemStack, system, scopeFor: () => scope,
    layouts: { trail: { [chapter.id]: { page: { token: "trail/page", actions, edges: [] } } } },
    detailSlots: () => [], detailPageTag, dependencyState: () => "complete",
  });
  return { runtime, view, system, progress, quest, owner, chapterForScope };
}

it("reads each of 200 quest records at most once in a chained-chapter refresh", () => {
  const { runtime, view, owner } = setup();
  runtime.refreshGraph(view);
  const keys = owner.getDynamicProperty.mock.calls.map(([key]) => key);
  // One more read: the chapters an administrator locked or unlocked.
  expect(keys.filter(key => key.endsWith(":$chapters"))).toHaveLength(1);
  expect(keys).toHaveLength(201);
  expect(new Set(keys).size).toBe(keys.length);
});

it("checks stable detail eligibility once in 20 ticks and rechecks on a write from the same player", () => {
  const { runtime, view, system, progress, owner, chapterForScope } = setup();
  runtime.refreshGraph(view);
  runtime.updateDetail(view);
  chapterForScope.mockClear();
  for (let tick = 0; tick < 20; tick++) {
    system.currentTick = tick;
    runtime.pollDetail(view);
  }
  expect(chapterForScope).toHaveBeenCalledTimes(1);

  const otherWrapper = { ...view.scope, owner: { ...owner } };
  progress.transact(otherWrapper, view.campaign, view.detail.quest, (_, save) => save());
  runtime.pollDetail(view);
  expect(chapterForScope).toHaveBeenCalledTimes(12); // One permission check, then ten chapter rows and the initial check.
});

it("invalidates a cached chapter after a saved prerequisite record changes", () => {
  const { view, progress } = setup();
  const snapshot = progress.createProgressSnapshot(view.scope, view.campaign);
  expect(snapshot.chapter(view.chapter.id)).toBe(true);
  const first = view.campaign.quests[0];
  progress.transact(view.scope, view.campaign, first, (record, save) => { record.complete = false; save(); });
  expect(snapshot.record(first.id).complete).toBe(false);
  expect(snapshot.chapter(view.chapter.id)).toBe(false);
});

it("does not reread a quest between rewards, and reuses only the successfully saved revision", () => {
  const { view, progress, owner, quest } = setup();
  const { claim } = loadRuntime<{
    claim: (player: unknown, campaign: unknown, scope: unknown, quest: unknown, reward: unknown, snapshot: Snapshot) => string;
  }>("rewards/index.js", ["claim"], { transact: progress.transact });
  const player = { id: "player", addExperience: vi.fn() };
  const snapshot = progress.createProgressSnapshot(view.scope, view.campaign);
  expect(snapshot.record(quest.id).complete).toBe(true);
  for (const [id, tupleStatus] of [["first", "success"], ["second", "success"], ["first", "claimed"]]) {
    const reward = { id, type: "xp", unit: "points", amount: 1 };
    expect(claim(player, view.campaign, view.scope, quest, reward, snapshot)).toBe(tupleStatus);
  }
  expect(owner.getDynamicProperty).toHaveBeenCalledTimes(1);
  expect(player.addExperience).toHaveBeenCalledTimes(2);
  expect(snapshot.record(quest.id).revision).toBe(4);
});
