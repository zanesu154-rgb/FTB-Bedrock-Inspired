import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { decodeTexture } from "../../src/editor/textureAsset";
import type { BookTarget } from "../../src/editor/canvasFit";
import { expandChestTemplates } from "../../src/export/chestTemplates";
import { GLASS_PANE, GLASS_SHELL } from "../../src/export/glass";
import type { UiControl } from "../../src/export/jsonUi";
import { buildPackFiles } from "../../src/export/mcaddon";
import { parseConfig, questConfigSchema } from "../../src/schema/quest";
import { validate } from "../../src/schema/validate";
import { skinView } from "../../src/skin/vanilla-icons";
import { newIdentity } from "../../src/store/progressMode";
import { encodePNG } from "../../src/export/png";
import { context, loadPublicFrame, loadSampleConfig, loadTemplate } from "../helpers";

const backup = JSON.parse(readFileSync("public/downloads/tzgq-tree-preview-backup.json", "utf8"));
// Narrow enough for a phone.
for (const campaign of backup.config.campaigns) {
  for (const page of campaign.chapters.flatMap((chapter: { pages: { width: number }[] }) => chapter.pages)) page.width = Math.min(page.width, 330);
  for (const quest of campaign.quests) { quest.x = Math.round(quest.x * 0.6); quest.frameSize = 22; }
}
type SkinId = Parameters<typeof skinView>[0];
const identity = newIdentity();
async function build(skin: SkinId, canvasTransparency?: number, bookTarget?: BookTarget) {
  const { files } = await buildPackFiles({ config: { ...parseConfig(backup.config), ...(canvasTransparency ? { canvasTransparency } : {}) }, lang: backup.lang,
    skin: skinView(skin), template: loadTemplate(), identity, loadFrame: loadPublicFrame, ...(bookTarget ? { bookTarget } : {}) });
  const source = new TextDecoder().decode(files.get("Quests_RP/ui/chest_screen.json"));
  const ui = JSON.parse(source);
  const root: UiControl = expandChestTemplates(ui).tzgq_quest_book.controls![0].tzgq_data;
  const all = Object.assign({}, ...root.controls!) as Record<string, UiControl>;
  const pages = Object.entries(all).filter(([name]) => name.startsWith("tzgq_page_")).map(([, page]) => Object.assign({}, ...page.controls!) as Record<string, UiControl>);
  return { files, source, all, pages, screen: ui.small_chest_screen.modifications[0].value[0] };
}

it("fades only the canvas of the default skin and keeps the game's own shade at 0.4", async () => {
  const [plain, half, clear] = [await build("adrift"), await build("adrift", 50), await build("adrift", 100)];
  expect(plain.screen.$screen_background_alpha).toBeUndefined();
  expect(plain.pages.every(page => page.canvas_shade.alpha === 0.8)).toBe(true);
  expect(half.pages.every(page => page.canvas_shade.alpha === 0.4)).toBe(true);
  expect(clear.pages.every(page => page.canvas_shade.alpha === 0)).toBe(true);
  expect(half.screen.$screen_background_alpha).toBe(0.4);
  for (const [i, page] of half.pages.entries()) {
    // The chapter list makes up for the lighter screen; everything else is the same.
    expect(1 - (1 - Number(page.sidebar_shade.alpha)) * 0.6).toBeCloseTo(1 - (1 - 0.8) * (1 - 0.75), 2);
    expect({ ...page, canvas_shade: 0, sidebar_shade: 0 }).toEqual({ ...plain.pages[i], canvas_shade: 0, sidebar_shade: 0 });
  }
  expect([...half.files.keys()].sort()).toEqual([...plain.files.keys()].sort());
});

it.each([{ kind: "full" }, { kind: "desktop" }, { kind: "phone" }, { kind: "custom", width: 300, height: 150 }] as BookTarget[])("opens the BTB shell exactly behind the canvas ($kind)", async target => {
  const { files, all, pages } = await build("btb", 50, target);
  expect(all.btb_fullscreen).toBeUndefined();
  const { shell, canvas_shade: shade } = pages[0];
  expect(shell.texture).toBe(GLASS_SHELL);
  expect(shade.alpha).toBe(0.5);
  const { base_size: [width, height], nineslice_size: [left, top, right, bottom] } = JSON.parse(new TextDecoder().decode(files.get(`Quests_RP/${GLASS_SHELL}.json`)));
  expect(shade.texture).toBe(GLASS_PANE);
  expect(files.has(`Quests_RP/${GLASS_PANE}.png`)).toBe(true);
  expect([left, top]).toEqual(shade.offset);
  const page = Object.entries(all).find(([name]) => name.startsWith("tzgq_page_"))![1];
  const rest = (axis: 0 | 1) => {
    const size = shade.size![axis];
    return typeof size === "string" ? Number(/- (\d+)px/.exec(size)![1]) : Number(page.size![axis]) - Number(size);
  };
  expect([left + right, top + bottom]).toEqual([rest(0), rest(1)]);
  const { rgba, ...picture } = decodeTexture(files.get(`Quests_RP/${GLASS_SHELL}.png`)!);
  expect([picture.width, picture.height]).toEqual([width * 2, height * 2]);
  const alpha = (x: number, y: number) => rgba[(y * picture.width + x) * 4 + 3];
  for (let y = 4; y < picture.height - 4; y++) for (let x = 4; x < picture.width - 4; x++) {
    const inside = x >= left * 2 && x < (width - right) * 2 && y >= top * 2 && y < (height - bottom) * 2;
    if (inside !== (alpha(x, y) === 0)) throw Error(`${x},${y}`);
  }
  // The engraved rim around the pane stays solid.
  for (let depth = 1; depth <= 6; depth++) expect(alpha(left * 2 + 1, top * 2 - depth)).toBe(255);
});

it("leaves books without transparency, and the journal, as they were", async () => {
  const btb = await build("btb");
  expect(btb.all.btb_fullscreen).toBeDefined();
  expect(btb.files.has(`Quests_RP/${GLASS_SHELL}.png`)).toBe(false);
  expect(btb.source).not.toContain("$screen_background_alpha");
  expect((await build("journal", 50)).source).toBe((await build("journal")).source);
});

it("accepts whole percents and points out a picture that hides the game", () => {
  const config = loadSampleConfig();
  for (const value of [-5, 101, 2.5]) expect(questConfigSchema.safeParse({ ...config, canvasTransparency: value }).success).toBe(false);
  // Zero turns off the transparency that the Blueprint skin starts with.
  expect(questConfigSchema.safeParse({ ...config, canvasTransparency: 0 }).success).toBe(true);
  config.canvasTransparency = 50;
  expect(questConfigSchema.safeParse(config).success).toBe(true);
  const backgrounds = new Map([["sky", encodePNG(new Uint8Array(16 * 16 * 4).fill(255), 16, 16)]]);
  const hidden = (opacity: number, skin: SkinId = "adrift") => {
    config.background = { assetId: "sky", opacity };
    return validate(config, context({ backgrounds, skin: skinView(skin) })).filter(issue => issue.code === "background.hidesGame").length;
  };
  expect([hidden(1), hidden(0.6), hidden(1, "journal")]).toEqual([1, 0, 0]);
});
