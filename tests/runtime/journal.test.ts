import { flowNavigationTag, flowNodeTag } from "../../src/editor/journalFlow";
import { modalTag } from "../../src/export/bookModals";
import { bountyBoardSchema } from "../../src/schema/quest";
import { expect, it, vi } from "vitest";
import { buildLayouts } from "../../src/export/layout";
import { minimal, node } from "../helpers";
import { ItemStack, loadRuntime, mockContainer } from "./chest-harness";

type Slot = { text: string; action?: { kind: string; id?: string } };
type Handler = (...params: unknown[]) => void;

async function journal(description = "", wide: Record<string, number> = {}, mode: "single" | "board" | "two" = "two") {
  const config = minimal();
  const book = config.campaigns[0];
  const chapter = book.chapters[0];
  const page = chapter.pages[0];
  chapter.pages.push({ ...page, id: "empty", skipWhenEmpty: true });
  book.chapters.push({ ...chapter, id: "extra", titleKey: "extra.title", order: 2, pages: [page] });
  book.quests = [
    node("ready"),
    node("done"),
    node("claimable", { rewards: [{ type: "xp", id: "reward", unit: "points", amount: 2 }] }),
    node("secret", { visibility: "secret", deps: ["ready"] }),
    node("hidden", { visibility: "hidden", deps: ["ready"], pageId: "empty" }),
    node("revealed", { visibility: "hidden", deps: ["ready"], reveal: { quests: ["done"] } }),
    node("another", { chapterId: "extra" }),
  ];
  const campaign = { ...book, questsById: new Map(book.quests.map(q => [q.id, q])) };
  const other = { ...book, id: "other", quests: [node("elsewhere")] };
  config.campaigns.push(other);
  const campaigns = new Map([[book.id, campaign], [other.id, {
    ...other, questsById: new Map(other.quests.map(q => [q.id, q])),
  }]]);
  if (mode !== "two") {
    config.campaigns.pop();
    campaigns.delete(other.id);
  }
  if (mode === "board") config.bounties = [bountyBoardSchema.parse({
    titleKey: "bounty.board", icon: "book", slots: 1, pools: [{ id: "pool", weight: 1, bounties: [{
      id: "hunt", titleKey: "bounty.hunt", descriptionKey: "bounty.description", icon: "book", weight: 1,
      conditions: [{ id: "check", type: "checkmark" }], rewards: [{ type: "xp", id: "xp", amount: 1, unit: "points" }],
    }] }],
  })];
  const built = await buildLayouts(config, { en_US: { [book.quests[0].descriptionKey]: description }, zh_CN: {} }, true);
  const container = mockContainer(500);
  const scope = { id: "test", revision: 0 };
  const player = { getComponent: () => undefined };
  const view = { player, container, campaign, scope, chapter, page, slots: [] as Slot[] };
  const detail = loadRuntime<Record<string, Handler>>("ui/chestDetail.js",
    ["detailSlots", "detailPageTag", "resetDetail", "detailAction"], {});
  const store = loadRuntime<Record<string, Handler>>("progress/store.js", ["stateFor"], {});
  const submit = vi.fn(), claim = vi.fn();
  let pinned = false;
  const chest = loadRuntime<Record<string, Handler>>("ui/chest.js", ["populate", "pollDetail", "pollModal", "pollBounty"], {
    bountyDefinitions: config.bounties ? [{ id: "bounty", page: "|bounty_board:0|", journal: true, slots: 1, maxActive: 1, rarities: ["rare"], metadataStart: 475, reputation: { unlocks: [{ at: 10, slots: 1 }] } }] : [], bountyAvailable: () => true,
    bountyOffer: () => undefined, formatCooldown: () => "1m",
    readBountyBoard: () => ({ state: { slots: [], nextRefresh: 20 }, tick: 0, reputation: 0, benefits: { slots: 1 } }),
    JOURNAL_WIDE: wide, ItemStack, layouts: built.tree, campaigns, bookModals: built.modals, modalStart: built.modalStart, key: () => "", ...store, ...detail,
    read: () => ({}), write: vi.fn(), inspect: vi.fn(), scopeFor: () => scope, submit, claim,
    recordFor: (_: unknown, q: { id: string }) => ({
      revision: 0, complete: ["done", "claimable"].includes(q.id), rewards: {}, conditions: {},
    }),
    pinStatus: () => pinned ? "unpin" : "pin",
    pinnedQuests: () => pinned ? [{ quest: book.quests[0], state: "active" }] : [],
    togglePin: () => { pinned = !pinned; },
  });
  chest.populate(view);
  const click = (index: number) => {
    expect(container.getItem(index)?.amount).toBe(2);
    container.setItem(index);
    if ("bounty" in view && view.bounty) chest.pollBounty(view);
    else chest.pollDetail(view);
  };
  const modalClick = (offset: number) => {
    container.setItem(built.modalStart + offset);
    chest.pollModal(view);
  };
  const rows = () => view.slots.slice(17).filter(row => row.text !== "|blank|").map(row => row.text.slice(96));
  const index = (id: string) => view.slots.findIndex(slot => slot.action?.id === id);
  return { pages: built.pages, view, rows, click, modalClick, index, container, start: built.pages[0].detailStart!, claim, submit };
}

