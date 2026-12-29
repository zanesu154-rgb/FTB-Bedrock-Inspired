import { describe, expect, it, vi } from "vitest";
import { loadRuntime } from "./chest-harness";

type Any = Record<string, any>;
const kill = (count = 3, entityId = "minecraft:zombie") => ({ id: "c", type: "kill", entityId, count });
const bread = { id: "r", type: "item", itemId: "minecraft:bread", count: 1 };

function setup(quests: Any[], { chapters = [{ id: "ch", order: 1 }], shared = new Map<string, unknown>(), build = "b1", mode = "solo", campaign: extra = {}, texts = {} }: Any = {}): Any & { edit(admin: any, id: string, change: (draft: Any) => void): string[] } {
  const players: any[] = [];
  const property = (map: Map<string, unknown>) => ({
    getDynamicProperty: (key: string) => map.get(key), getDynamicPropertyIds: () => [...map.keys()],
    setDynamicProperty: (key: string, value?: unknown) => { if (value === undefined) map.delete(key); else map.set(key, value); },
  });
  let loaded = () => {};
  const world = { ...property(shared), getAllPlayers: () => players, afterEvents: { worldLoad: { subscribe: (job: () => void) => { loaded = job; } } } };
  const store = loadRuntime<Any>("progress/store.js", ["createProgressSnapshot", "transact", "unlocked", "rollRepeatable", "markCondition", "conditionState",
    "recordFor", "scopeFor", "stateFor", "key", "write", "touchProgress", "progressRevision", "chapterUnlocked", "keepMissedRewards"], { world });
  const config = { schemaVersion: 2, campaigns: [{ id: "book", titleKey: "t", progressMode: mode, chapters, ...extra,
    quests: quests.map(quest => ({ chapterId: chapters[0].id, deps: [], depMode: "all", titleKey: "t." + quest.id, conditions: [kill()], rewards: [bread], ...structuredClone(quest) })) }] };
  const { campaigns, indexCampaignEvents } = loadRuntime<Any>("config/index.js", ["campaigns", "indexCampaignEvents"], { config });
  const toasts: string[] = [], claimed: string[] = [];
  const conditions = loadRuntime<Any>("conditions/index.js", ["creditEvent", "inspect", "submit", "settleEdited"], {
    world, ...store, playQuestSound: vi.fn(), autoClaim: (_p: unknown, _c: unknown, _s: unknown, quest: Any) => { if (quest.autoClaim) claimed.push(quest.id); },
    enqueueQuestToast: (_p: unknown, _c: unknown, quest: Any) => { toasts.push(quest.id); return true; } });
  const edits = loadRuntime<Any>("edit/store.js", ["storeDraft", "draftOf", "draftProblems", "dropEdit", "loadEdits", "editVersion", "editOf", "oldChanges", "keepOldChanges", "takeNewPack", "goalEditing"],
    { world, campaigns, indexCampaignEvents, bookPrint: build, questPrints: { book: { a: "p1" } }, questTexts: { en_US: { book: texts } }, ...store });
  const types = { get: (id: string) => id.startsWith("minecraft:") ? {} : undefined };
  const closed = vi.fn();
  const api = loadRuntime<Any>("edit/index.js", ["saveEdit", "restoreQuest", "useNewPack", "settlePlayer", "mayEdit"], { world, campaigns, ...store, ...conditions, ...edits,
    BlockTypes: types, ItemTypes: types, EntityTypes: types, CommandPermissionLevel: { GameDirectors: 1 }, invalidateQuestBook: closed });
  loaded();
  const campaign = campaigns.get("book");
  const quest = (id: string) => campaign.questsById.get(id);
  const join = (id: string, level = 0, saved = new Map<string, unknown>()) => {
    const player = { id, name: id, isValid: true, typeId: "minecraft:player", commandPermissionLevel: level, saved, ...property(saved),
      dimension: { id: "minecraft:overworld" }, location: { x: 0, y: 0, z: 0 }, sendMessage: vi.fn(),
      getComponent: () => ({ container: { size: 0, getItem: () => undefined } }) };
    players.push(player);
    api.settlePlayer(player);
    return player;
  };
  const record = (player: any, id: string) => store.recordFor(store.scopeFor(player, campaign), quest(id));
  return { ...edits, ...api, campaign, quest, join, shared, toasts, claimed, closed, players, record, store,
    leave: (player: any) => { players.splice(players.indexOf(player), 1); },
    state: (player: any, id: string) => store.stateFor(store.scopeFor(player, campaign), campaign, quest(id)),
    set: (player: any, id: string, value: Any) => store.write(player, store.key("solo", "book", id), { version: 1, revision: 1, complete: false, conditions: {}, rewards: {}, ...value }),
    kill: (player: any, times = 1, type = "minecraft:zombie") => { for (let i = 0; i < times; i++) conditions.creditEvent(player, campaign, store.scopeFor(player, campaign), "kill", type); },
    edit(admin: any, id: string, change: (draft: Any) => void) {
      const draft = edits.draftOf(quest(id));
      change(draft);
      return api.saveEdit(admin, campaign, quest(id), draft, edits.editVersion(quest(id))).map((entry: Any) => entry.code);
    },
  };
}
const raw = (game: Any, id: string) => JSON.parse(game.shared.get("tzgq:e1:book:" + id));

