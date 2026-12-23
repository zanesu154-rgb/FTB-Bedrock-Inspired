import { describe, expect, it, vi } from "vitest";
import { closedRoutes } from "../../src/schema/exclusive";
import type { Campaign } from "../../src/schema/quest";
import { loadRuntime, mockContainer } from "./chest-harness";

type Node = { id: string; deps?: string[]; [key: string]: unknown };

function setup(quests: Node[], chapters: Record<string, unknown>[] = [{ id: "ch", order: 1 }], progressMode = "solo") {
  const properties = new Map<string, string>();
  const players: Record<string, any>[] = [];
  const world = {
    getDynamicProperty: (key: string) => properties.get(key),
    setDynamicProperty: (key: string, value?: string) => { if (value === undefined) properties.delete(key); else properties.set(key, value); },
    getAllPlayers: () => players,
  };
  const store = loadRuntime<Record<string, any>>("progress/store.js", [
    "createProgressSnapshot", "transact", "unlocked", "rollRepeatable", "markCondition", "conditionState", "recordFor", "scopeFor", "stateFor", "key", "write",
  ], { world });
  const prepared: any[] = quests.map(quest => ({ chapterId: "ch", depMode: "all", deps: [], rewards: [],
    conditions: [{ id: "c", type: "checkmark" }], titleKey: "t." + quest.id, ...quest }));
  const config = loadRuntime<{ indexCampaignEvents: (quests: unknown[], campaign?: unknown) => Record<string, unknown> }>(
    "config/index.js", ["indexCampaignEvents"], { config: { schemaVersion: 2, campaigns: [] } });
  const campaign: Record<string, any> = { id: "book", progressMode, chapters, quests: prepared,
    questsById: new Map(prepared.map(quest => [quest.id, quest])), successors: new Map(prepared.map(quest => [quest.id, [] as any[]])) };
  for (const quest of prepared) for (const dep of quest.deps) campaign.successors.get(dep)?.push(quest);
  Object.assign(campaign, config.indexCampaignEvents(prepared, campaign));
  const toasts: string[] = [];
  const conditions = loadRuntime<Record<string, any>>("conditions/index.js", ["creditEvent", "submit", "completeCondition", "inspect"], {
    world, ...store, autoClaim: vi.fn(), playQuestSound: vi.fn(),
    enqueueQuestToast: (_p: unknown, _c: unknown, quest: { id: string }) => { toasts.push(quest.id); return true; },
  });
  const addPlayer = (id: string, team?: string) => {
    const own = new Map<string, string>();
    const messages: any[] = [];
    const player = { id, isValid: true, messages, location: { x: 0, y: 80, z: 0 }, dimension: { id: "minecraft:overworld" },
      sendMessage: (message: unknown) => messages.push(message),
      getDynamicProperty: (key: string) => own.get(key),
      setDynamicProperty: (key: string, value?: string) => { if (value === undefined) own.delete(key); else own.set(key, value); },
      getComponent: () => ({ container: mockContainer(9) }) };
    if (team) {
      store.write(player, store.key("membership", campaign.id), { version: 1, teamId: team, revision: 1 });
      store.write(world, store.key("team_meta", campaign.id, team), { version: 1, id: team, name: team });
    }
    players.push(player);
    return player;
  };
  const player = addPlayer("p1", progressMode === "team" ? "team_1" : undefined);
  const scope = store.scopeFor(player, campaign);
  const quest = (id: string) => campaign.questsById.get(id);
  const snapshot = () => store.createProgressSnapshot(scope, campaign);
  const check = (id: string, by = player) => conditions.submit(by, campaign, store.scopeFor(by, campaign), quest(id), quest(id).conditions[0]);
  const closed = () => prepared.filter(entry => snapshot().closed(entry.id)).map(entry => entry.id);
  const state = (id: string) => store.stateFor(scope, campaign, quest(id));
  /** The editor's simulation must agree with the pack. */
  const mirrored = () => [...closedRoutes(campaign as unknown as Campaign, id => snapshot().complete(id)).quests].sort();
  return { store, conditions, campaign, player, addPlayer, scope, snapshot, check, closed, state, mirrored, toasts, quest };
}

const pick = (id: string, extra: Partial<Node> = {}): Node => ({ id, exclusiveGroup: "g", lockedProgress: "afterUnlock", ...extra });
const kill = { conditions: [{ id: "c", type: "kill", entityId: "minecraft:zombie", count: 1 }] };