it("lists visible chapters, masks secrets, skips hidden pages and respects early reveal and folding", async () => {
  const { rows, click, view, index, container } = await journal();
  const firstTitle = view.chapter.titleKey;
  expect(container.getItem(16)?.nameTag).toBe("tzgq.ui.journal_all_quests");
  expect(rows()).toEqual([firstTitle, node("ready").titleKey, node("done").titleKey,
    node("claimable").titleKey, "???", node("revealed").titleKey, "extra.title", node("another").titleKey]);
  expect(container.getItem(17 + rows().indexOf("???"))?.amount).toBe(1);
  expect(view.slots[index("revealed")].text).toContain("|locked|");
  expect(view.slots[index("ready")].text).toContain("|selected|");
  click(17);
  expect(rows()).toEqual([firstTitle, "extra.title", node("another").titleKey]);
  expect(view.slots[17].text).toContain("|closed|");
  expect(view.slots.slice(17).some(slot => slot.text.includes("|leaf|") && slot.text.includes(node("ready").titleKey))).toBe(false);
  click(17);
  click(5);
  expect(rows()).toEqual(["extra.title", node("another").titleKey]);
  expect(container.getItem(16)?.amount).toBe(2);
  expect(container.getItem(16)?.nameTag).toBe("extra.title");
  expect(view.chapter.id).toBe("extra");
  click(5);
  click(2);
  // Claimable quests have met their conditions, so they are listed as done.
  expect(rows()).toEqual([view.chapter.titleKey, node("done").titleKey, node("claimable").titleKey]);
  click(3);
  expect(rows()).toEqual([firstTitle, node("ready").titleKey,
    "extra.title", node("another").titleKey]);
});

it("marks gaps on both neighbouring rows and fills unused rows, so a clicked row cannot reflow the list", async () => {
  const { view, rows } = await journal();
  const list = view.slots.slice(17);
  const used = rows().length;
  // Row 0 is the open first chapter; the row after it asks for the tree gap too.
  expect(list[0].text).toContain("|open|");
  expect(list[1].text).toContain("|ao|");
  // The row before the second chapter asks for the chapter gap.
  const second = list.findIndex((row, i) => i > 0 && row.text.includes("|group|"));
  expect(list[second - 1].text).toContain("|gn|");
  expect(list.slice(used).every(row => row.text === "|blank|")).toBe(true);
  expect(view.slots.length).toBe((view as unknown as { journal: { start: number } }).journal.start);
  // Flags never push the localization key out of place.
  for (const row of list.slice(0, used)) expect(row.text.slice(0, 96)).toMatch(/^\|.*_*$/);
});

