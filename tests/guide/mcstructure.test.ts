import { describe, expect, it } from "vitest";
import { guideIssues } from "../../src/guide/issues";
import { readStructure, type ImportedStructure } from "../../src/guide/mcstructure";
import { buildGuidePack } from "../../src/guide/pack";
import sample from "../../src/guide/sample.json";
import { guideKeys, guideSchema } from "../../src/guide/schema";
import { loadTemplate } from "../helpers";
import { structureFile } from "../structure-fixture.mjs";
import { guideIdentity } from "./sample";

const file = (size: number[], palette: [string, Record<string, string | number>?][], at: (x: number, y: number, z: number) => number) => structureFile(size, palette, at) as Uint8Array;
const read = (bytes: Uint8Array) => readStructure(bytes) as ImportedStructure;

describe("structure files", () => {
  it("keeps the blocks where they stand, without the air around them", () => {
    const { part, missing, otherwise } = read(file([4, 3, 3], [["minecraft:air"], ["minecraft:stone"], ["minecraft:dirt"], ["minecraft:wooden_door"], ["other:machine"]],
      (x, y, z) => y !== 1 ? 0 : x === 1 && z === 0 ? 1 : x === 2 && z === 0 ? 2 : x === 1 && z === 1 ? 4 : x === 3 ? 3 : -1));
    expect(part).toEqual({ kind: "structure", size: [2, 1, 2], blockIds: ["minecraft:stone", "other:machine", "minecraft:dirt"], cells: [1, 3, 2, 0] });
    expect([missing, otherwise]).toEqual([["minecraft:wooden_door"], []]);
  });

  it("reads the files of 26.50 and 26.60", () => {
    const made = (form: "1" | "2" | "2z") => structureFile([3, 2, 2], [["minecraft:stone"], ["minecraft:furnace", { "minecraft:cardinal_direction": "east" }]], (x, y, z) => x === 2 && !y && z ? 1 : y && x ? -1 : 0, form);
    const old = read(made("1"));
    expect(old.part.blockIds).toEqual(["minecraft:stone", "minecraft:furnace"]);
    expect(read(made("2"))).toEqual(old);
    expect(read(made("2z"))).toEqual(old);
    expect(made("2z").length).toBeLessThan(made("2").length);
    for (const form of ["2", "2z"] as const) for (let length = 0; length < made(form).length - 30; length += 5) expect(readStructure(made(form).subarray(0, length))).toEqual({ code: "damaged" });
    // A damaged pack inside a whole file.
    const broken = made("2z").slice(), at = broken.length - 60;
    broken.fill(255, at - 40, at);
    expect(readStructure(broken)).toEqual({ code: "damaged" });
  });

  it("turns the building so that blocks look the way of their icons", () => {
    // Two furnaces look north, one looks west. A quarter turn brings the two to the lower right.
    const { part, otherwise } = read(file([3, 1, 2], [["minecraft:air"], ["minecraft:furnace", { "minecraft:cardinal_direction": "north" }], ["minecraft:lit_smoker", { "minecraft:cardinal_direction": "west" }]],
      (x, _, z) => z ? 0 : x < 2 ? 1 : 2));
    expect(part).toEqual({ kind: "structure", size: [1, 1, 3], blockIds: ["minecraft:furnace", "minecraft:smoker"], cells: [1, 1, 2] });
    expect(otherwise).toEqual(["minecraft:smoker"]);
    // The icon of stairs rises to the west.
    const stairs = (value: number) => read(file([1, 1, 1], [["minecraft:oak_stairs", { weirdo_direction: value, upside_down_bit: 0 }]], () => 0)).otherwise;
    expect([0, 1, 2, 3].map(stairs)).toEqual([[], [], [], []]);
    // A gate looks the same from both sides, and its icon runs to the lower right.
    const gate = (way: string) => read(file([2, 1, 1], [["minecraft:chest", { "minecraft:cardinal_direction": "east" }], ["minecraft:bamboo_fence_gate", { "minecraft:cardinal_direction": way }]], x => x)).otherwise;
    expect(["north", "south", "east", "west"].map(gate)).toEqual([[], [], ["minecraft:bamboo_fence_gate"], ["minecraft:bamboo_fence_gate"]]);
    const two = read(file([2, 1, 1], [["minecraft:oak_stairs", { weirdo_direction: 1 }], ["minecraft:oak_stairs", { weirdo_direction: 2 }]], x => x));
    expect([two.part.size, two.otherwise]).toEqual([[2, 1, 1], ["minecraft:oak_stairs"]]);
    expect(read(file([1, 1, 1], [["minecraft:oak_log", { pillar_axis: "x" }]], () => 0)).otherwise).toEqual(["minecraft:oak_log"]);
  });

  it("says what is wrong with a file", () => {
    expect(readStructure(file([10, 1, 1], [["minecraft:stone"]], () => 0))).toEqual({ code: "size", size: [10, 1, 1] });
    expect(readStructure(file([1, 1, 1], [["minecraft:torch"]], () => 0))).toEqual({ code: "empty" });
    const many = ["white", "orange", "magenta", "light_blue", "yellow", "lime", "pink", "gray", "light_gray", "cyan", "purple", "blue", "brown", "green", "red", "black"];
    expect(readStructure(file([5, 1, 5], [...many.map((color): [string] => [`minecraft:${color}_wool`]), ...many.map((color): [string] => [`minecraft:${color}_concrete`])], (x, _, z) => x + z * 5))).toEqual({ code: "kinds", count: 25 });
    const good = file([2, 2, 2], [["minecraft:stone"]], () => 0);
    for (let length = 0; length < good.length - 1; length += 7) expect(readStructure(good.subarray(0, length))).toEqual({ code: "damaged" });
    expect(readStructure(new Uint8Array(64).fill(9))).toEqual({ code: "damaged" });
  });
});

describe("the sample guide", () => {
  it("fits its pages in both languages and can be exported", async () => {
    const guide = guideSchema.parse(sample.guide);
    expect(guideIssues(guide, sample.lang, "en_US")).toEqual([]);
    for (const strings of Object.values(sample.lang)) expect(Object.keys(strings).sort()).toEqual(guideKeys(guide).sort());
    const { files } = await buildGuidePack({ guide, lang: sample.lang, identity: guideIdentity("d4"), template: loadTemplate() });
    expect(files.size).toBeGreaterThan(20);
  });
});
