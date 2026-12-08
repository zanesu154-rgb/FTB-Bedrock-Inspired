import { describe, expect, it } from "vitest";
import { buildPack, buildPackFiles } from "../../src/export/mcaddon";
import type { ScrollThroughExperiment } from "../../src/export/chestUi";
import { parseConfig } from "../../src/schema/quest";
import { skinView } from "../../src/skin/vanilla-icons";
import { newIdentity } from "../../src/store/progressMode";
import { loadPublicFrame, loadTemplate, node, withLang } from "../helpers";

function tallScrollingConfig() {
  const config = parseConfig({
    schemaVersion: 1,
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
        node("top", { x: 80, y: 40 }),
        node("bottom", { x: 80, y: 520, deps: ["top"] }),
      ],
    }],
  });
  return { config, lang: withLang(config).lang };
}

async function exportChestUi(mode?: ScrollThroughExperiment) {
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
  // Also run full buildPack (zip + selfCheck) to ensure every prototype pack is valid.
  const packed = await buildPack(input);
  expect(packed.bytes.byteLength).toBeGreaterThan(0);
  const raw = new TextDecoder().decode(files.get("Quests_RP/ui/chest_screen.json")!);
  return { raw, ui: JSON.parse(raw) };
}

describe("scroll-through minimal prototype experiment switch", () => {
  it("defaults to off without emitting experimental scroll templates", async () => {
    const { raw, ui } = await exportChestUi();
    expect(ui["tzgq_scroll_view@common.scroll_view_control"]).toBeUndefined();
    expect(ui["tzgq_scrolling_panel_base@common.scrolling_panel_base"]).toBeUndefined();
    expect(ui["tzgq_scrolling_panel@common.scrolling_panel"]).toBeUndefined();
    expect(raw).not.toContain("chest.tzgq_scrolling_panel");
    expect(raw).toContain("scroll@common.scrolling_panel");
  });

  it("scheme A1: derives tzgq_scroll_view with always_listen_to_input=false only", async () => {
    const { raw, ui } = await exportChestUi("a1");
    expect(ui["tzgq_scroll_view@common.scroll_view_control"]).toEqual({
      always_listen_to_input: false,
    });
    expect(ui["tzgq_scrolling_panel_base@common.scrolling_panel_base"]).toBeDefined();
    expect(ui["tzgq_scrolling_panel@common.scrolling_panel"]).toBeDefined();
    // Graph page uses derived scroll panel; detail description stays on common.scrolling_panel.
    expect(raw).toContain("scroll@chest.tzgq_scrolling_panel");
    expect(raw).toContain("scroll@common.scrolling_panel");
  });

  it("scheme A2: derives tzgq_scroll_view with always_listen_to_input=false and always_handle_pointer=false", async () => {
    const { ui } = await exportChestUi("a2");
    expect(ui["tzgq_scroll_view@common.scroll_view_control"]).toEqual({
      always_listen_to_input: false,
      always_handle_pointer: false,
    });
  });

  it("scheme B: binds #enabled = (not hasTag('|overlay|')) onto tzgq_scroll_view without ' or '", async () => {
    const { raw, ui } = await exportChestUi("b");
    const scrollView = ui["tzgq_scroll_view@common.scroll_view_control"];
    expect(scrollView.collection_index).toBe(0);
    expect(scrollView.modifications).toHaveLength(1);
    expect(scrollView.modifications[0]).toMatchObject({
      array_name: "bindings",
      operation: "insert_back",
    });
    const inserted = scrollView.modifications[0].value;
    expect(inserted).toEqual(expect.arrayContaining([
      expect.objectContaining({ binding_type: "collection_details", binding_collection_name: "container_items" }),
      expect.objectContaining({ binding_type: "collection", binding_collection_name: "container_items", binding_name: "#hover_text" }),
      expect.objectContaining({
        binding_type: "view",
        target_property_name: "#enabled",
        source_property_name: "(not (not ((#hover_text - '|overlay|') = #hover_text)))",
      }),
    ]));
    expect(raw).not.toContain(" or ");
  });
});