it("gives wide names a pre-wrapped key and extra lines requested by both neighbours", async () => {
  const ready = node("ready").titleKey;
  const done = node("done").titleKey;
  const { view } = await journal("", { [ready]: 2, [done]: 3 });
  const list = view.slots.slice(17);
  const two = list.findIndex(row => row.text.endsWith("tzgq.jl." + ready));
  expect(two).toBeGreaterThan(0);
  for (const tag of ["|l2|", "|l2c|", "|l2s|"]) expect(list[two].text).toContain(tag);
  expect(list[two].text).not.toContain("|l3|");
  expect(list[two].text).toContain("|n2|");
  expect(list[two - 1].text).toContain("|n1|");
  expect(list[two].text.slice(96)).toBe("tzgq.jl." + ready);
  const three = list.findIndex(row => row.text.endsWith("tzgq.jl." + done));
  expect(three).toBe(two + 1);
  // The row after a two-line name asks for line 2 only; after a three-line name, both.
  expect(list[three].text).toContain("|pl2|");
  expect(list[three].text).not.toContain("|pl3|");
  for (const tag of ["|n3|", "|l2|", "|l3|", "|l2c|", "|l3c|"]) expect(list[three].text).toContain(tag);
  for (const tag of ["|pl2|", "|pl3|"]) expect(list[three + 1].text).toContain(tag);
  // Even the longest flag set (selected, three lines, both gaps) keeps the key in place.
  const { view: selected } = await journal("", { [node("ready").titleKey]: 3 });
  for (const row of selected.slots.slice(17)) expect(row.text === "|blank|" || /_$/.test(row.text.slice(0, 96)) || row.text.length <= 96).toBe(true);
});

it("uses graph detail submissions, pin toggles and confirmed claims from the journal", async () => {
  const { rows, click, start, index, container, claim, submit } = await journal();
  expect(container.getItem(start + 37)?.nameTag).toBe("§r0/1");
  expect(container.getItem(start + 31)?.nameTag).toBe("§r0/1");
  expect(container.getItem(start + 37)?.nameTag).not.toBe("");
  expect(container.getItem(start + 31)?.nameTag).not.toBe("");
  expect(container.getItem(start + 5)?.nameTag).toBe("|ready||bar:0||show_bar||show_count||show_qty||show_action|");
  click(start + 17);
  expect(submit).toHaveBeenCalledOnce();
  click(start + 38);
  expect(rows().slice(0, 2)).toEqual(["tzgq.ui.pinned", node("ready").titleKey]);
  expect(rows().filter(key => key === node("ready").titleKey)).toHaveLength(1);
  click(start + 38);
  expect(rows()).not.toContain("tzgq.ui.pinned");
  click(index("claimable"));
  expect(container.getItem(start + 1)?.nameTag).toBe("|enabled|claim|");
  click(start + 1);
  expect(claim).not.toHaveBeenCalled();
  click(start + 29);
  expect(claim).toHaveBeenCalledOnce();
});

it("leaves a lone series title inert", async () => {
  const { container, view } = await journal("", {}, "single");
  expect(view.slots[16]).toEqual({ text: "tzgq.ui.journal_all_quests" });
  expect(container.getItem(16)?.amount).toBe(1);
  expect(container.getItem(12)?.nameTag).toBe("|disabled|");
});

it("opens the board from a scoped title and restores the journal on close", async () => {
  const { click, modalClick, container, view } = await journal("", {}, "board");
  expect(view.slots[16].action).toEqual({ kind: "modal_page", id: modalTag("campaign") });
  click(4);
  expect(view.slots[16].text).toBe(view.chapter.titleKey);
  click(16);
  expect(view).toMatchObject({ modal: { entries: expect.arrayContaining([
    expect.objectContaining({ action: expect.objectContaining({ kind: "modal_bounty" }) }),
  ]) } });
  modalClick(1);
  expect(container.getItem(0)?.nameTag).toBe("|bounty_board:0||info||scope:all|");
  click(4);
  expect(container.getItem(0)?.nameTag).toContain("|scope:rare|");
  expect(container.getItem(18)).toBeUndefined();
  click(4);
  click(18);
  expect(container.getItem(0)?.nameTag).toContain("|waiting|");
  click(19);
  expect(container.getItem(0)?.nameTag).toContain("|locked|");
  expect(container.getItem(488)?.nameTag).toBe("§r10");
  click(13);
  expect(container.getItem(0)?.nameTag).toContain("|journal:");
  click(16);
  expect(container.getItem(0)?.nameTag).toContain("|modal:campaign|");
});

