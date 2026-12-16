import { expect, it, vi } from "vitest";
import { loadRuntime } from "./chest-harness";

function setup() {
  const quest = { id: "q", chapterId: "missing", autoClaim: true, rewards: [{ id: "gem" }],
    conditions: [{ id: "scan", type: "nearby_block" }] };
  const entry = { quest, condition: { id: "c", type: "kill", entityId: "mod:mob" } };
  const campaign = {
    id: "book", quests: [quest], missingAddons: () => ["Mod"],
    events: new Map([["kill:mod:mob", [entry]]]), successors: new Map([["open", [quest]]]),
    pollConditions: [entry], scriptEvents: [entry],
  };
  const getBlocks = vi.fn();
  const player = { isValid: true, id: "p", dimension: { id: "minecraft:overworld", getBlocks }, sendMessage: vi.fn() };
  const scope = {};
  const snapshot = { record: vi.fn() };
  let step = () => {};
  const deps = {
    world: { getAllPlayers: () => [player] },
    system: { currentTick: 1, runInterval(fn: () => void) { step = fn; }, sendScriptEvent: vi.fn() },
    campaigns: new Map([["book", campaign]]), activeBountyCampaign: () => undefined,
    scopeFor: () => scope, createProgressSnapshot: () => snapshot,
    rollRepeatable: vi.fn(), completeCondition: vi.fn(), transact: vi.fn(), autoClaim: vi.fn(),
    enqueueQuestToast: vi.fn(), playQuestSound: vi.fn(),
  };
  const load = (path: string, names: string[]) => loadRuntime<Record<string, (...args: unknown[]) => unknown>>(path, names, deps);
  return { load, player, scope, snapshot, campaign, quest, entry, deps, tick: () => step() };
}

it.each(["complete", "remember", "afterUnlock"])("skips events, successor settlement and submission before %s progress", lockedProgress => {
  const { load, player, scope, snapshot, campaign, quest, entry, deps } = setup();
  Object.assign(quest, { lockedProgress });
  const runtime = load("conditions/index.js", ["creditKill", "inspect", "releaseHeld", "submit", "completeCondition"]);
  expect(runtime.creditKill(campaign, scope, "mod:mob", player)).toBe(0);
  runtime.inspect(player, campaign, scope);
  runtime.releaseHeld(scope, campaign, snapshot, [{ id: "open" }]);
  expect(runtime.submit(player, campaign, scope, quest, entry.condition)).toBe("unavailable");
  expect(runtime.completeCondition(player, campaign, scope, quest, entry.condition)).toBe(false);
  for (const fn of [snapshot.record, deps.transact, deps.rollRepeatable, deps.autoClaim, deps.enqueueQuestToast,
    deps.playQuestSound, player.sendMessage]) expect(fn).not.toHaveBeenCalled();
});

it("skips automatic, direct and choice rewards even if the old save is complete", () => {
  const { load, player, scope, snapshot, campaign, quest, deps } = setup();
  snapshot.record.mockReturnValue({ complete: true, rewards: {} });
  const runtime = load("rewards/index.js", ["claim", "claimChoice", "autoClaim"]);
  expect(runtime.claim(player, campaign, scope, quest, quest.rewards[0], snapshot)).toBe("unavailable");
  expect(runtime.claimChoice(player, campaign, scope, quest, quest.rewards[0], 0, snapshot)).toBe("unavailable");
  expect(runtime.autoClaim(player, campaign, scope, quest, snapshot)).toBe(0);
  expect(deps.transact).not.toHaveBeenCalled();
  expect(player.sendMessage).not.toHaveBeenCalled();
});

it("skips polls, script signals, block scans and structure discovery before touching records", () => {
  const { load, player, snapshot, campaign, quest, deps, tick } = setup();
  const eligible = vi.fn();
  expect(load("conditions/pollCore.js", ["pollStep"]).pollStep(1)).toMatchObject({ checks: 0 });
  load("conditions/nearbyBlock.js", ["startNearby"]).startNearby(eligible);
  tick();
  load("conditions/structures.js", ["inspectStructures"]).inspectStructures(player,
    [[campaign, [{ quest, condition: { structureId: "mod:fort" } }]]], { "mod:fort": { dimensionId: player.dimension.id } }, 1, eligible);
  for (const fn of [snapshot.record, deps.rollRepeatable, eligible, player.dimension.getBlocks,
    deps.system.sendScriptEvent, deps.completeCondition]) expect(fn).not.toHaveBeenCalled();
});
