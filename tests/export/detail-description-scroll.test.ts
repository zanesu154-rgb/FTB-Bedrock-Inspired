import { describe, expect, it } from "vitest";
import { expandChestTemplates } from "../../src/export/chestTemplates";
import { DETAIL_DESC_CONTENT, DETAIL_SLOTS } from "../../src/export/detailUi";
import type { UiControl } from "../../src/export/jsonUi";
import { buildPackFiles } from "../../src/export/mcaddon";
import { cumulativeUiLayer } from "../../src/export/uiLayers";
import { skinView } from "../../src/skin/vanilla-icons";
import { newIdentity } from "../../src/store/progressMode";
import { context, loadPublicFrame, loadSampleConfig, loadTemplate } from "../helpers";

function findControl(root: UiControl, name: string): UiControl | undefined {
  for (const group of root.controls ?? []) {
    for (const [key, value] of Object.entries(group)) {
      if (key === name) return value;
      const nested = findControl(value, name);
      if (nested) return nested;
    }
  }
  return undefined;
}

describe("ui-batch2 §1 detail description vertical scroll", () => {
  it("exports a single shared detail_desc_content template, scrolling_panel, scroll thumb for both skins, and safe layer ordering", async () => {
    expect(DETAIL_SLOTS).toBe(38);

    for (const skinId of ["prototype", "btb"] as const) {
      const config = loadSampleConfig();
      const firstQuest = config.campaigns[0].quests[0];
      firstQuest.rewards.push({
        id: "pick_one",
        type: "choice",
        options: [
          { type: "item", itemId: "minecraft:diamond", count: 1 },
          { type: "item", itemId: "minecraft:emerald", count: 2 },
        ],
      });

      const { files, built } = await buildPackFiles({
        config,
        lang: context().lang,
        skin: skinView(skinId),
        identity: newIdentity(),
        template: loadTemplate(),
        loadFrame: loadPublicFrame,
      });

      const rawText = new TextDecoder().decode(files.get("Quests_RP/ui/chest_screen.json"));
      expect(rawText).not.toContain(" or ");

      const rawUi = JSON.parse(rawText) as Record<string, UiControl>;

      // Single shared top-level template for description content (not duplicated per quest)
      const descContentKeys = Object.keys(rawUi).filter(key => key.startsWith(DETAIL_DESC_CONTENT));
      expect(descContentKeys).toEqual([DETAIL_DESC_CONTENT]);

      const descContent = rawUi[DETAIL_DESC_CONTENT];
      expect(descContent).toMatchObject({
        type: "stack_panel",
        orientation: "vertical",
        anchor_from: "top_left",
        anchor_to: "top_left",
        size: ["100%", "100%c"],
      });
      const descLabel = descContent.controls![0].description;
      expect(descLabel).toMatchObject({
        type: "label",
        anchor_from: "top_left",
        anchor_to: "top_left",
        size: ["100%", "default"],
        text: "$desc_text",
        localize: true,
        text_alignment: "center",
      });
      expect(descLabel.allow_clipping).toBeUndefined();

      // Scroll thumb exists for both prototype and btb skins
      expect(rawUi.graph_scroll_thumb).toBeDefined();
      expect(rawUi.graph_scroll_thumb.type).toBe("image");
      expect(files.has(`Quests_RP/${rawUi.graph_scroll_thumb.texture}.png`)).toBe(true);

      // Inspect raw detail control (before expanding scroll@common.scrolling_panel)
      const detailId = built.pages[0].details![0].id;
      const root = (rawUi.tzgq_quest_book as UiControl).controls![0].tzgq_data;
      const rawDetail = root.controls!.find(group => group[`tzgq_detail_${detailId}`])![`tzgq_detail_${detailId}`];
      const rawBody = findControl(rawDetail, "body")!;

      // description_scroll may be factored via tzgq_tpl_desc_*; resolve template wrapper if factored
      const descEntry = rawBody.controls!.flatMap(group => Object.entries(group))
        .find(([key]) => key === "description_scroll" || key.startsWith("description_scroll@chest.tzgq_tpl_desc_"))!;
      expect(descEntry).toBeDefined();
      const [descKey, descVal] = descEntry;
      let descScroll: UiControl = descVal;
      let passedDescText: unknown;
      if (descKey.includes("@chest.")) {
        const tplName = descKey.split("@chest.")[1];
        descScroll = rawUi[tplName];
        passedDescText = Object.values(descVal)[0];
      }
      expect(descScroll).toMatchObject({
        type: "panel",
        offset: [9, 104],
        size: [332, 88],
        clips_children: true,
      });
      const scrollCtrl = descScroll.controls![0]["scroll@common.scrolling_panel"];
      expect(scrollCtrl).toMatchObject({
        $show_background: false,
        $scrolling_content: `chest.${DETAIL_DESC_CONTENT}`,
        $scrolling_content_anchor_from: "top_left",
        $scrolling_content_anchor_to: "top_left",
        $allow_scrolling_even_when_content_fits: false,
        $scroll_size: [5, "100%"],
        $scroll_size_touch: [5, "100%"],
        $scroll_box_visible_touch: false,
        $scroll_track_image_control: "common.empty_panel",
        $scroll_box_mouse_image_control: "chest.graph_scroll_thumb",
        $scroll_box_touch_image_control: "chest.graph_scroll_thumb",
      });
      if (passedDescText !== undefined) {
        expect(passedDescText).toBe(firstQuest.descriptionKey);
      } else {
        expect(scrollCtrl.$desc_text).toBe(firstQuest.descriptionKey);
      }

      // Layer ordering with cumulativeUiLayer (+50 conservative scroll template estimate)
      const expanded = expandChestTemplates(rawUi);
      const expRoot = (expanded.tzgq_quest_book as UiControl).controls![0].tzgq_data;
      const expDetail = expRoot.controls!.find(group => group[`tzgq_detail_${detailId}`])![`tzgq_detail_${detailId}`];
      const expBody = findControl(expDetail, "body")!;

      // Verify expandChestTemplates resolved $desc_text properly for PackagePreview
      const expDescScroll = findControl(expBody, "description_scroll")!;
      const expDescLabel = findControl(expDescScroll, "description")!;
      expect(expDescLabel.text).toBe(firstQuest.descriptionKey);
      expect(expDescLabel.text_alignment).toBe("center");

      const descScrollLayer = cumulativeUiLayer([expDetail, expBody, descScroll, scrollCtrl, descContent, descLabel]);
      const sharedOverlay = findControl(expRoot, "tzgq_shared_detail_overlay")!;
      const sharedBody = findControl(sharedOverlay, "body")!;
      const confirmation = findControl(sharedBody, "confirmation")!;
      const confirmationLayer = cumulativeUiLayer([sharedOverlay, sharedBody, confirmation]);
      const choiceDialog = findControl(expBody, `choice_dialog_${firstQuest.rewards.length - 1}`)!;
      const choiceDialogLayer = cumulativeUiLayer([expDetail, expBody, choiceDialog]);
      const condTarget = findControl(expBody, "condition_target_0")!;
      const condUsable = findControl(condTarget, "usable")!;
      const condPress = findControl(condUsable, "press")!;
      const condHighlight = findControl(condPress, "highlight")!;
      const tooltipLayer = cumulativeUiLayer([expDetail, expBody, condTarget, condUsable, condPress, condHighlight]);

      expect(descScrollLayer).toBeLessThan(confirmationLayer);
      expect(descScrollLayer).toBeLessThan(choiceDialogLayer);
      expect(confirmationLayer).toBeLessThan(tooltipLayer);
      expect(choiceDialogLayer).toBeLessThan(tooltipLayer);
    }
  });
});
