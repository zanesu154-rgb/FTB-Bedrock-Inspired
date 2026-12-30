import { describe, expect, it } from "vitest";
import { encodePNG } from "../../src/export/png";
import { usedBackgroundIds } from "../../src/export/background";
import { blockHeight, blockWords, placeBlocks } from "../../src/guide/blocks";
import { addParts, changeParts, closeRow, copyPage, freeBlocks, growRow, moveOverflow, setCaption } from "../../src/guide/edit";
import { pageFit } from "../../src/guide/layout";
import { buildGuidePack } from "../../src/guide/pack";
import { guideKeys, guideSchema, isBlock, type Guide, type GuidePart } from "../../src/guide/schema";
import { GUIDE_SLOTS as slots } from "../../src/guide/slots";
import type { LangPack } from "../../src/schema/lang";
import type { QuestConfig, Recipe, Station } from "../../src/schema/quest";
import { mapRecipes, stationUsers } from "../../src/schema/station";
import { validate } from "../../src/schema/validate";
import { loadTemplate } from "../helpers";
import { run } from "./run";
import { guideIdentity, sampleGuide, sampleTexts } from "./sample";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Any = any;
const cell = (itemId: string, more = {}) => ({ items: [{ itemId }], ...more });
const pickaxe: Recipe = { id: "r1", station: "crafting", inputs: [...["minecraft:oak_planks", "minecraft:birch_planks"].slice(0, 1).map(id => ({ items: [{ itemId: id }, { itemId: "minecraft:birch_planks" }], count: 2 })), ...Array(8).fill(null)], output: cell("minecraft:wooden_pickaxe") };
const brew: Recipe = { id: "r2", station: "brewing", inputs: [cell("minecraft:sugar"), { items: [{ itemId: "minecraft:potion", potion: "awkward" }] }, null], output: { items: [{ itemId: "minecraft:potion", potion: "long_swiftness" }] }, textKey: "g.b" };
const press: Station = { id: "press", titleKey: "g.start", size: [150, 60], parts: [], inputs: [{ x: 1, y: 1, frame: "slot" }, { x: 1, y: 40, frame: "slot" }], outputs: [{ x: 128, y: 20, frame: "large" }],
  tanks: [{ x: 60, y: 5, width: 16, height: 40, frame: true }] } as Any;
const pressing: Recipe = { id: "r3", station: "custom", stationId: "press", inputs: [cell("other:ore", { textKey: "g.c" }), null], output: cell("minecraft:iron_ingot", { count: 3 }), fluids: [{ picture: "water", amount: 250 }] };
const picture: GuidePart = { kind: "image", assetId: "img_a", width: 40, height: 20, textKey: "g.d" };
const made = (recipe: Recipe): GuidePart => ({ kind: "recipe", recipe });
const text = (key: string): GuidePart => ({ kind: "text", textKey: "g." + key });
const book = (...pages: GuidePart[][]): Guide => {
  const guide = sampleGuide();
  return guideSchema.parse({ ...guide, entries: guide.entries.map(entry => entry.id === "first" ? { ...entry, pages: pages.map(parts => ({ parts })) } : entry) });
};
const backgrounds = new Map([["img_a", encodePNG(new Uint8Array(16).fill(200), 2, 2)]]);

