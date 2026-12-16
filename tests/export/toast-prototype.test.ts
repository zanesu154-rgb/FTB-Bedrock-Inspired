import { describe, expect, it, vi } from "vitest";
import { buildPack, buildPackFiles } from "../../src/export/mcaddon";
import { BTB_HIDE_PAYLOAD, BTB_SHOW_PREFIX, BTB_TOAST_PREFIX, buildHudScreenUi, CUSTOMHUD_TITLE_CONTROLS, HIDE_CUSTOMHUD_EXPR } from "../../src/export/toastUi";
import { parseLang } from "../../src/schema/lang";
import { skinView } from "../../src/skin/vanilla-icons";
import { newIdentity } from "../../src/store/progressMode";
import { context, loadPublicFrame, loadSampleConfig, loadTemplate } from "../helpers";
import { loadRuntime } from "../runtime/chest-harness";

describe("HUD completion toast adapter (§3)", () => {
  it("exports 6-control CUSTOMHUD title hiding, visibility_changed latch, 5 slots, toastStyle setting, lang keys, and addon metadata", async () => {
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
    // (no resolve_sibling_scope), parses the 5 slots itself; slots are its children and read from the stack.
    expect(hud.tzgq_toast_factory.factory).toEqual({
      name: "hud_title_text_factory",
      control_ids: { hud_title_text: "tzgq_toast_stack@hud.tzgq_toast_stack" },
    });
    expect(JSON.stringify(hud.tzgq_toast_root.controls)).toContain("tzgq_toast_factory");
    const stackBindings = hud.tzgq_toast_stack.bindings;
    expect(stackBindings[0]).toEqual({ binding_type: "view", source_control_name: "tzgq_toast_latch", source_property_name: "#tzgq_toast_title", target_property_name: "#tzgq_latched" });
    expect(JSON.stringify(hud.tzgq_toast_stack)).not.toContain("#hud_title_text_string");
    expect(hud.tzgq_toast_stack.clips_children).toBe(true);
    expect(hud.tzgq_toast_stack.controls.length).toBe(5);
    // BA step-wise parsing on stack and on every slot.
    for (const bindings of [stackBindings, ...[0, 1, 2, 3, 4].map((i) => hud[`tzgq_toast_slot_${i}`].bindings)]) {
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
    for (const idx of [0, 1, 2, 3, 4]) {
      const slot = hud[`tzgq_toast_slot_${idx}`];
      expect(JSON.stringify(slot)).not.toContain("#hud_title_text_string");
      expect(slot.bindings).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ source_control_name: "tzgq_toast_stack", source_property_name: "#tzgq_latched", resolve_sibling_scope: true }),
          expect.objectContaining({ target_property_name: "#visible", source_property_name: "(#tzgq_show and (('%.1s' * #tzgq_id) = 'q'))" }),
        ]),
      );
      // Rest position is the offset default. i/o/u swap in an offset animation. A wait anim cannot be referenced.
      const y = 4 + 34 * idx;
      expect(slot["$slot_offset|default"]).toEqual([-4, y]);
      expect(slot.offset).toBe("$slot_offset");
      expect(slot.anims).toBeUndefined();
      expect(hud.tzgq_anim_hold).toBeUndefined();
    expect(new TextDecoder().decode(files.get("Quests_BP/scripts/ui/toast.js"))).toContain('export const TOAST_SOUND = "random.orb"');
      const pos = 24 + 71 * idx + 1;
      const letter = `(('%.${pos + 1}s' * $title_text) - ('%.${pos}s' * $title_text))`;
      for (const [ch, name] of [["i", "in"], ["o", "out"], ["u", "up"]] as const) {
        expect(slot.variables).toContainEqual({
          requires: `((('%.24s' * $title_text) = 'CUSTOMHUD:tzgq_toast:[s]') and (${letter} = '${ch}'))`,
          "$slot_offset": `@hud.tzgq_anim_${name}_${idx}`,
        });
      }
      expect(hud[`tzgq_anim_in_${idx}`]).toMatchObject({ anim_type: "offset", duration: 0.5, from: [160, y], to: [-4, y] });
      expect(hud[`tzgq_anim_out_${idx}`]).toMatchObject({ duration: 0.5, from: [-4, y], to: [160, y], next: `@hud.tzgq_anim_off_${idx}` });
      expect(hud[`tzgq_anim_off_${idx}`]).toMatchObject({ anim_type: "offset", from: [160, y], to: [160, y] });
      expect(hud[`tzgq_anim_up_${idx}`]).toMatchObject({ duration: 0.5, from: [-4, y + 34], to: [-4, y] });
    }
    // Debug lines live inside the stack and are absent from formal exports.
    expect(JSON.stringify(hud.tzgq_toast_stack.controls)).not.toContain("tzgq_debug");
    expect(JSON.stringify(buildHudScreenUi(true).tzgq_toast_stack.controls)).toContain("tzgq_debug_stateful_line");
    expect(hud.tzgq_toast_slot_0).toMatchObject({ type: "image", texture: "textures/ui/greyBorder", nineslice_size: 4, size: [160, 32], offset: "$slot_offset" });
    expect(hud.tzgq_toast_slot_1["$slot_offset|default"]).toEqual([-4, 38]);
    expect(hud.tzgq_toast_slot_4["$slot_offset|default"]).toEqual([-4, 140]);
    expect(hud.tzgq_toast_slot_5).toBeUndefined();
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

    // Default toastStyle is "auto" and toastMaxVisible is 5; explicit values 1..5 sync settings.js & hud_screen.json, out-of-range clamped to 1..5.
    const defaultSettings = new TextDecoder().decode(files.get("Quests_BP/scripts/generated/settings.js")!);
    expect(defaultSettings).toContain('export const toastStyle = "auto";');
    expect(defaultSettings).toContain("export const toastMaxVisible = 5;");
    const forcedClamped = await buildPackFiles({ ...input, toastStyle: "wupo", toastMaxVisible: 8 });
    const forcedSettings = new TextDecoder().decode(forcedClamped.files.get("Quests_BP/scripts/generated/settings.js")!);
    expect(forcedSettings).toContain('export const toastStyle = "wupo";');
    expect(forcedSettings).toContain("export const toastMaxVisible = 5;");
    const hudClamped = JSON.parse(new TextDecoder().decode(forcedClamped.files.get("Quests_RP/ui/hud_screen.json")!));
    expect(hudClamped.tzgq_toast_stack.controls.length).toBe(5);
    expect(hudClamped.tzgq_toast_slot_4["$slot_offset|default"]).toEqual([-4, 4 + 4 * 34]);
    expect(hudClamped.tzgq_toast_slot_5).toBeUndefined();
    for (const count of [1, 2, 3, 4, 5]) {
      const ui = buildHudScreenUi(false, count) as Record<string, unknown>;
      const stack = ui.tzgq_toast_stack as { controls: unknown[] };
      expect(stack.controls.length).toBe(count);
      expect(ui[`tzgq_toast_slot_${count - 1}`]).toBeDefined();
      expect(ui[`tzgq_toast_slot_${count}`]).toBeUndefined();
    }
    expect((buildHudScreenUi(false, 0) as { tzgq_toast_stack: { controls: unknown[] } }).tzgq_toast_stack.controls.length).toBe(1);
    expect((buildHudScreenUi(false, 99) as { tzgq_toast_stack: { controls: unknown[] } }).tzgq_toast_stack.controls.length).toBe(5);

    // Settings constant can turn off toast cleanly when no chapter forces it on.
    const disabled = await buildPackFiles({ ...input, completionToastEnabled: false });
    expect(disabled.files.has("Quests_RP/ui/hud_screen.json")).toBe(false);
    expect(buildHudScreenUi().namespace).toBe("hud");
  });

  it("exports hud_screen.json when a chapter is on and the book switch is off, and sends nothing when every switch is off", async () => {
    const base = {
      lang: context().lang,
      skin: skinView("btb"),
      identity: newIdentity(),
      loadFrame: loadPublicFrame,
      template: loadTemplate(),
      completionToastEnabled: false as const,
    };
    const forced = loadSampleConfig();
    forced.campaigns[0].chapters[0].completionToast = "on";
    const withUi = await buildPackFiles({ ...base, config: forced });
    expect(withUi.files.has("Quests_RP/ui/hud_screen.json")).toBe(true);
    const hud = new TextDecoder().decode(withUi.files.get("Quests_RP/ui/hud_screen.json")!);
    expect(hud).toContain("CUSTOMHUD:");
    expect(hud).not.toContain(" or ");
    const settings = new TextDecoder().decode(withUi.files.get("Quests_BP/scripts/generated/settings.js")!);
    expect(settings).toContain("export const completionToastEnabled = false;");

    const quiet = loadSampleConfig();
    for (const chapter of quiet.campaigns.flatMap(campaign => campaign.chapters)) chapter.completionToast = "off";
    const withoutUi = await buildPackFiles({ ...base, config: quiet });
    expect(withoutUi.files.has("Quests_RP/ui/hud_screen.json")).toBe(false);

    const calls: string[] = [];
    const player = {
      id: "p",
      isValid: true,
      playSound: vi.fn(),
      onScreenDisplay: { setTitle: vi.fn((text: string) => { calls.push(text); }) },
    };
    const toast = loadRuntime<{
      enqueueQuestToast: (p: unknown, c: unknown, q: unknown) => boolean;
    }>("ui/toast.js", ["enqueueQuestToast"], {
      ItemTypes: { get: () => undefined, getAll: () => [] },
      EntityTypes: { getAll: () => [] },
      system: { currentTick: 1, runTimeout: vi.fn(() => 1), clearRun: vi.fn() },
      completionToastEnabled: false,
      toastStyle: "btb",
      toastMaxVisible: 5,
      toastIcons: {},
      toastIds: {},
    });
    expect(toast.enqueueQuestToast(player, { id: "c1", chapters: [{ id: "ch", completionToast: "off" }] }, { id: "q", chapterId: "ch", titleKey: "t.q" })).toBe(false);
    expect(toast.enqueueQuestToast(player, { id: "c1", chapters: [{ id: "ch" }] }, { id: "q2", chapterId: "ch", titleKey: "t.q2" })).toBe(false);
    expect(calls).toHaveLength(0);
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

    // If WUPO sendMessage throws, notify falls back to BTB built-in title toast ([s] prefix, default 5 slots = 379 chars).
    player.sendMessage.mockImplementationOnce(() => { throw new Error("chat unavailable"); });
    expect(toast.notify(player, { icon: "textures/items/emerald", titleKey: "t.q2" })).toBe(true);
    expect(titles).toHaveLength(1);
    expect(titles[0].length).toBe(379);
    expect(titles[0].startsWith("CUSTOMHUD:tzgq_toast:[s]Aiq0001textures/items/emerald$")).toBe(true);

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

  it("handles 5 consecutive BTB built-in toasts: max 3 active (237 chars), shifts up on expiry, ends with [h]", () => {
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
      toastMaxVisible: 3,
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
    expect(titles[2].length).toBe(237);
    expect(titles[2].startsWith("CUSTOMHUD:tzgq_toast:[s]")).toBe(true);
    
    const slotOf = (title: string, i: number) => title.slice(24 + 71 * i, 24 + 71 * (i + 1));
    const head = (title: string, i: number) => slotOf(title, i).slice(0, 7);
    // New toasts: the newcomer is 'i', the rest 'h' (titles[0..2] are the first three adds).
    expect(head(titles[0], 0)).toBe("Aiq0001");
    expect(head(titles[1], 0)).toBe("Ahq0001");
    expect(head(titles[1], 1)).toBe("Biq0002");
    expect(head(titles[2], 1)).toBe("Bhq0002");
    expect(head(titles[2], 2)).toBe("Ciq0003");
    // Unused slots in the first title are placeholders that can never satisfy the 'q' visibility test.
    expect(slotOf(titles[0], 1).startsWith("Bh$$$$$")).toBe(true);
    expect(slotOf(titles[0], 2).startsWith("Ch$$$$$")).toBe(true);
    expect(slotOf(titles[0], 1).slice(2, 3)).toBe("$");

    const states = (title: string) => [0, 1, 2].map((i) => head(title, i));
    // q1 expires at tick 100: it slides out, the others hold.
    tick = 100;
    pendingExpiry!();
    expect(titles).toHaveLength(4);
    expect(states(titles[3])).toEqual(["Aoq0001", "Bhq0002", "Chq0003"]);
    // After the slide-out (tick 110): q1 removed, q2/q3 move up, queued q4 slides in at the bottom.
    tick = 110;
    pendingExpiry!();
    expect(titles).toHaveLength(5);
    expect(states(titles[4])).toEqual(["Auq0002", "Buq0003", "Ciq0004"]);
    // q2 (expired at 110) starts sliding out one tick later.
    tick = 111;
    pendingExpiry!();
    expect(states(titles[5])).toEqual(["Aoq0002", "Bhq0003", "Chq0004"]);
    tick = 121;
    pendingExpiry!();
    expect(states(titles[6])).toEqual(["Auq0003", "Buq0004", "Ciq0005"]);
    tick = 122;
    pendingExpiry!();
    expect(states(titles[7])).toEqual(["Aoq0003", "Bhq0004", "Chq0005"]);
    tick = 132;
    pendingExpiry!();
    expect(states(titles[8])).toEqual(["Auq0004", "Buq0005", "Ch$$$$$"]);
    tick = 200;
    pendingExpiry!();
    expect(states(titles[9])).toEqual(["Aoq0004", "Bhq0005", "Ch$$$$$"]);
    tick = 210;
    pendingExpiry!();
    expect(states(titles[10])).toEqual(["Auq0005", "Bh$$$$$", "Ch$$$$$"]);
    tick = 211;
    pendingExpiry!();
    expect(states(titles[11])).toEqual(["Aoq0005", "Bh$$$$$", "Ch$$$$$"]);
    // Everything gone -> [h].
    tick = 221;
    pendingExpiry!();
    expect(titles).toHaveLength(13);
    expect(titles[12]).toBe("CUSTOMHUD:tzgq_toast:[h]");

    // Rule: every intermediate of the step-wise parse chain starts with a non-digit (JSON UI treats digit-leading strings as numbers).
    for (const title of titles.filter((t) => t.startsWith("CUSTOMHUD:tzgq_toast:[s]"))) {
      const stateful = title.replace("CUSTOMHUD:tzgq_toast:", "");
      const state = stateful.slice(0, 3);
      let rest = stateful.replace(state, "");
      const chain = [stateful, rest];
      for (let i = 0; i < 3; i++) {
        const raw = rest.slice(0, 71);
        const h = raw.slice(0, 7);
        const tagState = raw.slice(0, 2);
        chain.push(raw, h, tagState, h.replace(tagState, ""), raw.replace(h, ""));
        rest = rest.replace(raw, "");
        if (rest) chain.push(rest);
      }
      for (const value of chain.filter(Boolean)) expect(value, value).toMatch(/^[^0-9]/);
    }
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
    expect(sentEvents).toEqual([{ id: "customhud:busy", message: "p1 74" }]);
    expect(titles).toHaveLength(1);
    expect(titles[0].length).toBe(379);
    expect(titles[0].startsWith("CUSTOMHUD:tzgq_toast:[s]Aiq0001textures/items/diamond$")).toBe(true);

    // Self-echo of our own customhud:busy is ignored.
    expect(toast.handleCustomHudBusy("p1 74")).toBe(false);
  });

  it("supports toastMaxVisible 1..5, clamps out-of-range values to 1..5, and queues 10 consecutive quests at max=5", () => {
    // 1..5 exact title payload lengths; out-of-range (0, 6, 8) clamped to 1 or 5.
    for (const [configured, expectedSlots] of [[1, 1], [2, 2], [3, 3], [4, 4], [5, 5], [0, 1], [6, 5], [8, 5]] as const) {
      const titles: string[] = [];
      const player = { id: "p1", isValid: true, playSound: vi.fn(), onScreenDisplay: { setTitle: vi.fn((t: string) => { titles.push(t); }) } };
      const rt = loadRuntime<{ notify: (p: unknown, payload: { icon: string; titleKey: string; toastId?: string }) => boolean }>("ui/toast.js", ["notify"], {
        ItemTypes: { get: () => undefined, getAll: () => [] },
        EntityTypes: { getAll: () => [] },
        system: { currentTick: 10, runTimeout: vi.fn(() => 1), clearRun: vi.fn() },
        completionToastEnabled: true,
        toastStyle: "btb",
        toastMaxVisible: configured,
        toastIcons: {},
        toastIds: {},
      });
      expect(rt.notify(player, { icon: "textures/items/diamond", titleKey: "t.q1", toastId: "q0001" })).toBe(true);
      expect(titles[0].length).toBe(24 + expectedSlots * 71);
    }

    // 10 consecutive quests with toastMaxVisible = 5 (clamped from 8): max 5 active, 6..10 queued, shift-up on expiry.
    let tick = 10;
    const titles: string[] = [];
    let pendingExpiry: (() => void) | undefined;
    const player = {
      id: "p1",
      isValid: true,
      playSound: vi.fn(),
      onScreenDisplay: { setTitle: vi.fn((text: string) => { titles.push(text); }) },
    };
    const toastIcons: Record<string, string> = {};
    const toastIds: Record<string, string> = {};
    for (let i = 1; i <= 10; i++) {
      toastIcons[`c1/q${i}`] = "textures/items/diamond";
      toastIds[`c1/q${i}`] = `q${String(i).padStart(4, "0")}`;
    }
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
      toastMaxVisible: 8, // clamped to 5
      toastIcons,
      toastIds,
    });

    const campaign = { id: "c1" };
    for (let i = 1; i <= 10; i++) {
      tick = 10 + i * 5;
      expect(toast.enqueueQuestToast(player, campaign, { id: `q${i}`, titleKey: `t.q${i}` })).toBe(true);
    }
    // Only first 5 immediately active; 6..10 queued.
    expect(titles).toHaveLength(5);
    const full5 = titles[4];
    expect(full5.length).toBe(24 + 5 * 71);
    expect(full5.length).toBe(379);
    const heads = (title: string) => Array.from({ length: 5 }, (_, i) => title.slice(24 + 71 * i, 24 + 71 * i + 7));
    expect(heads(full5)).toEqual(["Ahq0001", "Bhq0002", "Chq0003", "Dhq0004", "Eiq0005"]);

    // Verify all 5 slots' step-wise parse intermediates start with a non-digit.
    const stateful = full5.replace("CUSTOMHUD:tzgq_toast:", "");
    const state = stateful.slice(0, 3);
    let rest = stateful.replace(state, "");
    const chain = [stateful, rest];
    for (let i = 0; i < 5; i++) {
      const raw = rest.slice(0, 71);
      const h = raw.slice(0, 7);
      const tagState = raw.slice(0, 2);
      chain.push(raw, h, tagState, h.replace(tagState, ""), raw.replace(h, ""));
      rest = rest.replace(raw, "");
      if (rest) chain.push(rest);
    }
    for (const value of chain.filter(Boolean)) expect(value, value).toMatch(/^[^0-9]/);

    // Expire q1 (added at tick 15 -> expires at 105): slides out, then q2..q5 shift up and q6 enters slot 4.
    tick = 105;
    pendingExpiry!();
    expect(heads(titles[5])[0]).toBe("Aoq0001");
    tick = 115;
    pendingExpiry!();
    expect(heads(titles[6])).toEqual(["Auq0002", "Buq0003", "Cuq0004", "Duq0005", "Eiq0006"]);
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
    }>("conditions/pollCore.js", ["pollStep"], {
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

  it("follows chapter toast switches, notifies each online teammate once, and skips hidden quests that stay invisible", () => {
    const store = loadRuntime<{
      questVisibility: (quest: { id: string; visibility?: string; deps?: string[] }, snapshot: { complete: (id: string) => boolean; unlocked: (id: string) => boolean; campaign?: unknown }, page?: { visibilityMode?: string }) => string;
    }>("progress/store.js", ["questVisibility"], { world: {} });
    const titles = new Map<string, string[]>();
    const player = (id: string) => ({
      id,
      isValid: true,
      playSound: vi.fn(),
      onScreenDisplay: { setTitle: vi.fn((text: string) => { titles.set(id, [...(titles.get(id) ?? []), text]); }) },
    });
    const memberA = player("a");
    const memberB = player("b");
    const outsider = player("out");
    const scopeFor = (p: { id: string }) => p.id === "out" ? undefined : { id: "team_1" };
    const baseDeps = {
      ItemTypes: { get: () => undefined, getAll: () => [] },
      EntityTypes: { getAll: () => [] },
      system: { currentTick: 1, runTimeout: vi.fn(() => 1), clearRun: vi.fn() },
      toastStyle: "btb",
      toastMaxVisible: 5,
      toastIcons: {
        "c1/secret_q": "textures/items/diamond",
        "c1/hidden_q": "textures/items/emerald",
        "c1/shown_q": "textures/items/apple",
        "c1/team_q": "textures/items/bread",
      },
      toastIds: { "c1/secret_q": "q0001", "c1/hidden_q": "q0002", "c1/shown_q": "q0003", "c1/team_q": "q0004" },
      questVisibility: store.questVisibility,
      scopeFor,
      world: { getAllPlayers: () => [memberA, memberB, outsider] },
    };
    const load = (bookOn: boolean) => loadRuntime<{
      enqueueQuestToast: (p: unknown, c: unknown, q: unknown, snapshot?: unknown) => boolean;
    }>("ui/toast.js", ["enqueueQuestToast"], { ...baseDeps, completionToastEnabled: bookOn });

    const chapter = (completionToast?: "on" | "off") => ({
      id: "ch",
      ...(completionToast ? { completionToast } : {}),
      pages: [{ id: "p", visibilityMode: "all" as const }],
    });
    const snap = (unlocked: boolean, revision = 2) => ({
      complete: () => true,
      unlocked: () => unlocked,
      record: () => ({ revision, complete: true }),
      campaign: { questsById: new Map() },
    });

    const bookOn = load(true);
    const closed = { id: "c1", chapters: [chapter("off")] };
    expect(bookOn.enqueueQuestToast(memberA, closed, { id: "shown_q", chapterId: "ch", pageId: "p", titleKey: "tzgq.quest.shown" }, snap(true))).toBe(false);
    expect(titles.get("a") ?? []).toHaveLength(0);

    const inheritOff = load(false);
    expect(inheritOff.enqueueQuestToast(memberA, { id: "c1", chapters: [chapter()] }, { id: "shown_q", chapterId: "ch", pageId: "p", titleKey: "tzgq.quest.shown" }, snap(true))).toBe(false);

    const forced = load(false);
    expect(forced.enqueueQuestToast(memberA, { id: "c1", chapters: [chapter("on")] }, { id: "shown_q", chapterId: "ch", pageId: "p", titleKey: "tzgq.quest.shown" }, snap(true))).toBe(true);
    expect(titles.get("a")?.[0]).toContain("textures/items/apple");

    const book = load(true);
    const hiddenQuest = { id: "hidden_q", chapterId: "ch", pageId: "p", titleKey: "tzgq.quest.hidden", visibility: "hidden" as const, deps: ["root"] };
    expect(book.enqueueQuestToast(memberA, { id: "c1", chapters: [chapter()] }, hiddenQuest, snap(false))).toBe(false);
    const secretQuest = { id: "secret_q", chapterId: "ch", pageId: "p", titleKey: "tzgq.quest.secret_title", visibility: "secret" as const };
    expect(book.enqueueQuestToast(memberA, { id: "c1", chapters: [chapter()] }, secretQuest, snap(false, 3))).toBe(true);
    const secretTitle = titles.get("a")?.at(-1) ?? "";
    expect(secretTitle).toContain("textures/items/diamond");
    expect(secretTitle).toContain("q0001");
    expect(secretTitle).not.toContain("???");
    expect(secretTitle).not.toContain("secret_quest");

    const teamCampaign = { id: "c1", progressMode: "team" as const, chapters: [chapter()] };
    const teamQuest = { id: "team_q", chapterId: "ch", pageId: "p", titleKey: "tzgq.quest.team" };
    const teamSnap = snap(true, 8);
    expect(book.enqueueQuestToast(memberA, teamCampaign, teamQuest, teamSnap)).toBe(true);
    expect(book.enqueueQuestToast(memberB, teamCampaign, teamQuest, teamSnap)).toBe(false);
    expect(titles.get("a")?.filter(text => text.includes("textures/items/bread"))).toHaveLength(1);
    expect(titles.get("b")?.filter(text => text.includes("textures/items/bread"))).toHaveLength(1);
    expect(titles.get("out") ?? []).toHaveLength(0);
  });

  it("drops the oldest half of team toast dedupe keys once the set passes 512", () => {
    const now = vi.spyOn(Date, "now");
    now.mockReturnValue(1_000_000);
    const player = {
      id: "a",
      isValid: true,
      playSound: vi.fn(),
      onScreenDisplay: { setTitle: vi.fn() },
    };
    const toast = loadRuntime<{
      enqueueQuestToast: (p: unknown, c: unknown, q: unknown) => boolean;
    }>("ui/toast.js", ["enqueueQuestToast"], {
      ItemTypes: { get: () => undefined, getAll: () => [] },
      EntityTypes: { getAll: () => [] },
      system: { currentTick: 1, runTimeout: vi.fn(() => 1), clearRun: vi.fn() },
      completionToastEnabled: true,
      toastStyle: "btb",
      toastMaxVisible: 5,
      toastIcons: {},
      toastIds: {},
      scopeFor: () => ({ id: "team_1" }),
      world: { getAllPlayers: () => [player] },
    });
    const campaign = { id: "c1", progressMode: "team" as const };
    const send = (id: string) => toast.enqueueQuestToast(player, campaign, { id, titleKey: `t.${id}` });
    for (let i = 0; i < 512; i++) expect(send(`q${i}`)).toBe(true);
    expect(send("q512")).toBe(true);
    now.mockReturnValue(1_003_000);
    expect(send("q0")).toBe(true);
    expect(send("q400")).toBe(false);
    now.mockRestore();
  });
});
