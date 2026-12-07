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
  for (const name of ["timer", "refresh", "refresh_hover", "team_icon", "question_icon", "time"]) {
    expect([...files.keys()].some(path => path.endsWith(`/${name}.png`))).toBe(false);
  }
  // Cooldown frame copy exists for used shapes.
  expect(files.has("Quests_RP/textures/tzgq/start_frame_circle_complete_cooldown.png")).toBe(true);

  const rawJson = new TextDecoder().decode(files.get("Quests_RP/ui/chest_screen.json"));
  expect(rawJson).not.toContain(" or ");
  expect(rawJson).toContain("textures/ui/timer");
  expect(rawJson).toContain("textures/ui/refresh");
  expect(rawJson).toContain("textures/ui/team_icon");
  expect(rawJson).toContain("textures/ui/question_icon");

  const ui = expandChestTemplates(JSON.parse(rawJson));
  const root = ui.tzgq_quest_book.controls[0].tzgq_data;
  const rootControls = Object.assign({}, ...root.controls);

  // Quest node cooldown_icon (bottom-left refresh) and complete badge use hasTag without " or ".
  const builtPage = built.pages[0];
  const pageControl = rootControls[`tzgq_page_${builtPage.layoutId}`];
  const pageLayer = Object.assign({}, ...Object.assign({}, ...pageControl.controls).graph.controls).page_layer;
  const action0 = builtPage.placed.find(entry => entry.kind === "quest")!;
  const node = Object.assign({}, ...pageLayer.controls)[`action_${action0.index}`];
  const nodeChildren = Object.assign({}, ...node.controls);
  expect(nodeChildren.cooldown_icon).toMatchObject({
    type: "image",
    texture: "textures/ui/refresh",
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

  // Detail UI: timer icon in repeatable header tag and left of cooldown countdown.
  const detailId = builtPage.details![0].id;
  const detailControl = rootControls[`tzgq_detail_${detailId}`];
  const detailBody = Object.assign({}, ...detailControl.controls).body;
  const detailChildren = Object.assign({}, ...detailBody.controls);
  expect(detailChildren.state_cooldown_icon).toMatchObject({
    type: "image",
    texture: "textures/ui/timer",
  });
  const tagRepeatableChildren = Object.assign({}, ...detailChildren.tag_repeatable.controls);
  expect(tagRepeatableChildren.icon).toMatchObject({
    type: "image",
    texture: "textures/ui/timer",
  });

  // Modals: no_team modal has team_icon, team campaign row uses team_icon, quest list row has secret_icon (question_icon).
  const modalEntries = Object.entries(rootControls).filter(([name]) => name.startsWith("tzgq_modal_")) as [string, UiControl][];
  const noTeamModal = modalEntries.find(([, control]) => JSON.stringify(control).includes("|modal:no_team|"))![1];
  const noTeamBody = Object.assign({}, ...noTeamModal.controls!).modal_body;
  const noTeamChildren = Object.assign({}, ...noTeamBody.controls!);
  expect(noTeamChildren.team_icon).toMatchObject({ type: "image", texture: "textures/ui/team_icon" });

  const campaignModal = modalEntries.find(([, control]) => JSON.stringify(control).includes("|modal:campaign|"))![1];
  expect(JSON.stringify(campaignModal)).toContain("textures/ui/team_icon");

  const listModal = modalEntries.find(([, control]) => JSON.stringify(control).includes("|modal:list:"))![1];
  const listBody = Object.assign({}, ...listModal.controls!).modal_body;
  const listRow = Object.assign({}, ...listBody.controls!).modal_button_0.controls[0].modal_row;
  const listRowChildren = Object.assign({}, ...listRow.controls);
  expect(listRowChildren.secret_icon).toMatchObject({
    type: "image",
    texture: "textures/ui/question_icon",
  });
  expect(listRowChildren.secret_icon.bindings).toContainEqual(expect.objectContaining({
    target_property_name: "#visible",
    source_property_name: "(not ((#hover_text - '|secret|') = #hover_text))",
  }));
});
