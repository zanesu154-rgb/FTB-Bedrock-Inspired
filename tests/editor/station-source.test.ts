import { decode } from "fast-png";
import JSZip from "jszip";
import { expect, it } from "vitest";
import { readPackImport } from "../../src/editor/mainPack";
import { cutPixels, groupPictures, opaqueBox, pngBytes, type ImportedStation, type PackUi } from "../../src/editor/stationSource";
import { encodePNG } from "../../src/export/png";

// Screens written for this test: a press with a status screen, an energy bar, two materials, an arrow and a 2×2 result grid.
const at = (x: number, y: number) => ({ anchor_from: "top_left", anchor_to: "top_left", offset: [x, y] });
const parts = { namespace: "mill",
  slot: { type: "input_panel", "$outline|default": "textures/ui/blue", size: [18, 18], controls: [
    { "cell@common.container_item": { layer: 1 } }, { outline: { type: "image", texture: "$outline", size: ["100%", "100%"], layer: 4 } }] },
  "in_slot@mill.slot": {}, "out_slot@mill.slot": { $outline: "textures/ui/red" },
  grid4: { type: "panel", size: [36, 36], controls: [0, 1, 2, 3].map(i => ({ [`cell_${i}@common.container_item`]: at(i % 2 * 18, Math.floor(i / 2) * 18) })) },
  gauge: { type: "panel", size: [16, 48], "$shown|default": false, controls: [
    { "fill@common.item_renderer": { size: [48, 48] } }, { border: { type: "image", texture: "textures/ui/border", size: [16, 48], layer: 9, visible: "$shown" } }] },
};
const press = { namespace: "press",
  // A comment and a trailing comma are common in these files.
  press_top: { type: "panel", size: [162, 72], "$side|default": "energy", controls: [
    { screen: { type: "image", texture: "textures/ui/screen", size: [52, 52], ...at(11, 14) } },
    { "energy_bar@mill.gauge": { ...at(-40, 5), $shown: true } },
    { "first@mill.in_slot": at(70, 14) }, { "second@mill.in_slot": { ...at(70, "100% - 27px" as never), $outline: "textures/ui/red" } },
    { "progress@common.item_renderer": { size: [32, 32], ...at(92, 20) } },
    { "output_grid@mill.grid4": at(126, 18) },
    { "tab@mill.in_slot": { ...at(100, 0), bindings: [{ binding_type: "view", source_property_name: "#toggle_state", target_property_name: "#visible" }] } },
    { "gone@mill.in_slot": { ...at(100, 60), visible: false } },
  ] } };
const solid = (width: number, height: number, color: number[], filled = (_x: number, _y: number) => true) =>
  encodePNG(Uint8Array.from({ length: width * height * 4 }, (_, i) => filled((i >> 2) % width, Math.floor((i >> 2) / width)) ? color[i % 4] : 0), width, height);

async function pack(extra: Record<string, string | Uint8Array> = {}) {
  const zip = new JSZip();
  const uuid = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
  zip.file("rp/manifest.json", JSON.stringify({ header: { name: "Mill RP", uuid: uuid(1), version: [1, 0, 0] }, modules: [{ type: "resources" }] }));
  zip.file("bp/manifest.json", JSON.stringify({ header: { name: "Mill", uuid: uuid(2), version: [1, 0, 0] }, modules: [{ type: "data" }], dependencies: [{ uuid: uuid(1), version: [1, 0, 0] }] }));
  zip.file("bp/blocks/press.json", JSON.stringify({ "minecraft:block": { description: { identifier: "mill:press" } } }));
  zip.file("rp/texts/zh_CN.lang", "tile.mill:press.name=压机\n");
  zip.file("rp/texts/en_US.lang", "tile.mill:press.name=Press\n");
  zip.file("rp/ui/parts.json", JSON.stringify(parts));
  zip.file("rp/ui/press.json", "// The press\n" + JSON.stringify(press).replace(/}$/, ",}"));
  zip.file("rp/textures/ui/blue.png", solid(3, 3, [0, 0, 255, 255], (x, y) => x !== 1 || y !== 1));
  zip.file("rp/textures/ui/blue.json", JSON.stringify({ nineslice_size: 1, base_size: [3, 3] }));
  zip.file("rp/textures/ui/red.png", solid(18, 18, [255, 0, 0, 255]));
  zip.file("rp/textures/ui/screen.png", solid(4, 4, [0, 0, 0, 255]));
  zip.file("rp/textures/ui/border.png", solid(16, 48, [90, 90, 90, 255], (x, y) => !x || !y || x === 15 || y === 47));
  for (let i = 0; i < 6; i++) zip.file(`rp/textures/ui/energy/f_${i}.png`, solid(48, 48, [0, 200, 200, 255], (x, y) => x >= 16 && x < 32 && y >= (5 - i) * 8 && y < 48));
  for (const [path, data] of Object.entries(extra)) zip.file(path, data);
  return zip.generateAsync({ type: "uint8array" });
}
const read = async (extra?: Record<string, string | Uint8Array>) => (await readPackImport([await pack(extra)])).interfaces.get(0)!;
const images = (station: ImportedStation) => station.parts.flatMap(part => part.kind === "image" ? part : []);

