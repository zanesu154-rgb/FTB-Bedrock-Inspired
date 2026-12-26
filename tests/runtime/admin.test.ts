import { describe, expect, it, vi } from "vitest";
import { loadRuntime, mockContainer } from "./chest-harness";

type Node = { id: string; [key: string]: unknown };
const KEYS = ["changeQuest", "applyState", "findTarget", "resultMessage"];

function setup(quests: Node[], { chapters = [{ id: "ch", order: 1 }], mode = "solo" }: { chapters?: Record<string, unknown>[]; mode?: string } = {}) {
  const shared = new Map<string, unknown>();
  const players: any[] = [];
  const property = (map: Map<string, unknown>) => ({
    getDynamicProperty: (key: string) => map.get(key),
    setDynamicProperty: (key: string, value?: unknown) => { if (value === undefined) map.delete(key); else map.set(key, value); },
  });
  const world = { ...property(shared), getAllPlayers: () => players };
  const ticks: (() => void)[] = [];
  const system = { run: (job: () => void) => ticks.push(job) };
  const store = loadRuntime<Record<string, any>>("progress/store.js", [
    "createProgressSnapshot", "transact", "unlocked", "rollRepeatable", "markCondition", "conditionState", "recordFor", "scopeFor", "stateFor", "key", "write",
    "closedByRoute", "forceChapter", "hasPendingIntent", "chapterForScope", "cooldownRemainingMs", "hasEverCompleted",
  ], { world });
  const all: any[] = quests.map(quest => ({ chapterId: "ch", depMode: "all", deps: [], titleKey: "t." + quest.id,
    rewards: [{ id: "r", type: "item", itemId: "minecraft:diamond", count: 1 }],
    conditions: [{ id: "c", type: "kill", entityId: "minecraft:zombie", count: 3 }], ...quest }));
  const { indexCampaignEvents } = loadRuntime<Record<string, any>>("config/index.js", ["indexCampaignEvents"], { config: { schemaVersion: 2, campaigns: [] } });
  const campaign: Record<string, any> = { id: "book", titleKey: "t.book", progressMode: mode, quests: all,
    chapters: chapters.map(entry => ({ titleKey: "t." + entry.id, ...entry })),
    questsById: new Map(all.map(quest => [quest.id, quest])), successors: new Map(all.map(quest => [quest.id, [] as any[]])) };
  for (const quest of all) for (const dep of quest.deps) campaign.successors.get(dep)?.push(quest);
  Object.assign(campaign, indexCampaignEvents(all, campaign));
  const toasts: string[] = [], granted: string[] = [];
  const rewards = loadRuntime<Record<string, any>>("rewards/index.js", ["claim", "autoClaim"], {
    ...store, layouts: {}, playQuestSound: vi.fn(), addScore: vi.fn(),
    inventory: () => ({ ...mockContainer(9), setItem: (_slot: number, stack: { typeId: string }) => granted.push(stack.typeId) }),
    ItemStack: class { constructor(public typeId: string) {} maxAmount = 64; amount = 1; },
  });
  const conditions = loadRuntime<Record<string, any>>("conditions/index.js", ["creditEvent", "settleAdmin"], {
    world, ...store, autoClaim: rewards.autoClaim, playQuestSound: vi.fn(),
    enqueueQuestToast: (_p: unknown, _c: unknown, quest: { id: string }) => { toasts.push(quest.id); return true; },
  });
  const { ui } = loadRuntime<Record<string, any>>("ui/session.js", ["ui"], {});
  const admin = loadRuntime<Record<string, any>>("admin/index.js", KEYS, { world, system, ui, ...store, ...conditions });
  const join = (id: string, team?: string) => {
    const player = { id, name: id, isValid: true, typeId: "minecraft:player", messages: [] as any[], ...property(new Map()),
      dimension: { id: "minecraft:overworld" }, location: { x: 0, y: 0, z: 0 }, sendMessage(message: unknown) { this.messages.push(message); } };
    if (team) {
      store.write(player, store.key("membership", "book"), { version: 1, teamId: team, revision: 1 });
      store.write(world, store.key("team_meta", "book", team), { version: 1, id: team, name: team });
    }
    players.push(player);
    return player;
  };
  const scope = (player: any) => store.scopeFor(player, campaign);
  const snapshot = (player: any) => store.createProgressSnapshot(scope(player), campaign);
  const quest = (id: string) => campaign.questsById.get(id);
  return {
    store, rewards, admin, campaign, world, toasts, granted, ticks, join, scope, snapshot, quest,
    state: (player: any, id: string) => store.stateFor(scope(player), campaign, quest(id)),
    kill: (player: any, times = 1) => { for (let i = 0; i < times; i++) conditions.creditEvent(player, campaign, scope(player), "kill", "minecraft:zombie"); },
    set(kind: "quest" | "chapter", id: string, state: string, who: any[], sender?: any) {
      const entry = kind === "quest" ? quest(id) : campaign.chapters.find((chapter: any) => chapter.id === id);
      const done = vi.fn();
      admin.applyState({ campaign, kind, entry, state, players: who, sender }, done);
      let steps = 1;
      while (ticks.length) { steps++; ticks.shift()!(); }
      expect(done).toHaveBeenCalledOnce();
      return { ...done.mock.calls[0][0], steps };
    },
  };
}

