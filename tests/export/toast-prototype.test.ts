import { describe, expect, it, vi } from "vitest";
import { buildPack, buildPackFiles } from "../../src/export/mcaddon";
import { buildChatScreenUi, buildHudScreenUi, TOAST_ICON_FIELD_LEN, TOAST_PREFIX } from "../../src/export/toastUi";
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
    expect(hud.chat_grid_item).toEqual({
      modifications: [expect.objectContaining({ array_name: "bindings", operation: "insert_back" })],
    });
    // Every non-vanilla top-level key starts with tzgq_.
    for (const key of Object.keys(hud)) {
      if (["namespace", "root_panel", "chat_grid_item"].includes(key)) continue;
      expect(key.startsWith("tzgq_")).toBe(true);
    }
    expect(hud.tzgq_toast_box).toMatchObject({
      type: "image",
      texture: "textures/ui/greyBorder",
      nineslice_size: 4,
      size: [160, 32],
    });
    expect(hud.tzgq_toast_in.duration).toBe(0.6);
    expect(hud.tzgq_toast_wait.duration).toBe(3.5);
    expect(hud.tzgq_toast_out.duration).toBe(0.6);
    expect(TOAST_PREFIX).toBe("tzgq.t.");
    expect(hudRaw).toContain("'%.7s'");
    expect(hudRaw).toContain(`'%.${TOAST_ICON_FIELD_LEN}s'`);

    // chat_screen.json modifies parent messages_text (not messages_text/text) to coexist with WUPO.
    expect(chat.namespace).toBe("chat");
    expect(Object.keys(chat)).toEqual(["namespace", "messages_text"]);
    expect(chat.messages_text.modifications[0]).toMatchObject({
      array_name: "bindings",
      operation: "insert_back",
    });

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

  it("queues 3 simultaneous quest completions per player at 60-tick intervals, deduplicates, and clears on leave", () => {
    let currentTick = 0;
    const messages: unknown[] = [];
    const sounds: string[] = [];
    const player = {
      id: "p1",
      isValid: true,
      sendMessage: vi.fn((msg: unknown) => { messages.push(msg); }),
      playSound: vi.fn((sound: string) => { sounds.push(sound); }),
    };
    const system = {
      get currentTick() { return currentTick; },
      runInterval: vi.fn(),
    };
    const world = {
      getAllPlayers: () => [player],
    };
    const toast = loadRuntime<{
      enqueueQuestToast: (p: unknown, c: unknown, q: unknown) => boolean;
      flushToastQueues: () => number;
      clearToastQueue: (id: string) => void;
    }>("ui/toast.js", ["enqueueQuestToast", "flushToastQueues", "clearToastQueue"], {
      system,
      world,
      completionToastEnabled: true,
      toastIcons: {
        "c1/q1": "textures/items/diamond",
        "c1/q2": "textures/items/emerald",
        "c1/q3": "textures/items/torch",
      },
    });

    const campaign = { id: "c1" };
    // Enqueue 3 quests in the same tick (+ 1 duplicate of q2).
    expect(toast.enqueueQuestToast(player, campaign, { id: "q1", titleKey: "t.q1" })).toBe(true);
    expect(toast.enqueueQuestToast(player, campaign, { id: "q2", titleKey: "t.q2" })).toBe(true);
    expect(toast.enqueueQuestToast(player, campaign, { id: "q2", titleKey: "t.q2" })).toBe(false); // deduplicated
    expect(toast.enqueueQuestToast(player, campaign, { id: "q3", titleKey: "t.q3" })).toBe(true);

    // First toast fires immediately.
    expect(messages).toHaveLength(1);
    expect(sounds).toEqual(["random.toast"]);
    const first = messages[0] as { rawtext: [{ text: string }, { translate: string }] };
    expect(first.rawtext[0].text.startsWith("tzgq.t.textures/items/diamond$")).toBe(true);
    expect(first.rawtext[0].text.length).toBe(7 + 150);
    expect(first.rawtext[1]).toEqual({ translate: "t.q1" });

    // Before 60 ticks, flush sends nothing.
    currentTick = 59;
    expect(toast.flushToastQueues()).toBe(0);
    expect(messages).toHaveLength(1);

    // At tick 60, second toast fires.
    currentTick = 60;
    expect(toast.flushToastQueues()).toBe(1);
    expect(messages).toHaveLength(2);
    expect((messages[1] as { rawtext: [{ text: string }, { translate: string }] }).rawtext[1]).toEqual({ translate: "t.q2" });

    // At tick 120, third toast fires.
    currentTick = 120;
    expect(toast.flushToastQueues()).toBe(1);
    expect(messages).toHaveLength(3);
    expect((messages[2] as { rawtext: [{ text: string }, { translate: string }] }).rawtext[1]).toEqual({ translate: "t.q3" });

    // Clear queue on leave prevents queued entries from sending later.
    currentTick = 125;
    toast.enqueueQuestToast(player, campaign, { id: "q4", titleKey: "t.q4" });
    toast.clearToastQueue("p1");
    currentTick = 200;
    expect(toast.flushToastQueues()).toBe(0);
    expect(messages).toHaveLength(3);
  });
});