it("restores journal details on modal dismissal, switches campaigns and blocks list input during confirmation", async () => {
  const { click, modalClick, index, start, container, view } = await journal();
  click(index("claimable"));
  click(start + 1);
  const confirmation = container.getItem(start + 4)?.nameTag;
  expect(confirmation).toContain("|confirm|");
  click(2);
  expect(container.getItem(start + 4)?.nameTag).toBe(confirmation);
  expect(container.getItem(1)?.nameTag).toBe("|selected|");
  click(start + 30);
  const selected = container.getItem(0)?.nameTag;
  click(16);
  expect(container.getItem(0)?.nameTag).toContain("|modal:campaign|");
  modalClick(8);
  expect(container.getItem(0)?.nameTag).toBe(selected);
  click(16);
  modalClick(1);
  expect(view.campaign.id).toBe("other");
  expect(view).toMatchObject({ journal: { page: 0, filter: "all" } });
  expect(view.slots[16].text).toBe("tzgq.ui.journal_all_quests");
  expect(container.getItem(0)?.nameTag).toContain("|journal:other||detail:");
  expect(index("elsewhere")).toBeGreaterThan(0);
  expect(index("claimable")).toBe(-1);
});

it("reuses a navigation slot for related journal entries and still excludes hidden tasks", async () => {
  const { rows, click, modalClick, start, container } = await journal("(quest:another) (quest:hidden)");
  expect(container.getItem(start + 3)?.nameTag).toContain("|related|");
  click(start + 3);
  expect(rows()).toEqual(["extra.title", node("another").titleKey]);
  expect(container.getItem(16)?.amount).toBe(2);
  click(16);
  expect(container.getItem(0)?.nameTag).toContain("|modal:campaign|");
  modalClick(8);
  expect(container.getItem(16)?.nameTag).toBe("tzgq.ui.journal_related");
  click(1);
  expect(rows()).toContain(node("ready").titleKey);
});

it.each([[0, 8, 0], [4, 8, 30], [8, 8, 60], [1, 1000, 3], [1, 8, 9], [99, 100, 57]])(
  "draws journal progress %i/%i at %i UI units", (count, target, width) => {
    const { detailSlots } = loadRuntime<{ detailSlots: (...args: unknown[]) => Slot[] }>(
      "ui/chestDetail.js", ["detailSlots"], {});
    const quest = { conditions: [{ type: "kill", id: "goal", count: target }], rewards: [] };
    const record = { conditions: { goal: { count, done: count === target } }, rewards: {} };
    const slots = detailSlots(quest, record, "active", false, ...Array(8), true);
    expect(slots[5].text).toContain("|bar:" + width + "|");
    expect(slots[5].text.includes("|done|")).toBe(count === target);
    expect(slots[5].text.includes("|show_done|")).toBe(count === target);
    expect(slots[5].text.includes("|show_bar|")).toBe(count !== target);
    expect(slots[5].text.includes("|show_count|")).toBe(count !== target);
    expect(slots[31].text).toMatch(/^\S+\/\S+$/);
  });

it("writes positive journal tags for unfinished, partial, done, claimable and claimed states", () => {
  const { detailSlots } = loadRuntime<{ detailSlots: (...args: unknown[]) => Slot[] }>(
    "ui/chestDetail.js", ["detailSlots"], {});
  const quest = {
    conditions: [{ type: "kill", id: "goal", count: 2 }],
    rewards: [{ type: "item", id: "gift", itemId: "minecraft:torch", count: 12 }],
  };
  const slots = (record: object, state: string) => detailSlots(quest, record, state, false, ...Array(8), true);
  const unfinished = slots({ conditions: {}, rewards: {} }, "active");
  expect(unfinished[5].text).toContain("|show_bar||show_count||show_qty|");
  expect(unfinished[5].text).not.toContain("|show_action|");
  expect(unfinished[5].text).not.toContain("|show_done|");
  expect(unfinished[11].text).toBe("|reward||show_qty|");
  const partial = slots({ conditions: { goal: { count: 1 } }, rewards: {} }, "active");
  expect(partial[5].text).toContain("|incomplete||bar:30||show_bar||show_count||show_qty|");
  expect(partial[31].text).toBe("§r1/2");
  const done = slots({ complete: true, conditions: { goal: { count: 2, done: true } }, rewards: {} }, "claimable");
  expect(done[5].text).toContain("|done|");
  expect(done[5].text).toContain("|show_done|");
  expect(done[5].text).not.toMatch(/\|show_(bar|count|qty|action)\|/);
  expect(done[11].text).toBe("|available||show_claimable|");
  const claimed = slots({
    complete: true, conditions: { goal: { count: 2, done: true } }, rewards: { gift: { state: "claimed" } },
  }, "complete");
  expect(claimed[11].text).toBe("|claimed||show_claimed|");
  const check = detailSlots({
    conditions: [{ type: "checkmark", id: "goal" }], rewards: [],
  }, { conditions: {}, rewards: {} }, "active", false, ...Array(8), true);
  expect(check[5].text).toContain("|show_action|");
  expect(check[5].text).toContain("|show_count|");
  expect(check[31].text).toBe("§r0/1");
});

