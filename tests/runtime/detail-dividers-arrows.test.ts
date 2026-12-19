import { describe, expect, it, vi } from "vitest";
import {
  DETAIL_NEXT_SLOT, DETAIL_PREV_SLOT, DETAIL_SLOTS, OVERLAY_TEXTURE, questDetailUi,
} from "../../src/export/detailUi";
import { createBookModals } from "../../src/export/bookModals";
import { buildPackFiles } from "../../src/export/mcaddon";
import { newIdentity } from "../../src/store/progressMode";
import { skinView } from "../../src/skin/vanilla-icons";
import { context, loadPublicFrame, loadSampleConfig, loadTemplate } from "../helpers";
import { ItemStack, loadRuntime, mockContainer } from "./chest-harness";

describe("detail dividers, centered text & 39-slot nav arrows export", () => {
  it("renders 4 dividers below icons/buttons/modals, centers title and description, and uses 39 detail slots", async () => {
    expect(DETAIL_SLOTS).toBe(39);
    expect(DETAIL_PREV_SLOT).toBe(3);
    expect(DETAIL_NEXT_SLOT).toBe(37);

    const sample = loadSampleConfig();
    const quest = sample.campaigns[0].quests[0];
    quest.rewards.push({
      id: "r_choice",
      type: "choice",
      options: [
        { type: "item", itemId: "minecraft:diamond", count: 1 },
        { type: "xp", amount: 5, unit: "points" },
      ],
    });

    const btbUi = questDetailUi(quest, "d1", 40, context().lang, undefined, "btb");
    const protoUi = questDetailUi(quest, "d1", 40, context().lang, undefined, "prototype");
    const btbBody = Object.assign({}, ...btbUi.controls![1].body.controls!);
    const protoBody = Object.assign({}, ...protoUi.controls![1].body.controls!);

    for (const body of [btbBody, protoBody]) {
      for (const kind of ["pin", "unpin", "pin_limit"]) {
        const button = body[kind];
        expect(button.collection_index).toBe(78);
        expect(JSON.stringify(button.bindings)).toContain(`|${kind}|`);
        const { caption, press } = Object.assign({}, ...button.controls);
        expect(caption.text).toBe(kind === "unpin" ? "tzgq.ui.unpin" : "tzgq.ui.pin");
        expect(press.collection_index).toBe(78);
      }
    }

    // 4 dividers present, skin-specific textures, layer strictly below icons & modals.
    for (const name of ["divider_top", "divider_mid_v", "divider_mid_h", "divider_bottom"]) {
      expect(btbBody[name]).toMatchObject({ type: "image", texture: "textures/tzgq/detail_divider", layer: 1 });
      expect(protoBody[name]).toMatchObject({ type: "image", texture: OVERLAY_TEXTURE, layer: 1 });
      expect(btbBody[name].layer).toBeLessThan(btbBody.condition_icon_0.layer);
      expect(btbBody[name].layer).toBeLessThan(btbBody.reward_icon_0.layer);
      expect(btbBody[name].layer).toBeLessThan(btbBody.confirmation.layer);
      expect(btbBody[name].layer).toBeLessThan(btbBody[`choice_dialog_${quest.rewards.length - 1}`].layer);
    }
    // Horizontal dividers reach frame inner edges for both skins (BTB panel_bg=3; default start_canvas side border=8).
    for (const name of ["divider_top", "divider_mid_h", "divider_bottom"]) {
      expect(btbBody[name].offset[0]).toBe(3);
      expect(btbBody[name].size[0]).toBe(344);
      expect(protoBody[name].offset[0]).toBe(8);
      expect(protoBody[name].size[0]).toBe(334);
    }
    // Vertical divider cleanly joins divider_top bottom (40) to divider_mid_h top (101).
    for (const body of [btbBody, protoBody]) {
      expect(body.divider_mid_v.offset[1]).toBe(body.divider_top.offset[1] + body.divider_top.size[1]);
      expect(body.divider_mid_v.offset[1] + body.divider_mid_v.size[1]).toBe(body.divider_mid_h.offset[1]);
    }

    // Heading and scrollable description centered.
    expect(btbBody.heading.text_alignment).toBe("center");
    expect(btbBody.description_scroll.controls[0]["scroll@common.scrolling_panel"].$scrolling_content).toBe("chest.detail_desc_content");

    // Nav arrows bound to d+3 and d+37, gated on d+4 without " or ": an active arrow with a fixed
    // "view" tooltip, and a dark arrow without click mappings and a "none" tooltip (ftb-parity.md §3).
    for (const [kind, action] of [["prev", 43], ["next", 77]] as const) {
      const open = btbBody[`nav_${kind}`], none = btbBody[`nav_${kind}_none`];
      expect(open.collection_index).toBe(44);
      expect(none.collection_index).toBe(44);
      expect(JSON.stringify(open.bindings)).toContain(`|nav_${kind}|`);
      expect(JSON.stringify(none.bindings)).toContain(`|no_${kind}|`);
      const openChildren = Object.assign({}, ...open.controls);
      const noneChildren = Object.assign({}, ...none.controls);
      expect(openChildren.press.collection_index).toBe(action);
      expect(openChildren.press.button_mappings).toHaveLength(2);
      expect(noneChildren.press.button_mappings).toBeUndefined();
      expect(noneChildren.arrow_icon.color).toEqual([0.12, 0.12, 0.12]);
      const tip = (children: any) => Object.assign({}, ...children.press.controls[0].highlight.controls).body_text.controls[0].name;
      expect(tip(openChildren)).toMatchObject({ type: "label", localize: true, text: `tzgq.ui.nav_view_${kind}` });
      expect(tip(noneChildren)).toMatchObject({ type: "label", localize: true, text: `tzgq.ui.nav_none_${kind}` });
    }
    expect(JSON.stringify(btbUi)).not.toContain(" or ");

    // Full export passes checkChestUi with DETAIL_SLOTS=39 and packs arrow & divider textures.
    const { files, built } = await buildPackFiles({
      config: sample,
      lang: context().lang,
      skin: skinView("btb"),
      identity: newIdentity(),
      loadFrame: loadPublicFrame,
      template: loadTemplate(),
    });
    expect(built.modalStart).toBe(built.pages[0].detailStart! + 39);
    expect(files.has("Quests_RP/textures/tzgq/detail_divider.png")).toBe(true);
    expect(files.has("Quests_RP/textures/tzgq/detail_arrow_left.png")).toBe(true);
    expect(files.has("Quests_RP/textures/tzgq/detail_arrow_right.png")).toBe(true);
  });
});

