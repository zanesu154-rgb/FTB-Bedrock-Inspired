import { describe, expect, it } from "vitest";
import { gameIcon } from "../../src/editor/guide/gameIcon";
import { buildGuidePack } from "../../src/guide/pack";
import { guideSchema, type Guide, type GuidePart } from "../../src/guide/schema";
import { GUIDE_SLOTS as slots } from "../../src/guide/slots";
import { canStand, newStructure, painted, replaced, resized, structureIcon, structureItems, structureView, STRUCTURE_ROOM, turned, withLayer, withoutLayer, type Structure } from "../../src/guide/structure";
import type { LangPack } from "../../src/schema/lang";
import type { QuestConfig } from "../../src/schema/quest";
import { validate } from "../../src/schema/validate";
import { loadTemplate } from "../helpers";
import { run } from "./run";
import { guideIdentity, sampleGuide, sampleTexts } from "./sample";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Any = any;
const build = (size: [number, number, number], blockIds: string[], cells: number[]): Structure => ({ kind: "structure", size, blockIds, cells });
const full = (edge: number, id = "minecraft:stone") => build([edge, edge, edge], [id], Array(edge ** 3).fill(1));
const book = (...parts: GuidePart[]): Guide => {
  const guide = sampleGuide();
  return guideSchema.parse({ ...guide, entries: guide.entries.map(entry => entry.id === "first" ? { ...entry, pages: [{ parts }] } : entry) });
};

