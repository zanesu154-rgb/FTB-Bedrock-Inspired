import { addonLabels } from "../../src/export/chapterRequirements";
import { technicalResource } from "../../src/editor/resourceCatalog";
import { existsSync } from "node:fs";
import { readFile, readdir } from "node:fs/promises";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { buildPackFiles } from "../../src/export/mcaddon";
import { importedIconBytes } from "../../src/export/importedIcons";
import { isReleasePng } from "../../src/export/releaseIcons";
import { newIdentity } from "../../src/store/progressMode";
import { context, loadPublicFrame, loadSampleConfig, loadTemplate } from "../helpers";
import JSZip from "jszip";
import { expect, it } from "vitest";
import { importedNames, readMainPack, readMainPackCatalog, readPackImport, readStoredResources } from "../../src/editor/mainPack";
import { detailName } from "../../src/export/detailUi";
import { encodePNG } from "../../src/export/png";
import { decodeTexture } from "../../src/editor/textureAsset";

it("pairs nested behavior and resource packs and resolves names without executing scripts", async () => {
  const behavior = new JSZip();
  behavior.file("items/token.json", JSON.stringify({
    "minecraft:item": {
      description: { identifier: "demo:token" },
      components: { "minecraft:display_name": { value: "item.demo:token" } },
    },
  }));
  behavior.file("blocks/block.json", JSON.stringify({
    "minecraft:block": { description: { identifier: "demo:block" } },
  }));
  behavior.file("scripts/main.js", "throw new Error('This script must never run');");
  const resources = new JSZip();
  resources.file("texts/zh_CN.lang", "\uFEFFitem.demo:token=§6试炼令\r\ntile.demo:block.name=灵石块\n");
  resources.file("texts/en_US.lang", "item.demo:token=Trial Token\n");
  const addon = new JSZip();
  addon.file("behavior.mcpack", await behavior.generateAsync({ type: "uint8array" }));
  addon.file("resources.mcpack", await resources.generateAsync({ type: "uint8array" }));
  const names = await readMainPack(await addon.generateAsync({ type: "uint8array" }));
  expect(names).toEqual({
    "demo:token": { zh_CN: "试炼令", en_US: "Trial Token" },
    "demo:block": { zh_CN: "灵石块" },
  });
  expect(detailName("demo:token", "item", names)).toEqual(["Trial Token", "试炼令"]);
  expect(detailName("demo:block", "collect", names)).toEqual(["灵石块", "灵石块"]);
});

async function fixtureArchive() {
  const zip = new JSZip();
  const root = new URL("../fixtures/addon-mini/", import.meta.url);
  const fixture = fileURLToPath(root);
  const names = await readdir(fixture, { recursive: true, withFileTypes: true });
  for (const entry of names) if (entry.isFile()) {
    const path = join(entry.parentPath, entry.name);
    zip.file(relative(fixture, path), await readFile(path));
  }
  return zip.generateAsync({ type: "uint8array" });
}

