import { expect, it, vi } from "vitest";
import { loadRuntime } from "./chest-harness";

const orb = { source: "vanilla", id: "random.orb" };
const chapter = { source: "builtin", id: "a".repeat(64), pitch: 1.6, volume: 0.25 };
const sounds = { questComplete: orb, chapterComplete: chapter, rewardClaimed: { source: "vanilla", id: "note.pling" } };
const xp = { id: "xp", type: "xp", unit: "points", amount: 2 };
const tasks = ["one", "two", "optional"].map(id => ({
  id, chapterId: "ch", pageId: "p", titleKey: id, deps: [], optional: id === "optional",
  conditions: [{ type: "checkmark", id: "check" }], rewards: [xp, { ...xp, id: "second" }],
}));

function setup(policy: unknown = sounds, toastStyle = "wupo") {
  const values = new Map<string, string>();
  const actor = () => ({
    isValid: true, id: crypto.randomUUID(), addExperience: vi.fn(), sendMessage: vi.fn(), playSound: vi.fn(),
    onScreenDisplay: { setTitle: vi.fn() }, dimension: { runCommand: vi.fn() }, addTag: vi.fn(), removeTag: vi.fn(),
  });
  const player = actor(), teammate = actor();
  const world = {
    getDynamicProperty: (key: string) => values.get(key),
    setDynamicProperty: vi.fn((key: string, value: string) => values.set(key, value)),
    getAllPlayers: () => [player, teammate],
  };
  const scope = { id: "team_1", parts: ["team", "c", "team_1"], owner: world };
  const scopeFor = () => scope;
  const load = loadRuntime<Record<string, any>>;
  const config = { schemaVersion: 2, sounds: policy, campaigns: [{
    id: "c", progressMode: "team", chapters: [{ id: "ch", pages: [{ id: "p" }] }], quests: structuredClone(tasks),
  }] };
  const campaign = load("config/index.js", ["campaigns"], { config }).campaigns.get("c");
  const store = load("progress/store.js", ["createProgressSnapshot", "transact", "conditionState", "markCondition", "unlocked", "rollRepeatable"], { world });
  const snapshot = store.createProgressSnapshot(scope, campaign);
  const system = { currentTick: 0, runTimeout: vi.fn(), clearRun: vi.fn() };
  const toast = load("ui/toast.js", ["playQuestSound", "enqueueQuestToast", "notify", "handleCustomHudBusy"], {
    system, world, scopeFor, toastStyle, completionToastEnabled: true,
  });
  const rewards = load("rewards/index.js", ["autoClaim", "claim", "claimChoice", "finishRewardBatch"], { ...store, ...toast });
  const conditions = load("conditions/index.js", ["inspect", "submit", "completeCondition", "creditEvent"], { ...store, ...toast, ...rewards });
  const [first, second, optional] = campaign.quests;
  const submit = (q = first, who = player) => conditions.submit(who, campaign, scope, q, q.conditions[0], snapshot);
  const claim = (q = first) => rewards.claim(player, campaign, scope, q, q.rewards[0], snapshot);
  const claimAll = () => load("ui/chest.js", ["claimChapter"], { ...rewards, scopeFor, key: () => "prefs" }).claimChapter(
    { campaign, player, scope, chapter: campaign.chapters[0] }, snapshot);
  return { first, second, optional, campaign, player, teammate, world, scope, store, rewards, conditions, toast, snapshot, system, submit, claim, claimAll };
}

it("dispatches only to the acting teammate on committed transitions, even with toasts disabled", () => {
  const h = setup();
  h.campaign.chapters[0].completionToast = "off";
  h.first.completionSound = { source: "imported", id: "b".repeat(64), pitch: 0.5, volume: 0.75 };
  expect(h.submit()).toBe("success");
  expect(h.submit(h.first, h.teammate)).toBe("unavailable");
  expect(h.player.playSound.mock.calls).toEqual([["tzgq.sound." + "b".repeat(64), { pitch: 0.5, volume: 0.75 }]]);
  h.second.completionSound = { source: "silent" };
  h.submit(h.second);
  expect(h.player.playSound).toHaveBeenLastCalledWith("tzgq.sound." + chapter.id, { pitch: 1.6, volume: 0.25 });
  h.optional.completionSound = { ...orb, volume: 0 };
  h.submit(h.optional);
  expect(h.player.playSound).toHaveBeenCalledTimes(2);
  expect(h.player.sendMessage).not.toHaveBeenCalled();
  expect(h.teammate.playSound).not.toHaveBeenCalled();
});

