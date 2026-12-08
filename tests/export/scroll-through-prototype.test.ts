import { describe, expect, it } from "vitest";
import { expandChestTemplates } from "../../src/export/chestTemplates";
import { buildPack, buildPackFiles } from "../../src/export/mcaddon";
import type { ScrollThroughExperiment } from "../../src/export/chestUi";
import { parseConfig } from "../../src/schema/quest";
import { skinView } from "../../src/skin/vanilla-icons";
import { newIdentity } from "../../src/store/progressMode";
import { loadPublicFrame, loadTemplate, node, withLang } from "../helpers";

function tallScrollingConfig() {
  const config = parseConfig({
    schemaVersion: 2,
    campaigns: [{
      id: "trail",
      titleKey: "tzgq.campaign.trail.title",
      progressMode: "solo",
      chapters: [{
        id: "start",
        titleKey: "tzgq.campaign.trail.start",
        icon: "book",
        order: 1,
        pages: [{ id: "route", width: 300, height: 600, edges: [] }],
      }],
      quests: [
        node("top", {
          x: 80,
          y: 40,
          rewards: [{
            id: "r_choice",
            type: "choice",
            options: [
              { type: "item", itemId: "minecraft:diamond", count: 1 },
              { type: "xp", amount: 5, unit: "points" },
            ],
          }],
        }),
        node("bottom", { x: 80, y: 520, deps: ["top"] }),
      ],
    }],
  });
  return { config, lang: withLang(config).lang };
}

async function exportShields(mode?: ScrollThroughExperiment) {
  const { config, lang } = tallScrollingConfig();
  const input = {
    config,
    lang,
    skin: skinView("btb"),
    identity: newIdentity(),
    loadFrame: loadPublicFrame,
    template: loadTemplate(),
    ...(mode ? { scrollThroughExperiment: mode } : {}),
  };
  const { files } = await buildPackFiles(input);
  const packed = await buildPack(input);
  expect(packed.bytes.byteLength).toBeGreaterThan(0);
  const raw = new TextDecoder().decode(files.get("Quests_RP/ui/chest_screen.json")!);
  const ui = expandChestTemplates(JSON.parse(raw));
  const data = Object.assign({}, ...ui.tzgq_quest_book.controls[0].tzgq_data.controls);
  const detailKey = Object.keys(data).find(key => key.startsWith("tzgq_detail_"))!;
  const detailChildren = Object.assign({}, ...data[detailKey].controls);
  const bodyChildren = Object.assign({}, ...detailChildren.body.controls);
  const confirmChildren = Object.assign({}, ...bodyChildren.confirmation.controls);
  const choiceChildren = Object.assign({}, ...bodyChildren.choice_dialog_0.controls);
  const modalChildren = Object.assign({}, ...data.tzgq_modal_0.controls);
  return {
    raw,
    ui,
    shields: [
      detailChildren.shield,
      confirmChildren.confirmation_shield,
      choiceChildren.choice_shield,
      modalChildren.modal_shield,
    ],
  };
}

describe("scroll-through round-2 prototype (overlayShield d1/d2/d3 + off baseline)", () => {
  it("defaults to off without modifying overlayShield or emitting removed a1/a2/b templates", async () => {
    const { raw, ui, shields } = await exportShields();
    expect(ui["tzgq_scroll_view@common.scroll_view_control"]).toBeUndefined();
    expect(raw).not.toContain("tzgq_scrolling_panel");
    for (const shield of shields) {
      expect(shield.type).toBe("input_panel");
      expect(shield.consume_hover_events).toBe(true);
      expect(shield.modal).toBeUndefined();
      expect(shield.prevent_touch_input).toBeUndefined();
      expect(shield.controls).toHaveLength(1);
    }
  });

  it("scheme D1: adds modal=true to all overlayShield instances", async () => {
    const { shields } = await exportShields("d1");
    for (const shield of shields) {
      expect(shield.type).toBe("input_panel");
      expect(shield.consume_hover_events).toBe(true);
      expect(shield.modal).toBe(true);
    }
  });

  it("scheme D2: embeds a full-screen empty scroll_view (layer 0) inside all overlayShield instances", async () => {
    const { shields } = await exportShields("d2");
    for (const shield of shields) {
      const children = Object.assign({}, ...shield.controls);
      expect(children.dim).toBeDefined();
      expect(children.shield_scroll).toMatchObject({
        type: "scroll_view",
        layer: 0,
        size: ["100%", "100%"],
        touch_mode: "$touch",
        always_listen_to_input: false,
        always_handle_pointer: true,
        allow_scroll_even_when_content_fits: true,
        scroll_content: "shield_scroll_content",
        scroll_view_port: "shield_scroll_viewport",
      });
    }
  });

  it("scheme D3: adds prevent_touch_input, always_handle_pointer, and consume_event to all overlayShield instances", async () => {
    const { shields } = await exportShields("d3");
    for (const shield of shields) {
      expect(shield).toMatchObject({
        type: "input_panel",
        consume_hover_events: true,
        prevent_touch_input: true,
        always_handle_pointer: true,
        consume_event: true,
      });
    }
  });
});