describe("detail nav arrows runtime", () => {
  function setupRuntime() {
    const qRoot = { id: "q_root", chapterId: "ch1", pageId: "p1", titleKey: "t.root", deps: [], conditions: [{ id: "c1", type: "checkmark" }], rewards: [] };
    const qPrev2 = { id: "q_prev2", chapterId: "ch1", pageId: "p2", titleKey: "t.prev2", deps: [], conditions: [{ id: "c1", type: "checkmark" }], rewards: [] };
    const qHidden = { id: "q_hidden", chapterId: "ch1", pageId: "p1", titleKey: "t.hidden", deps: [], visibility: "hidden", conditions: [{ id: "c1", type: "checkmark" }], rewards: [] };
    const qSecret = { id: "q_secret", chapterId: "ch1", pageId: "p1", titleKey: "t.secret", deps: ["q_mid"], visibility: "secret", conditions: [{ id: "c1", type: "checkmark" }], rewards: [] };
    const qMid = {
      id: "q_mid", chapterId: "ch1", pageId: "p1", titleKey: "t.mid",
      deps: ["q_root", "q_prev2", "q_hidden"],
      conditions: [{ id: "c1", type: "checkmark" }],
      rewards: [{ id: "r_choice", type: "choice", options: [{ type: "xp", amount: 1, unit: "points" }, { type: "xp", amount: 2, unit: "points" }] }],
    };
    const qNext1 = { id: "q_next1", chapterId: "ch1", pageId: "p2", titleKey: "t.next1", deps: ["q_mid"], conditions: [{ id: "c1", type: "checkmark" }], rewards: [] };
    const qNextLockedCh = { id: "q_next_ch2", chapterId: "ch2", pageId: "p1", titleKey: "t.ch2", deps: ["q_mid"], conditions: [{ id: "c1", type: "checkmark" }], rewards: [] };

    const ch1 = { id: "ch1", titleKey: "t.ch1", icon: "book", order: 1, pages: [{ id: "p1", width: 240, height: 180 }, { id: "p2", width: 240, height: 180 }] };
    const ch2 = { id: "ch2", titleKey: "t.ch2", icon: "book", order: 2, requires: "previous", pages: [{ id: "p1", width: 240, height: 180 }] };
    const quests = [qRoot, qPrev2, qHidden, qSecret, qMid, qNext1, qNextLockedCh];
    const campaign = {
      id: "c1",
      titleKey: "t.c1",
      progressMode: "solo" as const,
      chapters: [ch1, ch2],
      quests,
      questsById: new Map(quests.map(q => [q.id, q])),
    };

    const config = { schemaVersion: 2 as const, campaigns: [campaign] };
    const bookModals = createBookModals(config as any);
    const modalStart = 120;
    const layouts = {
      c1: {
        ch1: {
          p1: { detailStart: 60, details: { q_root: "d_root", q_mid: "d_mid" }, actions: [], edges: [] },
          p2: { detailStart: 60, details: { q_prev2: "d_prev2", q_next1: "d_next1" }, actions: [], edges: [] },
        },
        ch2: {
          p1: { detailStart: 60, details: { q_next_ch2: "d_ch2" }, actions: [], edges: [] },
        },
      },
    };

    const records = new Map<string, any>([
      ["q_root", { revision: 1, complete: true, conditions: { c1: { count: 1, done: true } }, rewards: {} }],
      ["q_prev2", { revision: 1, complete: true, conditions: { c1: { count: 1, done: true } }, rewards: {} }],
      ["q_hidden", { revision: 0, complete: false, conditions: {}, rewards: {} }],
      ["q_secret", { revision: 0, complete: false, conditions: {}, rewards: {} }],
      ["q_mid", { revision: 1, complete: true, conditions: { c1: { count: 1, done: true } }, rewards: {} }],
      ["q_next1", { revision: 0, complete: false, conditions: {}, rewards: {} }],
      ["q_next_ch2", { revision: 0, complete: false, conditions: {}, rewards: {} }],
    ]);

    let ch2Unlocked = false;
    const sendMessage = vi.fn();
    const detailMod = loadRuntime<{ detailSlots: any; detailAction: any; detailPageTag: any; resetDetail: any }>(
      "ui/chestDetail.js", ["detailSlots", "detailAction", "detailPageTag", "resetDetail"], {},
    );
    const chest = loadRuntime<{
      showQuest: any; pollDetail: any; pollModal: any; updateDetail: any;
    }>("ui/chest.js", ["showQuest", "pollDetail", "pollModal", "updateDetail"], {
      key: () => "",
      read: () => ({}),
      write: vi.fn(),
      ItemStack,
      system: { currentTick: 0 },
      world: {},
      modalStart,
      bookModals,
      layouts,
      detailSlots: detailMod.detailSlots,
      detailAction: detailMod.detailAction,
      detailPageTag: detailMod.detailPageTag,
      resetDetail: detailMod.resetDetail,
      dependencyState: vi.fn(),
      scopeFor: () => ({ id: "solo", revision: 0 }),
      recordFor: (_s: any, q: any) => records.get(q.id) ?? { revision: 0, complete: false, conditions: {}, rewards: {} },
      createProgressSnapshot: () => ({
        campaign,
        record: (id: string) => records.get(id) ?? { revision: 0, complete: false, conditions: {}, rewards: {} },
        complete: (id: string) => Boolean(records.get(id)?.complete),
        unlocked: (id: string) => id !== "q_hidden" && id !== "q_secret",
        chapter: (id: string) => id === "ch1" || ch2Unlocked,
      }),
      chapterForScope: (_s: any, _c: any, ch: any) => ch.id === "ch1" || ch2Unlocked,
      questVisibility: (q: any) => q.visibility === "hidden" ? "hidden" : q.visibility === "secret" ? "secret" : "visible",
      stateFor: (_s: any, _c: any, q: any, rec?: any) => (rec ?? records.get(q.id))?.complete ? "claimable" : "active",
      cooldownRemainingMs: () => 0,
      progressRevision: () => 0,
      rollRepeatable: () => false,
      inspect: vi.fn(),
      claim: vi.fn(() => "success"),
      claimChoice: vi.fn(() => "success"),
      submit: vi.fn(() => "success"),
      ui: (id: string) => id,
      chestSlots: () => [{ text: "page:p1" }],
    });

    const container = mockContainer(500);
    const player = { id: "p1", sendMessage, getComponent: () => undefined };
    const view: any = {
      container, player, scope: { id: "solo", revision: 0 },
      campaign, chapter: ch1, page: ch1.pages[0],
      slots: [{ text: "page:p1" }],
    };

    return {
      chest, detailMod, view, container, sendMessage, records,
      ch1, ch2, qRoot, qPrev2, qMid, qNext1, qNextLockedCh,
      setCh2Unlocked: (v: boolean) => { ch2Unlocked = v; },
      modalStart,
    };
  }

  it("shows dark arrows for 0 targets, hides arrows during pending/inChoice, and excludes hidden/secret quests", () => {
    const h = setupRuntime();
    // q_root has 0 deps and 1 visible successor (q_mid).
    h.chest.showQuest(h.view, "q_root");
    expect(h.view.detail.slots[3]).toBeUndefined();
    expect(h.view.detail.slots[37]).toMatchObject({ text: "|enabled|", action: { kind: "nav_next" } });
    expect(h.view.detail.slots[4].text).toContain("|no_prev|");
    expect(h.view.detail.slots[4].text).toContain("|nav_next|");

    // q_mid has 3 deps (q_root, q_prev2, q_hidden) -> only 2 visible; 3 successors (q_next1, q_next_ch2, q_secret) -> only 2 visible.
    h.chest.showQuest(h.view, "q_mid");
    expect(h.view.detail.slots[3].action.targets.map((q: any) => q.id)).toEqual(["q_root", "q_prev2"]);
    expect(h.view.detail.slots[37].action.targets.map((q: any) => q.id)).toEqual(["q_next1", "q_next_ch2"]);

    // During inChoice or pending confirmation, arrows are removed from slots 3/37 and slot 4.
    const inChoiceSlots = h.detailMod.detailSlots(
      h.qMid, h.records.get("q_mid"), "claimable", undefined, () => 0, 0, () => undefined, 0,
      { prev: { targets: [h.qRoot], label: "根任务" }, next: { targets: [h.qNext1], label: "跨页下级" } },
    );
    expect(inChoiceSlots[3]).toBeUndefined();
    expect(inChoiceSlots[37]).toBeUndefined();
    expect(inChoiceSlots[4]).toEqual({ text: "|choice:0|" });

    const pendingSlots = h.detailMod.detailSlots(
      h.qMid, h.records.get("q_mid"), "claimable", { kind: "claim" }, () => 0, 0, () => undefined, undefined,
      { prev: { targets: [h.qRoot], label: "根任务" }, next: { targets: [h.qNext1], label: "跨页下级" } },
    );
    expect(pendingSlots[3]).toBeUndefined();
    expect(pendingSlots[37]).toBeUndefined();
    expect(pendingSlots[4].text).not.toContain("|nav_prev|");
    expect(pendingSlots[4].text).not.toContain("|nav_next|");
    expect(pendingSlots[4].text).not.toContain("|no_");
  });

  it("jumps directly on 1 target, opens the list over the detail on >=2 targets, switches pages, and blocks locked chapters", () => {
    const h = setupRuntime();
    // 1. Single target: q_root -> right arrow (slot 37) jumps directly to q_mid.
    h.chest.showQuest(h.view, "q_root");
    h.container.setItem(60 + 37);
    h.chest.pollDetail(h.view);
    expect(h.view.modal).toBeUndefined();
    expect(h.view.detail.quest.id).toBe("q_mid");

    // 2. Multi target: q_mid -> left arrow (slot 3) opens |modal:deps:c1:q_mid| with q_hidden hidden; the detail stays under it.
    h.container.setItem(60 + 3);
    h.chest.pollDetail(h.view);
    expect(h.view.detail.quest.id).toBe("q_mid");
    expect(h.view.modal.underlay).toContain("d_mid");
    expect(h.view.modal?.tag).toBe("|modal:deps:c1:q_mid|");
    const hiddenRow = h.view.modal.entries.find((e: any) => e.action.id === "q_hidden");
    expect(hiddenRow.text).toBe("n|hidden|");
    expect(hiddenRow.disabled).toBe(true);

    // 3. Cross-page jump from deps modal: click q_prev2 (on p2) -> switches page to p2 and opens q_prev2 detail.
    const prev2Row = h.view.modal.entries.find((e: any) => e.action.id === "q_prev2");
    h.container.setItem(h.modalStart + prev2Row.offset);
    h.chest.pollModal(h.view);
    expect(h.view.page.id).toBe("p2");
    expect(h.view.detail.quest.id).toBe("q_prev2");

    // 4. Cross-chapter locked jump: from q_mid -> right arrow opens |modal:next:c1:q_mid| (q_secret hidden),
    // clicking q_next_ch2 while ch2 is locked refuses jump and sends chapter_locked.
    h.view.page = h.ch1.pages[0];
    h.chest.showQuest(h.view, "q_mid");
    h.container.setItem(60 + 37);
    h.chest.pollDetail(h.view);
    expect(h.view.modal?.tag).toBe("|modal:next:c1:q_mid|");
    const secretRow = h.view.modal.entries.find((e: any) => e.action.id === "q_secret");
    expect(secretRow.text).toBe("n|hidden|");
    expect(secretRow.disabled).toBe(true);

    const ch2Row = h.view.modal.entries.find((e: any) => e.action.id === "q_next_ch2");
    h.container.setItem(h.modalStart + ch2Row.offset);
    h.chest.pollModal(h.view);
    expect(h.sendMessage).toHaveBeenCalledWith("chapter_locked");
    expect(h.view.chapter.id).toBe("ch1");
    expect(h.view.detail.quest.id).toBe("q_mid");
  });
});