it("extracts WUPO names, direct textures, custom block fallback and both types of spawn egg", async () => {
  const resources = await readMainPackCatalog([await fixtureArchive()]);
  expect(Object.keys(resources)).toHaveLength(8);
  expect(resources["ms:elixir_chenlusui"]).toMatchObject({
    kind: "item", names: { zh_CN: "晨露髓", en_US: "Marrow of the Morning Dew" },
    icon: { path: "textures/items/chenlusui" },
  });
  expect(resources["block:iron_sword_shrine"]).toMatchObject({
    kind: "block", names: { zh_CN: "无名残剑" }, icon: { path: "textures/blocks/block_iron_sword_shrine" },
  });
  expect(resources["entity:ms:spar_dummy"]).toMatchObject({
    kind: "entity", spawnEgg: true, icon: { path: "textures/items/dummy/spar_token" },
  });
  const boss = resources["entity:ms:unspawnable_boss"];
  expect(boss).toMatchObject({ kind: "entity", technical: false, spawnEgg: false });
  expect(technicalResource("entity", boss.id, resources, {})).toBe(false);
  const marker = resources["entity:ms:placement_marker"];
  expect(marker).toMatchObject({ kind: "entity", technical: true, spawnEgg: false });
  expect(technicalResource("entity", marker.id, resources, {})).toBe(true);
  expect(technicalResource("entity", marker.id, resources, { [marker.id]: true })).toBe(false);
  const egg = resources["entity:ms:target_dummy"];
  expect(egg.spawnEgg).toBe(true);
  expect(egg.icon?.path).toBeUndefined();
  const bytes = importedIconBytes(egg.icon!.url)!;
  expect(isReleasePng(bytes)).toBe(true);
  expect(egg.packs.map(pack => pack.version)).toEqual([[1, 8, 81], [1, 8, 81]]);
  expect(await readStoredResources(new Blob([JSON.stringify(resources)]))).toEqual(JSON.parse(JSON.stringify(resources)));
});

it("loads resource definitions in a folder with the same parser as ZIP archives", async () => {
  const contents = await JSZip.loadAsync(await fixtureArchive());
  const files = await Promise.all(Object.values(contents.files).filter(entry => !entry.dir).map(async entry => {
    const file = new File([await entry.async("arraybuffer")], entry.name.split("/").at(-1)!);
    return Object.assign(file, { webkitRelativePath: "fixture/" + entry.name });
  }));
  expect(await readMainPackCatalog([], files)).toEqual(await readMainPackCatalog([await fixtureArchive()]));
});

it("renders an imported block's inventory model using its UVs and material instances", async () => {
  const pack = new JSZip();
  const addJson = (path: string, data: unknown) => pack.file(path, JSON.stringify(data));
  const atlas = new Uint8Array(32 * 32 * 4);
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
    atlas.set(y >= 16 ? [0, 255, 0, 255] : x >= 16 ? [255, 255, 0, 255] : [255, 0, 0, 255], (y * 32 + x) * 4);
  }
  pack.file("RP/textures/cabinet.png", encodePNG(atlas, 32, 32));
  pack.file("RP/textures/side.png", encodePNG(Uint8Array.of(0, 0, 255, 255), 1, 1));
  addJson("RP/textures/terrain_texture.json", { texture_data: {
    cabinet: { textures: "textures/cabinet" }, side: { textures: "textures/side" },
  } });
  addJson("RP/models/blocks/cabinet.geo.json", { "minecraft:geometry": [{
    description: { identifier: "geometry.cabinet", texture_width: 32, texture_height: 32 },
    bones: [{ name: "body", rotation: [0, 180, 0], cubes: [{ origin: [-8, 0, -8], size: [16, 16, 16],
      uv: { south: { uv: [0, 0] }, west: { uv: [0, 0], material_instance: "side" },
        up: { uv: [16, 32], uv_size: [-16, -16] } },
    }] }, { name: "hidden", cubes: [{ origin: [-16, 0, 0], size: [32, 16, 16], uv: { north: { uv: [16, 0] } } }] }],
  }] });
  addJson("BP/blocks/cabinet.json", { "minecraft:block": {
    description: { identifier: "demo:cabinet", states: { "demo:open": [false, true] } },
    components: { "minecraft:geometry": "geometry.world_only",
      "minecraft:item_visual": {
        geometry: { identifier: "geometry.cabinet", bone_visibility: { hidden: "q.block_state('demo:open')" } },
        material_instances: { "*": { texture: "cabinet" }, side: { texture: "side" } },
      },
    },
  } });
  const imported = await readMainPackCatalog([await pack.generateAsync({ type: "uint8array" })]);
  const icon = imported["demo:cabinet"].icon!;
  expect(icon.path).toBeUndefined();
  const { rgba, width, height } = decodeTexture(importedIconBytes(icon.url)!);
  expect([width, height]).toEqual([64, 64]);
  const faces = new Set<string>();
  for (let i = 0; i < rgba.length; i += 4) {
    if (!rgba[i + 3]) continue;
    faces.add(`${!!rgba[i]}:${!!rgba[i + 1]}:${!!rgba[i + 2]}`);
  }
  expect(faces).toEqual(new Set(["true:false:false", "false:true:false", "false:false:true"]));
  expect(rgba[3]).toBe(0);
  addJson("BP/items/cabinet.json", { "minecraft:item": {
    description: { identifier: "demo:cabinet" },
    components: { "minecraft:block_placer": { block: "demo:cabinet" } },
  } });
  const withCompanion = await readMainPackCatalog([await pack.generateAsync({ type: "uint8array" })]);
  expect(withCompanion["demo:cabinet"]).toMatchObject({ kind: "item", placeable: true, icon });
});

