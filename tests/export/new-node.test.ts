import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { QUEST_STATES } from "../../src/export/contract";
import { buildPack } from "../../src/export/mcaddon";
import { useEditor } from "../../src/store/editorStore";
import { newIdentity } from "../../src/store/progressMode";
import { skinView } from "../../src/skin/vanilla-icons";
import { loadSampleConfig, loadTemplate, context } from "../helpers";

describe("export a node added from the canvas", () => {
  it.each([
    ["circle", "prototype"],
    ["square", "adrift"],
    ["star", "adrift"],
    ["star_small", "adrift"],
  ] as const)("exports %s with the %s skin", async (shape, skinId) => {
    const config = loadSampleConfig();
    const { lang } = context();
    useEditor.setState({
      config, lang, projectId: null, campaignId: "trail", chapterId: "start", pageId: "route",
      history: [{ config, lang }], historyIndex: 0,
    });
    useEditor.getState().addQuest(72, 60);
    const { selection } = useEditor.getState();
    if (selection?.kind !== "quest") throw new Error("新建任务未选中");
    expect(useEditor.getState().config.campaigns[0].quests.at(-1)?.shape).toBe("circle");
    if (shape !== "circle") useEditor.getState().updateQuest(selection.id, { shape });

    const editor = useEditor.getState();
    const input = {
      config: editor.config,
      lang: editor.lang,
      identity: newIdentity(),
      skin: skinView(skinId),
      template: loadTemplate(),
      loadFrame: (path: string) => readFile(`public/${path}`),
    };
    // buildPack runs selfCheck on the concrete output before making the archive.
    const pack = await buildPack(input);
    const zip = await JSZip.loadAsync(pack.bytes);
    const prefix = `Quests_RP/textures/tzgq/start_frame_${shape}_`;
    for (const state of QUEST_STATES) expect(zip.file(`${prefix}${state}.png`)).not.toBeNull();
    const active = await zip.file(`${prefix}active.png`)!.async("uint8array");
    expect(await zip.file(`${prefix}claimable.png`)!.async("uint8array")).toEqual(active);
    for (const unused of ["circle", "square", "star", "star_small"].filter((value) => value !== shape && value !== "circle")) {
      expect(zip.file(`Quests_RP/textures/tzgq/start_frame_${unused}_locked.png`)).toBeNull();
    }
    if (shape === "circle") expect((await buildPack(input)).bytes).toEqual(pack.bytes);
  });
});