it("reads a machine page: names, slots, their use and what is drawn", async () => {
  const ui = await read();
  expect(ui.stations.map(station => station.id)).toEqual(["press.press_top"]);
  const [station] = ui.stations;
  expect(station.names).toEqual({ zh_CN: "压机", en_US: "Press" });
  expect(station.icon).toBe("mill:press");
  expect(station).not.toHaveProperty("unsure");
  expect([station.inputs.length, station.outputs.length]).toEqual([2, 4]);
  // Distances are those of the page: 70,14 and 70,45 for the materials and 126,18 for the grid.
  const [first, second] = station.inputs, [result] = station.outputs;
  expect([second.x - first.x, second.y - first.y]).toEqual([0, 31]);
  expect([result.x - first.x, result.y - first.y]).toEqual([56, 4]);
  expect(station.outputs.map(slot => [slot.x - result.x, slot.y - result.y])).toEqual([[0, 0], [18, 0], [0, 18], [18, 18]]);
  // The status screen is gone, so the bar stands 8 beside the slots, together with its border.
  const bars = images(station).filter(part => part.width === 16 && part.height === 48);
  expect(bars).toHaveLength(2);
  expect(new Set(bars.map(part => `${part.x},${part.y}`)).size).toBe(1);
  expect(first.x - 1 - (bars[0].x + 16)).toBe(8);
  // The pack has no arrow of its own.
  expect(station.parts.filter(part => part.kind === "arrow")).toHaveLength(1);
  expect(station.size).toEqual([16 + 8 + 56 + 36, 58]);
});

it("paints stretched pictures at their size and takes the full state of a bar", async () => {
  const ui: PackUi = await read();
  const art = (part: { art: string }) => decode(pngBytes(ui.art[part.art]));
  const [station] = ui.stations;
  const outline = images(station).find(part => part.width === 18 && part.front)!;
  const { width, height, data } = art(outline);
  expect([width, height]).toEqual([18, 18]);
  const alpha = (x: number, y: number) => data[(y * width + x) * 4 + 3];
  expect([alpha(0, 9), alpha(1, 9), alpha(9, 17), alpha(9, 9)]).toEqual([255, 0, 255, 0]);
  const energy = images(station).find(part => part.width === 16 && !part.front)!;
  expect(art(energy).data.every((value, i) => i % 4 !== 3 || value === 255)).toBe(true);
  expect(Object.keys(ui.pictures)).toContain("textures/ui/energy/f_3");
});