it("references a used main pack texture, copies generated textures, and optionally declares dependencies", async () => {
  const importedResources = await readMainPackCatalog([await fixtureArchive()]);
  const config = loadSampleConfig();
  const task = config.campaigns[0].quests[0];
  task.icon = "ms:elixir_chenlusui";
  task.conditions = [{ type: "kill", id: "dummy", entityId: "ms:target_dummy", count: 1 }];
  const { lang, skin } = context();
  const input = { config, lang, skin, importedResources, itemNames: importedNames(importedResources),
    identity: newIdentity(), loadFrame: loadPublicFrame, template: loadTemplate(), confirmOverLimit: true };
  const manifest = (files: Map<string, Uint8Array>) => JSON.parse(new TextDecoder().decode(files.get("Quests_BP/manifest.json")));
  const ui = (files: Map<string, Uint8Array>) => new TextDecoder().decode(files.get("Quests_RP/ui/chest_screen.json"));
  const direct = await buildPackFiles(input);
  expect(ui(direct.files)).toContain("textures/items/chenlusui");
  expect(direct.files.has("Quests_RP/textures/items/chenlusui.png")).toBe(false);
  expect(direct.files.has("Quests_RP/textures/tzgq/imported/entity/ms/target_dummy.png")).toBe(true);
  expect(direct.files.has("Quests_RP/textures/tzgq/imported/item/ms/elixir_tieguteng.png")).toBe(false);
  expect(direct.packDependencies.map(pack => pack.version)).toEqual([[1, 8, 81], [1, 8, 81]]);
  expect(manifest(direct.files).dependencies).toHaveLength(3);
  const copied = await buildPackFiles({ ...input, copyImportedTextures: true, includeMainPackDependencies: true });
  expect(ui(copied.files)).toContain("textures/tzgq/imported/item/ms/elixir_chenlusui");
  expect(copied.files.has("Quests_RP/textures/tzgq/imported/item/ms/elixir_chenlusui.png")).toBe(true);
  expect(manifest(copied.files).dependencies).toHaveLength(5);
});

const fullAddon = process.env.TZGQ_FULL_ADDON;
it.skipIf(!fullAddon || !existsSync(fullAddon))("reports full add-on import coverage", async () => {
  const resources = Object.values(await readMainPackCatalog([await readFile(fullAddon!)]));
  expect(resources.length).toBeGreaterThan(0);
  console.table(["item", "block", "entity"].map(kind => {
    const group = resources.filter(resource => resource.kind === kind);
    const coverage = (count: number) => group.length ? `${count}/${group.length} (${(100 * count / group.length).toFixed(1)}%)` : "0/0";
    return { kind, count: group.length, zh_CN: coverage(group.filter(resource => resource.names.zh_CN).length),
      en_US: coverage(group.filter(resource => resource.names.en_US).length), icons: coverage(group.filter(resource => resource.icon).length) };
  }));
});

