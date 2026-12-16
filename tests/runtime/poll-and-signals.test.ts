import { describe, expect, it, vi } from "vitest";
import { questConfigSchema } from "../../src/schema/quest";
import { validate } from "../../src/schema/validate";
import { prototypeSkin } from "../../src/skin/vanilla-icons";
import { detailLanguage } from "../../src/export/detailUi";
import { ItemStack, loadRuntime } from "./chest-harness";

function makeConfig(conditions: unknown[]) {
  return {
    schemaVersion: 2,
    campaigns: [{
      id: "main",
      titleKey: "t.main",
      progressMode: "solo",
      chapters: [{
        id: "ch1",
        titleKey: "t.ch1",
        icon: "book",
        order: 1,
        pages: [{ id: "p1", width: 158, height: 120 }],
      }],
      quests: [{
        id: "q1",
        chapterId: "ch1",
        pageId: "p1",
        x: 20,
        y: 20,
        titleKey: "t.q1",
        descriptionKey: "d.q1",
        icon: "book",
        deps: [],
        conditions,
        rewards: [],
      }],
    }],
  };
}

describe("poll & signal conditions schema, validation, and detail UI", () => {
  it("accepts valid reach_height, reach_area, has_tag, scoreboard (including 0 and negative), and script_event", () => {
    const parsed = questConfigSchema.safeParse(makeConfig([
      { id: "c1", type: "reach_height", y: 200, direction: "above" },
      { id: "c2", type: "reach_area", dimensionId: "minecraft:overworld", min: [0, 60, 0], max: [0, 60, 0] },
      { id: "c3", type: "has_tag", tag: "boss_slayer" },
      { id: "c4", type: "scoreboard", objective: "karma", min: -5 },
      { id: "c5", type: "scoreboard", objective: "zero_ok", min: 0 },
      { id: "c6", type: "script_event", eventId: "wupo:realm_up_4" },
    ]));
    expect(parsed.success).toBe(true);
  });

  it("rejects invalid coordinates, inverted area bounds, invalid tag/objective lengths and control chars, and invalid eventId", () => {
    expect(questConfigSchema.safeParse(makeConfig([
      { id: "c1", type: "reach_height", y: Number.POSITIVE_INFINITY, direction: "above" },
    ])).success).toBe(false);

    expect(questConfigSchema.safeParse(makeConfig([
      { id: "c1", type: "reach_area", dimensionId: "minecraft:overworld", min: [10, 60, 0], max: [5, 80, 10] },
    ])).success).toBe(false);

    expect(questConfigSchema.safeParse(makeConfig([
      { id: "c1", type: "has_tag", tag: "   " },
    ])).success).toBe(false);

    expect(questConfigSchema.safeParse(makeConfig([
      { id: "c1", type: "has_tag", tag: "a".repeat(65) },
    ])).success).toBe(false);

    expect(questConfigSchema.safeParse(makeConfig([
      { id: "c1", type: "has_tag", tag: "bad\ntag" },
    ])).success).toBe(false);

    expect(questConfigSchema.safeParse(makeConfig([
      { id: "c1", type: "scoreboard", objective: "a".repeat(33), min: 1 },
    ])).success).toBe(false);

    expect(questConfigSchema.safeParse(makeConfig([
      { id: "c1", type: "scoreboard", objective: "bad\u0007obj", min: 1 },
    ])).success).toBe(false);

    expect(questConfigSchema.safeParse(makeConfig([
      { id: "c1", type: "scoreboard", objective: "kills", min: 1.5 },
    ])).success).toBe(false);

    expect(questConfigSchema.safeParse(makeConfig([
      { id: "c1", type: "script_event", eventId: "not valid id" },
    ])).success).toBe(false);

    const issues = validate(makeConfig([
      { id: "c1", type: "reach_area", dimensionId: "minecraft:overworld", min: [10, 60, 0], max: [5, 80, 10] },
    ]) as never, { lang: { en_US: {}, zh_CN: {} }, skin: prototypeSkin() });
    expect(issues.some(i => i.code === "area.bounds")).toBe(true);
  });

  it("formats detailLanguage and scoreboard detailSlots progress (current/min and —/min)", () => {
    const parsed = questConfigSchema.parse(makeConfig([
      { id: "c1", type: "reach_height", y: 200, direction: "above" },
      { id: "c2", type: "reach_area", dimensionId: "minecraft:overworld", min: [0, 60, 0], max: [10, 80, 10] },
      { id: "c3", type: "has_tag", tag: "test" },
      { id: "c4", type: "scoreboard", objective: "kills", min: 5 },
      { id: "c5", type: "script_event", eventId: "test:hello" },
    ]));
    const quest = parsed.campaigns[0].quests[0];
    const lang = detailLanguage([{ id: quest.id, quest }], {
      en_US: {
        "tzgq.ui.reach_height_above": "Reach Y >= %1",
        "tzgq.ui.reach_area": "Reach %1 (%2) to (%3)",
        "tzgq.ui.has_tag": "Have tag %1",
        "tzgq.ui.scoreboard": "%1 score >= %2",
        "tzgq.ui.script_event": "Receive signal %1",
      },
      zh_CN: {
        "tzgq.ui.reach_height_above": "到达 Y ≥ %1",
        "tzgq.ui.reach_area": "到达 %1 的 (%2) 至 (%3)",
        "tzgq.ui.has_tag": "拥有标签 %1",
        "tzgq.ui.scoreboard": "%1 分数达到 %2",
        "tzgq.ui.script_event": "接收信号 %1",
      },
    });
    expect(lang.zh_CN["tzgq.detail.q1.condition.0"]).toBe("到达 Y ≥ 200");
    expect(lang.zh_CN["tzgq.detail.q1.condition.1"]).toContain("主世界");
    expect(lang.zh_CN["tzgq.detail.q1.condition.2"]).toBe("拥有标签 test");
    expect(lang.zh_CN["tzgq.detail.q1.condition.3"]).toBe("kills 分数达到 5");
    expect(lang.zh_CN["tzgq.detail.q1.condition.4"]).toBe("接收信号 test:hello");

    const { detailSlots } = loadRuntime<{ detailSlots: (...args: unknown[]) => Array<{ text: string } | undefined> }>(
      "ui/chestDetail.js", ["detailSlots"], {},
    );
    const rec = { revision: 0, complete: false, conditions: {}, rewards: {} };
    const withScore = detailSlots(quest, rec, "active", undefined, () => 0, 0, (obj: string) => obj === "kills" ? 3 : undefined);
    expect(withScore[31 + 3]?.text).toBe("3/5");

    const withoutScore = detailSlots(quest, rec, "active", undefined, () => 0, 0, () => undefined);
    expect(withoutScore[31 + 3]?.text).toBe("—/5");
  });
});

