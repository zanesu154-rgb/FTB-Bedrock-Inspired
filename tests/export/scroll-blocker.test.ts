import { describe, expect, it } from "vitest";
import type { UiControl } from "../../src/export/jsonUi";
import { expandChestTemplates } from "../../src/export/chestTemplates";
import { buildPack, buildPackFiles } from "../../src/export/mcaddon";
import { parseConfig } from "../../src/schema/quest";
import { skinView } from "../../src/skin/vanilla-icons";
import { newIdentity } from "../../src/store/progressMode";
import { unwrapModal, loadPublicFrame, loadTemplate, node, withLang } from "../helpers";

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

function expectEmptyScrollBlocker(control: Record<string, unknown>, expectedLayer: number) {
  expect(control).toMatchObject({
    type: "scroll_view",
    layer: expectedLayer,
    size: ["100%", "100%"],
    touch_mode: "$touch",
    scrollbar_touch_button: "button.scrollbar_touch",
    always_listen_to_input: false,
    always_handle_pointer: true,
    allow_scroll_even_when_content_fits: true,
    scroll_content: "shield_scroll_content",
    scroll_view_port: "shield_scroll_viewport",
  });
  expect(control.scrollbar_box).toBeUndefined();
  expect(control.scrollbar_track).toBeUndefined();
  expect(control.button_mappings).toEqual([{
    from_button_id: "button.menu_select",
    to_button_id: "button.scrollbar_touch",
    mapping_type: "pressed",
    button_up_right_of_first_refusal: true,
  }]);
}

describe("scroll-through blocker (D2 empty scroll_view on all shields)", () => {
  it("embeds a full-screen empty scroll_view below content on every overlay shield, BTB drawer, and scroll_shield", async () => {
    const { config, lang } = tallScrollingConfig();
    const input = {
      config,
      lang,
      skin: skinView("btb"),
      identity: newIdentity(),
      loadFrame: loadPublicFrame,
      template: loadTemplate(),
    };
    const { files } = await buildPackFiles(input);
    const packed = await buildPack(input);
    expect(packed.bytes.byteLength).toBeGreaterThan(0);

    const ui = expandChestTemplates(JSON.parse(new TextDecoder().decode(files.get("Quests_RP/ui/chest_screen.json")!)));
    const data = Object.assign({}, ...ui.tzgq_quest_book.controls[0].tzgq_data.controls);

    // 1. Detail shield < body
    const detailKey = Object.keys(data).find(key => key.startsWith("tzgq_detail_"))!;
    const detailChildren = Object.assign({}, ...unwrapModal(data[detailKey]).controls);
    expect(detailChildren.shield).toMatchObject({ type: "input_panel", consume_hover_events: true });
    // Phone drags reach covered scroll views (they always listen to input), so every overlay shield is a
    // hidden-by-default inline modal that holds the dialog and takes the overlay's own visibility binding.
    for (const overlay of [data[detailKey], data.tzgq_modal_0]) {
      const shield = Object.values(overlay.controls[0])[0] as UiControl;
      expect(shield).toMatchObject({ type: "input_panel", modal: true, inline_modal: true, visible: false });
      expect(shield.bindings).toEqual(overlay.bindings);
      expect(overlay.controls).toHaveLength(1);
    }
    const detailShieldChildren = Object.assign({}, ...detailChildren.shield.controls);
    expectEmptyScrollBlocker(detailShieldChildren.shield_scroll, 0);
    expect((detailChildren.shield.layer ?? 0) + detailShieldChildren.shield_scroll.layer).toBeLessThan(detailChildren.body.layer);

    // 2. Confirmation shield < confirmation dialog
    const bodyChildren = Object.assign({}, ...detailChildren.body.controls);
    const confirmChildren = Object.assign({}, ...unwrapModal(bodyChildren.confirmation).controls);
    expect(confirmChildren.confirmation_shield).toMatchObject({ type: "input_panel", consume_hover_events: true });
    const confirmShieldChildren = Object.assign({}, ...confirmChildren.confirmation_shield.controls);
    expectEmptyScrollBlocker(confirmShieldChildren.shield_scroll, 0);
    expect((confirmChildren.confirmation_shield.layer ?? 0) + confirmShieldChildren.shield_scroll.layer).toBeLessThan(confirmChildren.dialog.layer);

    // 3. Choice dialog shield < choice dialog
    const choiceChildren = Object.assign({}, ...unwrapModal(bodyChildren.choice_dialog_0).controls);
    expect(choiceChildren.choice_shield).toMatchObject({ type: "input_panel", consume_hover_events: true });
    const choiceShieldChildren = Object.assign({}, ...choiceChildren.choice_shield.controls);
    expectEmptyScrollBlocker(choiceShieldChildren.shield_scroll, 0);
    expect((choiceChildren.choice_shield.layer ?? 0) + choiceShieldChildren.shield_scroll.layer).toBeLessThan(choiceChildren.dialog.layer);

    // 4. Book modal shield < modal_body
    const modalChildren = Object.assign({}, ...unwrapModal(data.tzgq_modal_0).controls);
    expect(modalChildren.modal_shield).toMatchObject({ type: "input_panel", consume_hover_events: true });
    const modalShieldChildren = Object.assign({}, ...modalChildren.modal_shield.controls);
    expectEmptyScrollBlocker(modalShieldChildren.shield_scroll, 0);
    expect((modalChildren.modal_shield.layer ?? 0) + modalShieldChildren.shield_scroll.layer).toBeLessThan(modalChildren.modal_body.layer);

    // 5. BTB drawer scroll blocker < drawer_campaign_*
    const drawerChrome = Object.assign({}, ...data.btb_drawer_chrome.controls);
    const drawerChildren = Object.assign({}, ...drawerChrome.btb_drawer.controls);
    expectEmptyScrollBlocker(drawerChildren.drawer_scroll_blocker, 1);
    const drawerPageKey = Object.keys(drawerChildren).find(key => key.startsWith("drawer_campaign_"))!;
    expect(drawerChildren.drawer_scroll_blocker.layer).toBeLessThan(drawerChildren[drawerPageKey].layer);

    // 6. Scroll viewport surround shields (layer 300) < scroll_chrome (layer 320)
    const scrollShieldKey = Object.keys(data).find(key => key.startsWith("scroll_shield_"))!;
    const scrollChromeKey = Object.keys(data).find(key => key.startsWith("scroll_chrome_"))!;
    const surround = Object.assign({}, ...data[scrollShieldKey].controls);
    for (const side of ["scroll_shield_top", "scroll_shield_bottom", "scroll_shield_left", "scroll_shield_right"]) {
      expect(surround[side]).toMatchObject({ type: "input_panel", consume_hover_events: true });
      const sideChildren = Object.assign({}, ...surround[side].controls);
      expectEmptyScrollBlocker(sideChildren.shield_scroll, 0);
    }
    expect(data[scrollShieldKey].layer).toBeLessThan(data[scrollChromeKey].layer);
  });
});