describe("block pictures", () => {
  it("lays icons in the steps measured in the game", () => {
    const view = structureView(build([2, 2, 2], ["minecraft:glass"], Array(8).fill(1))), [first] = view.cells;
    expect(view.cells).toHaveLength(8);
    const at = (i: number) => [view.cells[i].x - first.x, view.cells[i].y - first.y].map(value => Math.round(value / 32 * 1000) / 1000);
    // Behind, then its neighbours along x, along z and above it.
    expect([1, 2, 3].map(at).sort()).toEqual([[-0.442, 0.221], [0.442, 0.221], [0, -0.541]].sort());
    expect([view.size, view.width, view.height]).toEqual([32.48, 56.58, 63]);
  });

  it("leaves out what whole blocks hide and the empty space around", () => {
    expect(structureView(full(3)).cells).toHaveLength(27 - 8);
    expect(structureView(full(3, "minecraft:glass")).cells).toHaveLength(27);
    expect(structureView(full(3, "other:block")).cells).toHaveLength(27);
    const one = painted(newStructure(), [13], "minecraft:stone");
    expect(structureView(one)).toEqual(structureView(full(1)));
    // Flat icons of add-ons are drawn over the whole layer, so every step to the front has its own.
    expect(structureView(build([3, 1, 1], ["minecraft:stone", "other:gone"], [1, 2, 1])).cells.map(cell => cell.depth)).toEqual([0, 1, 2]);
    expect(structureView(full(2)).cells.some(cell => "depth" in cell)).toBe(false);
    // A block that is never seen needs no slot.
    const hidden = painted(full(3), [0], "minecraft:dirt");
    expect(structureItems(hidden).ids).toEqual(["minecraft:stone"]);
    expect([structureView({ ...full(3), iconSize: 10 }).width, structureIcon({ ...full(3), iconSize: 10 }), structureIcon(full(9))]).toEqual([26.52, 10, 12]);
    for (const size of [1, 4, 9]) {
      const { width, height } = structureView(full(size));
      expect(width <= STRUCTURE_ROOM.width && height <= STRUCTURE_ROOM.height + 1).toBe(true);
    }
  });

  it("knows which blocks have an icon that can stand", () => {
    expect(["stone", "oak_stairs", "glass", "chest", "snow"].map(id => canStand("minecraft:" + id))).toEqual(Array(5).fill(true));
    expect(["oak_door", "wooden_door", "torch", "iron_bars", "diamond", "redstone", "rail"].map(id => canStand("minecraft:" + id))).toEqual(Array(7).fill(false));
    expect(canStand("other:machine")).toBe(true);
  });

  it("is shown by the editor as the game draws it", () => {
    const cube = gameIcon("minecraft:stone", 0, 0, 100), chest = gameIcon("minecraft:trapped_chest", 0, 0, 100);
    expect([cube.x, cube.width].map(value => Math.round(value * 10) / 10)).toEqual([-0.5, 101]);
    // The chest of the site is 50 by 55 of 64 pixels, that of the game 0.95 by 0.93 of a cube.
    expect([chest.width * 49.4 / 56, chest.height * 54.6 / 62].map(value => Math.round(value / cube.width * 100))).toEqual([95, 93]);
    expect(["oak_fence", "cobblestone_wall", "bamboo_fence_gate", "oak_stairs", "stone"].map(id => !!gameIcon("minecraft:" + id, 0, 0, 1).mirror)).toEqual([true, true, true, false, false]);
  });

  it("is painted, turned and changed layer by layer", () => {
    let part = painted(newStructure(), [0, 1], "minecraft:stone");
    part = painted(part, [2], "minecraft:dirt");
    expect([part.blockIds, part.cells.slice(0, 9)]).toEqual([["minecraft:stone", "minecraft:dirt"], [1, 1, 2, 0, 0, 0, 0, 0, 0]]);
    // The row at the back becomes the column on the right.
    expect(turned(part).cells.slice(0, 9)).toEqual([0, 0, 1, 0, 0, 1, 0, 0, 2]);
    expect(turned(turned(turned(turned(part))))).toEqual(part);
    expect(withLayer(part, 0, true).cells.slice(9, 18)).toEqual(part.cells.slice(0, 9));
    expect(withLayer(part, 0, false).cells.slice(9, 18)).toEqual(Array(9).fill(0));
    expect(withoutLayer(part, 0).blockIds).toEqual([]);
    expect(resized(part, 2, 1)).toEqual(build([2, 3, 1], ["minecraft:stone"], [1, 1, 0, 0, 0, 0]));
    expect(painted(part, [0, 1]).blockIds).toEqual(["minecraft:dirt"]);
    expect(replaced(part, "minecraft:stone", "minecraft:dirt")).toEqual(build([3, 3, 3], ["minecraft:dirt"], [1, 1, 1, ...Array(24).fill(0)]));
    expect(replaced(part, "minecraft:stone", "minecraft:glass").blockIds).toEqual(["minecraft:glass", "minecraft:dirt"]);
  });

  it("stands in the pack with one slot for each block", async () => {
    const small = build([2, 1, 1], ["minecraft:stone", "other:gone"], [1, 2]), guide = book({ ...small, textKey: "g.b" }, full(2));
    const { files } = await buildGuidePack({ guide, lang: sampleTexts(), identity: guideIdentity("d4"), template: loadTemplate() });
    const ui = new TextDecoder().decode(files.get("Guide_RP/ui/chest_screen.json"));
    expect([...ui.matchAll(/"block_\d+@common.item_renderer"/g)]).toHaveLength(2 + 7);
    const game: Any = await run(guide), player = game.join("p");
    game.tick(); game.press(player, slots.names + 25); game.press(player, slots.names + 25);
    const items = game.box().items, first = slots.end;
    expect([game.shown()[first + 1], items[first + 2].typeId, items[first + 3].typeId, items[first + 6].typeId]).toEqual(["§r%tzgq.ga1b2c3d4.block.0.0.0.caption", "minecraft:stone", "minecraft:barrier", "minecraft:stone"]);
  });

  it("is checked", () => {
    const codes = (...parts: GuidePart[]) => validate({ schemaVersion: 2, campaigns: [], guide: book(...parts) } as unknown as QuestConfig, { lang: sampleTexts() as LangPack, siteLocale: "en_US", backgrounds: new Map() } as Any).map(issue => issue.code);
    expect(codes(newStructure())).toContain("guide.structure");
    expect(codes(full(3))).not.toContain("guide.structure");
    expect(codes(...Array(4).fill(full(9, "minecraft:glass")))).toContain("guide.heavy");
    expect(() => book(build([2, 1, 1], [], [0]))).toThrow();
    expect(() => book(build([2, 1, 1], ["minecraft:stone"], [0, 2]))).toThrow();
  });
});
