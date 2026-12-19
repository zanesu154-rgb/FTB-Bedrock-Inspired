import { expect, it } from "vitest";
import { questVisibility, type VisibilityQuest } from "../../src/editor/visibility";
import { loadRuntime } from "../runtime/chest-harness";

const store = loadRuntime<{questVisibility: typeof questVisibility}>("progress/store.js", ["questVisibility"], {});
function check(quest: VisibilityQuest, completed: string[], open: boolean, expected: string, lookahead = false) {
  const questsById = new Map([[quest.id, quest]]);
  const campaign = { id: "book", questsById };
  const snapshot = {
    complete: (id: string) => completed.includes(id), unlocked: () => open, campaign, questsById,
  };
  const page = { id: "page", visibilityMode: lookahead ? "lookahead" as const : "all" as const, skipWhenEmpty: true };
  expect(questVisibility(quest, snapshot, page)).toBe(expected);
  expect(store.questVisibility(quest, snapshot, page)).toBe(expected);
  const runtime = loadRuntime<{skipPage: (...args: unknown[]) => boolean}>("ui/chest.js", ["skipPage"], {
    key: () => "", layouts: { book: { chapter: { page: { details: { c: "c" } } } } },
  });
  expect(runtime.skipPage(campaign, {id:"chapter"}, page, snapshot)).toBe(expected === "hidden");
}

for (const visibility of ["hidden", "secret"] as const) {
  it("reveals independently of all three unlock prerequisites for " + visibility, () => {
    const deps = ["a", "b", "d"];
    const node = { id: "c", visibility, deps, depMode: "all" as const, reveal: { quests: deps, mode: "any" as const } };
    check(node, [], false, visibility);
    check(node, ["a"], false, "visible");
    check(node, ["b"], false, "visible", true);
    check(node, deps, true, "visible");
    check({ ...node, reveal: { quests: deps, mode: 2 } }, ["a"], false, visibility);
    check({ ...node, reveal: { quests: deps, mode: 2 } }, ["a", "d"], false, "visible");
    check({ ...node, reveal: { quests: ["a"], mode: 4 } }, ["a"], false, "visible");
    check({ ...node, depMode: "any", deps: ["x"], reveal: { quests: deps, mode: "all" } }, ["a"], false, visibility);
  });
  const quest = {id:"c", visibility, deps:["b"], reveal:{quests:["a","d"]}};
  it("matches the runtime for locked, revealed, unlocked and completed " + visibility, () => {
    for (const open of [true,false]) {
      check(quest, ["a"], open, open ? "visible" : visibility);
      check(quest, ["a","d"], open, "visible");
      check(quest, ["a","d"], open, "visible", true);
    }
    check(quest, [], true, "visible", true);
    check(quest, ["c"], false, "visible");
    check(quest, ["a"], false, "hidden", true);
    check({...quest, depMode:"any"}, ["a"], false, "visible");
    check({...quest, depMode:"count", depCount:1}, ["a"], false, "visible");
    check({...quest, depMode:"count", depCount:3}, ["a"], false, visibility);
    check({...quest, depMode:"count", depCount:3}, ["a","d"], false, "visible");
    check({...quest, visibility:"visible"}, ["a","d"], false, "hidden", true);
  });
}