it("keeps journal inspect on the detail action slot and hides it after the quest is finished", async () => {
  const { detailSlots } = loadRuntime<{ detailSlots: (...args: unknown[]) => Slot[] }>(
    "ui/chestDetail.js", ["detailSlots"], {});
  const quest = {
    conditions: [{ type: "checkmark", id: "goal" }],
    rewards: [{ type: "item", id: "gift", itemId: "minecraft:apple", count: 1 }],
  };
  const active = detailSlots(quest, { conditions: {}, rewards: {} }, "active", false, ...Array(8), true);
  expect(active[1]).toMatchObject({ text: "|enabled|inspect|", action: { kind: "inspect" } });
  expect(active[17]).toMatchObject({ action: { kind: "checkmark" } });
  const claimable = detailSlots(quest, { complete: true, conditions: { goal: { count: 1, done: true } }, rewards: {} },
    "claimable", false, ...Array(8), true);
  expect(claimable[1]).toMatchObject({ text: "|enabled|claim|", action: { kind: "claim" } });
  expect(claimable[31].text).toBe("§r1/1");
  const claimed = detailSlots(quest, {
    complete: true, conditions: { goal: { count: 1, done: true } }, rewards: { gift: { state: "claimed" } },
  }, "complete", false, ...Array(8), true);
  expect(claimed[1]).toBeUndefined();
});

it("uses the same independent flow state tags as the journal preview", () => {
  const runtime = loadRuntime<{ flowNodeTag: typeof flowNodeTag; flowNavigationTag: typeof flowNavigationTag }>(
    "ui/chest.js", ["flowNodeTag", "flowNavigationTag"], { key: () => "" });
  for (const visibility of ["visible", "secret", "hidden"] as const) {
    for (const status of ["locked", "active", "claimable", "complete"] as const) {
      for (const i of [0, 15, 16, 445]) for (const selected of [false, true]) {
        expect(runtime.flowNodeTag(i, visibility, status, selected)).toBe(flowNodeTag(i, visibility, status, selected));
      }
    }
  }
  const ribbons = ["ribbon", "selected", "hidden"];
  for (const prev of [false, true]) for (const next of [false, true]) {
    expect(runtime.flowNavigationTag(prev, next, ribbons)).toBe(flowNavigationTag(prev, next, ribbons));
  }
});

it("opens the selected flow page, pages within a chapter and keeps the original selection on close", async () => {
  const { click, start, container, index, view, pages } = await journal();
  const tag = (i: number) => container.getItem(i)?.nameTag;
  click(index("done"));
  const before = tag(0);
  click(start + 1);
  expect(tag(0)).toBe("|flow:" + pages[0].layoutId + "|");
  expect(tag(start + 11)).toContain("|s1||v1||c1|");
  expect(tag(start + 11)).toContain("|n2||v2||r2|");
  expect(tag(start + 11)).toContain("|q3|");
  expect(tag(start + 11)).toContain("|n4||v4||l4|");
  expect(container.getItem(4)?.amount).toBe(1); // Secret nodes cannot be clicked.
  expect(tag(start + 1)).toBe("|disabled|");
  expect(container.getItem(start + 1)?.amount).toBe(1);
  expect(tag(start + 39)).toBe("|next||s0||r1|");
  click(start + 2);
  expect(tag(0)).toBe("|flow:" + pages[1].layoutId + "|");
  expect(tag(start + 11)).toBe("|blank|"); // The page contains just one hidden quest.
  expect(tag(start + 2)).toBe("|disabled|");
  expect(container.getItem(start + 2)?.amount).toBe(1);
  expect(tag(start + 39)).toBe("|prev||s0||r1|");
  click(start + 1);
  expect(tag(0)).toBe("|flow:" + pages[0].layoutId + "|");
  click(start + 4);
  expect(tag(0)).toBe("|flow:" + pages[2].layoutId + "|");
  expect(tag(start + 39)).toBe("|r0||s1|");
  click(start);
  expect(tag(0)).toBe(before);
  expect(tag(start + 39)).toBeUndefined();
  expect(view.slots[index("done")].text).toContain("|selected|");
});