describe("what is stored", () => {
  it("keeps only the differences, and nothing once they are gone", () => {
    const game = setup([{ id: "a", conditions: [kill(), { id: "d", type: "checkmark" }] }]), admin = game.join("op", 1);
    expect(game.edit(admin, "a", () => {})).toEqual([]);
    expect(game.shared.has("tzgq:e1:book:a")).toBe(false);
    expect(game.edit(admin, "a", draft => { draft.title = " Hunt "; draft.conditions[0].count = 5; draft.optional = true; })).toEqual([]);
    expect(raw(game, "a")).toEqual({ v: 1, build: "b1", base: "p1", title: "Hunt", conditions: [{ id: "c", count: 5 }, { id: "d" }], optional: true });
    game.edit(admin, "a", draft => { delete draft.title; draft.conditions[0].count = 3; draft.optional = false; });
    expect(game.shared.has("tzgq:e1:book:a")).toBe(false);
    expect(game.quest("a")).not.toHaveProperty("edited");
    expect(game.quest("a")).not.toHaveProperty("optional");
  });

  it("gives a goal about something else a new ID, and the old one back when it returns", () => {
    const game = setup([{ id: "a" }]), admin = game.join("op", 1);
    game.kill(admin, 2);
    game.edit(admin, "a", draft => { draft.conditions[0].entityId = "minecraft:llama"; });
    const [goal] = game.quest("a").conditions;
    expect(goal).toMatchObject({ type: "kill", entityId: "minecraft:llama", count: 3 });
    expect(goal.id).toMatch(/^e[a-z0-9]{1,6}$/);
    game.kill(admin, 1);
    game.kill(admin, 1, "minecraft:llama");
    expect(game.record(admin, "a").conditions[goal.id].count).toBe(1);
    game.edit(admin, "a", draft => { draft.conditions[0].count = 4; });
    expect(game.quest("a").conditions[0].id).toBe(goal.id);
    game.edit(admin, "a", draft => { Object.assign(draft.conditions[0], { entityId: "minecraft:zombie", count: 3 }); });
    expect(game.shared.has("tzgq:e1:book:a")).toBe(false);
    game.kill(admin, 1);
    expect(game.state(admin, "a")).toBe("claimable");
  });

  it("is read again after a restart, with goals the web editor made kept as they are", () => {
    const complex = { ...kill(), when: { time: "night" } };
    const first = setup([{ id: "a", conditions: [complex, { id: "h", type: "reach_height", y: 5, direction: "above" }] }]), admin = first.join("op", 1);
    expect(first.goalEditing(complex)).toBe("count");
    expect(first.edit(admin, "a", draft => { draft.conditions[0].entityId = "minecraft:cow"; })).toEqual(["goal_kind"]);
    expect(first.edit(admin, "a", draft => { draft.conditions[1].y = 9; })).toEqual(["goal_kind"]);
    expect(first.edit(admin, "a", draft => { draft.conditions[0].count = 1; draft.conditions.push({ type: "checkmark" }); })).toEqual([]);
    const later = setup([{ id: "a", conditions: [complex, { id: "h", type: "reach_height", y: 70, direction: "above" }] }], { shared: first.shared, build: "b2" });
    expect(later.oldChanges()).toBe(1);
    expect(later.quest("a").conditions).toMatchObject([{ id: "c", count: 1, when: { time: "night" } }, { id: "h", y: 70 }, { type: "checkmark" }]);
    // Quests and goals a newer pack no longer has.
    const smaller = setup([{ id: "a", conditions: [kill(7)].map(goal => ({ ...goal, id: "x" })) }], { shared: new Map([["tzgq:e1:book:a", JSON.stringify({ v: 1, build: "b1", conditions: [{ id: "c" }], rewards: [{ id: "gone" }], deps: ["old"], depMode: "count", depCount: 1 })]]) });
    expect(smaller.quest("a")).toMatchObject({ conditions: [{ id: "x", count: 7 }], rewards: [bread], deps: [], depMode: "all" });
  });

  it("skips content it cannot read", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const game = setup([{ id: "a" }, { id: "b" }], { shared: new Map([["tzgq:e1:book:a", "{"], ["tzgq:e1:book:b", '{"v":1,"optional":true}']]) });
    expect(game.quest("a").conditions).toEqual([kill()]);
    expect(game.quest("b").optional).toBe(true);
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });
});

