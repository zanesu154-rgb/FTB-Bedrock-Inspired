import { describe, expect, it } from "vitest";
import { questVisibility } from "../../src/editor/visibility";
import { chapterAvailable } from "../../src/schema/dependencies";
import { parseConfig } from "../../src/schema/quest";
import { minimal } from "../helpers";
import { loadRuntime } from "../runtime/chest-harness";

describe("questVisibility and optional quest rules", () => {
  const runtime = loadRuntime<{
    createProgressSnapshot: (scope: unknown, campaign: unknown, readRecord: (scope: unknown, q: { id: string }) => unknown) => {
      complete: (id: string) => boolean;
      unlocked: (id: string) => boolean;
      progress: (chapterId: string) => { done: number; total: number };
      chapter: (chapterId: string) => boolean;
    };
    questVisibility: (quest: unknown, snapshot: unknown, page?: unknown) => string;
    requiredQuest: (quest: { optional?: boolean }) => boolean;
  }>("progress/store.js", ["createProgressSnapshot", "questVisibility", "requiredQuest"], { world: {} });

  function makeScenario() {
    const config = parseConfig(minimal());
    const campaign = config.campaigns[0];
    const baseQuest = campaign.quests[0];
    const makeQuest = (id: string, patch: Partial<typeof baseQuest> = {}) => ({
      ...structuredClone(baseQuest),
      id,
      deps: [],
      ...patch,
    });
    const page1 = campaign.chapters[0].pages[0];
    const page2 = { id: "page_lookahead", width: 200, height: 150, visibilityMode: "lookahead" as const };
    campaign.chapters[0].pages = [page1, page2];
    campaign.chapters.push({
      id: "ch2", titleKey: "tzgq.campaign.trail.ch2", icon: "book", order: 2,
      requires: { previousChapter: true },
      pages: [{ id: "p1", width: 200, height: 150 }],
    });
    campaign.quests = [
      makeQuest("root", { pageId: page1.id }),
      makeQuest("secret_q", { pageId: page1.id, deps: ["root"], visibility: "secret" }),
      makeQuest("hidden_q", { pageId: page1.id, deps: ["root"], visibility: "hidden" }),
      makeQuest("opt_q", { pageId: page1.id, optional: true }),
      // Lookahead chain on page2: seed -> b -> c -> d
      makeQuest("la_seed", { pageId: page2.id }),
      makeQuest("la_b", { pageId: page2.id, deps: ["la_seed"] }),
      makeQuest("la_c", { pageId: page2.id, deps: ["la_b"] }),
      makeQuest("la_d", { pageId: page2.id, deps: ["la_c"] }),
      // Hidden truncation: la_seed -> la_hid(hidden, needs la_seed + opt_q) -> la_after_hid
      makeQuest("la_hid", { pageId: page2.id, deps: ["la_seed", "opt_q"], visibility: "hidden" }),
      makeQuest("la_after_hid", { pageId: page2.id, deps: ["la_hid"] }),
      // Independent path bypasses hidden truncation
      makeQuest("la_alt", { pageId: page2.id, deps: ["la_hid", "la_seed"] }),
      // Cross-page dependency from page1 root -> page2 cross
      makeQuest("la_cross", { pageId: page2.id, deps: ["root"] }),
    ];
    return { config, campaign, page1, page2 };
  }

  function assertParity(completedIds: string[]) {
    const { campaign, page1, page2 } = makeScenario();
    const doneSet = new Set(completedIds);
    const runtimeCampaign = { ...campaign, questsById: new Map(campaign.quests.map(q => [q.id, q])) };
    const rtSnap = runtime.createProgressSnapshot({ id: "p1", parts: ["solo", campaign.id] }, runtimeCampaign, (_, q) => ({
      complete: doneSet.has(q.id), rewards: {}, revision: 0,
    }));
    const edSnap = {
      complete: (id: string) => rtSnap.complete(id),
      unlocked: (id: string) => rtSnap.unlocked(id),
      questsById: runtimeCampaign.questsById,
    };
    const results: Record<string, string> = {};
    for (const quest of campaign.quests) {
      const page = quest.pageId === page2.id ? page2 : page1;
      const rt = runtime.questVisibility(quest, rtSnap, page);
      const ed = questVisibility(quest, edSnap, page);
      expect(ed).toBe(rt);
      results[quest.id] = rt;
    }
    return { results, rtSnap, campaign };
  }

  it("matches runtime and editor visibility across default, secret/hidden, 2-hop lookahead, hidden truncation, and cross-page", () => {
    // Nothing complete
    const initial = assertParity([]).results;
    expect(initial.root).toBe("visible");
    expect(initial.secret_q).toBe("secret");
    expect(initial.hidden_q).toBe("hidden");
    expect(initial.la_seed).toBe("visible");
    expect(initial.la_b).toBe("hidden");
    expect(initial.la_c).toBe("hidden");
    expect(initial.la_d).toBe("hidden");
    expect(initial.la_hid).toBe("hidden");
    expect(initial.la_after_hid).toBe("hidden");
    expect(initial.la_alt).toBe("hidden");
    expect(initial.la_cross).toBe("hidden");

    // Complete root + la_seed:
    // - secret_q & hidden_q unlock -> visible
    // - la_b (1-hop) & la_c (2-hop) -> visible; la_d (3-hop) -> hidden
    // - la_hid still locked (needs opt_q) -> hidden; la_after_hid truncated -> hidden
    // - la_alt has independent path via la_seed -> visible
    // - la_cross (cross-page from root) -> visible
    const mid = assertParity(["root", "la_seed"]).results;
    expect(mid.secret_q).toBe("visible");
    expect(mid.hidden_q).toBe("visible");
    expect(mid.la_b).toBe("visible");
    expect(mid.la_c).toBe("visible");
    expect(mid.la_d).toBe("hidden");
    expect(mid.la_hid).toBe("hidden");
    expect(mid.la_after_hid).toBe("hidden");
    expect(mid.la_alt).toBe("visible");
    expect(mid.la_cross).toBe("visible");

    // Complete opt_q: la_hid unlocks -> visible, so la_after_hid is now reachable in 2 hops from la_seed!
    const unlockedHid = assertParity(["root", "la_seed", "opt_q"]).results;
    expect(unlockedHid.la_hid).toBe("visible");
    expect(unlockedHid.la_after_hid).toBe("visible");
  });

  it("excludes optional quests from chapter progress and previousChapter unlock", () => {
    const { campaign, rtSnap } = assertParity([
      "root", "secret_q", "hidden_q", "la_seed", "la_b", "la_c", "la_d", "la_hid", "la_after_hid", "la_alt", "la_cross",
    ]);
    // All 11 required quests in ch1 are done; opt_q is NOT done.
    expect(runtime.requiredQuest({ optional: true })).toBe(false);
    expect(runtime.requiredQuest({})).toBe(true);
    expect(rtSnap.progress(campaign.chapters[0].id)).toEqual({ done: 11, total: 11 });
    expect(rtSnap.chapter("ch2")).toBe(true);
    expect(chapterAvailable(campaign, campaign.chapters[1], id => rtSnap.complete(id))).toBe(true);
  });
});
