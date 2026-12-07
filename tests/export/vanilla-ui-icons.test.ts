import { expect, it } from "vitest";
import { buildPackFiles } from "../../src/export/mcaddon";
import { expandChestTemplates } from "../../src/export/chestTemplates";
import { context, loadPublicFrame, loadSampleConfig, loadTemplate } from "../helpers";
import { newIdentity } from "../../src/store/progressMode";
import { skinView } from "../../src/skin/vanilla-icons";
import type { UiControl } from "../../src/export/jsonUi";

it("references vanilla textures/ui paths without copying them into Quests_RP and uses hasTag bindings without ' or '", async () => {
  const config = loadSampleConfig();
  config.campaigns[0].quests[0].repeatable = { cooldownSec: 60 };
  config.campaigns[0].quests[0].optional = true;
  config.campaigns[0].quests[0].rewards.push(
    {
      id: "r_rand",
      type: "random",
      pool: [{ reward: { type: "xp", amount: 5, unit: "points" }, weight: 1 }],
    },
    {
      id: "r_choice",
      type: "choice",
      options: [
        { type: "item", itemId: "minecraft:diamond", count: 1 },
        { type: "xp", amount: 10, unit: "points" },
      ],
    },
  );
  config.campaigns[0].quests[1].visibility = "secret";

  const { files, built } = await buildPackFiles({
    config,
    lang: context().lang,
    skin: skinView("btb"),
    identity: newIdentity(),
    loadFrame: loadPublicFrame,
    template: loadTemplate(),
  });

  // None of the vanilla textures/ui icons should be copied into Quests_RP.
  for (const name of ["timer", "refresh", "refresh_hover", "creator_icon", "time", "trade_icon", "random_dice", "icon_blackfriday"]) {
    expect([...files.keys()].some(path => path.endsWith(`/${name}.png`))).toBe(false);
  }
  // Edited question_icon is packed into Quests_RP/textures/tzgq/question_icon.png.
  expect(files.has("Quests_RP/textures/tzgq/question_icon.png")).toBe(true);
  // Cooldown frame copy exists for used shapes.
  expect(files.has("Quests_RP/textures/tzgq/start_frame_circle_complete_cooldown.png")).toBe(true);

  const rawJson = new TextDecoder().decode(files.get("Quests_RP/ui/chest_screen.json"));
  expect(rawJson).not.toContain(" or ");
  expect(rawJson).toContain("textures/ui/timer");
  expect(rawJson).toContain("textures/ui/refresh_hover");
  expect(rawJson).toContain("textures/ui/trade_icon");
  expect(rawJson).toContain("textures/ui/creator_icon");
  expect(rawJson).toContain("textures/tzgq/question_icon");
  expect(rawJson).not.toContain("tzgq.ui.cooldown_remaining");
  expect(rawJson).not.toContain("tzgq.ui.tag_repeatable");
  expect(rawJson).not.toContain("tzgq.ui.tag_optional");

  const ui = expandChestTemplates(JSON.parse(rawJson));
  const root = ui.tzgq_quest_book.controls[0].tzgq_data;
  const rootControls = Object.assign({}, ...root.controls);

  // Quest node cooldown_icon (bottom-left timer) and complete badge use hasTag without " or ".
  const builtPage = built.pages[0];
  const pageControl = rootControls[`tzgq_page_${builtPage.layoutId}`];
  const pageLayer = Object.assign({}, ...Object.assign({}, ...pageControl.controls).graph.controls).page_layer;
  const action0 = builtPage.placed.find(entry => entry.kind === "quest")!;
  const node = Object.assign({}, ...pageLayer.controls)[`action_${action0.index}`];
  const nodeChildren = Object.assign({}, ...node.controls);
  expect(nodeChildren.cooldown_icon).toMatchObject({
    type: "image",
    texture: "textures/ui/timer",
    collection_index: action0.index + 1,
  });
  expect(nodeChildren.cooldown_icon.bindings).toContainEqual(expect.objectContaining({
    target_property_name: "#visible",
    source_property_name: "(not ((#hover_text - '_cooldown') = #hover_text))",
  }));
  expect(nodeChildren.complete.bindings).toContainEqual(expect.objectContaining({
    target_property_name: "#visible",
    source_property_name: "(not ((#hover_text - '_complete') = #hover_text))",
  }));

  // Detail UI: borderless image-only optional (trade_icon, left) and repeatable (refresh_hover, right + hover tooltip);
  // cooldown uses hover tooltip button reading progress slot d+2 (no state_cooldown_time label).
  const detailId = builtPage.details![0].id;
  const detailControl = rootControls[`tzgq_detail_${detailId}`];
  const detailBody = Object.assign({}, ...detailControl.controls).body;
  const detailChildren = Object.assign({}, ...detailBody.controls);
  expect(detailChildren.state_cooldown).toBeUndefined();
  expect(detailChildren.state_cooldown_time.controls[0].text.text).toBe("#hover_text");
  expect(detailChildren.state_cooldown_time.controls[0].text.bindings[0].binding_condition).toBe("always");
  expect(detailChildren.state_cooldown_icon).toMatchObject({
    type: "image",
    texture: "textures/ui/timer",
  });
  expect(detailChildren.state_cooldown_tip).toMatchObject({
    type: "button",
    hover_control: "highlight",
    collection_index: builtPage.detailStart! + 4,
  });
  const tipRows = Object.assign({}, ...detailChildren.state_cooldown_tip.controls[0].highlight.controls
    .find((group: Record<string, UiControl>) => group.body_text).body_text.controls);
  expect(tipRows.name).toMatchObject({ type: "label", text: "tzgq.ui.cooldown" });
  expect(tipRows.count).toMatchObject({
    type: "label",
    text: "#tzgq_progress",
    localize: false,
    collection_index: builtPage.detailStart! + 2,
  });

  expect(detailChildren.tag_repeatable).toMatchObject({
    type: "image",
    texture: "textures/ui/refresh_hover",
  });
  expect(detailChildren.tag_repeatable.controls).toBeUndefined();
  expect(detailChildren.tag_repeatable_tip).toMatchObject({
    type: "button",
    hover_control: "highlight",
  });
  const repTipRows = Object.assign({}, ...detailChildren.tag_repeatable_tip.controls[0].highlight.controls
    .find((group: Record<string, UiControl>) => group.body_text).body_text.controls);
  expect(repTipRows.name).toMatchObject({ type: "label", text: `tzgq.detail.${detailId}.repeatable` });
  const zhLang = new TextDecoder().decode(files.get("Quests_RP/texts/zh_CN.lang"));
  expect(zhLang).toContain(`tzgq.detail.${detailId}.repeatable=可重复 · 冷却 1m 0s`);
  expect(zhLang).toContain("tzgq.ui.cooldown=冷却中");

  expect(detailChildren.tag_optional).toMatchObject({
    type: "image",
    texture: "textures/ui/trade_icon",
  });
  expect(detailChildren.tag_optional.controls).toBeUndefined();
  expect(Number(detailChildren.tag_optional.offset[0])).toBeLessThan(Number(detailChildren.tag_repeatable.offset[0]));

  // Checkmark condition swaps main 20x20 icon instead of adding a corner badge, and BTB skin preserves start_badge_complete.
  expect(detailChildren.condition_ready_0).toBeUndefined();
  expect(detailChildren.condition_done_0).toBeUndefined();
  expect(detailChildren.condition_active_0_ready.texture).toBe("textures/tzgq/detail_check_ready");
  expect(detailChildren.condition_active_0_done.texture).toBe("textures/tzgq/start_badge_complete");

  // Non-checkmark condition and reward claimed badge share identical bottom-right relative offset (+12, +12) and size (9x9);
  // reward available (!) stays top-right (+12, -2).
  const collectDetailId = builtPage.details![1].id;
  const collectBody = Object.assign({}, ...rootControls[`tzgq_detail_${collectDetailId}`].controls).body;
  const collectChildren = Object.assign({}, ...collectBody.controls);
  const condRel = [
    Number(collectChildren.condition_done_0.offset[0]) - Number(collectChildren.condition_icon_0.offset[0]),
    Number(collectChildren.condition_done_0.offset[1]) - Number(collectChildren.condition_icon_0.offset[1]),
  ];
  const rewardRel = [
    Number(collectChildren.reward_badge_0_claimed.offset[0]) - Number(collectChildren.reward_icon_0.offset[0]),
    Number(collectChildren.reward_badge_0_claimed.offset[1]) - Number(collectChildren.reward_icon_0.offset[1]),
  ];
  expect(rewardRel).toEqual(condRel);
  expect(collectChildren.reward_badge_0_claimed.size).toEqual(collectChildren.condition_done_0.size);
  expect(Number(collectChildren.reward_badge_0_available.offset[1])).toBeLessThan(Number(collectChildren.reward_icon_0.offset[1]));

  // Modals: no_team modal & team campaign row use creator_icon; quest list row uses packed textures/tzgq/question_icon.
  const modalEntries = Object.entries(rootControls).filter(([name]) => name.startsWith("tzgq_modal_")) as [string, UiControl][];
  const noTeamModal = modalEntries.find(([, control]) => JSON.stringify(control).includes("|modal:no_team|"))![1];
  const noTeamBody = Object.assign({}, ...noTeamModal.controls!).modal_body;
  const noTeamChildren = Object.assign({}, ...noTeamBody.controls!);
  expect(noTeamChildren.team_icon).toMatchObject({ type: "image", texture: "textures/ui/creator_icon" });

  const campaignModal = modalEntries.find(([, control]) => JSON.stringify(control).includes("|modal:campaign|"))![1];
  expect(JSON.stringify(campaignModal)).toContain("textures/ui/creator_icon");

  const listModal = modalEntries.find(([, control]) => JSON.stringify(control).includes("|modal:list:"))![1];
  const listBody = Object.assign({}, ...listModal.controls!).modal_body;
  const listRow = Object.assign({}, ...listBody.controls!).modal_button_0.controls[0].modal_row;
  const listRowChildren = Object.assign({}, ...listRow.controls);
  expect(listRowChildren.secret_icon).toMatchObject({
    type: "image",
    texture: "textures/tzgq/question_icon",
  });
  expect(listRowChildren.secret_icon.bindings).toContainEqual(expect.objectContaining({
    target_property_name: "#visible",
    source_property_name: "(not ((#hover_text - '|secret|') = #hover_text))",
  }));
});