describe("checks", () => {
  const problems = (change: (draft: Any) => void, quests: Any[] = [{ id: "a" }, { id: "b", deps: ["a"] }, { id: "c", deps: ["b"] }], id = "a", options: Any = {}) => {
    const game = setup(quests, options);
    const result = game.edit(game.join("op", 1), id, change);
    if (result.length) expect([...game.shared.keys()]).toEqual([]);
    return result;
  };
  it.each<[string, (draft: Any) => void, string[]]>([
    ["an empty name", draft => { draft.title = "  "; }, ["title_empty"]],
    ["a long name", draft => { draft.title = "字".repeat(81); }, ["title_long"]],
    ["a long description", draft => { draft.about = "字".repeat(321); }, ["about_long"]],
    ["no goals", draft => { draft.conditions = []; }, ["goals_empty"]],
    ["13 goals", draft => { for (let i = 0; i < 12; i++) draft.conditions.push({ type: "checkmark" }); }, ["goals_many"]],
    ["13 rewards", draft => { for (let i = 0; i < 12; i++) draft.rewards.push({ type: "xp", unit: "levels", amount: 1 }); }, ["rewards_many"]],
    ["a count of zero", draft => { draft.conditions[0].count = 0; }, ["goal_count"]],
    ["an unknown entity", draft => { draft.conditions[0].entityId = "x:y"; }, ["goal_target"]],
    ["no entity yet", draft => { draft.conditions.push({ type: "kill", count: 1 }); }, ["goal_target"]],
    ["a bad range", draft => { draft.rewards[0].count = "5-2"; }, ["reward_count"]],
    ["a good range", draft => { draft.rewards[0].count = "2-5"; }, []],
    ["an unknown item", draft => { draft.rewards[0].itemId = "x:y"; }, ["reward_target"]],
    ["a command", draft => { draft.rewards.push({ type: "command", command: "op @s" }); }, ["reward_kind"]],
    ["itself before it", draft => { draft.deps = ["a"]; }, ["deps_wrong"]],
    ["a circle", draft => { draft.deps = ["c"]; }, ["deps_circle"]],
    ["too many needed", draft => { draft.deps = ["b"]; draft.depMode = "count"; draft.depCount = 2; }, ["deps_count"]],
    ["no cooldown", draft => { draft.repeatable = { cooldownSec: 0 }; }, ["cooldown"]],
  ])("finds %s", (_name, change, expected) => expect(problems(change)).toEqual(expected));

  it("finds a circle through a chapter, but not one that another way avoids", () => {
    const chapters = [{ id: "ch", order: 1 }, { id: "next", order: 2, requires: { previousChapter: true } }];
    const quests = [{ id: "a" }, { id: "z" }, { id: "n", chapterId: "next" }];
    expect(problems(draft => { draft.deps = ["n"]; }, quests, "a", { chapters })).toEqual(["deps_circle"]);
    expect(problems(draft => { draft.deps = ["n", "z"]; draft.depMode = "any"; }, quests, "a", { chapters })).toEqual([]);
  });

  it("lets a quest that already has more entries be saved", () => {
    const many = Array.from({ length: 14 }, (_, index) => ({ id: "k" + index, type: "checkmark" }));
    expect(problems(draft => { draft.title = "x"; }, [{ id: "a", conditions: many }])).toEqual([]);
    expect(problems(draft => { draft.conditions.push({ type: "checkmark" }); }, [{ id: "a", conditions: many }])).toEqual(["goals_many"]);
  });

  it("asks for the permission at every save, and notices somebody faster", () => {
    const game = setup([{ id: "a" }]), one = game.join("one", 1), two = game.join("two", 1);
    const draft = game.draftOf(game.quest("a")), version = game.editVersion(game.quest("a"));
    game.edit(two, "a", (other: Any) => { other.title = "two"; });
    draft.title = "one";
    expect(game.saveEdit(one, game.campaign, game.quest("a"), draft, version)).toEqual([{ code: "stale" }]);
    one.commandPermissionLevel = 0;
    expect(game.saveEdit(one, game.campaign, game.quest("a"), draft, version)).toEqual([{ code: "no_permission" }]);
    expect(raw(game, "a").title).toBe("two");
    expect(game.restoreQuest(two, game.campaign, game.quest("a"))).toEqual([]);
    expect([...game.shared.keys()].filter(key => key.startsWith("tzgq:e1"))).toEqual([]);
  });
});