describe("one quest", () => {
  const line = [{ id: "a" }, { id: "b", deps: ["a"] }, { id: "c", deps: ["b"] }];

  it("opens and closes whatever comes before it", () => {
    const game = setup(line), p = game.join("p");
    game.set("quest", "b", "unlocked", [p]);
    expect([game.state(p, "a"), game.state(p, "b"), game.state(p, "c")]).toEqual(["active", "active", "locked"]);
    game.set("quest", "a", "locked", [p]);
    game.kill(p, 3);
    // A locked quest does not count, even with the "complete early" setting.
    expect(game.snapshot(p).record("a").conditions).toEqual({});
    expect([game.state(p, "a"), game.state(p, "b")]).toEqual(["locked", "claimable"]);
    game.set("quest", "a", "reset", [p]);
    expect(game.state(p, "a")).toBe("active");
    expect(game.snapshot(p).record("a")).not.toHaveProperty("admin");
  });

  it("keeps the count of an unfinished quest, and finishes one that was already done", () => {
    const game = setup([{ id: "a" }, { id: "b", deps: ["a"], lockedProgress: "remember" }]), p = game.join("p");
    game.kill(p, 2);
    game.set("quest", "a", "locked", [p]);
    game.set("quest", "a", "unlocked", [p]);
    expect(game.snapshot(p).record("a").conditions.c.count).toBe(2);
    game.set("quest", "b", "locked", [p]);
    game.kill(p, 1);
    expect(game.snapshot(p).record("b").conditions.c.count).toBe(2);
    game.set("quest", "b", "reset", [p]);
    game.set("quest", "a", "reset", [p]);
    game.kill(p, 2);
    game.set("quest", "a", "locked", [p]);
    game.set("quest", "b", "unlocked", [p]);
    game.kill(p, 1);
    expect(game.state(p, "b")).toBe("claimable");
  });

  it("completes a remembered quest as soon as it is unlocked", () => {
    const game = setup([{ id: "gate", conditions: [{ id: "c", type: "checkmark" }] }, { id: "b", deps: ["gate"], lockedProgress: "remember" }]), p = game.join("p");
    game.kill(p, 3);
    expect(game.state(p, "b")).toBe("locked");
    game.set("quest", "b", "unlocked", [p]);
    expect(game.state(p, "b")).toBe("claimable");
  });

  it("leaves rewards to the player, or marks them as claimed without giving anything", () => {
    const game = setup(line), p = game.join("p");
    game.set("quest", "a", "claimable", [p]);
    expect([game.state(p, "a"), game.state(p, "b"), game.toasts, game.granted]).toEqual(["claimable", "active", ["a"], []]);
    const claim = () => game.rewards.claim(p, game.campaign, game.scope(p), game.quest("a"), game.quest("a").rewards[0], game.snapshot(p));
    expect([claim(), claim()]).toEqual(["success", "claimed"]);
    expect(game.granted).toHaveLength(1);
    game.set("quest", "b", "completed", [p]);
    expect([game.state(p, "b"), game.state(p, "c"), game.granted.length, game.toasts.length]).toEqual(["complete", "active", 1, 1]);
  });

  it("undoes a finished quest without touching finished followers", () => {
    const game = setup(line), p = game.join("p");
    game.set("quest", "a", "completed", [p]);
    game.set("quest", "b", "completed", [p]);
    game.set("quest", "a", "locked", [p]);
    expect(["a", "b", "c"].map(id => game.state(p, id))).toEqual(["locked", "complete", "active"]);
    game.set("quest", "b", "reset", [p]);
    expect(["b", "c"].map(id => game.state(p, id))).toEqual(["locked", "locked"]);
  });

  it("starts the cooldown of a repeatable quest, and a reset forgets its rounds", () => {
    const game = setup([{ id: "a", repeatable: { cooldownSec: 60 } }]), p = game.join("p");
    game.set("quest", "a", "completed", [p]);
    expect(game.store.cooldownRemainingMs(game.quest("a"), game.snapshot(p).record("a"))).toBeGreaterThan(50000);
    game.store.rollRepeatable(game.scope(p), game.campaign, game.quest("a"), game.snapshot(p), Date.now() + 61000);
    expect(game.snapshot(p).record("a").cycle).toBe(1);
    game.set("quest", "a", "reset", [p]);
    expect(game.snapshot(p).complete("a")).toBe(false);
  });

  it("does not touch a quest while a reward is being handed out", () => {
    const game = setup(line), p = game.join("p");
    game.store.write(p, game.store.key("solo", "book", "a"), { version: 1, revision: 1, complete: true, conditions: {}, rewards: { r: { state: "pending", player: "p", at: 1 } } });
    expect(game.set("quest", "a", "reset", [p])).toMatchObject({ quests: 0, pending: 1 });
    expect(game.snapshot(p).record("a").rewards.r.state).toBe("pending");
  });

  it("opens a route that a choice had closed", () => {
    const game = setup([{ id: "a", exclusiveGroup: "g" }, { id: "b", exclusiveGroup: "g" }]), p = game.join("p");
    game.set("quest", "a", "completed", [p]);
    expect(game.state(p, "b")).toBe("locked");
    game.set("quest", "b", "unlocked", [p]);
    game.kill(p, 3);
    expect(game.state(p, "b")).toBe("claimable");
  });

  it("claims by itself when the quest is set to do so", () => {
    const game = setup([{ id: "a", autoClaim: true }]), p = game.join("p");
    game.set("quest", "a", "claimable", [p]);
    expect([game.state(p, "a"), game.granted.length]).toEqual(["complete", 1]);
  });
});