describe("recipes and pictures in a guide", () => {
  const guide = book([text("a"), made(pickaxe), text("b"), made(brew)], [picture], [made(pressing), made(pickaxe)]);

  it("shows real items that take turns, and nothing of them on other pages", async () => {
    const game: Any = await run(guide, sampleTexts(), { stations: [press], backgrounds }), player = game.join("p");
    game.tick();
    game.press(player, slots.names + 25);
    game.press(player, slots.names + 25);
    const at = (slot: number) => game.box().items[slot], first = slots.end;
    expect(game.shown()[slots.kinds]).toBe("|0l0||v00:0||1l1||v01:0||v10:0|");
    expect(game.shown()[first]).toBe("§r%tzgq.ga1b2c3d4.block.0.0.0.title");
    expect([at(first + 2).typeId, at(first + 2).amount, at(first + 3), at(first + 11).typeId]).toEqual(["minecraft:oak_planks", 2, undefined, "minecraft:wooden_pickaxe"]);
    for (let i = 0; i < 25; i++) game.tick();
    expect(at(first + 2).typeId).toBe("minecraft:birch_planks");
    for (let i = 0; i < 20; i++) game.tick();
    expect(at(first + 2).typeId).toBe("minecraft:oak_planks");
    // This game cannot fill bottles, so they are named.
    expect(game.shown().filter((name: string) => name?.includes("potion."))).toEqual(["§r%tzgq.ga1b2c3d4.potion.potion.awkward", "§r%tzgq.ga1b2c3d4.potion.potion.long_swiftness"]);
    game.press(player, slots.next);
    // Its add-on is missing.
    expect([at(first + 2).typeId, at(first + 2).nameTag, at(first + 4).amount]).toEqual(["minecraft:barrier", "§r%tzgq.ga1b2c3d4.g.c", 3]);
    expect(game.shown().filter((name: string) => name?.includes("potion."))).toEqual([]);
    game.press(player, slots.back);
    expect(game.box().items.slice(first).some(Boolean)).toBe(false);
  });

  it("fills bottles where the game can", async () => {
    const Potions = { getAllEffectTypes: () => [{ id: "minecraft:long_swiftness" }, { id: "minecraft:awkward" }], getAllDeliveryTypes: () => [{ id: "Consume" }],
      resolve: (effect: Any) => ({ typeId: "minecraft:potion", amount: 1, maxAmount: 1, effect: effect.id }) };
    const game: Any = await run(guide, sampleTexts(), { stations: [press], backgrounds, server: { Potions } }), player = game.join("p");
    game.tick(); game.press(player, slots.names + 25); game.press(player, slots.names + 25);
    expect(game.box().items.flatMap((item: Any) => item?.effect ?? [])).toEqual(["minecraft:awkward", "minecraft:long_swiftness"]);
  });

  it("packs only the pictures that are shown, in a folder of the book", async () => {
    const { files } = await buildGuidePack({ guide, lang: sampleTexts(), identity: guideIdentity("d4"), template: loadTemplate(), stations: [press], backgrounds });
    const folder = "Guide_RP/textures/tzgq_guide/a1b2c3d4/";
    expect([...files.keys()].filter(path => path.startsWith(folder)).map(path => path.slice(folder.length)).sort()).toEqual(["brewing_narrow.png", "crafting.png", "custom_press.png", "fluid_water.png", "img_a.png"]);
    const lang = new TextDecoder().decode(files.get("Guide_RP/texts/zh_CN.lang"));
    expect(lang).toContain("tzgq.ga1b2c3d4.block.0.2.0.caption=水 250 mB");
    expect(lang).toContain("tzgq.ga1b2c3d4.block.0.0.1.title=酿造台");
    await expect(buildGuidePack({ guide, lang: sampleTexts(), identity: guideIdentity("d4"), template: loadTemplate(), stations: [press] })).rejects.toThrow("img_a");
    const plain = await buildGuidePack({ guide: sampleGuide(), lang: sampleTexts(), identity: guideIdentity("d4"), template: loadTemplate() });
    expect([...plain.files.keys()].some(path => path.startsWith(folder))).toBe(false);
  });

  it("leaves the names of items closed until a button opens them", async () => {
    const { files } = await buildGuidePack({ guide, lang: sampleTexts(), identity: guideIdentity("d4"), template: loadTemplate(), stations: [press], backgrounds });
    const faces: Any[] = [], look = (control: Any) => {
      if (!control || typeof control !== "object") return;
      if (control.type === "button") faces.push(...control.controls.flatMap(Object.values));
      Object.values(control).forEach(look);
    };
    look(JSON.parse(new TextDecoder().decode(files.get("Guide_RP/ui/chest_screen.json"))));
    expect(faces.length).toBeGreaterThan(30);
    expect(faces.filter(face => face.bindings || face.collection_index !== undefined)).toEqual([]);
  });

  it("measures them, and shares the looks of one place", () => {
    const lang = sampleTexts();
    expect(blockHeight(made(pickaxe) as Any, lang, "en_US", undefined)).toBe(3 + 10 + 54 + 4);
    expect(blockHeight(picture as Any, lang, "en_US", undefined)).toBe(3 + 20 + 2 + 10 + 4);
    // A station wider than the page is drawn smaller.
    expect(blockHeight(made(pressing) as Any, lang, "en_US", [press])).toBe(3 + 10 + 57 + 2 + 10 + 4);
    expect(blockWords(made(pressing) as Any, lang, "zh_CN", [press])).toEqual({ title: ["start"], caption: ["水 250 mB"] });
    const { holders, end } = placeBlocks(guide, [press], part => blockWords(part, lang, "en_US", [press]).caption.length > 0, slots.end);
    expect(holders.map(({ side, spot, looks, cells }) => [side, spot, looks.length, cells])).toEqual([[0, 0, 2, 10], [0, 1, 2, 10], [1, 0, 1, 0]]);
    expect(end).toBeLessThan(500);
  });

  it("finds what is wrong with them", () => {
    const config = { schemaVersion: 2, campaigns: [], guide: book([made({ ...pickaxe, output: null }), made(pressing), picture]) } as unknown as QuestConfig;
    const codes = (value: QuestConfig, files = backgrounds) => validate(value, { lang: sampleTexts() as LangPack, siteLocale: "en_US", backgrounds: files } as Any).filter(issue => issue.severity === "error").map(issue => issue.code);
    expect(codes(config, new Map())).toEqual(["recipe.output", "recipe.station", "background.missing"]);
    expect(codes({ ...config, guide: book(Array(5).fill(picture)) } as QuestConfig)).toEqual(["guide.blocks"]);
    const whole = { ...config, stations: [press], guide } as QuestConfig;
    expect(codes(whole)).toEqual([]);
    expect(usedBackgroundIds(whole)).toEqual(["img_a"]);
    expect(stationUsers(whole, "press").map(({ id }) => id)).toEqual(["first"]);
    expect(mapRecipes(whole, recipe => ({ ...recipe, id: "x" })).guide!.entries[0].pages[2].parts).toEqual([made({ ...pressing, id: "x" }), made({ ...pickaxe, id: "x" })]);
  });

  it("copies their words and moves them as a whole", () => {
    const lang = sampleTexts() as LangPack, draft = { guide, lang };
    const copied = copyPage(draft, "first", 2), recipe = copied.guide.entries[0].pages[3].parts[0];
    const key = isBlock(recipe) && recipe.kind === "recipe" ? recipe.recipe.inputs[0]!.textKey! : "";
    expect(key).not.toBe("g.c");
    expect([copied.lang.en_US[key], guideKeys(copied.guide).includes(key)]).toEqual(["c", true]);
    const full = addParts(guide, "first", 1, made(pickaxe), made(pickaxe));
    expect(pageFit(full.entries[0], 1, lang, "en_US").from).toBe(2);
    expect(moveOverflow({ guide: full, lang }, "first", 1, "en_US", [press]).guide.entries[0].pages.map(page => page.parts.length)).toEqual([4, 2, 3]);
    expect([freeBlocks([]), freeBlocks(full.entries[0].pages[1].parts)]).toEqual([4, 1]);
    const plain = changeParts(guide, "first", 1, () => [{ kind: "image", assetId: "img_a", width: 4, height: 4 }]);
    const named = setCaption({ guide: plain, lang }, "first", 1, 0, "en_US", "Hello");
    expect(blockWords(named.guide.entries[0].pages[1].parts[0] as Any, named.lang, "en_US", undefined).caption).toEqual(["Hello"]);
  });

  it("adds icons to the last row or to a new one", () => {
    expect(closeRow({ style: "icons" }, 3)).toEqual({ style: "icons", rows: [3] });
    expect(closeRow({ style: "icons", rows: [3, 4, 5] }, 4)).toEqual({ style: "icons", rows: [3, 1, 5] });
    expect(growRow({ style: "icons", rows: [3, 1, 5] }, 4)).toEqual({ style: "icons", rows: [3, 2, 5] });
    expect(growRow({ style: "icons", rows: [3] }, 4)).toEqual({ style: "icons", rows: [3] });
    expect(closeRow({ style: "list" }, 4)).toEqual({ style: "list" });
  });
});