describe("progress", () => {
  it("finishes a goal that was lowered to what is done, also for players who were away", () => {
    const game = setup([{ id: "a" }, { id: "b", deps: ["a"] }]), admin = game.join("op", 1), away = game.join("away");
    game.kill(admin, 2);
    game.kill(away, 2);
    game.leave(away);
    game.edit(admin, "a", draft => { draft.conditions[0].count = 2; });
    expect(game.state(admin, "a")).toBe("claimable");
    expect(game.toasts).toEqual(["a"]);
    const back = game.join("away", 0, away.saved);
    expect([game.state(back, "a"), game.state(back, "b")]).toEqual(["claimable", "active"]);
    expect(game.toasts).toEqual(["a", "a"]);
  });

  it("asks for more when a goal is raised, but not for items that were handed over", () => {
    const game = setup([{ id: "a", conditions: [kill(2), { id: "s", type: "collect", itemId: "minecraft:dirt", count: 2, consume: true }, { id: "k", type: "checkmark" }] }]);
    const admin = game.join("op", 1);
    game.kill(admin, 2);
    game.set(admin, "a", { conditions: { c: { count: 2, done: true }, s: { count: 2, done: true } } });
    game.edit(admin, "a", draft => { draft.conditions[0].count = 5; draft.conditions[1].count = 9; });
    expect(game.record(admin, "a").conditions).toEqual({ c: { count: 2, done: false }, s: { count: 2, done: true } });
  });

  it("completes a quest when the last open goal is removed", () => {
    const game = setup([{ id: "a", conditions: [kill(1), { id: "k", type: "checkmark" }] }]), admin = game.join("op", 1);
    game.kill(admin, 1);
    game.edit(admin, "a", draft => { draft.conditions.pop(); });
    expect(game.state(admin, "a")).toBe("claimable");
  });

  it("leaves finished quests alone", () => {
    const game = setup([{ id: "a" }, { id: "b" }]), admin = game.join("op", 1);
    game.set(admin, "a", { complete: true, claimedAt: 5, conditions: { c: { count: 3, done: true } }, rewards: { r: { state: "claimed" } } });
    game.set(admin, "b", { complete: true, conditions: { c: { count: 3, done: true } } });
    for (const id of ["a", "b"]) game.edit(admin, id, draft => {
      draft.conditions[0].count = 50;
      draft.conditions.push({ type: "checkmark" });
      draft.rewards.push({ type: "xp", unit: "levels", amount: 5 });
    });
    // Nothing more for whoever took everything. Whoever did not gets the new list.
    expect([game.state(admin, "a"), game.state(admin, "b")]).toEqual(["complete", "claimable"]);
    expect(Object.values(game.record(admin, "a").conditions).every((entry: any) => entry.done)).toBe(true);
    expect(game.toasts).toEqual([]);
    // Another item under the same reward cannot be taken a second time.
    game.edit(admin, "a", draft => { draft.rewards[0].itemId = "minecraft:cake"; });
    expect(game.quest("a").rewards[0]).toEqual({ id: "r", type: "item", itemId: "minecraft:cake", count: 1 });
    expect(game.state(admin, "a")).toBe("complete");
  });

  it("tells who had taken everything before a reward was added from who had not", () => {
    const game = setup([{ id: "a" }]), admin = game.join("op", 1), early = game.join("early"), late = game.join("late");
    const stored = (player: any) => JSON.parse(player.saved.get(game.store.key("solo", "book", "a")));
    game.set(early, "a", { complete: true, claimedAt: 5, conditions: { c: { count: 3, done: true } }, rewards: { r: { state: "claimed" } } });
    game.edit(admin, "a", draft => { draft.rewards.push({ type: "xp", unit: "levels", amount: 5 }); });
    const added = game.quest("a").rewards[1].id;
    // Written down at once: a pack without editing has to know it as well.
    expect(stored(early).rewards).toEqual({ r: { state: "claimed" }, [added]: { state: "claimed" } });
    // Finished with both rewards to take, only the first one taken: the second one is still there, also after joining again.
    game.kill(late, 3);
    game.set(late, "a", { ...stored(late), rewards: { r: { state: "claimed" } } });
    game.leave(late);
    const back = game.join("late", 0, late.saved);
    expect(game.state(back, "a")).toBe("claimable");
    expect(game.record(back, "a").rewards).toEqual({ r: { state: "claimed" } });
    expect(stored(back).rewards).toEqual({ r: { state: "claimed" } });
    // Who was away gets the note with the next visit.
    const away = game.join("away", 0, new Map([[game.store.key("solo", "book", "a"), JSON.stringify({ version: 1, revision: 1, complete: true, claimedAt: 5, conditions: {}, rewards: { r: { state: "claimed" } } })]]));
    expect(stored(away).rewards[added]).toEqual({ state: "claimed" });
  });

  it("gives an added reward by itself, and keeps what was taken in a pack without editing", () => {
    for (const order of [[0, 1], [1, 0]]) {
      const game = setup([{ id: "a", rewards: [{ id: "r", type: "xp", unit: "points", amount: 1 }] }]), admin = game.join("op", 1);
      const rewards = loadRuntime<Any>("rewards/index.js", ["claim"], { ...game.store, playQuestSound: vi.fn(), layouts: {}, inventory: vi.fn(), ItemStack: vi.fn(), originalOf: vi.fn() });
      game.edit(admin, "a", draft => { draft.rewards.push({ type: "xp", unit: "levels", amount: 5 }); });
      Object.assign(admin, { addExperience: vi.fn(), addLevels: vi.fn() });
      game.kill(admin, 3);
      const quest = game.quest("a"), scope = game.store.scopeFor(admin, game.campaign);
      const take = (index: number) => rewards.claim(admin, game.campaign, scope, quest, quest.rewards[index]);
      expect(take(order[0])).toBe("success");
      expect([admin.addExperience.mock.calls.length, admin.addLevels.mock.calls.length]).toEqual(order[0] ? [0, 1] : [1, 0]);
      expect(game.state(admin, "a")).toBe("claimable");
      expect(Object.keys(game.record(admin, "a").rewards)).toEqual([quest.rewards[order[0]].id]);
      expect(take(order[1])).toBe("success");
      expect([admin.addExperience.mock.calls.length, admin.addLevels.mock.calls.length]).toEqual([1, 1]);
      expect(game.state(admin, "a")).toBe("complete");
      // Everything taken, then one more reward: nothing to take here or in the exported pack.
      game.edit(admin, "a", draft => { draft.rewards.push({ type: "xp", unit: "points", amount: 9 }); });
      const { conditions, rewards: all } = structuredClone(game.quest("a"));
      const plain = setup([{ id: "a", conditions, rewards: all }]);
      expect(plain.state(plain.join("op", 0, admin.saved), "a")).toBe("complete");
    }
  });

  it("lets a waiting quest go when nothing is in front of it any more", () => {
    const game = setup([{ id: "a", conditions: [{ id: "k", type: "checkmark" }] }, { id: "b", deps: ["a"], lockedProgress: "remember" }, { id: "c", deps: ["b"], conditions: [{ id: "k", type: "checkmark" }] }]);
    const admin = game.join("op", 1);
    game.kill(admin, 3);
    expect(game.state(admin, "b")).toBe("locked");
    game.edit(admin, "b", draft => { draft.deps = []; draft.autoClaim = true; });
    expect([game.state(admin, "b"), game.state(admin, "c")]).toEqual(["claimable", "active"]);
    expect(game.claimed).toEqual(["b"]);
    expect(game.campaign.successors.get("a")).toBeUndefined();
  });

  it("does not finish early what now follows a choice", () => {
    const game = setup([{ id: "a", exclusiveGroup: "g", lockedProgress: "afterUnlock" }, { id: "b", exclusiveGroup: "g", lockedProgress: "afterUnlock" }, { id: "c" }, { id: "d", deps: ["c"] }]);
    const admin = game.join("op", 1);
    game.edit(admin, "c", draft => { draft.deps = ["a"]; });
    expect([game.quest("c").lockedProgress, game.quest("d").lockedProgress]).toEqual(["remember", "remember"]);
    game.edit(admin, "c", draft => { draft.deps = []; });
    expect(["c", "d"].map(id => "lockedProgress" in game.quest(id))).toEqual([false, false]);
  });

  it("closes open books and tells whatever remembers the progress", () => {
    const game = setup([{ id: "a" }]), admin = game.join("op", 1), other = game.join("p");
    const scope = game.store.scopeFor(other, game.campaign), before = game.store.progressRevision(scope);
    game.edit(admin, "a", draft => { draft.title = "x"; });
    expect(game.closed.mock.calls.flat()).toEqual(["op", "p"]);
    expect(game.store.progressRevision(scope)).toBeGreaterThan(before);
  });
});