it("classifies inventory descriptions and resolves companions in either direction", async () => {
  const zip = new JSZip();
  function add(kind: "item" | "block", id: string, description = {}, block?: string | { name: string }) {
    zip.file(kind + "s/" + id + ".json", JSON.stringify({
      ["minecraft:" + kind]: { description: { identifier: "lab:" + id, ...description },
        components: block ? { "minecraft:block_placer": { block } } : {} },
    }));
  }
  const ordinary = { menu_category: { category: "items" } };
  add("item", "hidden", { menu_category: { category: "items", is_hidden_in_commands: true } });
  add("block", "missing");
  add("item", "none", { menu_category: { category: "none" } });
  add("block", "old_none", { category: "none" });
  add("item", "legacy", { category: "Items" });
  add("block", "normal", ordinary);
  add("block", "same", ordinary);
  add("item", "same");
  add("item", "same2", ordinary);
  add("block", "same2");
  add("item", "placer", {}, "lab:placed");
  add("block", "placed", ordinary);
  add("block", "machine");
  add("item", "tool", ordinary, { name: "lab:machine" });
  add("item", "ui", {}, "lab:widget");
  add("block", "widget");
  const resources = await readMainPackCatalog([await zip.generateAsync({ type: "uint8array" })]);
  for (const id of ["hidden", "missing", "none", "old_none", "ui", "widget"]) {
    expect(resources["lab:" + id].technical, id).toBe(true);
  }
  for (const id of ["legacy", "normal", "same", "same2", "placer", "placed", "machine", "tool"]) {
    expect(resources["lab:" + id].technical, id).toBe(false);
  }
  const visibility = { "item:lab:hidden": true, "item:lab:normal": false, "lab:hidden": false };
  expect(technicalResource("item", "lab:hidden", resources, visibility)).toBe(false);
  expect(technicalResource("entity", "lab:hidden", resources, visibility)).toBe(true);
  expect(technicalResource("item", "lab:normal", resources, visibility)).toBe(true);
  expect(technicalResource("item", "lab:hidden", resources, {})).toBe(true);
  delete resources["lab:hidden"].technical;
  expect(technicalResource("item", "lab:hidden", resources, {})).toBe(false);
});

it("keeps a referenced technical item named and exported with its artwork", async () => {
  const zip = await JSZip.loadAsync(await fixtureArchive());
  const path = "MS_BP/items/1/chenlu.json";
  const item = JSON.parse(await zip.file(path)!.async("string"));
  delete item["minecraft:item"].description.menu_category;
  zip.file(path, JSON.stringify(item));
  const importedResources = await readMainPackCatalog([await zip.generateAsync({ type: "uint8array" })]);
  const itemId = "ms:elixir_chenlusui";
  expect(technicalResource("item", itemId, importedResources, {})).toBe(true);
  const itemNames = importedNames(importedResources);
  expect(itemNames[itemId].en_US).toBe("Marrow of the Morning Dew");
  const config = loadSampleConfig();
  const task = config.campaigns[0].quests[0];
  task.icon = itemId;
  task.conditions = [{ type: "collect", id: "collect", itemId, count: 1 }];
  const { files } = await buildPackFiles({ ...context(), config, importedResources, itemNames,
    identity: newIdentity(), loadFrame: loadPublicFrame, template: loadTemplate(), confirmOverLimit: true });
  const text = (path: string) => new TextDecoder().decode(files.get(path));
  expect(text("Quests_BP/scripts/config/quests_config.js")).toContain(itemId);
  expect(text("Quests_RP/ui/chest_screen.json")).toContain("textures/items/chenlusui");
});

