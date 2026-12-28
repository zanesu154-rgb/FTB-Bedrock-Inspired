import { expect, it } from "vitest";
import catalog from "../../src/editor/officialCatalog.generated.json";
import { FULL_TARGET } from "../../src/editor/canvasFit";
import type { UiControl } from "../../src/export/jsonUi";
import { buildPackFiles } from "../../src/export/mcaddon";
import { encodePNG } from "../../src/export/png";
import { questConfigSchema, type QuestConfig } from "../../src/schema/quest";
import { validate } from "../../src/schema/validate";
import { BACKDROP_BLOCKS } from "../../src/skin/backdrop";
import { canvasClear } from "../../src/skin/blueprint";
import type { SkinId } from "../../src/skin/frames";
import { skinView } from "../../src/skin/vanilla-icons";
import { newIdentity } from "../../src/store/progressMode";
import { context, loadPublicFrame, loadSampleConfig, loadTemplate, withLang } from "../helpers";

const identity = newIdentity();
async function build(id: SkinId, change: Partial<QuestConfig> = {}) {
  const config = loadSampleConfig();
  config.bounties = [{ id: "board", titleKey: "board", icon: "book", slots: 2, maxActive: 1, refreshMinutes: 60, cooldownMinutes: 5, pools: [{ id: "pool", weight: 1,
    bounties: [{ id: "hunt", weight: 1, titleKey: "hunt", descriptionKey: "hunt", icon: "book", conditions: [{ id: "a", type: "checkmark" }], rewards: [{ id: "r", type: "xp", unit: "levels", amount: 1 }] }] }] }] as never;
  Object.assign(config, change);
  const { lang, skin } = withLang(config);
  for (const locale of ["en_US", "zh_CN"]) Object.assign(lang[locale], { board: "Board", hunt: "Hunt" });
  const { files } = await buildPackFiles({ config, lang, bookTarget: FULL_TARGET, skin: { ...skin, id }, identity, template: loadTemplate(), loadFrame: loadPublicFrame });
  const source = new TextDecoder().decode(files.get("Quests_RP/ui/chest_screen.json"));
  const found: { name: string; control: UiControl }[] = [];
  const visit = (control: UiControl, path: string) => {
    for (const group of control.controls ?? []) for (const [name, child] of Object.entries(group)) {
      if (/canvas_shade|canvas_grid/.test(name)) found.push({ name: `${path}/${name}`, control: child });
      visit(child, name);
    }
  };
  for (const [name, control] of Object.entries(JSON.parse(source) as Record<string, UiControl>)) visit(control, name);
  return { files, source, found };
}

it.each(["adrift", "blueprint"] as const)("tiles the block over the canvas of the %s skin", async skin => {
  const [plain, block, half] = [await build(skin), await build(skin, { canvasBlock: { texture: "stonebrick" } }),
    await build(skin, { canvasBlock: { texture: "stonebrick", brightness: 100 }, canvasTransparency: 50 })];
  const tiled = block.found.filter(({ control }) => control.texture === "textures/blocks/stonebrick");
  expect(tiled.length).toBeGreaterThan(0);
  for (const { control } of tiled) expect(control).toMatchObject({ tiled: true, tiled_scale: [2, 2], color: [0.4, 0.4, 0.4], alpha: 1 });
  const pages = (pack: typeof plain) => pack.found.filter(({ name }) => /^tzgq_page_.*shade/.test(name));
  expect(pages(block).every(({ control }) => control.tiled)).toBe(true);
  for (const { control } of pages(half)) expect(control).toMatchObject({ color: [1, 1, 1], alpha: 0.5 });
  // The board of the Blueprint skin follows; the wooden one keeps its own shade.
  const board = block.found.filter(({ name }) => name.startsWith("tzgq_bounty_board"));
  if (skin === "blueprint") {
    expect(board.map(({ control }) => control.texture)).toEqual(["textures/blocks/stonebrick"]);
    expect(plain.found.some(({ name }) => name.endsWith("canvas_grid"))).toBe(true);
    expect(block.found.some(({ name }) => name.endsWith("canvas_grid"))).toBe(false);
  }
  // The game has the picture, so the pack does not.
  expect([...block.files.keys()].sort()).toEqual([...plain.files.keys()].sort());
});

it.each(["btb", "journal"] as const)("changes nothing in the %s skin", async skin => {
  expect((await build(skin, { canvasBlock: { texture: "stonebrick" } })).source).toBe((await build(skin)).source);
});

it("is solid until the author sets a transparency", () => {
  const canvasBlock = { texture: "dirt" };
  expect(canvasClear({}, "blueprint")).toBe(15);
  expect(canvasClear({ canvasBlock }, "blueprint")).toBe(0);
  expect(canvasClear({ canvasBlock, canvasTransparency: 30 }, "blueprint")).toBe(30);
  expect(canvasClear({ canvasBlock }, "adrift")).toBe(0);
});

it("accepts only the listed blocks, and warns when a picture covers them", () => {
  const config = loadSampleConfig();
  const parse = (canvasBlock: object) => questConfigSchema.safeParse({ ...config, canvasBlock }).success;
  expect(parse({ texture: "stonebrick" })).toBe(true);
  expect(parse({ texture: "stonebrick", brightness: 5 })).toBe(false);
  for (const texture of ["grass_top", "sea_lantern", "glass", "magma", "../items/apple"]) expect(parse({ texture }), texture).toBe(false);
  config.background = { assetId: "sky", opacity: 1 } as never;
  const backgrounds = new Map([["sky", encodePNG(new Uint8Array(16 * 16 * 4).fill(255), 16, 16)]]);
  const warned = (skin: SkinId) => validate(config, context({ backgrounds, skin: skinView(skin) })).some(issue => issue.code === "background.hidesGame");
  expect(warned("adrift")).toBe(false);
  config.canvasBlock = { texture: "dirt" };
  expect([warned("adrift"), warned("blueprint"), warned("btb"), warned("journal")]).toEqual([true, true, false, false]);
});

it("names every block by an item the editor knows", () => {
  const entries = Object.entries(BACKDROP_BLOCKS);
  expect(entries.length).toBeGreaterThan(300);
  for (const [texture, { block }] of entries) expect(Object.hasOwn(catalog.items, "minecraft:" + block), texture).toBe(true);
});