it("takes tanks as slots of their own, and one faded frame of a strip as the hint of its slot", async () => {
  const cell = { namespace: "cell",
    strip: { anim_type: "flip_book", frame_count: 3, fps: 1, initial_uv: [16, 0] },
    // No item slot at all: this machine only moves liquids.
    cell_top: { type: "panel", size: [162, 72], controls: [
      { "liquid_input@common.item_renderer": { size: [48, 48], ...at(10, 10) } }, { "progress@common.item_renderer": { size: [32, 32], ...at(60, 20) } },
      { "liquid_output@common.item_renderer": { size: [48, 48], ...at(90, 10) } },
    ] },
    sieve_top: { type: "panel", size: [162, 72], controls: [
      { "mesh_input@common.container_item": { size: [18, 18], ...at(20, 20) } },
      { mesh: { type: "image", texture: "textures/ui/meshes", uv: "@cell.strip", uv_size: [16, 16], alpha: 0.5, size: [16, 16], layer: 4, ...at(21, 21) } },
      { "output@common.container_item": { size: [18, 18], ...at(80, 20) } },
    ] } };
  const strip = encodePNG(Uint8Array.from({ length: 48 * 16 * 4 }, (_, i) => [[255, 0, 0, 255], [0, 255, 0, 255], [0, 0, 255, 255]][Math.floor((i >> 2) % 48 / 16)][i % 4]), 48, 16);
  const water = Object.fromEntries(Array.from({ length: 5 }, (_, i) => [`rp/textures/ui/water/f_${i}.png`, solid(48, 48, [0, 0, 200, 255], (x, y) => x >= 16 && x < 32 && y >= (4 - i) * 12)]));
  const ui = await read({ "rp/ui/cell.json": JSON.stringify(cell), "rp/textures/ui/meshes.png": strip, ...water });
  const electrolyzer = ui.stations.find(station => station.id === "cell.cell_top")!;
  expect([electrolyzer.inputs, electrolyzer.outputs]).toEqual([[], []]);
  // Without an own look for an empty tank a plain one is drawn. The liquid itself is up to the recipe.
  expect(electrolyzer.tanks).toEqual([{ x: 1, y: 1, width: 16, height: 48, frame: true }, { x: 81, y: 1, width: 16, height: 48, output: true, frame: true }]);
  expect(electrolyzer.parts.map(part => part.kind)).toEqual(["arrow"]);
  const sieve = ui.stations.find(station => station.id === "cell.sieve_top")!;
  expect(sieve.parts).toEqual([]);
  const hint = decode(pngBytes(ui.art[sieve.inputs[0].hint!]));
  expect([hint.width, hint.height, ...hint.data.slice(0, 4)]).toEqual([16, 16, 0, 255, 0, 128]);
  expect(sieve.outputs[0]).not.toHaveProperty("hint");
});

it("leaves out old screens that nothing opens", async () => {
  const old = { namespace: "old", old_top: press.press_top };
  const chest = { namespace: "chest", small_chest_screen: { modifications: [{ array_name: "variables", operation: "insert_back", value: [{ requires: "($title = 'press')", $screen_content: "press.press_top" }] }] } };
  const names = async (extra: Record<string, string>) => (await read({ "rp/ui/old.json": JSON.stringify(old), ...extra })).stations.map(station => station.id).sort();
  expect(await names({})).toEqual(["old.old_top", "press.press_top"]);
  expect(await names({ "rp/ui/chest_screen.json": JSON.stringify(chest) })).toEqual(["press.press_top"]);
});

it("imports a pack whose screens cannot be read", async () => {
  const { catalog, interfaces } = await readPackImport([await pack({ "rp/ui/press.json": "{ broken", "rp/ui/parts.json": JSON.stringify({ namespace: "mill", "loop@mill.loop": { size: [100, 100], controls: [{ "a@mill.loop": {} }, { "b@mill.loop": {} }] } }) })]);
  expect(catalog["mill:press"]).toBeTruthy();
  expect(interfaces.get(0)!.stations).toEqual([]);
});

it("groups numbered pictures and cuts them alike", () => {
  expect(groupPictures(["textures/ui/energy/f_10", "textures/ui/energy/f_02", "textures/ui/energy/f_00", "textures/ui/energy/f_01", "textures/ui/slot_1", "textures/ui/slot_2", "textures/ui/arrow"])).toEqual([
    { name: "textures/ui/energy", frames: ["textures/ui/energy/f_00", "textures/ui/energy/f_01", "textures/ui/energy/f_02", "textures/ui/energy/f_10"] },
    { name: "textures/ui/slot_1", frames: ["textures/ui/slot_1"] }, { name: "textures/ui/slot_2", frames: ["textures/ui/slot_2"] }, { name: "textures/ui/arrow", frames: ["textures/ui/arrow"] },
  ]);
  const picture = (dots: [number, number][]) => { const rgba = new Uint8Array(8 * 8 * 4); for (const [x, y] of dots) rgba[(y * 8 + x) * 4 + 3] = 255; return { width: 8, height: 8, rgba }; };
  const box = opaqueBox([picture([[2, 3]]), picture([[5, 6]]), picture([])])!;
  expect(box).toEqual({ x: 2, y: 3, width: 4, height: 4 });
  const cut = cutPixels(picture([[5, 6]]), box);
  expect([cut.width, cut.height, cut.rgba.at(-1)]).toEqual([4, 4, 255]);
});
