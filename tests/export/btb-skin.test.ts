import { expect, it } from "vitest";
import { BTB_CHECK, BTB_ERROR, BTB_PARTS, btbFile, btbMetadata, btbTexture } from "../../src/skin/btb";
import { skinView } from "../../src/skin/vanilla-icons";
import { buildPackFiles } from "../../src/export/mcaddon";
import { expandChestTemplates } from "../../src/export/chestTemplates";
import type { UiControl } from "../../src/export/jsonUi";
import { newIdentity } from "../../src/store/progressMode";
import { context, loadPublicFrame, loadSampleConfig, loadTemplate } from "../helpers";

it("exports the full-screen BTB skin with a client-side drawer and nine-slice defaults", async () => {
  const { files } = await buildPackFiles({
    config: loadSampleConfig(), lang: context().lang, skin: skinView("btb"),
    template: loadTemplate(), identity: newIdentity(),
    loadFrame: path => path.startsWith("skin/btb/") && path.endsWith(".json")
      ? Promise.reject(Error("metadata unavailable")) : loadPublicFrame(path),
  });
  const json = (path: string) => JSON.parse(new TextDecoder().decode(files.get(path)));
  const packed = json("Quests_RP/ui/chest_screen.json");
  const document = expandChestTemplates(packed);
  const root: UiControl = document.tzgq_quest_book.controls![0].tzgq_data;
  expect(root.size).toEqual(["100%", "100%"]);
  expect(document.tzgq_quest_book.size).toEqual(["100%", "100%"]);
  const page = root.controls!.find(group => Object.keys(group)[0].startsWith("tzgq_page_"))!;
  const controls = Object.values(page)[0].controls!;
  const find = (name: string): UiControl => controls.find(group => group[name])![name];
  const toggle = find("btb_drawer_toggle");
  expect(toggle).toMatchObject({ type: "toggle", toggle_default_state: false, focus_enabled: true });
  expect(toggle.collection_index).toBeUndefined();
  expect(JSON.stringify(toggle)).not.toContain("button.container_auto_place");
  expect(find("btb_drawer").bindings).toContainEqual(expect.objectContaining({
    source_control_name: "btb_drawer_toggle", source_property_name: "#toggle_state", target_property_name: "#visible",
  }));
  expect(find("btb_drawer").controls![0].drawer_slide.offset).toBe("@chest.btb_drawer_slide");
  expect(find("graph").size).toBeDefined();
  expect(JSON.stringify(packed)).toContain(BTB_CHECK);
  expect(JSON.stringify(packed)).toContain(BTB_ERROR);
  for (const part of BTB_PARTS) {
    const stem = `Quests_RP/${btbTexture(part)}`;
    expect(files.get(`${stem}.png`)).toEqual(await loadPublicFrame(`${btbFile(part)}.png`));
    if (btbMetadata(part)) expect(json(`${stem}.json`)).toEqual(btbMetadata(part));
  }
});