describe("a chapter", () => {
  const chapters = [{ id: "one", order: 1 }, { id: "two", order: 2, requires: { previousChapter: true } }, { id: "three", order: 3, requires: { previousChapter: true } }];
  const quests = [{ id: "a", chapterId: "one" }, { id: "b", chapterId: "two" }, { id: "c", chapterId: "three" }];

  it("can be opened or shut without changing its quests", () => {
    const game = setup(quests, { chapters }), p = game.join("p");
    const open = () => chapters.map(chapter => game.snapshot(p).chapter(chapter.id));
    game.set("chapter", "two", "unlocked", [p]);
    expect([open(), game.state(p, "b")]).toEqual([[true, true, false], "active"]);
    game.kill(p, 3);
    // The second chapter is complete now, so the third opens although the first was skipped.
    game.set("chapter", "one", "locked", [p]);
    expect([open(), game.state(p, "a")]).toEqual([[false, true, true], "claimable"]);
    game.set("chapter", "one", "reset", [p]);
    game.set("chapter", "two", "reset", [p]);
    expect(open()).toEqual([true, false, false]);
    expect(p.getDynamicProperty("tzgq:v1:solo:book:$chapters")).toBeUndefined();
  });

  it("shuts a chapter that has no rule of its own", () => {
    const game = setup(quests, { chapters }), p = game.join("p");
    game.set("chapter", "one", "locked", [p]);
    expect(game.store.chapterForScope(game.scope(p), game.campaign, chapters[0])).toBe(false);
    game.kill(p, 3);
    expect(game.snapshot(p).record("a").conditions).toEqual({});
  });

  it("completes every quest a few at a time and opens the next chapter", () => {
    const many = Array.from({ length: 100 }, (_, i) => ({ id: "q" + i, chapterId: "one", optional: i % 10 === 0 }));
    const game = setup([...many, { id: "b", chapterId: "two" }], { chapters: chapters.slice(0, 2) }), p = game.join("p");
    const result = game.set("chapter", "one", "claimable", [p]);
    expect(result).toMatchObject({ players: 1, quests: 100, skipped: 0, steps: 5 });
    expect(game.snapshot(p).chapter("two")).toBe(true);
    // One summary instead of a hundred notifications.
    expect(game.toasts).toHaveLength(3);
    expect(p.messages.at(-1)).toEqual({ translate: "tzgq.ui.more_completed", with: ["97"] });
    game.set("chapter", "one", "reset", [p]);
    expect(game.snapshot(p).progress("one").done).toBe(0);
  });

  it("follows the choice that was made, or takes the first route", () => {
    const routes = [{ id: "a", exclusiveGroup: "g" }, { id: "b", exclusiveGroup: "g" }, { id: "b2", deps: ["b"] }];
    const fresh = setup(routes), p = fresh.join("p");
    expect(fresh.set("chapter", "ch", "completed", [p])).toMatchObject({ quests: 1, skipped: 2 });
    const chosen = setup(routes), q = chosen.join("q");
    chosen.set("quest", "b", "completed", [q]);
    expect(chosen.set("chapter", "ch", "completed", [q])).toMatchObject({ quests: 2, skipped: 1 });
    expect(chosen.snapshot(q).complete("a")).toBe(false);
  });

  it("is refused while its add-ons are missing", () => {
    const game = setup(quests, { chapters }), p = game.join("p");
    game.campaign.missingAddons = () => ["Demo Pack"];
    expect(game.set("chapter", "one", "completed", [p])).toMatchObject({ players: 0, problem: "admin_missing_addons", detail: "Demo Pack" });
  });
});