describe("choose only one", () => {
  it("closes the other route and what follows it, but not where routes join", () => {
    const game = setup([{ id: "start" }, pick("a", { deps: ["start"] }), pick("b", { deps: ["start"] }),
      { id: "a2", deps: ["a"] }, { id: "b2", deps: ["b"] }, { id: "b3", deps: ["b2"] }, { id: "join", deps: ["a2", "b3"], depMode: "any" }]);
    expect(game.check("a")).toBe("unavailable");
    game.check("start");
    expect(game.closed()).toEqual([]);
    expect(game.check("a")).toBe("success");
    expect(game.closed()).toEqual(["b", "b2", "b3"]);
    expect(game.mirrored()).toEqual(["b", "b2", "b3"]);
    expect(game.state("b")).toBe("locked");
    expect(game.check("b")).toBe("unavailable");
    expect(game.player.messages).toEqual([{ translate: "tzgq.ui.route_chosen", with: { rawtext: [{ translate: "t.a" }] } }]);
    game.check("a2");
    expect(game.state("join")).toBe("active");
    expect(game.check("join")).toBe("success");
    // Later quests do not repeat the message.
    expect(game.player.messages).toHaveLength(1);
  });

  it("handles three routes, a second fork and count prerequisites", () => {
    const game = setup([pick("a"), pick("b"), pick("c"),
      { id: "a1", deps: ["a"], exclusiveGroup: "h" }, { id: "a2", deps: ["a"], exclusiveGroup: "h" },
      { id: "two", deps: ["a", "b", "a1"], depMode: "count", depCount: 2 }, { id: "lost", deps: ["a2", "b", "c"], depMode: "count", depCount: 2 }]);
    game.check("a");
    expect(game.closed()).toEqual(["b", "c", "lost"]);
    game.check("a1");
    expect(game.closed()).toEqual(["b", "c", "a2", "lost"]);
    expect(game.mirrored()).toEqual(["a2", "b", "c", "lost"]);
    expect(game.state("two")).toBe("active");
  });

  it("completes only the first of two routes that one kill satisfies", () => {
    const game = setup([pick("a", kill), pick("b", kill)]);
    expect(game.conditions.creditEvent(game.player, game.campaign, game.scope, "kill", "minecraft:zombie")).toBe(1);
    expect(game.snapshot().complete("a")).toBe(true);
    expect(game.snapshot().record("b").conditions).toEqual({});
    expect(game.toasts).toEqual(["a"]);
  });

  it("ignores progress on closed followers, whatever their setting", () => {
    const game = setup([pick("a"), pick("b"), { id: "b2", deps: ["b"], lockedProgress: "remember", ...kill }]);
    game.conditions.creditEvent(game.player, game.campaign, game.scope, "kill", "minecraft:zombie");
    expect(game.snapshot().record("b2").conditions.c.done).toBe(true);
    const other = setup([pick("a"), pick("b"), { id: "b2", deps: ["b"], lockedProgress: "remember", ...kill }]);
    other.check("a");
    other.conditions.creditEvent(other.player, other.campaign, other.scope, "kill", "minecraft:zombie");
    expect(other.snapshot().record("b2").conditions).toEqual({});
  });

  it("drops closed quests from the chapter total, and skips closed chapters", () => {
    const chapters = [{ id: "ch", order: 1 }, { id: "left", order: 2, requires: { quests: ["a"], mode: "all" } },
      { id: "right", order: 3, requires: { quests: ["b"], mode: "all" } }, { id: "end", order: 4, requires: { previousChapter: true } }];
    const game = setup([pick("a"), pick("b"), { id: "l", chapterId: "left" }, { id: "r", chapterId: "right" }, { id: "e", chapterId: "end" }], chapters);
    expect(game.snapshot().progress("ch")).toEqual({ done: 0, total: 2 });
    game.check("a");
    expect(game.snapshot().progress("ch")).toEqual({ done: 1, total: 1 });
    expect(game.closed()).toEqual(["b", "r"]);
    expect(game.mirrored()).toEqual(["b", "r"]);
    expect([game.snapshot().chapter("left"), game.snapshot().chapter("right"), game.snapshot().chapter("end")]).toEqual([true, false, false]);
    game.check("l");
    expect(game.snapshot().chapter("end")).toBe(true);
  });

  it("releases remembered quests in a chapter that a choice completes", () => {
    const chapters = [{ id: "ch", order: 1 }, { id: "next", order: 2, requires: { previousChapter: true } }];
    const game = setup([pick("a"), pick("b"), { id: "later", chapterId: "next", ...kill }], chapters);
    game.conditions.creditEvent(game.player, game.campaign, game.scope, "kill", "minecraft:zombie");
    expect(game.snapshot().complete("later")).toBe(false);
    game.check("a");
    expect(game.snapshot().complete("later")).toBe(true);
  });

  it("keeps both routes of an older save complete and closes only the rest", () => {
    const game = setup([pick("a"), pick("b"), pick("c"), { id: "b2", deps: ["b"] }]);
    for (const id of ["a", "b"]) game.store.write(game.player, game.store.key("solo", "book", id),
      { version: 1, revision: 1, complete: true, conditions: {}, rewards: {} });
    expect(game.closed()).toEqual(["c"]);
    expect(game.state("b")).toBe("complete");
    expect(game.state("b2")).toBe("active");
  });

  it("chooses for the whole team", () => {
    const game = setup([pick("a"), pick("b")], undefined, "team");
    const mate = game.addPlayer("p2", "team_1");
    const stranger = game.addPlayer("p3", "team_2");
    game.check("a");
    expect(mate.messages).toHaveLength(1);
    expect(stranger.messages).toHaveLength(0);
    expect(game.check("b", mate)).toBe("unavailable");
    expect(game.check("b", stranger)).toBe("success");
  });
});