interface MockPlayer {
  id: string;
  name: string;
  isValid: boolean;
  typeId: string;
  location: { x: number; y: number; z: number };
  dimension: { id: string };
  tags: Set<string>;
  getTags: () => string[];
  hasTag: (t: string) => boolean;
  getDynamicProperty: ReturnType<typeof vi.fn>;
  setDynamicProperty: ReturnType<typeof vi.fn>;
}

function makePlayer(id: string, opts: Partial<{ x: number; y: number; z: number; dim: string; tags: string[] }> = {}): MockPlayer {
  const props = new Map<string, string>();
  const tags = new Set(opts.tags ?? []);
  return {
    id,
    name: `Player_${id}`,
    isValid: true,
    typeId: "minecraft:player",
    location: { x: opts.x ?? 0, y: opts.y ?? 64, z: opts.z ?? 0 },
    dimension: { id: opts.dim ?? "minecraft:overworld" },
    tags,
    getTags: () => [...tags],
    hasTag: (t: string) => tags.has(t),
    getDynamicProperty: vi.fn((k: string) => props.get(k)),
    setDynamicProperty: vi.fn((k: string, v?: string) => {
      if (v === undefined) props.delete(k);
      else props.set(k, v);
    }),
  };
}

function createPollAndSignalHarness(spec: {
  progressMode?: "solo" | "team";
  quests: Array<{ id: string; deps?: string[]; lockedProgress?: string; conditions: Record<string, unknown>[]; rewards?: Record<string, unknown>[] }>;
  players: MockPlayer[];
  scores?: Record<string, Record<string, number | undefined>>;
}) {
  const worldProps = new Map<string, string>();
  const worldGetDP = vi.fn((k: string) => worldProps.get(k));
  const worldSetDP = vi.fn((k: string, v?: string) => {
    if (v === undefined) worldProps.delete(k);
    else worldProps.set(k, v);
  });

  const scores = spec.scores ?? {};
  const scoreboard = {
    getObjective: (name: string) => {
      if (!(name in scores)) return undefined;
      return {
        getScore: (player: MockPlayer) => {
          const val = scores[name][player.id];
          if (val === undefined) throw new Error("No score");
          return val;
        },
      };
    },
  };

  const sendScriptEvent = vi.fn();
  const listeners: Record<string, (...args: any[]) => void> = {};
  const signal = (name: string) => ({ subscribe: (cb: (...args: any[]) => void) => { listeners[name] = cb; } });
  const pendingRuns: Array<() => void> = [];
  const system = {
    currentTick: 100,
    beforeEvents: { startup: signal("startup") },
    afterEvents: { scriptEventReceive: signal("scriptEventReceive") },
    run: (fn: () => void) => { pendingRuns.push(fn); },
    runInterval: vi.fn(),
    sendScriptEvent,
  };

  const world = {
    getDynamicProperty: worldGetDP,
    setDynamicProperty: worldSetDP,
    getAllPlayers: () => spec.players,
    scoreboard,
    afterEvents: Object.fromEntries([
      "playerSpawn", "playerLeave", "entityDie", "playerDimensionChange",
      "playerBreakBlock", "playerPlaceBlock", "playerInteractWithEntity",
      "itemStartUse", "itemUse", "itemCompleteUse", "itemStopUse", "itemReleaseUse",
    ].map(name => [name, signal(name)])),
  };

  const { indexCampaignEvents } = loadRuntime<{
    indexCampaignEvents: (quests: unknown[]) => Record<string, unknown>;
  }>("config/index.js", ["indexCampaignEvents"], { config: { schemaVersion: 2, campaigns: [] } });

  const quests = spec.quests.map(q => ({ deps: [], rewards: [], ...q }));
  const questsById = new Map(quests.map(q => [q.id, q]));
  const successors = new Map(quests.map(q => [q.id, [] as typeof quests]));
  for (const q of quests) for (const d of q.deps) successors.get(d)?.push(q);
  const campaign = {
    id: "main",
    progressMode: spec.progressMode ?? "solo",
    quests,
    questsById,
    successors,
    ...indexCampaignEvents(quests),
  };
  const campaigns = new Map([[campaign.id, campaign]]);

  const store = loadRuntime<{
    createProgressSnapshot: (...args: unknown[]) => unknown;
    conditionState: (...args: unknown[]) => { count: number; done: boolean };
    markCondition: (...args: unknown[]) => void;
    rollRepeatable: (...args: unknown[]) => void;
    transact: (...args: unknown[]) => unknown;
    unlocked: (...args: unknown[]) => boolean;
    recordFor: (...args: unknown[]) => { complete: boolean; revision: number; conditions: Record<string, { count: number; done: boolean }> };
  }>("progress/store.js", [
    "createProgressSnapshot", "conditionState", "markCondition", "rollRepeatable",
    "transact", "unlocked", "recordFor",
  ], { world });

  const autoClaim = vi.fn();
  const conditionsMod = loadRuntime<{
    completeCondition: (...args: unknown[]) => boolean;
    creditEvent: (...args: unknown[]) => number;
    creditKill: (...args: unknown[]) => number;
    inspect: (...args: unknown[]) => void;
  }>("conditions/index.js", ["completeCondition", "creditEvent", "creditKill", "inspect"], {
    createProgressSnapshot: store.createProgressSnapshot,
    conditionState: store.conditionState,
    markCondition: store.markCondition,
    rollRepeatable: store.rollRepeatable,
    transact: store.transact,
    unlocked: store.unlocked,
    autoClaim,
  });

  const teamMap = new Map<string, string>();
  const scopeFor = (p: MockPlayer, camp: typeof campaign) => {
    if (camp.progressMode === "team") {
      const teamId = teamMap.get(p.id);
      return teamId ? { owner: world, id: teamId, revision: 1, parts: ["team", camp.id, teamId] } : undefined;
    }
    return { owner: p, id: p.id, parts: ["solo", camp.id] };
  };

  const pollMod = loadRuntime<{
    pollStep: (tick?: number) => { playersChecked: number; checks: number };
    clearPollState: (id: string) => void;
    startPolling: () => void;
  }>("conditions/pollCore.js", ["pollStep", "clearPollState", "startPolling"], {
    system, world, campaigns,
    completeCondition: conditionsMod.completeCondition,
    conditionState: store.conditionState,
    createProgressSnapshot: store.createProgressSnapshot,
    rollRepeatable: store.rollRepeatable,
    scopeFor,
    unlocked: store.unlocked,
  });

  loadRuntime("main.js", [], {
    ItemStack,
    buildId: "build-test-50",
    grantStarterBook: false,
    campaigns,
    creditEvent: conditionsMod.creditEvent,
    creditKill: conditionsMod.creditKill,
    inspect: conditionsMod.inspect,
    clearPollState: pollMod.clearPollState,
    startPolling: pollMod.startPolling,
    scopeFor,
    editTeam: vi.fn(),
    invalidateQuestBook: vi.fn(),
    trackQuestBooks: vi.fn(),
    ui: (k: string) => k,
    system,
    world,
  });

  return {
    campaign, system, listeners, pollMod, sendScriptEvent, pendingRuns, autoClaim, teamMap, worldSetDP,
    record: (questId: string, player: MockPlayer, teamId?: string) => {
      const scope = teamId
        ? { owner: world, id: teamId, revision: 1, parts: ["team", campaign.id, teamId] }
        : { owner: player, id: player.id, parts: ["solo", campaign.id] };
      return store.recordFor(scope, campaign.questsById.get(questId)!);
    },
  };
}

