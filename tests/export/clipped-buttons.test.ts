import { expect, it } from "vitest";
import { buildPackFiles } from "../../src/export/mcaddon";
import { newIdentity } from "../../src/store/progressMode";
import { context, loadPublicFrame, loadSampleConfig, loadTemplate } from "../helpers";

it("reports a partially clipped node, retains its frame slot, and omits its hit target", async () => {
  const config = loadSampleConfig();
  const { lang, skin } = context();
  const { files, built, omittedQuestButtons } = await buildPackFiles({
    config, lang, skin, bookTarget: { kind: "custom", width: 120, height: 280 },
    identity: newIdentity(), template: loadTemplate(), loadFrame: loadPublicFrame,
  });
  const page = built.pages.find(entry => entry.campaignId === "trail" && entry.pageId === "route")!;
  const root = JSON.parse(new TextDecoder().decode(files.get("Quests_RP/ui/chest_screen.json")));
  const view = Object.assign({}, ...root.tzgq_quest_book.controls[0].tzgq_data.controls)[`tzgq_page_${page.layoutId}`];
  const graph = Object.assign({}, ...view.controls).graph;
  const layer = Object.assign({}, ...Object.assign({}, ...graph.controls).graph_gate.controls[0].page_layer.controls);
  const clipped = page.placed.find(action => action.id === "supplies")!;
  const visible = page.placed.find(action => action.id === "ready")!;
  expect(omittedQuestButtons).toContainEqual({ campaignId: "trail", chapterId: "start", pageId: "route", questId: "supplies" });
  const artwork = Object.assign({}, ...layer[`action_${clipped.index}`].controls);
  expect(artwork.frame.collection_index).toBe(clipped.index + 1);
  expect(artwork.icon.type).toBe("image");
  expect(artwork.press).toBeUndefined();
  expect(Object.assign({}, ...layer[`action_${visible.index}`].controls).press.collection_index).toBe(visible.index + 1);
});