it("plays once per repeat cycle, but only the first cycle can complete a chapter", () => {
  const h = setup();
  h.first.repeatable = { cooldownSec: 1 };
  h.first.autoClaim = true;
  h.submit(h.second);
  h.player.playSound.mockClear();
  h.submit();
  expect(h.store.rollRepeatable(h.scope, h.campaign, h.first, h.snapshot, Date.now() + 2000)).toBe(true);
  h.submit();
  h.claim();
  expect(h.player.playSound.mock.calls.map(call => call[0])).toEqual([
    "tzgq.sound." + chapter.id, "note.pling", "random.orb", "note.pling",
  ]);
  expect(h.player.addExperience).toHaveBeenCalledTimes(4);
});

it("merges chapter claims, ignores duplicates and never replays completion on claim", () => {
  const h = setup();
  h.submit();
  h.submit(h.second);
  h.player.playSound.mockClear();
  h.claimAll();
  h.claimAll();
  expect(h.player.addExperience).toHaveBeenCalledTimes(4);
  expect(h.player.playSound.mock.calls).toEqual([["note.pling", { volume: 1, pitch: 1 }]]);
});

it("does not announce failed writes or unsuccessful rewards, including commands with durable receipts", () => {
  const h = setup();
  h.world.setDynamicProperty.mockImplementationOnce(() => { throw Error("full"); });
  expect(() => h.submit()).toThrow("full");
  expect(h.player.playSound).not.toHaveBeenCalled();
  h.submit();
  h.submit(h.second);
  h.player.playSound.mockClear();
  h.first.rewards[0] = { id: "cmd", type: "command", command: "say hello" };
  h.player.dimension.runCommand.mockReturnValue({ successCount: 0 });
  expect(h.claim()).toBe("success");
  expect(h.claim()).toBe("claimed");
  h.player.addExperience.mockImplementationOnce(() => { throw Error("offline"); });
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  try { expect(h.claim(h.second)).toBe("pending"); } finally { warn.mockRestore(); }
  expect(h.player.playSound).not.toHaveBeenCalled();
});

it("keeps successful choices and other notifications independent of audio failures", () => {
  const h = setup();
  h.player.playSound.mockImplementationOnce(() => { throw Error("audio"); });
  h.submit();
  expect(h.teammate.sendMessage).toHaveBeenCalled();
  const reward = { id: "pick", type: "choice", options: [xp, xp] };
  const choose = (index: number) => h.rewards.claimChoice(h.player, h.campaign, h.scope, h.first, reward, index, h.snapshot);
  expect(choose(-1)).toBe("unavailable");
  expect(choose(0)).toBe("success");
  expect(choose(0)).toBe("claimed");
  expect(h.player.playSound.mock.calls.map(call => call[0])).toEqual(["random.orb", "note.pling"]);
  expect(h.teammate.playSound).not.toHaveBeenCalled();
});

it.each(["btb", "ba", "wupo"])("suppresses %s adapter audio only for configured quests", adapter => {
  const h = setup(sounds, adapter);
  h.submit();
  h.toast.enqueueQuestToast(h.player, h.campaign, h.first, h.snapshot);
  expect(h.player.playSound.mock.calls).toEqual([["random.orb", { volume: 1, pitch: 1 }]]);
  expect(h.teammate.playSound).not.toHaveBeenCalled();
  const chapterOnly = setup({ chapterComplete: sounds.chapterComplete }, adapter);
  chapterOnly.submit();
  expect(chapterOnly.player.playSound.mock.calls).toEqual([["random.orb"]]);
  const legacy = setup(null, adapter);
  legacy.submit();
  expect(legacy.player.playSound.mock.calls).toEqual([["random.orb"]]);
  expect(legacy.teammate.playSound.mock.calls).toEqual([["random.orb"]]);
});