describe("players and targets", () => {
  it("changes a team once, tells its members, and names players without a team", () => {
    const game = setup([{ id: "a" }], { mode: "team" });
    const [one, two, alone] = [game.join("one", "team_1"), game.join("two", "team_1"), game.join("alone")];
    const result = game.set("quest", "a", "completed", [one, two, alone], one);
    expect(result).toMatchObject({ players: 1, quests: 1, problem: "admin_no_team", detail: "alone" });
    expect(game.state(two, "a")).toBe("complete");
    expect([one.messages.length, two.messages, alone.messages]).toEqual([0, [{ translate: "tzgq.ui.admin_notice" }], []]);
  });

  it("finds targets by ID and explains what is wrong", () => {
    const { admin } = setup([{ id: "a" }]);
    const book = (id: string, ids: string[]) => ({ id, questsById: new Map(ids.map(quest => [quest, { id: quest }])), chapters: [{ id: "main" }] });
    const campaigns = new Map([["x", book("x", ["a", "b"])], ["y", book("y", ["a"])]]);
    expect(admin.findTarget(campaigns, "quest", "b").campaign.id).toBe("x");
    expect(admin.findTarget(campaigns, "quest", "a", "y").campaign.id).toBe("y");
    expect(admin.findTarget(campaigns, "quest", "a")).toEqual({ problem: "admin_ambiguous", detail: "x, y" });
    expect(admin.findTarget(campaigns, "chapter", "none")).toEqual({ problem: "admin_no_chapter", detail: "none" });
    expect(admin.findTarget(campaigns, "quest", "a", "z")).toEqual({ problem: "admin_no_campaign", detail: "z" });
  });
});

