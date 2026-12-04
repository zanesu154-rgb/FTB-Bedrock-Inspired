import { readFile } from "node:fs/promises";
import JSZip from "jszip";
import { expect, it } from "vitest";
import { FRAME_PREFIX, QUEST_STATES } from "../../src/export/contract";
import { buildPack } from "../../src/export/mcaddon";
import { shapes } from "../../src/schema/quest";
import { resolveFrame } from "../../src/skin/frames";
import { isPng } from "../../src/skin/uploads";
import { skinView } from "../../src/skin/vanilla-icons";
import { newIdentity } from "../../src/store/progressMode";
import { context, loadPublicFrame, loadSampleConfig, loadTemplate } from "../helpers";

const combinations = (["adrift", "prototype"] as const).flatMap((skin) =>
  shapes.flatMap((shape) => QUEST_STATES.map((state) => ({ skin, shape, state }))));

it.each(combinations)("$skin/$shape/$state resolves to a usable PNG", async ({ skin, shape, state }) => {
  const source = resolveFrame(skin, shape, state);
  expect(source).toBeDefined();
  const png = await readFile(`public/${source}`);
  expect(isPng(png)).toBe(true);
  expect(png.readUInt32BE(16)).toBeGreaterThan(0);
  expect(png.readUInt32BE(20)).toBeGreaterThan(0);
});

it("aliases adrift legacy shapes to full-size artwork and keeps their exported filenames", async () => {
  const config = loadSampleConfig();
  config.campaigns[0].quests[1].shape = "milestone";
  const { bytes } = await buildPack({ config, lang: context().lang, identity: newIdentity(),
    skin: skinView("adrift"), template: loadTemplate(), loadFrame: loadPublicFrame });
  const zip = await JSZip.loadAsync(bytes);
  for (const [alias, canonical] of [["normal", "circle"], ["milestone", "star"]] as const) {
    for (const state of QUEST_STATES) {
      const source = resolveFrame("adrift", canonical, state)!;
      expect(resolveFrame("adrift", alias, state)).toBe(source);
      const file = zip.file(`Quests_RP/textures/tzgq/${FRAME_PREFIX}${alias}_${state}.png`);
      expect(await file?.async("uint8array")).toEqual(new Uint8Array(await loadPublicFrame(source)));
    }
  }
});