it("selects visible locked nodes and follows a bookmark to the first page without closing", async () => {
  const { click, start, container, view, index, pages } = await journal();
  click(start + 1);
  click(5); // Locked, but already revealed.
  expect(view.slots[index("revealed")].text).toContain("|selected|");
  expect(container.getItem(0)?.nameTag).toContain("|detail:" + pages[0].details![4].id + "|");
  click(start + 1);
  click(start + 2);
  click(start + 3);
  expect(container.getItem(0)?.nameTag).toBe("|flow:" + pages[0].layoutId + "|");
  click(start + 4);
  click(1);
  expect(view.chapter.id).toBe("extra");
  expect(view.slots[index("another")].text).toContain("|selected|");
  expect(container.getItem(0)?.nameTag).toContain("|detail:" + pages[2].details![0].id + "|");
  click(start + 1);
  expect(container.getItem(0)?.nameTag).toBe("|flow:" + pages[2].layoutId + "|");
});

it.each(["abandon", "claim"])("uses journal detail actions and returns to board info after %s", outcome => {
  const quest = node("hunt", { rewards: [{ type: "xp", id: "xp", amount: 1, unit: "points" }] });
  const offer = { quest, titleKey: quest.titleKey, detailId: "bty_hunt", rarity: "rare" };
  const record = { conditions: {}, rewards: {}, revision: 0, complete: false };
  const slot = { state: "offered", instance: 1, bountyId: "hunt", record };
  const board = { state: { slots: [slot], nextRefresh: 1200, lock: 0, completed: 0 }, tick: 0, benefits: { slots: 1 }, reputation: 0 };
  const container = mockContainer(500);
  const def = { id: "bounty", page: "|bounty_board:0|", journal: true, slots: 1, maxActive: 1, detailStart: 31, metadataStart: 84, rarities: ["rare"] };
  const view = { player: { getComponent: vi.fn() }, container, bounty: { def } };
  const detail = loadRuntime<Record<string, Handler>>("ui/chestDetail.js", ["detailSlots", "detailAction"], {});
  const claim = vi.fn();
  const chest = loadRuntime<Record<string, Handler>>("ui/chest.js", ["renderBountyBoard", "pollBounty"], {
    ...detail, ItemStack, key: () => "test", formatCooldown: () => "1m", inspect: vi.fn(), claim,
    bountyDefinitions: [def], bountyQuestId: () => "bounty:1",
    readBountyBoard: () => board, bountyOffer: () => slot.state === "empty" ? undefined : offer,
    activeBountyCampaign: () => ({ campaign: { questsById: new Map([["bounty:1", quest]]) }, scope: {} }),
    createProgressSnapshot: () => ({ record: () => record }),
    toggleBountyLock: () => { board.state.lock = 1; },
    acceptBounty: () => { slot.state = "active"; board.state.lock = 0; return true; },
    abandonBounty: () => { slot.state = "empty"; return true; },
    finishBounty: () => { if (!claim.mock.calls.length) return false; slot.state = "empty"; board.state.completed++; return true; },
  });
  chest.renderBountyBoard(view, board);
  const click = (i: number) => {
    expect(container.getItem(i)?.amount).toBe(2);
    container.setItem(i);
    chest.pollBounty(view);
  };
  click(18);
  click(69);
  expect(container.getItem(84)?.nameTag).toContain("|pinned|");
  click(32);
  expect(container.getItem(35)?.nameTag).toContain("|button_abandon|");
  if (outcome === "claim") {
    slot.state = "ready"; record.complete = true;
    chest.pollBounty(view);
    click(32);
  } else {
    click(32);
    expect(container.getItem(35)?.nameTag).toContain("|confirm|");
    click(60);
  }
  expect(container.getItem(0)?.nameTag).toContain("|info|");
  expect(container.getItem(93)?.nameTag).toBe(outcome === "claim" ? "§r1" : "§r0");
});
