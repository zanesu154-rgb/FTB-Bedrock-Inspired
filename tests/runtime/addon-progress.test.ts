import { expect, it, vi } from "vitest";
import { loadRuntime } from "./chest-harness";

const store = loadRuntime<Record<string, any>>("progress/store.js", [
  "createProgressSnapshot", "unlocked", "chapterUnlocked", "chapterForScope", "stateFor", "transact", "rollAllRepeatables", "questVisibility",
], {});

function fixture(policy: string, installed: boolean, completed: boolean) {
  const first = { id: "one", chapterId: "source", deps: [], repeatable: { cooldownSec: 1 }, rewards: [] };
  const second = { id: "two", chapterId: "next", deps: ["one"] };
  const chapters = [{ id: "source" }, { id: "next", requires: { previousChapter: true } },
    { id: "specific", requires: { mode: "all", quests: ["one"] } }, { id: "independent" }];
  const quests = [first, second];
  const campaign = { chapters, quests, questsById: new Map(quests.map(q => [q.id, q])),
    missingChapterPolicy: policy, missingAddons: (id: string) => id === "source" && !installed ? ["Gem"] : [] };
  const scope = { parts: ["solo", "book"], owner: { setDynamicProperty: vi.fn() }, id: "player" };
  const saved = { complete: completed, revision: 3, claimedAt: 1, conditions: { c: { count: 7, done: completed } }, rewards: {} };
  const snapshot = store.createProgressSnapshot(scope, campaign, (_: unknown, q: typeof second) => q.id === "one" ? saved : { complete: false });
  return { campaign, scope, snapshot, saved, first, second };
}

it.each(["satisfied", "blocked"])("checks unavailable chapter prerequisites as %s without changing real progress", policy => {
  const allow = policy === "satisfied";
  const { campaign, scope, snapshot, first, second } = fixture(policy, false, !allow);
  expect(snapshot.chapter("source")).toBe(false);
  expect(store.chapterForScope(scope, campaign, campaign.chapters[0], snapshot)).toBe(false);
  expect(snapshot.unlocked("one")).toBe(false);
  expect(snapshot.complete("one")).toBe(!allow);
  expect(store.stateFor(scope, campaign, first, undefined, snapshot)).toBe("locked");
  expect(store.questVisibility(first, snapshot, {})).toBe("hidden");
  for (const ch of campaign.chapters.slice(1, 3)) {
    expect(snapshot.chapter(ch.id)).toBe(allow);
    expect(store.chapterUnlocked(campaign, ch, snapshot.complete)).toBe(allow);
  }
  second.chapterId = "independent";
  expect(snapshot.unlocked("two")).toBe(allow);
  expect(store.unlocked(scope, campaign, second, snapshot)).toBe(allow);
  expect(store.questVisibility(second, snapshot, { visibilityMode: "lookahead" })).toBe(allow ? "visible" : "hidden");
});

it("leaves repeatable records untouched while unavailable and resumes from the same data after reload", () => {
  const { campaign, scope, snapshot, saved, first } = fixture("blocked", false, true);
  const op = vi.fn();
  store.transact(scope, campaign, first, op, snapshot);
  expect(op).not.toHaveBeenCalled();
  expect(store.rollAllRepeatables(scope, campaign, [first], snapshot, 9000)).toBe(false);
  expect(scope.owner.setDynamicProperty).not.toHaveBeenCalled();
  campaign.missingAddons = () => [];
  const next = store.createProgressSnapshot(scope, campaign, () => saved);
  expect(next.record(first.id)).toMatchObject({ revision: 3, conditions: { c: { count: 7 } } });
  expect(next.chapter("next")).toBe(true);
  expect(next.unlocked("two")).toBe(true);
  store.transact(scope, campaign, first, op, next);
  expect(op).toHaveBeenCalledWith(saved, expect.any(Function));
});