it("does not replay configured sounds when a deferred BTB notification resumes", () => {
  const h = setup(sounds, "btb");
  h.toast.handleCustomHudBusy(h.player.id + " 20");
  h.submit();
  expect(h.player.onScreenDisplay.setTitle).not.toHaveBeenCalled();
  h.system.currentTick = 20;
  const retry = h.system.runTimeout.mock.calls.find(([, delay]) => delay === 20)![0];
  retry();
  expect(h.player.onScreenDisplay.setTitle).toHaveBeenCalledTimes(1);
  expect(h.player.playSound).toHaveBeenCalledTimes(1);
});

it("plays on the initial automatic transition only, including polling and inspection", () => {
  const h = setup();
  h.first.conditions = [{ type: "reach_dimension", id: "dimension", dimensionId: "minecraft:overworld" }];
  Object.assign(h.player.dimension, { id: "minecraft:overworld" });
  for (let i = 0; i < 2; i++) h.conditions.inspect(h.player, h.campaign, h.scope, false, h.first, h.snapshot);
  for (let i = 0; i < 2; i++) h.conditions.completeCondition(h.player, h.campaign, h.scope, h.second, h.second.conditions[0], h.snapshot);
  expect(h.player.playSound.mock.calls.map(call => call[0])).toEqual(["random.orb", "tzgq.sound." + chapter.id]);
});

it("plays only the chapter override on the last required quest, even with legacy toast audio", () => {
  for (const policy of [null, sounds]) {
    const h = setup(policy);
    h.campaign.chapters[0].completionSound = { source: "vanilla", id: "random.toast" };
    h.submit();
    h.player.playSound.mockClear();
    h.teammate.playSound.mockClear();
    h.submit(h.second);
    expect(h.player.playSound.mock.calls).toEqual([["random.toast", { pitch: 1, volume: 1 }]]);
    expect(h.teammate.playSound).not.toHaveBeenCalled();
  }
});

it("plays the inherited chapter sound once instead of the last quest sound", () => {
  const h = setup();
  h.submit();
  h.player.playSound.mockClear();
  h.submit(h.second);
  expect(h.player.playSound.mock.calls).toEqual([["tzgq.sound." + chapter.id, { pitch: 1.6, volume: 0.25 }]]);
});

it.each([{ source: "silent" }, { ...orb, volume: 0 }])("blocks chapter inheritance but retains quest policy for %o", ref => {
  for (const silent of [true, false]) {
    const h = setup();
    h.campaign.chapters[0].completionSound = ref;
    h.submit();
    h.player.playSound.mockClear();
    if (silent) h.second.completionSound = { source: "silent" };
    h.submit(h.second);
    expect(h.player.playSound.mock.calls).toEqual(silent ? [] : [["random.orb", { pitch: 1, volume: 1 }]]);
  }
});

it.each([[undefined, "tzgq.ui.toast_complete", "one"], [{ headingKey: "own.h" }, "own.h", "one"], [{ headingKey: "own.h", nameKey: "own.n" }, "own.h", "own.n"]])(
  "sends the quest's own toast lines %j", (toast, heading, name) => {
    const h = setup();
    if (toast) h.first.toast = toast;
    h.submit();
    const { rawtext } = h.player.sendMessage.mock.calls.at(-1)![0];
    expect(rawtext.flatMap((part: { translate?: string }) => part.translate ?? [])).toEqual([heading, name]);
  });

it("keeps the BedrockAdvancements toast for a quest with its own first line, and the one of BTB for bounties", () => {
  const quest = setup(sounds, "ba"), plain = setup(sounds, "ba"), bounty = setup(sounds, "ba");
  quest.first.toast = { headingKey: "own.h", nameKey: "own.n" };
  quest.submit();
  plain.submit();
  const titles = (h: ReturnType<typeof setup>) => h.player.onScreenDisplay.setTitle.mock.calls.map(([title]) => String(title));
  expect(titles(quest)[0]).toContain("own.n");
  expect(titles(quest)[0].slice(0, 20)).toBe(titles(plain)[0].slice(0, 20));
  expect(titles(quest)[0]).not.toContain("tzgq_toast");
  bounty.toast.notify(bounty.player, { titleKey: "t", headingKey: "tzgq.ui.bounty_complete", toastId: "b0001", bounty: true });
  expect(titles(bounty)[0]).toContain("CUSTOMHUD:tzgq_toast:");
});
