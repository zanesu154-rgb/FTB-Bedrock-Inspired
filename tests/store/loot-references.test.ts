import "fake-indexeddb/auto";
import JSZip from "jszip";
import { expect, it } from "vitest";
import { useEditor } from "../../src/store/editorStore";
import { readStoredCatalog } from "../../src/editor/mainPack";

const state = useEditor.getState;
async function pack(path: string, files: Record<string, unknown>) {
  const zip = new JSZip();
  for (const [name, data] of Object.entries(files)) zip.file(name + ".json", JSON.stringify(data));
  return new File([await zip.generateAsync({ type: "arraybuffer" })], path + ".mcpack");
}

it("links static drops across packs, nested tables and cycles, including a loot-only add-on", async () => {
  await state().createProject("Loot", "sample");
  const chest = { type: "loot_table", name: "loot_tables/chests/main.json" };
  const item = { type: "item", name: "custom:gem" };
  await state().importMainPack([await pack("items", {
    "items/gem": { "minecraft:item": { description: { identifier: item.name } } },
    "loot_tables/outer": { pools: [{ entries: [chest] }] },
  })]);
  const drops = () => state().importedResources[item.name].lootTables;
  expect(drops()).toBeUndefined();
  await state().importMainPack([await pack("loot", {
    "loot_tables/chests/main": { pools: [{ entries: [item, item, { type: "loot_table", name: "outer" }] }] },
  })], true);
  expect(drops()).toEqual(["chests/main", "outer"]);
  const saved = await readStoredCatalog(new Blob([JSON.stringify(state().packCatalog)]));
  expect(saved.resources[item.name].lootTables).toEqual(drops());
  state().removeImportedPack(state().packCatalog.packs[1].id);
  expect(drops()).toBeUndefined();
  state().undo();
  expect(drops()).toEqual(["chests/main", "outer"]);
  await expect(state().importMainPack([await pack("broken", {
    "loot_tables/invalid": { pools: [{ entries: [{ type: "item", name: {} }] }] },
  })], true)).rejects.toThrow();
});
