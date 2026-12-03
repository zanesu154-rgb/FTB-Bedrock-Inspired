import "fake-indexeddb/auto";
import { expect, it } from "vitest";
import JSZip from "jszip";
import { QUEST_STATES } from "../../src/export/contract";
import { buildPack } from "../../src/export/mcaddon";
import { encodePNG } from "../../src/export/png";
import { useEditor } from "../../src/store/editorStore";
import { newIdentity } from "../../src/store/progressMode";
import { skinView } from "../../src/skin/vanilla-icons";
import { validate } from "../../src/schema/validate";
import { loadTemplate, loadPublicFrame } from "../helpers";

it("exports the project's uploaded icon with four states and its JSON UI reference", async () => {
  await useEditor.getState().createProject();
  const png = new Uint8Array(encodePNG(new Uint8Array([255, 0, 0, 255]), 1, 1));
  await useEditor.getState().importBlobs([
    { logicalId: "custom_icon", blob: new Blob([png], { type: "image/png" }) },
    { logicalId: "unused_icon", blob: new Blob([png], { type: "image/png" }) },
  ]);
  useEditor.getState().updateQuest("ready", { icon: "custom_icon" });
  const state = useEditor.getState();
  const input = {
    config: state.config, lang: state.lang, identity: newIdentity(),
    skin: skinView(state.skinId, Object.keys(state.iconUrls)), template: loadTemplate(), loadFrame: loadPublicFrame,
  };
  expect(validate(state.config, input)).not.toContainEqual(expect.objectContaining({ code: "texture.unknown" }));
  await expect(buildPack(input)).rejects.toThrow("任务 ready 的图标 custom_icon 缺少素材");

  const result = await buildPack({ ...input, uploads: await state.readUploads() });
  const zip = await JSZip.loadAsync(result.bytes);
  for (const status of QUEST_STATES) {
    const file = zip.file(`Quests_RP/textures/tzgq/custom_icon_${status}.png`);
    expect(await file?.async("uint8array")).toEqual(png);
  }
  expect(zip.file("Quests_RP/textures/tzgq/unused_icon_active.png")).toBeNull();
  expect(await zip.file("Quests_RP/ui/tzgq/layouts.json")?.async("string")).toContain("textures/tzgq/custom_icon_active");
});
