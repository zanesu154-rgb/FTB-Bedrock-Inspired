import { describe, expect, it, vi } from "vitest";
import { buildPack, buildPackFiles } from "../../src/export/mcaddon";
import { BTB_HIDE_PAYLOAD, BTB_SHOW_PREFIX, BTB_TOAST_PREFIX, buildHudScreenUi, CUSTOMHUD_TITLE_CONTROLS, HIDE_CUSTOMHUD_EXPR } from "../../src/export/toastUi";
import { parseLang } from "../../src/schema/lang";
import { skinView } from "../../src/skin/vanilla-icons";
import { newIdentity } from "../../src/store/progressMode";
import { context, loadPublicFrame, loadSampleConfig, loadTemplate } from "../helpers";
import { loadRuntime } from "../runtime/chest-harness";

describe("HUD completion toast adapter (§3)", () => {
  it("exports 6-control CUSTOMHUD title hiding, visibility_changed latch, 3 slots, toastStyle setting, lang keys, and addon metadata", async () => {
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

    // Title channel only: no chat_screen.json and no chat_grid_item.
    expect(files.has("Quests_RP/ui/chat_screen.json")).toBe(false);
    const hudRaw = new TextDecoder().decode(files.get("Quests_RP/ui/hud_screen.json")!);
    expect(hudRaw).not.toContain(" or ");
    expect(hudRaw).not.toContain("chat_grid_item");

    const hud = JSON.parse(hudRaw);
    expect(hud.namespace).toBe("hud");
    expect(hud.hud_title_text).toBeUndefined();
    expect(hud.root_panel).toEqual({
      modifications: [expect.objectContaining({ array_name: "controls", operation: "insert_front" })],
    });
    expect(HIDE_CUSTOMHUD_EXPR).toBe("(not (('%.10s' * #hud_title_text_string) = 'CUSTOMHUD:'))");
    for (const path of CUSTOMHUD_TITLE_CONTROLS) {
      expect(hud[path]).toEqual({
        modifications: [
          {
            array_name: "bindings",
            operation: "insert_back",
            value: [
              { binding_name: "#hud_title_text_string", binding_type: "global" },
              {
                binding_type: "view",
                source_property_name: HIDE_CUSTOMHUD_EXPR,
                target_property_name: "#visible",
              },
            ],
          },
        ],
      });
    }
    const allowedHudKeys = new Set<string>(["namespace", "root_panel", ...CUSTOMHUD_TITLE_CONTROLS]);
    for (const key of Object.keys(hud)) {
      if (allowedHudKeys.has(key)) continue;
      expect(key.startsWith("tzgq_")).toBe(true);
    }

    // Latch uses global binding_name_override + visibility_changed into dedicated #tzgq_toast_title property.
    expect(BTB_TOAST_PREFIX).toBe("CUSTOMHUD:tzgq_toast:");
    expect(BTB_SHOW_PREFIX).toBe("CUSTOMHUD:tzgq_toast:[s]");
    expect(BTB_HIDE_PAYLOAD).toBe("CUSTOMHUD:tzgq_toast:[h]");
    expect(hud.tzgq_toast_latch.property_bag).toEqual({ "#tzgq_toast_title": "" });
    expect(hud.tzgq_toast_latch.bindings).toEqual([
      { binding_name: "#hud_title_text_string" },
      {
        binding_name: "#hud_title_text_string",
        binding_name_override: "#tzgq_toast_title",
        binding_condition: "visibility_changed",
      },
      {
        binding_type: "view",
        source_property_name: "((('%.21s' * #hud_title_text_string) = 'CUSTOMHUD:tzgq_toast:') and (not (#hud_title_text_string = #tzgq_toast_title)))",
        target_property_name: "#visible",
      },
    ]);

    // BA-style factory: hud_title_text_factory re-instantiates tzgq_toast_stack per title; stack reads the latch by name
    // (no resolve_sibling_scope), parses the 3 slots itself; slots are its children and read from the stack.
    expect(hud.tzgq_toast_factory.factory).toEqual({
      name: "hud_title_text_factory",
      control_ids: { hud_title_text: "tzgq_toast_stack@hud.tzgq_toast_stack" },
    });
    expect(JSON.stringify(hud.tzgq_toast_root.controls)).toContain("tzgq_toast_factory");
    const stackBindings = hud.tzgq_toast_stack.bindings;
    expect(stackBindings[0]).toEqual({ binding_type: "view", source_control_name: "tzgq_toast_latch", source_property_name: "#tzgq_toast_title", target_property_name: "#tzgq_latched" });
    expect(JSON.stringify(hud.tzgq_toast_stack)).not.toContain("#hud_title_text_string");
    expect(hud.tzgq_toast_stack.controls.length).toBe(3);
    // BA step-wise parsing on stack and on every slot.
    for (const bindings of [stackBindings, ...[0, 1, 2].map((i) => hud[`tzgq_toast_slot_${i}`].bindings)]) {
      expect(bindings).toEqual(
        expect.arrayContaining([
          { binding_type: "view", source_property_name: "(#tzgq_latched - 'CUSTOMHUD:tzgq_toast:')", target_property_name: "#tzgq_stateful" },
          { binding_type: "view", source_property_name: "('%.3s' * #tzgq_stateful)", target_property_name: "#tzgq_state" },
          { binding_type: "view", source_property_name: "(#tzgq_stateful - #tzgq_state)", target_property_name: "#tzgq_body" },
          { binding_type: "view", source_property_name: "(#tzgq_state = '[s]')", target_property_name: "#tzgq_show" },
        ]),
      );
      expect(JSON.stringify(bindings)).not.toContain("- '[");
    }
    for (const idx of [0, 1, 2]) {
      const slot = hud[`tzgq_toast_slot_${idx}`];
      expect(JSON.stringify(slot)).not.toContain("#hud_title_text_string");
      expect(slot.bindings).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ source_control_name: "tzgq_toast_stack", source_property_name: "#tzgq_latched", resolve_sibling_scope: true }),
          expect.objectContaining({ target_property_name: "#visible", source_property_name: "(#tzgq_show and (not (#tzgq_id = '')))" }),
        ]),
      );
    }
    // Debug lines live inside the stack and are absent from formal exports.
    expect(JSON.stringify(hud.tzgq_toast_stack.controls)).not.toContain("tzgq_debug");
    expect(JSON.stringify(buildHudScreenUi(true).tzgq_toast_stack.controls)).toContain("tzgq_debug_stateful_line");
    expect(hud.tzgq_toast_slot_0).toMatchObject({ type: "image", texture: "textures/ui/greyBorder", nineslice_size: 4, size: [160, 32], offset: [-4, 4] });
    expect(hud.tzgq_toast_slot_1.offset).toEqual([-4, 38]);
    expect(hud.tzgq_toast_slot_2.offset).toEqual([-4, 72]);
    // Debug panel is excluded from formal exports by default, and included when toastDebugOverlay is true.
    expect(hud.tzgq_debug_panel).toBeUndefined();
    expect(buildHudScreenUi(true).tzgq_debug_panel).toBeDefined();

    // Every exported toast icon path is <= 64 chars, and toastIds assigns q+4-digit ids.
    const toastIconsRaw = new TextDecoder().decode(files.get("Quests_BP/scripts/generated/toastIcons.js")!);
    expect(toastIconsRaw).toContain("export const toastIds =");
    const iconsMatch = /export const toastIcons = (\{[\s\S]*?\});/.exec(toastIconsRaw);
    expect(iconsMatch).not.toBeNull();
    const parsedIcons = JSON.parse(iconsMatch![1]) as Record<string, string>;
    expect(Object.keys(parsedIcons).length).toBeGreaterThan(0);
    for (const iconPath of Object.values(parsedIcons)) {
      expect(iconPath.length).toBeLessThanOrEqual(64);
    }

    // Both exported BP and RP manifests declare metadata.product_type = "addon".
    const bpManifest = JSON.parse(new TextDecoder().decode(files.get("Quests_BP/manifest.json")!));
    const rpManifest = JSON.parse(new TextDecoder().decode(files.get("Quests_RP/manifest.json")!));
    expect(bpManifest.metadata).toEqual({ product_type: "addon" });
    expect(rpManifest.metadata).toEqual({ product_type: "addon" });

    // Language keys present in both locales (BTB built-in, BA category, and short tzgq.toast.q0001).
    const zh = parseLang(new TextDecoder().decode(files.get("Quests_RP/texts/zh_CN.lang")!));
    const en = parseLang(new TextDecoder().decode(files.get("Quests_RP/texts/en_US.lang")!));
    expect(zh["tzgq.ui.toast_complete"]).toBe("任务完成");
    expect(en["tzgq.ui.toast_complete"]).toBe("Quest Complete");
    expect(zh["ba.toast.tzgq_quest"]).toBe("任务完成");
    expect(en["ba.toast.tzgq_quest"]).toBe("Quest Complete");
    expect(zh["tzgq.toast.q0001"]).toBeTruthy();
    expect(en["tzgq.toast.q0001"]).toBeTruthy();

    // Default toastStyle is "auto"; explicit toastStyle is serialized into settings.js.
    expect(new TextDecoder().decode(files.get("Quests_BP/scripts/generated/settings.js")!))
      .toContain('export const toastStyle = "auto";');
    const forcedWupo = await buildPackFiles({ ...input, toastStyle: "wupo" });
    expect(new TextDecoder().decode(forcedWupo.files.get("Quests_BP/scripts/generated/settings.js")!))
      .toContain('export const toastStyle = "wupo";');

    // Settings constant can turn off toast cleanly.
    const disabled = await buildPackFiles({ ...input, completionToastEnabled: false });
    expect(disabled.files.has("Quests_RP/ui/hud_screen.json")).toBe(false);
    expect(buildHudScreenUi().namespace).toBe("hud");
  });

  it("auto-detects adapter priority (WUPO > BA > BTB), formats 2-line WUPO toast, and falls back to BTB on error", () => {
    const present = new Set<string>(["ms:book_of_knowledge", "ba:advancement_book"]);
    const itemGet = vi.fn((id: string) => (present.has(id) ? { id } : undefined));
    const messages: unknown[] = [];
    const titles: string[] = [];
    const player = {
      id: "p1",
      isValid: true,
      sendMessage: vi.fn((msg: unknown) => { messages.push(msg); }),
      playSound: vi.fn(),
      onScreenDisplay: { setTitle: vi.fn((text: string) => { titles.push(text); }) },
    };
    const toast = loadRuntime<{
      detectToastAdapter: () => string;
      resetToastAdapterCache: () => void;
      notify: (p: unknown, payload: { icon: string; titleKey: string }) => boolean;
    }>("ui/toast.js", ["detectToastAdapter", "resetToastAdapterCache", "notify"], {
      ItemTypes: { get: itemGet, getAll: () => [] },
      EntityTypes: { getAll: () => [] },
      system: { currentTick: 0, runTimeout: vi.fn(), clearRun: vi.fn() },
      completionToastEnabled: true,
      toastStyle: "auto",
      toastIcons: {},
    });

    // WUPO + BA both present -> WUPO wins, and result is cached.
    expect(toast.detectToastAdapter()).toBe("wupo");
    const callsAfterFirst = itemGet.mock.calls.length;
    expect(toast.notify(player, { icon: "textures/items/diamond", titleKey: "t.q1" })).toBe(true);
    expect(itemGet.mock.calls.length).toBe(callsAfterFirst);
    const wupoMsg = messages[0] as { rawtext: Array<{ text?: string; translate?: string }> };
    expect(wupoMsg.rawtext[0].text?.startsWith("toast.textures/items/diamond$")).toBe(true);
    expect(wupoMsg.rawtext[0].text?.length).toBe(6 + 150);
    expect(wupoMsg.rawtext[1].text?.startsWith("textures/ui/questbook/toast_task$")).toBe(true);
    expect(wupoMsg.rawtext[1].text?.length).toBe(50);
    expect(wupoMsg.rawtext.slice(2)).toEqual([
      { text: "§e" },
      { translate: "tzgq.ui.toast_complete" },
      { text: "§r\n" },
      { translate: "t.q1" },
    ]);

    // If WUPO sendMessage throws, notify falls back to BTB built-in title toast ([s] prefix, 234 chars).
    player.sendMessage.mockImplementationOnce(() => { throw new Error("chat unavailable"); });
    expect(toast.notify(player, { icon: "textures/items/emerald", titleKey: "t.q2" })).toBe(true);
    expect(titles).toHaveLength(1);
    expect(titles[0].length).toBe(234);
    expect(titles[0].startsWith("CUSTOMHUD:tzgq_toast:[s]Aq0001textures/items/emerald$")).toBe(true);

    // Only BA present -> BA wins.
    present.delete("ms:book_of_knowledge");
    toast.resetToastAdapterCache();
    expect(toast.detectToastAdapter()).toBe("ba");

    // Neither present -> BTB wins.
    present.clear();
    toast.resetToastAdapterCache();
    expect(toast.detectToastAdapter()).toBe("btb");
  });

  it("drives BedrockAdvancements [i]/[o]/[h] with $ padding and keeps BTB slots hidden on foreign titles", () => {
    const titles: string[] = [];
    const timeouts: Array<{ fn: () => void; delay: number }> = [];
    const player = {
      id: "p1",
      isValid: true,
      playSound: vi.fn(),
      onScreenDisplay: { setTitle: vi.fn((text: string) => { titles.push(text); }) },
    };
    const toast = loadRuntime<{
      notify: (p: unknown, payload: { icon: string; titleKey: string }) => boolean;
    }>("ui/toast.js", ["notify"], {
      ItemTypes: { get: () => undefined, getAll: () => [] },
      EntityTypes: { getAll: () => [] },
      system: {
        currentTick: 0,
        runTimeout: vi.fn((fn: () => void, delay: number) => { timeouts.push({ fn, delay }); return timeouts.length; }),
        clearRun: vi.fn(),
      },
      completionToastEnabled: true,
      toastStyle: "ba",
      toastIcons: {},
      toastIds: {},
    });

    expect(toast.notify(player, { icon: "textures/items/diamond", titleKey: "t.q1" })).toBe(true);
    expect(toast.notify(player, { icon: "textures/items/emerald", titleKey: "t.q2" })).toBe(true);
    expect(titles).toHaveLength(1);
    const baFirst = titles[0];
    expect(baFirst).toBe(
      `CUSTOMHUD:ba_toast:[i]tzgq_quest${"$".repeat(10)}t.q1${"$".repeat(196)}textures/items/diamond${"$".repeat(178)}`,
    );
    // Foreign titles (BA or normal /title) never match BTB's latch prefix CUSTOMHUD:tzgq_toast:
    expect(baFirst.slice(0, BTB_TOAST_PREFIX.length)).not.toBe(BTB_TOAST_PREFIX);
    expect("Hello World".slice(0, BTB_TOAST_PREFIX.length)).not.toBe(BTB_TOAST_PREFIX);

    // Fire [o] then [h], which immediately pops q2 [i].
    timeouts[0].fn();
    expect(titles[1].startsWith("CUSTOMHUD:ba_toast:[o]tzgq_quest$")).toBe(true);
    timeouts[1].fn();
    expect(titles[2].startsWith("CUSTOMHUD:ba_toast:[h]tzgq_quest$")).toBe(true);
    expect(titles[3].startsWith("CUSTOMHUD:ba_toast:[i]tzgq_quest$")).toBe(true);
    expect(titles[3]).toContain("t.q2$");
  });

  it("handles 5 consecutive BTB built-in toasts: max 3 active (234 chars), shifts up on expiry, ends with [h]", () => {
    let tick = 10;
    const titles: string[] = [];
    let pendingExpiry: (() => void) | undefined;
    const player = {
      id: "p1",
      isValid: true,
      playSound: vi.fn(),
      onScreenDisplay: { setTitle: vi.fn((text: string) => { titles.push(text); }) },
    };
    const toast = loadRuntime<{
      enqueueQuestToast: (p: unknown, c: unknown, q: unknown) => boolean;
    }>("ui/toast.js", ["enqueueQuestToast"], {
      ItemTypes: { get: () => undefined, getAll: () => [] },
      EntityTypes: { getAll: () => [] },
      system: {
        get currentTick() { return tick; },
        runTimeout: vi.fn((fn: () => void) => { pendingExpiry = fn; return 1; }),
        clearRun: vi.fn(),
      },
      completionToastEnabled: true,
      toastStyle: "btb",
      toastIcons: {
        "c1/q1": "textures/items/diamond",
        "c1/q2": "textures/items/emerald",
        "c1/q3": "textures/items/torch",
        "c1/q4": "textures/items/apple",
        "c1/q5": "textures/items/bread",
      },
      toastIds: {
        "c1/q1": "q0001",
        "c1/q2": "q0002",
        "c1/q3": "q0003",
        "c1/q4": "q0004",
        "c1/q5": "q0005",
      },
    });

    const campaign = { id: "c1" };
    expect(toast.enqueueQuestToast(player, campaign, { id: "q1", titleKey: "t.q1" })).toBe(true);
    tick = 20;
    expect(toast.enqueueQuestToast(player, campaign, { id: "q2", titleKey: "t.q2" })).toBe(true);
    tick = 30;
    expect(toast.enqueueQuestToast(player, campaign, { id: "q3", titleKey: "t.q3" })).toBe(true);
    // 4th and 5th are queued.
    expect(toast.enqueueQuestToast(player, campaign, { id: "q4", titleKey: "t.q4" })).toBe(true);
    expect(toast.enqueueQuestToast(player, campaign, { id: "q5", titleKey: "t.q5" })).toBe(true);
    expect(titles).toHaveLength(3);
    expect(titles[2].length).toBe(234);
    expect(titles[2].startsWith("CUSTOMHUD:tzgq_toast:[s]")).toBe(true);
    expect(titles[2]).toContain("Aq0001textures/items/diamond");
    expect(titles[2]).toContain("Bq0002textures/items/emerald");
    expect(titles[2]).toContain("Cq0003textures/items/torch");

    // Expire q1 (at tick 100): q2 -> slot 0, q3 -> slot 1, queued q4 -> slot 2.
    tick = 100;
    pendingExpiry!();
    expect(titles).toHaveLength(4);
    expect(titles[3]).toContain("Aq0002textures/items/emerald");
    expect(titles[3]).toContain("Bq0003textures/items/torch");
    expect(titles[3]).toContain("Cq0004textures/items/apple");

    // Expire q2 (at tick 110): q3 -> slot 0, q4 -> slot 1, queued q5 -> slot 2.
    tick = 110;
    pendingExpiry!();
    expect(titles).toHaveLength(5);
    expect(titles[4]).toContain("Aq0003textures/items/torch");
    expect(titles[4]).toContain("Bq0004textures/items/apple");
    expect(titles[4]).toContain("Cq0005textures/items/bread");
    // Rule: every intermediate of the step-wise parse chain starts with a non-digit (JSON UI treats digit-leading strings as numbers).
    for (const title of titles.filter((t) => t.startsWith("CUSTOMHUD:tzgq_toast:[s]"))) {
      const stateful = title.replace("CUSTOMHUD:tzgq_toast:", "");
      const state = stateful.slice(0, 3);
      let rest = stateful.replace(state, "");
      const chain = [stateful, rest];
      for (let i = 0; i < 3; i++) {
        const raw = rest.slice(0, 70);
        const head = raw.slice(0, 6);
        chain.push(raw, head, head.replace("ABC"[i], ""), raw.replace(head, ""));
        rest = rest.replace(raw, "");
        if (rest) chain.push(rest);
      }
      for (const value of chain.filter(Boolean)) expect(value, value).toMatch(/^[^0-9]/);
    }

    // Expire all remaining -> sends CUSTOMHUD:tzgq_toast:[h] so all 3 slots hide.
    tick = 300;
    pendingExpiry!();
    expect(titles).toHaveLength(6);
    expect(titles[5]).toBe("CUSTOMHUD:tzgq_toast:[h]");
  });

  it("emits customhud:busy before BTB title, defers during foreign customhud:busy, and resends after busy ends", () => {
    let tick = 50;
    const titles: string[] = [];
    const sentEvents: Array<{ id: string; message: string }> = [];
    const timeouts: Array<{ id: number; fn: () => void; delay: number; cleared: boolean }> = [];
    const player = {
      id: "p1",
      isValid: true,
      playSound: vi.fn(),
      onScreenDisplay: { setTitle: vi.fn((text: string) => { titles.push(text); }) },
    };
    const toast = loadRuntime<{
      notify: (p: unknown, payload: { icon: string; titleKey: string }) => boolean;
      handleCustomHudBusy: (message: string) => boolean;
    }>("ui/toast.js", ["notify", "handleCustomHudBusy"], {
      ItemTypes: { get: () => undefined, getAll: () => [] },
      EntityTypes: { getAll: () => [] },
      system: {
        get currentTick() { return tick; },
        sendScriptEvent: vi.fn((id: string, message: string) => { sentEvents.push({ id, message }); }),
        runTimeout: vi.fn((fn: () => void, delay: number) => {
          const entry = { id: timeouts.length + 1, fn, delay, cleared: false };
          timeouts.push(entry);
          return entry.id;
        }),
        clearRun: vi.fn((id: number) => {
          const found = timeouts.find(t => t.id === id);
          if (found) found.cleared = true;
        }),
      },
      completionToastEnabled: true,
      toastStyle: "btb",
      toastIcons: {},
      toastIds: {},
    });

    // Foreign pack claims title channel for 30 ticks.
    expect(toast.handleCustomHudBusy("p1 30")).toBe(true);
    expect(toast.notify(player, { icon: "textures/items/diamond", titleKey: "t.q1" })).toBe(true);
    // Title is deferred until tick 80 (not sent immediately).
    expect(titles).toHaveLength(0);
    expect(sentEvents).toHaveLength(0);

    // Advance to tick 80 and run deferred resend timer.
    tick = 80;
    const defer = timeouts.find(t => !t.cleared && t.delay === 30);
    expect(defer).toBeDefined();
    defer!.fn();
    expect(sentEvents).toEqual([{ id: "customhud:busy", message: "p1 10" }]);
    expect(titles).toHaveLength(1);
    expect(titles[0].length).toBe(234);
    expect(titles[0].startsWith("CUSTOMHUD:tzgq_toast:[s]Aq0001textures/items/diamond$")).toBe(true);

    // Self-echo of our own customhud:busy is ignored.
    expect(toast.handleCustomHudBusy("p1 10")).toBe(false);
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
      handleCustomHudBusy: vi.fn(),
      initToastAdapter: vi.fn(),
    });

    expect(onInvChange).toBeTypeOf("function");
    scheduled.splice(0, scheduled.length);

    const player = { id: "p1", isValid: true, typeId: "minecraft:player" };
    for (let i = 0; i < 5; i++) onInvChange!({ player });
    expect(scheduled).toHaveLength(1);
    expect(inspectCollect).not.toHaveBeenCalled();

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
    expect(pollMod.pollStep(110)).toEqual({ playersChecked: 0, checks: 0 });
    expect(pollMod.pollStep(120)).toEqual({ playersChecked: 1, checks: 1 });
  });
});