it("resolves companion items across add-ons without changing the standalone catalog", async () => {
  const main = new JSZip();
  const addon = new JSZip();
  for (const id of ["lab:shared", "lab:machine"]) {
    main.file("blocks/" + id.slice(4) + ".json", JSON.stringify({ "minecraft:block": { description: { identifier: id } } }));
  }
  addon.file("items/tool.json", JSON.stringify({ "minecraft:item": {
    description: { identifier: "lab:shared", category: "Items" },
    components: { "minecraft:block_placer": { block: "lab:machine" } },
  } }));
  const archives = await Promise.all([main, addon].map(zip => zip.generateAsync({ type: "uint8array" })));
  const { catalog, catalogs } = await readPackImport(archives);
  expect(catalog["lab:shared"].technical).toBe(false);
  expect(catalog["lab:machine"].technical).toBe(false);
  expect(catalogs.get(0)!["lab:machine"].technical).toBe(true);
  expect(catalogs.get(0)!["lab:shared"].technical).toBe(true);
});

it.each([true, false])("groups manifest pairs for display only (UUID dependency: %s)", async linked => {
  const zip = new JSZip();
  const bp = "11111111-1111-4111-8111-111111111111";
  const rp = "22222222-2222-4222-8222-222222222222";
  const version = [2, 3, 4];
  zip.file("bp/manifest.json", JSON.stringify({
    header: { name: "pack.name", uuid: bp, version }, modules: [{ type: "data" }],
    dependencies: linked ? [{ uuid: rp, version }] : [],
  }));
  zip.file("bp/texts/en_US.lang", "pack.name=Gems");
  zip.file("bp/items/gem.json", JSON.stringify({ "minecraft:item": {
    description: { identifier: "test:gem" }, components: { "minecraft:icon": "gem" },
  } }));
  zip.file("rp/manifest.json", JSON.stringify({
    header: { name: linked ? "Art" : "pack.name", uuid: rp, version }, modules: [{ type: "resources" }],
  }));
  zip.file("rp/texts/en_US.lang", "pack.name=Textures");
  zip.file("rp/textures/item_texture.json", JSON.stringify({ texture_data: { gem: { textures: "textures/items/gem" } } }));
  zip.file("rp/textures/items/gem.png", encodePNG(Uint8Array.of(255, 0, 0, 255), 1, 1));
  const resources = await readMainPackCatalog([await zip.generateAsync({ type: "uint8array" })]);
  const refs = resources["test:gem"].packs;
  expect(refs.map(p => p.uuid)).toEqual([bp, rp]);
  expect(addonLabels(refs)).toEqual(["Gems · 2.3.4"]);
  expect(addonLabels([...refs, { name: "Gems", version: [3, 0, 0] }])).toEqual(["Gems · 2.3.4", "Gems · 3.0.0"]);
});

it("uses the pack's own picture of a block whose model only wears vanilla textures", async () => {
  const zip = new JSZip();
  const block = (id: string) => JSON.stringify({ "minecraft:block": { description: { identifier: "demo:" + id }, components: {
    "minecraft:geometry": "geometry.bowl", "minecraft:material_instances": { "*": { texture: "bowl_stone" } } } } });
  zip.file("BP/manifest.json", JSON.stringify({ header: { name: "Demo", uuid: "a" }, modules: [{ type: "data" }] }));
  for (const id of ["mortar", "bowl"]) zip.file(`BP/blocks/${id}.json`, block(id));
  zip.file("RP/manifest.json", JSON.stringify({ header: { name: "Demo RP", uuid: "b" }, modules: [{ type: "resources" }] }));
  zip.file("RP/textures/terrain_texture.json", JSON.stringify({ texture_data: { bowl_stone: { textures: "textures/blocks/cobblestone" } } }));
  zip.file("RP/textures/guide/mortar_render.png", encodePNG(new Uint8Array(16 * 16 * 4).fill(200), 16, 16));
  const resources = await readMainPackCatalog([await zip.generateAsync({ type: "uint8array" })]);
  expect(resources["demo:mortar"].icon?.path).toBe("textures/guide/mortar_render");
  expect(resources["demo:bowl"].icon).toBeUndefined();
});