describe("polling scheduler, boundaries, scoreboard, signals, and presence", () => {
  it("enforces per-tick budget (<=8 players, <=64 checks), checks each player roughly every 20 ticks, and writes zero DP when unchanged", () => {
    const players = Array.from({ length: 20 }, (_, i) => makePlayer(`p${i}`, { y: 64 }));
    const quests = Array.from({ length: 10 }, (_, i) => ({
      id: `q${i}`,
      conditions: [{ id: "c1", type: "reach_height", y: 200, direction: "above" }],
    }));
    const h = createPollAndSignalHarness({ quests, players });

    // Single tick with 20 players x 10 conditions = 200 potential checks must stay <= 64 checks and <= 8 players.
    const first = h.pollMod.pollStep(100);
    expect(first.checks).toBeLessThanOrEqual(64);
    expect(first.playersChecked).toBeLessThanOrEqual(8);
    expect(first.checks).toBeGreaterThan(0);

    // Run 40 ticks: every tick respects budget, no DP writes when nothing matched.
    let totalPlayerChecks = first.playersChecked;
    for (let t = 101; t < 140; t++) {
      const step = h.pollMod.pollStep(t);
      expect(step.checks).toBeLessThanOrEqual(64);
      expect(step.playersChecked).toBeLessThanOrEqual(8);
      totalPlayerChecks += step.playersChecked;
    }
    // Over 40 ticks (~2 intervals of 20 ticks) for 20 players, total player checks should be ~40 (between 20 and 60).
    expect(totalPlayerChecks).toBeGreaterThanOrEqual(20);
    expect(totalPlayerChecks).toBeLessThanOrEqual(60);
    for (const p of players) expect(p.setDynamicProperty).not.toHaveBeenCalled();
  });

  it("evaluates reach_height boundaries (any dimension), reach_area boundaries (dimension-gated), and skips locked quests", () => {
    const p = makePlayer("p1", { x: 0, y: 199, z: 0, dim: "minecraft:nether" });
    const h = createPollAndSignalHarness({
      players: [p],
      quests: [
        { id: "q_hi", conditions: [{ id: "c1", type: "reach_height", y: 200, direction: "above" }] },
        { id: "q_lo", conditions: [{ id: "c1", type: "reach_height", y: 10, direction: "below" }] },
        { id: "q_area", conditions: [{ id: "c1", type: "reach_area", dimensionId: "minecraft:overworld", min: [0, 60, 0], max: [10, 80, 10] }] },
        { id: "q_locked", deps: ["q_hi"], lockedProgress: "afterUnlock", conditions: [{ id: "c1", type: "reach_height", y: 50, direction: "above" }] },
      ],
    });

    h.pollMod.pollStep(100);
    expect(h.record("q_hi", p).complete).toBe(false);
    expect(h.record("q_locked", p).complete).toBe(false);

    // Exact boundary Y=200 in Nether completes q_hi; q_locked was locked before q_hi completed.
    p.location.y = 200;
    h.pollMod.pollStep(120);
    expect(h.record("q_hi", p).complete).toBe(true);

    // Same coordinates inside area box, but still in Nether -> q_area must NOT complete.
    p.location = { x: 0, y: 60, z: 0 };
    h.pollMod.pollStep(140);
    expect(h.record("q_area", p).complete).toBe(false);
    // q_locked is now unlocked and Y=60 >= 50 -> completes!
    expect(h.record("q_locked", p).complete).toBe(true);

    // Move to Overworld at exact min boundary (0, 60, 0) -> q_area completes!
    p.dimension.id = "minecraft:overworld";
    h.pollMod.pollStep(160);
    expect(h.record("q_area", p).complete).toBe(true);

    // Exact below boundary Y=10 -> q_lo completes.
    p.location.y = 10;
    h.pollMod.pollStep(180);
    expect(h.record("q_lo", p).complete).toBe(true);
  });

  it("evaluates has_tag and scoreboard (missing objective, missing score, negative min, and team attribution)", () => {
    const p1 = makePlayer("p1");
    const p2 = makePlayer("p2");
    const scores: Record<string, Record<string, number | undefined>> = {
      kills: { p1: 4 },
      karma: { p2: -3 },
    };
    const h = createPollAndSignalHarness({
      progressMode: "team",
      players: [p1, p2],
      scores,
      quests: [
        { id: "q_missing", conditions: [{ id: "c1", type: "scoreboard", objective: "nonexistent", min: 1 }] },
        { id: "q_kills", conditions: [{ id: "c1", type: "scoreboard", objective: "kills", min: 5 }] },
        { id: "q_neg", conditions: [{ id: "c1", type: "scoreboard", objective: "karma", min: -5 }] },
        { id: "q_tag", conditions: [{ id: "c1", type: "has_tag", tag: "veteran" }] },
      ],
    });
    h.teamMap.set("p1", "t:alpha");
    h.teamMap.set("p2", "t:alpha");

    h.pollMod.pollStep(100);
    expect(h.record("q_missing", p1, "t:alpha").complete).toBe(false);
    expect(h.record("q_kills", p1, "t:alpha").complete).toBe(false);
    // p2 has karma = -3 >= -5 -> completes for team alpha!
    expect(h.record("q_neg", p1, "t:alpha").complete).toBe(true);
    expect(h.record("q_tag", p1, "t:alpha").complete).toBe(false);

    // p1 gets tag and score >= 5 -> completes for team alpha.
    p1.tags.add("veteran");
    scores.kills.p1 = 5;
    h.pollMod.pollStep(120);
    expect(h.record("q_tag", p1, "t:alpha").complete).toBe(true);
    expect(h.record("q_kills", p1, "t:alpha").complete).toBe(true);
  });

  it("validates tzgq:signal source/payload/unlock/idempotency, emits tzgq:request_signal once per session, and broadcasts tzgq:present", () => {
    const p = makePlayer("p1");
    const h = createPollAndSignalHarness({
      players: [p],
      quests: [
        { id: "q1", conditions: [{ id: "c1", type: "script_event", eventId: "wupo:step_1" }] },
        { id: "q2", deps: ["q1"], lockedProgress: "afterUnlock", conditions: [{ id: "c1", type: "script_event", eventId: "wupo:step_2" }] },
      ],
    });

    // Startup broadcast (1 tick system.run) emits tzgq:present with build field.
    while (h.pendingRuns.length) h.pendingRuns.shift()!();
    expect(h.sendScriptEvent).toHaveBeenCalledWith("tzgq:present", expect.stringContaining('"build":"build-test-50"'));

    // playerSpawn (initialSpawn: true) also broadcasts tzgq:present.
    h.sendScriptEvent.mockClear();
    h.listeners.playerSpawn({ player: p, initialSpawn: true });
    expect(h.sendScriptEvent).toHaveBeenCalledWith("tzgq:present", expect.stringContaining('"build":"build-test-50"'));

    // Poll emits tzgq:request_signal for unlocked q1 (wupo:step_1) only, NOT locked q2, and only ONCE per session.
    h.sendScriptEvent.mockClear();
    h.pollMod.pollStep(100);
    expect(h.sendScriptEvent).toHaveBeenCalledTimes(1);
    expect(h.sendScriptEvent).toHaveBeenCalledWith("tzgq:request_signal", expect.stringContaining('"eventId":"wupo:step_1"'));
    h.pollMod.pollStep(120);
    expect(h.sendScriptEvent).toHaveBeenCalledTimes(1);

    // After playerLeave (clears in-memory request cache), next poll re-emits once.
    h.listeners.playerLeave({ playerId: p.id });
    h.pollMod.pollStep(140);
    expect(h.sendScriptEvent).toHaveBeenCalledTimes(2);

    // No sourceEntity (e.g. system.sendScriptEvent / command block) -> ignored.
    h.listeners.scriptEventReceive({ id: "tzgq:signal", message: "wupo:step_1", sourceEntity: undefined });
    expect(h.record("q1", p).complete).toBe(false);

    // Multi-segment message -> ignored.
    h.listeners.scriptEventReceive({ id: "tzgq:signal", message: "wupo:step_1 extra", sourceEntity: p });
    expect(h.record("q1", p).complete).toBe(false);

    // Locked q2 signal -> ignored.
    h.listeners.scriptEventReceive({ id: "tzgq:signal", message: "wupo:step_2", sourceEntity: p });
    expect(h.record("q2", p).complete).toBe(false);

    // Valid signal for unlocked q1 -> completes q1, does not cross-credit q2.
    h.listeners.scriptEventReceive({ id: "tzgq:signal", message: "  wupo:step_1  ", sourceEntity: p });
    expect(h.record("q1", p).complete).toBe(true);
    expect(h.record("q2", p).complete).toBe(false);
    const revAfterFirst = h.record("q1", p).revision;

    // Duplicate signal does not re-complete or bump revision.
    h.listeners.scriptEventReceive({ id: "tzgq:signal", message: "wupo:step_1", sourceEntity: p });
    expect(h.record("q1", p).revision).toBe(revAfterFirst);

    // Now q2 is unlocked -> valid signal completes q2.
    h.listeners.scriptEventReceive({ id: "tzgq:signal", message: "wupo:step_2", sourceEntity: p });
    expect(h.record("q2", p).complete).toBe(true);
  });

  it("resumes from per-player conditionCursor on budget hit and completes the 140th of 150 conditions within 3 ticks", () => {
    const p = makePlayer("p1", { y: 100 });
    const quests = Array.from({ length: 150 }, (_, i) => ({
      id: `q_${i}`,
      conditions: [{
        id: "c1",
        type: "reach_height",
        y: i === 139 ? 100 : 300,
        direction: "above",
      }],
    }));
    const h = createPollAndSignalHarness({ players: [p], quests });

    const s1 = h.pollMod.pollStep(100);
    expect(s1.checks).toBeLessThanOrEqual(64);
    expect(h.record("q_139", p).complete).toBe(false);

    const s2 = h.pollMod.pollStep(101);
    expect(s2.checks).toBeLessThanOrEqual(64);
    expect(h.record("q_139", p).complete).toBe(false);

    const s3 = h.pollMod.pollStep(102);
    expect(s3.checks).toBeLessThanOrEqual(64);
    expect(h.record("q_139", p).complete).toBe(true);
  });

  it("skips DP reads for script_event quests whose eventId was already requested in this session", () => {
    const p = makePlayer("p1");
    const h = createPollAndSignalHarness({
      players: [p],
      quests: [
        { id: "q_sig", conditions: [{ id: "c1", type: "script_event", eventId: "wupo:cached_once" }] },
      ],
    });

    // First poll reads q_sig and emits tzgq:request_signal.
    h.pollMod.pollStep(100);
    expect(h.sendScriptEvent).toHaveBeenCalledWith("tzgq:request_signal", expect.stringContaining('"eventId":"wupo:cached_once"'));
    expect(p.getDynamicProperty).toHaveBeenCalled();

    // Subsequent poll after 20 ticks sees eventId in requestedSignals and performs ZERO DP reads.
    p.getDynamicProperty.mockClear();
    h.pollMod.pollStep(120);
    expect(p.getDynamicProperty).not.toHaveBeenCalled();
  });
});
