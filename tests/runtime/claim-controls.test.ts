import { expect, it, vi } from "vitest";
import { ItemStack, mockContainer, loadRuntime } from "./chest-harness";
import { DETAIL_SLOTS } from "../../src/export/detailUi";

const { detailSlots, detailAction, detailPageTag } = loadRuntime<{ detailSlots: any; detailAction: any; detailPageTag: any }>(
  "ui/chestDetail.js", ["detailSlots", "detailAction", "detailPageTag"], {});
const quest = { id: "shop", chapterId: "start", conditions: [], excludeFromClaimAll: true,
  rewards: [{ id: "a", type: "xp" }, { id: "b", type: "random", animation: true }, { id: "c", type: "choice" }] };
const record = () => ({ complete: true, revision: 1, rewards: {} as Record<string, unknown> });

it("switches the inspect slot only for two outstanding direct rewards, never for bounties", () => {
  const rec = record();
  const slots = () => detailSlots(quest, rec, "claimable");
  expect(slots()).toHaveLength(DETAIL_SLOTS);
  rec.complete = false;
  expect(slots()[1].text).toContain("|inspect|");
  rec.complete = true;
  expect(slots()[1].text).toContain("|claim_all_quest|");
  expect(detailSlots(quest, rec, "claimable", null, undefined, 0, undefined, undefined, undefined, undefined,
    { state: "ready" })[1].text).toContain("|bty_claim|");
  rec.rewards.a = { state: "claimed" };
  expect(slots()[1].text).toContain("|inspect|");
  rec.rewards.b = { state: "claimed" };
  expect(slots()[1].text).toContain("|inspect|");
});

it("skips excluded quests for the chapter but confirms direct rewards in order without spinning or double grants", () => {
  const rec = record();
  const other = { ...quest, id: "other", excludeFromClaimAll: false, rewards: [{ id: "d", type: "item" }] };
  const scope = { id: "solo", revision: 0 };
  const sendMessage = vi.fn();
  const claim = vi.fn((_player, _campaign, _scope, _quest, reward) => {
    rec.rewards[reward.id] = { state: "claimed" };
    return "success";
  });
  const { claimChapter, updateDetail, pollDetail } = loadRuntime<{
    claimChapter: (view: unknown) => void;
    updateDetail: (view: unknown) => void;
    pollDetail: (view: unknown) => void;
  }>("ui/chest.js", ["claimChapter", "updateDetail", "pollDetail"], {
    key: () => "", scopeFor: () => scope, claim, ui: (id: string) => id, recordFor: () => rec,
    ItemStack, detailSlots, detailAction, detailPageTag, stateFor: () => "claimable",
  });
  const campaign = { id: "test", quests: [quest, other], questsById: new Map([[quest.id, quest], [other.id, other]]) };
  const container = mockContainer(60);
  const view = { scope, player: { sendMessage, getComponent: () => undefined }, campaign, chapter: { id: "start" },
    container, slots: [{ text: "page:sample" }], detail: { id: "shop", start: 10, quest } };
  claimChapter(view);
  expect(Object.keys(rec.rewards)).toEqual(["d"]);
  const slots = detailSlots(quest, rec, "claimable");
  const request = detailAction(slots[1].action, undefined, 1);
  expect(request.execute).toBeUndefined();
  const confirmation = detailSlots(quest, rec, "claimable", request.pending);
  expect(confirmation[4].text).toContain("|confirm|claim_all_quest|");
  expect(detailAction(confirmation[30].action, request.pending, 1)).toEqual({});
  expect(detailAction(confirmation[29].action, request.pending, 2).execute).toBeUndefined();
  expect(detailAction(confirmation[29].action, request.pending, 1).execute.kind).toBe("claim_all_quest");
  updateDetail(view);
  container.setItem(11);
  pollDetail(view);
  expect(container.getItem(14)?.nameTag).toContain("|confirm|claim_all_quest|");
  expect(claim).toHaveBeenCalledTimes(1);
  container.setItem(39);
  pollDetail(view);
  expect(container.getItem(11)?.nameTag).toContain("|inspect|");
  container.setItem(39);
  pollDetail(view);
  expect(claim.mock.calls.map(args => args[4].id)).toEqual(["d", "a", "b"]);
  expect(sendMessage).toHaveBeenCalledWith("choice_pending");
  expect(rec.rewards.c).toBeUndefined();
});

it("disables only the chapter batch action when all claimable quests are excluded", () => {
  const { chestSlots } = loadRuntime<{ chestSlots: any }>("ui/chestSlots.js", ["chestSlots"], {});
  const layout = { token: "page", actions: [{ kind: "claim_all" }], edges: [] };
  const batch = (excludeFromClaimAll: boolean) => chestSlots(layout,
    new Map([[quest.id, { ...quest, excludeFromClaimAll }]]), () => "claimable", undefined, undefined,
    undefined, undefined, undefined, undefined, undefined, { current: "start" })[1];
  expect(batch(true)).toEqual({ text: "|batch_disabled|" });
  expect(batch(false).action.kind).toBe("claim_all");
});