describe("commands", () => {
  function commands(campaigns: Map<string, any>) {
    const registered: Record<string, { spec: any; run: (...args: any[]) => any }> = {};
    const enums: Record<string, string[]> = {};
    const jobs: (() => void)[] = [];
    const applyState = vi.fn((_change: unknown, done: (result: unknown) => void) => done({ players: 1 }));
    const openAdminForm = vi.fn();
    const base = loadRuntime<Record<string, any>>("admin/index.js", ["adminStates", "findTarget"], { ui: () => ({}) });
    const { registerAdminCommands } = loadRuntime<Record<string, any>>("admin/commands.js", ["registerAdminCommands"], {
      ...base, applyState, openAdminForm, logChange: vi.fn(), resultMessage: () => "result", ui: (...parts: string[]) => parts,
      system: { run: (job: () => void) => jobs.push(job) }, CommandPermissionLevel: { Any: 0, GameDirectors: 1, Admin: 2 },
      CustomCommandParamType: { Enum: "Enum", String: "String", PlayerSelector: "PlayerSelector" }, CustomCommandStatus: { Success: 0, Failure: 1 },
    });
    registerAdminCommands({ registerEnum: (name: string, values: string[]) => { enums[name] = values; },
      registerCommand: (spec: any, run: any) => { registered[spec.name] = { spec, run }; } }, campaigns);
    const flush = () => { while (jobs.length) jobs.shift()!(); };
    return { registered, enums, applyState, openAdminForm, flush };
  }
  const book = (count: number) => new Map([["x", { id: "x", quests: Array.from({ length: count }, (_, i) => ({ id: "q" + i })),
    questsById: new Map(Array.from({ length: count }, (_, i) => ["q" + i, { id: "q" + i }])), chapters: [{ id: "main" }] }]]);
  const player = () => ({ typeId: "minecraft:player", isValid: true, name: "op", sendMessage: vi.fn() });

  it("needs an operator and cheats, and suggests IDs", () => {
    const { registered, enums } = commands(book(3));
    expect(Object.keys(registered)).toEqual(["tzgq:admin", "tzgq:set_quest", "tzgq:set_chapter"]);
    for (const { spec } of Object.values(registered)) expect(spec).toMatchObject({ permissionLevel: 1, cheatsRequired: true });
    expect(enums["tzgq:quest_id"]).toEqual(["q0", "q1", "q2"]);
    expect(commands(book(501)).registered["tzgq:set_quest"].spec.mandatoryParameters[1]).toEqual({ name: "quest", type: "String" });
  });

  it("works for the sender, for selected players and from a command block", () => {
    const { registered, applyState, openAdminForm, flush } = commands(book(1));
    const op = player(), other = player();
    const run = registered["tzgq:set_quest"].run;
    expect(run({ sourceEntity: op }, "locked", "q0")).toEqual({ status: 0 });
    flush();
    expect(applyState.mock.calls[0][0]).toMatchObject({ kind: "quest", state: "locked", players: [op], sender: op });
    expect(op.sendMessage).toHaveBeenCalledWith("result");
    expect(run({ sourceType: "Block" }, "locked", "q0", [other]).status).toBe(0);
    expect(run({ sourceType: "Block" }, "locked", "q0").status).toBe(1);
    expect(run({ sourceEntity: op }, "locked", "q0", []).status).toBe(1);
    expect(run({ sourceEntity: op }, "locked", "gone").status).toBe(1);
    flush();
    expect(applyState).toHaveBeenCalledTimes(2);
    expect(op.sendMessage).toHaveBeenLastCalledWith(["admin_no_quest", "gone"]);
    expect(registered["tzgq:admin"].run({ sourceType: "Block" }).status).toBe(1);
    registered["tzgq:admin"].run({ sourceEntity: op });
    flush();
    expect(openAdminForm).toHaveBeenCalledOnce();
  });
});

it("walks through the menu, asks before undoing and shows the command", async () => {
  const game = setup([{ id: "a" }, { id: "b", deps: ["a"] }]);
  const op = game.join("op");
  game.set("quest", "a", "completed", [op]);
  const screens: { buttons: any[]; body: any }[] = [];
  // Chapter "ch", quest "a", "locked", confirm, then "change more", back, back out.
  const answers = [0, 1, 0, 0, undefined];
  class Form {
    screen = { buttons: [] as any[], body: undefined as any };
    title() { return this; }
    body(value: unknown) { this.screen.body = value; return this; }
    button(value: unknown) { this.screen.buttons.push(value); return this; }
    async show() {
      if (!screens.length && !busy) { busy = true; return { canceled: true, cancelationReason: "UserBusy" }; }
      screens.push(this.screen);
      const selection = answers.shift();
      return selection === undefined ? { canceled: true, cancelationReason: "UserClosed" } : { canceled: false, selection };
    }
  }
  let busy = false;
  const { ui } = loadRuntime<Record<string, any>>("ui/session.js", ["ui"], {});
  const { pick, inStateColor, stateText } = loadRuntime<Record<string, any>>("ui/forms.js", ["pick", "inStateColor", "stateText"], {
    ui,
    ActionFormData: Form, ModalFormData: Form, system: { runTimeout: (job: () => void) => job() },
  });
  const { openAdminForm } = loadRuntime<Record<string, any>>("admin/form.js", ["openAdminForm"], {
    pick, inStateColor, stateText, world: game.world, ui, requiredQuest: (quest: any) => !quest.optional, ...game.store, ...game.admin,
    adminStates: ["locked", "unlocked", "claimable", "completed", "reset"], logChange: vi.fn(),
  });
  openAdminForm(op, new Map([["book", game.campaign]]));
  await vi.waitFor(() => expect(screens).toHaveLength(5));
  expect(screens[1].buttons[1]).toEqual({ rawtext: [{ translate: "t.a" }, { text: " · " }, { text: "§2" }, { translate: "tzgq.ui.admin_state_complete" }, { text: "§r" }] });
  expect(screens[2].buttons.map((button: any) => button.rawtext?.[0].text)).toEqual(["§c", "§6§l", "§v", "§2", undefined, undefined]);
  expect(screens[3].body).toEqual({ translate: "tzgq.ui.admin_confirm" });
  expect(JSON.stringify(screens[4].body)).toContain("/tzgq:set_quest locked a @s book");
  expect(game.state(op, "a")).toBe("locked");
});