describe("after an update of the pack", () => {
  const gift = { type: "xp", unit: "levels", amount: 2 };

  it("forgets changes that the new pack contains, and gives nobody a reward twice", () => {
    const first = setup([{ id: "a" }, { id: "b" }], { mode: "team" }), admin = first.join("op", 1);
    first.edit(admin, "a", draft => { draft.title = "Hunt"; draft.conditions[0].count = 2; draft.rewards.push(gift); });
    first.edit(admin, "b", draft => { draft.optional = true; });
    const { conditions, rewards } = structuredClone(first.quest("a"));
    // The web editor merged one of the two.
    const later = setup([{ id: "a", conditions, rewards }, { id: "b" }], { shared: first.shared, build: "b2", texts: { a: ["Hunt", ""] } });
    expect(later.editOf(later.quest("a"))).toBeUndefined();
    expect(later.quest("a")).not.toHaveProperty("edited");
    expect(later.quest("b").optional).toBe(true);
    expect(later.oldChanges()).toBe(1);
    const added = rewards[1].id;
    expect(raw(later, "a")).toEqual({ v: 1, added: [added] });
    // One had taken everything long ago, one still has everything to take, one had enough for the lower count.
    const solo = setup([{ id: "a", conditions, rewards }], { shared: later.shared, build: "b2", texts: { a: ["Hunt", ""] } });
    const saved = (value: Any) => new Map<string, unknown>([[solo.store.key("solo", "book", "a"), JSON.stringify({ version: 1, revision: 1, complete: false, conditions: {}, rewards: {}, ...value })]]);
    const done = solo.join("done", 0, saved({ complete: true, claimedAt: 5, conditions: { c: { count: 3, done: true } }, rewards: { r: { state: "claimed" } } }));
    expect(solo.record(done, "a").rewards[added]).toEqual({ state: "claimed" });
    const open = solo.join("open", 0, saved({ complete: true, conditions: { c: { count: 3, done: true } } }));
    expect(solo.record(open, "a").rewards).toEqual({});
    const half = solo.join("half", 0, saved({ conditions: { c: { count: 2, done: false } } }));
    expect(solo.record(half, "a").complete).toBe(true);
    // Another change of the quest keeps the note, and so does taking it back.
    const op = solo.join("op2", 1);
    solo.edit(op, "a", draft => { draft.optional = true; });
    expect(raw(solo, "a")).toMatchObject({ optional: true, added: [added] });
    solo.restoreQuest(op, solo.campaign, solo.quest("a"));
    expect(raw(solo, "a")).toEqual({ v: 1, added: [added] });
  });

  it("asks once, and either keeps everything or takes the new pack", () => {
    const first = setup([{ id: "a" }, { id: "b" }]), admin = first.join("op", 1);
    first.edit(admin, "a", draft => { draft.title = "Hunt"; });
    first.edit(admin, "b", draft => { draft.deps = ["a"]; });
    expect(first.oldChanges()).toBe(0);
    const kept = setup([{ id: "a" }, { id: "b" }], { shared: new Map(first.shared), build: "b2" });
    expect(kept.oldChanges()).toBe(2);
    kept.keepOldChanges();
    expect(kept.oldChanges()).toBe(0);
    expect(kept.quest("a").titleKey).toBe("Hunt");
    expect(setup([{ id: "a" }], { shared: kept.shared, build: "b3" }).oldChanges()).toBe(1);

    const shared = new Map(first.shared).set("tzgq:e1:book:gone", '{"v":1,"title":"x"}').set("other", "x");
    const taken = setup([{ id: "a" }, { id: "b" }], { shared, build: "b2" }), player = taken.join("p"), op = taken.join("op", 1);
    expect(taken.useNewPack(player)).toEqual([{ code: "no_permission" }]);
    expect(taken.useNewPack(op)).toEqual([]);
    expect([taken.quest("a").titleKey, taken.quest("b").deps, taken.oldChanges()]).toEqual(["t.a", [], 0]);
    expect(taken.closed).toHaveBeenCalledWith("p");
    expect(taken.state(player, "b")).toBe("active");
    expect([shared.has("tzgq:e1:book:gone"), shared.get("other")]).toEqual([false, "x"]);
    expect(setup([{ id: "a" }, { id: "b" }], { shared, build: "b2" }).quest("a").titleKey).toBe("t.a");
  });
});
