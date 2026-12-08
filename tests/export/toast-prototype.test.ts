import { describe, expect, it, vi } from "vitest";
import { buildPack, buildPackFiles } from "../../src/export/mcaddon";
import { buildChatScreenUi, buildHudScreenUi, HIDE_TOAST_EXPR, TOAST_ICON_FIELD_LEN, TOAST_PREFIX } from "../../src/export/toastUi";
import { parseLang } from "../../src/schema/lang";
import { skinView } from "../../src/skin/vanilla-icons";
import { newIdentity } from "../../src/store/progressMode";
import { context, loadPublicFrame, loadSampleConfig, loadTemplate } from "../helpers";
import { loadRuntime } from "../runtime/chest-harness";

describe("HUD completion toast prototype (§3)", () => {
  it("exports hud_screen.json and chat_screen.json using modifications only, with tzgq_ prefixes and no ' or '", async () => {
    const config = loadSampleConfig();
    const input = {
      config,
      lang: context().lang,
      skin: skinView("btb"),
      identity: newIdentity(),
      loadFrame: loadPublicFrame,
      template: loadTemplate(),
    };
    const { files } = await buildPackFiles(input);
    const packed = await buildPack(input);
    expect(packed.bytes.byteLength).toBeGreaterThan(0);

    const hudRaw = new TextDecoder().decode(files.get("Quests_RP/ui/hud_screen.json")!);
    const chatRaw = new TextDecoder().decode(files.get("Quests_RP/ui/chat_screen.json")!);
    expect(hudRaw).not.toContain(" or ");
    expect(chatRaw).not.toContain(" or ");

    const hud = JSON.parse(hudRaw);
    const chat = JSON.parse(chatRaw);

    expect(hud.namespace).toBe("hud");
    expect(hud.root_panel).toEqual({
      modifications: [expect.objectContaining({ array_name: "controls", operation: "insert_front" })],
    });
    expect(HIDE_TOAST_EXPR).toContain("'tzgq.t.'");
    expect(HIDE_TOAST_EXPR).toContain("'toast.'");
    expect(HIDE_TOAST_EXPR).toContain(" and ");
    expect(HIDE_TOAST_EXPR).not.toContain(" or ");

    const viewHide = {
      binding_type: "view",
      source_property_name: HIDE_TOAST_EXPR,
      target_property_name: "#visible",
    };
    // Child-control modifications on both vanilla and WUPO HUD chat paths (never overwrite bindings/controls).
    expect(hud["chat_grid_item/chat_background"]).toEqual({
      modifications: [{ array_name: "bindings", operation: "insert_back", value: [{ binding_name: "#text" }, viewHide] }],
    });
    expect(hud["chat_grid_item/chat_background/chat_text"]).toEqual({
      modifications: [{ array_name: "bindings", operation: "insert_back", value: [viewHide] }],
    });
    expect(hud["chat_grid_item/chat_text_panel/chat_text"]).toEqual({
      modifications: [{ array_name: "bindings", operation: "insert_back", value: [viewHide] }],
    });
    expect(hud["chat_grid_item/chat_text_panel/chat_text/chat_background"]).toEqual({
      modifications: [{ array_name: "bindings", operation: "insert_back", value: [viewHide] }],
    });
    const allowedHudKeys = new Set([
      "namespace",
      "root_panel",
      "chat_grid_item/chat_background",
      "chat_grid_item/chat_background/chat_text",
      "chat_grid_item/chat_text_panel/chat_text",
      "chat_grid_item/chat_text_panel/chat_text/chat_background",
    ]);
    for (const key of Object.keys(hud)) {
      if (allowedHudKeys.has(key)) continue;
      expect(key.startsWith("tzgq_")).toBe(true);
    }
    expect(hud.tzgq_toast_panel.size).toEqual(["100%", "100%cm + 0.5px"]);
    expect(hud.tzgq_toast_box).toMatchObject({
      type: "image",
      texture: "textures/ui/greyBorder",
      nineslice_size: 4,
      size: [160, 32],
    });
    expect(hud.tzgq_toast_in.duration).toBe(0.6);
    expect(hud.tzgq_toast_wait.duration).toBe(3.5);
    expect(hud.tzgq_toast_out.duration).toBe(0.6);
    expect(hud.tzgq_toast_out.destroy_at_end).toBe("chat_grid_item");
    expect(TOAST_PREFIX).toBe("tzgq.t.");
    expect(hudRaw).toContain("'%.7s'");
    expect(hudRaw).toContain(`'%.${TOAST_ICON_FIELD_LEN}s'`);

    // chat_screen.json appends #visible binding on child messages_text/text via modifications.
    expect(chat.namespace).toBe("chat");
    expect(Object.keys(chat)).toEqual(["namespace", "messages_text/text"]);
    expect(chat["messages_text/text"]).toEqual({
      modifications: [{ array_name: "bindings", operation: "insert_back", value: [viewHide] }],
    });

    // Both exported BP and RP manifests declare metadata.product_type = "addon" so worlds keep achievements enabled.
    const bpManifest = JSON.parse(new TextDecoder().decode(files.get("Quests_BP/manifest.json")!));
    const rpManifest = JSON.parse(new TextDecoder().decode(files.get("Quests_RP/manifest.json")!));
    expect(bpManifest.metadata).toEqual({ product_type: "addon" });
    expect(rpManifest.metadata).toEqual({ product_type: "addon" });

    // Language keys present in both locales.
    const zh = parseLang(new TextDecoder().decode(files.get("Quests_RP/texts/zh_CN.lang")!));
    const en = parseLang(new TextDecoder().decode(files.get("Quests_RP/texts/en_US.lang")!));
    expect(zh["tzgq.ui.toast_complete"]).toBe("任务完成");
    expect(en["tzgq.ui.toast_complete"]).toBe("Quest Complete");

    // Settings constant can turn off toast cleanly.
    const disabled = await buildPackFiles({ ...input, completionToastEnabled: false });
    expect(disabled.files.has("Quests_RP/ui/hud_screen.json")).toBe(false);
    expect(disabled.files.has("Quests_RP/ui/chat_screen.json")).toBe(false);
    expect(new TextDecoder().decode(disabled.files.get("Quests_BP/scripts/generated/settings.js")!))
      .toContain("export const completionToastEnabled = false;");
    expect(buildHudScreenUi().namespace).toBe("hud");
    expect(buildChatScreenUi().namespace).toBe("chat");
  });

  it("sends distinct quests immediately with no global throttle, debounces same key for 1500ms, and clears on leave", () => {
    let nowMs = 10_000;
    const nowSpy = vi.spyOn(Date, "now").mockImplementation(() => nowMs);
    try {
      const messages: unknown[] = [];
      const sounds: string[] = [];
      const player = {
        id: "p1",
        isValid: true,
        sendMessage: vi.fn((msg: unknown) => { messages.push(msg); }),
        playSound: vi.fn((sound: string) => { sounds.push(sound); }),
      };
      const toast = loadRuntime<{
        enqueueQuestToast: (p: unknown, c: unknown, q: unknown) => boolean;
        clearToastQueue: (id: string) => void;
      }>("ui/toast.js", ["enqueueQuestToast", "clearToastQueue"], {
        completionToastEnabled: true,
        toastIcons: {
          "c1/q1": "textures/items/diamond",
          "c1/q2": "textures/items/emerald",
          "c1/q3": "textures/items/torch",
        },
      });

      const campaign = { id: "c1" };
      // 3 distinct quests at the same timestamp all fire immediately (no queue / no global cooldown).
      expect(toast.enqueueQuestToast(player, campaign, { id: "q1", titleKey: "t.q1" })).toBe(true);
      expect(toast.enqueueQuestToast(player, campaign, { id: "q2", titleKey: "t.q2" })).toBe(true);
      expect(toast.enqueueQuestToast(player, campaign, { id: "q2", titleKey: "t.q2" })).toBe(false); // same key < 1500ms
      expect(toast.enqueueQuestToast(player, campaign, { id: "q3", titleKey: "t.q3" })).toBe(true);

      expect(messages).toHaveLength(3);
      expect(sounds).toEqual(["random.toast", "random.toast", "random.toast"]);
      const first = messages[0] as { rawtext: [{ text: string }, { translate: string }] };
      expect(first.rawtext[0].text.startsWith("tzgq.t.textures/items/diamond$")).toBe(true);
      expect(first.rawtext[0].text.length).toBe(7 + 150);
      expect(first.rawtext[1]).toEqual({ translate: "t.q1" });
      expect((messages[1] as { rawtext: [{ text: string }, { translate: string }] }).rawtext[1]).toEqual({ translate: "t.q2" });
      expect((messages[2] as { rawtext: [{ text: string }, { translate: string }] }).rawtext[1]).toEqual({ translate: "t.q3" });

      // Same key before 1500ms is still debounced; at +1500ms it sends again.
      nowMs += 1499;
      expect(toast.enqueueQuestToast(player, campaign, { id: "q2", titleKey: "t.q2" })).toBe(false);
      nowMs += 1;
      expect(toast.enqueueQuestToast(player, campaign, { id: "q2", titleKey: "t.q2" })).toBe(true);
      expect(messages).toHaveLength(4);

      // clearToastQueue resets per-player debounce map on leave.
      toast.clearToastQueue("p1");
      expect(toast.enqueueQuestToast(player, campaign, { id: "q2", titleKey: "t.q2" })).toBe(true);
      expect(messages).toHaveLength(5);
    } finally {
      nowSpy.mockRestore();
    }
  });

  it("coalesces multiple playerInventoryItemChange events in the same tick into one next-tick inspectCollect", () => {
    const scheduled: Array<() => void> = [];
    let onInvChange: ((ev: { player: unknown }) => void) | undefined;
    const inspectCollect = vi.fn();
    const campaign = { id: "c1", hasCollect: true };
    const scope = { id: "p1" };
    const eventStub = () => ({ subscribe: vi.fn() });
    const world = {
      afterEvents: {
        entityDie: eventStub(),
        playerBreakBlock: eventStub(),
        playerPlaceBlock: eventStub(),
        playerInteractWithEntity: eventStub(),
        itemStartUse: eventStub(),
        itemUse: eventStub(),
        itemCompleteUse: eventStub(),
        itemReleaseUse: eventStub(),
        itemStopUse: eventStub(),
        playerInventoryItemChange: {
          subscribe: vi.fn((cb: (ev: { player: unknown }) => void) => { onInvChange = cb; }),
        },
        playerLeave: eventStub(),
        playerDimensionChange: eventStub(),
        playerSpawn: eventStub(),
      },
    };
    const system = {
      currentTick: 10,
      beforeEvents: { startup: eventStub() },
      afterEvents: { scriptEventReceive: eventStub() },
      run: vi.fn((fn: () => void) => { scheduled.push(fn); }),
      sendScriptEvent: vi.fn(),
    };
    loadRuntime("main.js", ["flushCollectInspect", "scheduleCollectInspect"], {
      CommandPermissionLevel: { Any: 0, Admin: 2 },
      CustomCommandParamType: { Enum: 0, String: 1, PlayerSelector: 2 },
      CustomCommandSource: { Entity: 0, Server: 1 },
      CustomCommandStatus: { Success: 0, Failure: 1 },
      ItemStack: class {},
      system,
      world,
      buildId: "test",
      grantStarterBook: false,
      campaigns: new Map([["c1", campaign]]),
      creditEvent: vi.fn(),
      creditKill: vi.fn(),
      inspect: vi.fn(),
      inspectCollect,
      clearPollState: vi.fn(),
      startPolling: vi.fn(),
      scopeFor: vi.fn(() => scope),
      editTeam: vi.fn(),
      invalidateQuestBook: vi.fn(),
      trackQuestBooks: vi.fn(),
      ui: vi.fn(),
      clearToastQueue: vi.fn(),
    });

    expect(onInvChange).toBeTypeOf("function");
    // Flush startup broadcastPresence callback first.
    scheduled.splice(0, scheduled.length);

    const player = { id: "p1", isValid: true, typeId: "minecraft:player" };
    // Simulate picking up 5 stacks in the same tick.
    for (let i = 0; i < 5; i++) onInvChange!({ player });
    expect(scheduled).toHaveLength(1);
    expect(inspectCollect).not.toHaveBeenCalled();

    // Next tick runs exactly once for this player.
    scheduled.shift()!();
    expect(inspectCollect).toHaveBeenCalledTimes(1);
    expect(inspectCollect).toHaveBeenCalledWith(player, campaign, scope);
  });

  it("indexes non-consuming collect conditions into poll fallback and respects 20-tick interval", () => {
    const collectQuest = {
      id: "q_dirt",
      titleKey: "t.dirt",
      deps: [],
      conditions: [{ id: "c_dirt", type: "collect", itemId: "minecraft:dirt", count: 2 }],
      rewards: [],
    };
    const consumeQuest = {
      id: "q_stone",
      titleKey: "t.stone",
      deps: [],
      conditions: [{ id: "c_stone", type: "collect", itemId: "minecraft:stone", count: 2, consume: true }],
      rewards: [],
    };
    const cfgMod = loadRuntime<{
      indexCampaignEvents: (quests: unknown[]) => { pollConditions: Array<{ quest: { id: string } }>; hasCollect: boolean };
    }>("config/index.js", ["indexCampaignEvents"], {
      config: { schemaVersion: 2, campaigns: [] },
    });
    const indexed = cfgMod.indexCampaignEvents([collectQuest, consumeQuest]);
    expect(indexed.hasCollect).toBe(true);
    expect(indexed.pollConditions.map(e => e.quest.id)).toEqual(["q_dirt"]);

    const completed: string[] = [];
    const items = [{ typeId: "minecraft:dirt", amount: 2 }];
    const player = {
      id: "p1",
      isValid: true,
      getComponent: () => ({ container: { size: items.length, getItem: (i: number) => items[i] } }),
    };
    const campaign = {
      id: "c1",
      pollConditions: [{ quest: collectQuest, condition: collectQuest.conditions[0] }],
      scriptEvents: [],
    };
    const pollMod = loadRuntime<{
      pollStep: (tick?: number) => { playersChecked: number; checks: number };
    }>("conditions/poll.js", ["pollStep"], {
      system: { currentTick: 0 },
      world: { getAllPlayers: () => [player] },
      campaigns: new Map([["c1", campaign]]),
      completeCondition: vi.fn((_p, _c, _s, q) => { completed.push(q.id); return true; }),
      countInventory: (p: { getComponent: () => { container: { size: number; getItem: (i: number) => { typeId: string; amount: number } } } }) => {
        const map = new Map<string, number>();
        const c = p.getComponent().container;
        for (let i = 0; i < c.size; i++) {
          const it = c.getItem(i);
          if (it) map.set(it.typeId, (map.get(it.typeId) ?? 0) + it.amount);
        }
        return map;
      },
      conditionState: () => ({ done: false, count: 0 }),
      createProgressSnapshot: () => ({ record: () => ({ complete: false, conditions: {}, rewards: {} }) }),
      rollRepeatable: vi.fn(),
      scopeFor: () => ({ id: "p1" }),
      unlocked: () => true,
    });

    expect(pollMod.pollStep(100)).toEqual({ playersChecked: 1, checks: 1 });
    expect(completed).toEqual(["q_dirt"]);
    // Within 20 ticks, player is not re-polled.
    expect(pollMod.pollStep(110)).toEqual({ playersChecked: 0, checks: 0 });
    expect(pollMod.pollStep(120)).toEqual({ playersChecked: 1, checks: 1 });
  });
});
