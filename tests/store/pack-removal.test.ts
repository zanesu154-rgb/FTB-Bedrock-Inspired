import "fake-indexeddb/auto";
import JSZip from "jszip";
import { afterEach, expect, it, vi } from "vitest";
import { useEditor } from "../../src/store/editorStore";
import { db } from "../../src/store/db";
import { MAIN_PACK_CATALOG, mergePackResources, readPackImport, readStoredCatalog, type ImportedPack, type PackCatalog } from "../../src/editor/mainPack";
import { packRemovalReferences, removePack, resourceReferences } from "../../src/editor/packReferences";
import { validate } from "../../src/schema/validate";
import { requiredMainPacks, usedImportedResources } from "../../src/export/importedIcons";
import { buildPackFiles } from "../../src/export/mcaddon";
import { newIdentity } from "../../src/store/progressMode";
import { context, loadPublicFrame, loadSampleConfig, loadTemplate } from "../helpers";
import { encodePNG } from "../../src/export/png";

const state = useEditor.getState;
const pause = () => new Promise(resolve => setTimeout(resolve, 400));
async function file(name: string, id = "sample:token", title = name) {
  const zip = new JSZip();
  zip.file("manifest.json", JSON.stringify({ header: { name, uuid: name === "base" ? "11111111-1111-4111-8111-111111111111" : "22222222-2222-4222-8222-222222222222", version: [1, 0, 0] } }));
  zip.file("items/token.json", JSON.stringify({ "minecraft:item": { description: { identifier: id }, components: { "minecraft:display_name": title, "minecraft:icon": "token" } } }));
  zip.file("textures/item_texture.json", JSON.stringify({ texture_data: { token: { textures: "textures/items/token" } } }));
  zip.file("textures/items/token.png", encodePNG(new Uint8Array([255, 0, 0, 255]), 1, 1));
  return new File([await zip.generateAsync({ type: "uint8array" })], `${name}.mcaddon`);
}
const pack = (id: string, ids = ["sample:token"]): ImportedPack => ({ id, name: id, kind: id === "main" ? "main" : "addon", importedAt: 1, structures: {}, resources: Object.fromEntries(ids.map(key => [key, { id: key, kind: "item", names: { zh_CN: id }, packs: [{ name: id }] }])) });
const catalog = (...packs: ImportedPack[]): PackCatalog => ({ packs, removedIds: [], legacyAddons: [] });
afterEach(async () => { await pause(); vi.restoreAllMocks(); });

it("retains overridden definitions for each input archive and restores their names in import order", async () => {
  const a = await file("base"), b = await file("addon");
  const parsed = await readPackImport([await a.arrayBuffer(), await b.arrayBuffer()]);
  expect(parsed.usedArchives).toEqual(new Set([0, 1]));
  expect(parsed.catalogs.get(0)?.["sample:token"].names.zh_CN).toBe("base");
  expect(parsed.catalogs.get(1)?.["sample:token"].names.zh_CN).toBe("addon");
  await state().createProject();
  await state().importMainPack([a]);
  await state().importMainPack([b], true);
  const mainId = state().packCatalog.packs[0].id;
  const addonId = state().packCatalog.packs[1].id;
  expect(state().itemNames["sample:token"].zh_CN).toBe("addon");
  expect(packRemovalReferences(state().config, state().packCatalog, addonId)).toEqual([]);
  state().removeImportedPack(addonId);
  expect(state().itemNames["sample:token"].zh_CN).toBe("base");
  state().undo();
  expect(state().packCatalog.packs.map(p => p.id)).toEqual([mainId, addonId]);
  expect(state().itemNames["sample:token"].zh_CN).toBe("addon");
  state().redo();
  expect(state().itemNames["sample:token"].zh_CN).toBe("base");
});

it("checks nested conditions, filters, rewards, icons, bounty and chapter/page settings without changing config", () => {
  const config = loadSampleConfig();
  const campaign = config.campaigns[0], quest = campaign.quests[0];
  quest.icon = "sample:token";
  quest.iconIds = ["sample:token", "sample:second"];
  quest.conditions = [{ id: "c", type: "kill", entityId: "sample:mob", count: 1, entityIds: ["sample:mob", "sample:other"], when: { biome: ["sample:biome"], area: { dimensionId: "sample:dimension", min: [0, 0, 0], max: [2, 2, 2] } } }];
  quest.rewards = [{ id: "r", type: "choice", options: [{ type: "item", itemId: "sample:token", count: 1 }, { type: "item", itemId: "sample:second", count: 1 }] }];
  // The traversal covers future settings as well without extending quests_config.
  const extended = { ...config, bounties: [{ pools: [{ bounties: [{ icon: "sample:bounty" }] }] }] } as unknown as typeof config;
  campaign.chapters[0].icon = "sample:chapter";
  campaign.chapters[0].pages[0].background = { texture: "sample:page" } as unknown as NonNullable<typeof campaign.chapters[0]["background"]>;
  const ids = new Set(["sample:token", "sample:second", "entity:sample:mob", "entity:sample:other", "biome:sample:biome", "dimension:sample:dimension", "sample:bounty", "sample:chapter", "sample:page"]);
  const original = JSON.stringify(extended);
  const refs = resourceReferences(extended, ids);
  expect(refs.map(ref => ref.key)).toEqual(expect.arrayContaining([...ids]));
  expect(refs.find(ref => ref.loc.field === "conditions.0.entityId")?.loc).toMatchObject({ questId: quest.id, pageId: quest.pageId, chapterId: quest.chapterId, campaignId: campaign.id });
  expect(refs.some(ref => ref.loc.field === "rewards.0.options.0.itemId")).toBe(true);
  expect(JSON.stringify(extended)).toBe(original);
  const custom = resourceReferences(config, new Set(["sample:token"]), new Set(["sample:token"]));
  expect(custom.some(ref => ref.loc.field === "icon")).toBe(false);
  expect(custom.some(ref => ref.loc.field === "rewards.0.options.0.itemId")).toBe(true);
});

it("compares the remaining definitions, ignores old missing references and deletes the main pack with all add-ons", () => {
  const config = loadSampleConfig(); config.campaigns[0].quests[0].icon = "sample:token";
  const packs = catalog(pack("main"), pack("addon"), pack("extra", ["sample:second"]));
  expect(packRemovalReferences(config, packs, "addon")).toEqual([]);
  const removed = removePack(packs, "main");
  expect(removed.packs).toEqual([]);
  expect(removed.removedIds).toEqual(["sample:token", "sample:second"]);
  const alreadyMissing = { ...packs, removedIds: ["sample:old"] };
  config.campaigns[0].quests[0].icon = "sample:old";
  expect(packRemovalReferences(config, alreadyMissing, "extra")).toEqual([]);
  expect(removePack(packs, "legacy-addon")).toBe(packs);
});

it("migrates a legacy merged library only in memory until the first content save", async () => {
  await state().createProject();
  await pause();
  const projectId = state().projectId!;
  const old = { ...pack("main").resources, packFiles: ["Old main", "Old addon"] };
  const id = `${projectId}:${MAIN_PACK_CATALOG}`;
  await db.blobs.put({ id, projectId, logicalId: MAIN_PACK_CATALOG, blob: new Blob([JSON.stringify(old)]) });
  await state().selectProject(projectId);
  expect(state().packCatalog.packs.map(pack => pack.name)).toEqual(["Old main"]);
  expect(state().packCatalog.legacyAddons).toEqual(["Old addon"]);
  await pause();
  expect(JSON.parse(await (await db.blobs.get(id))!.blob.text())).toEqual(old);
  state().setName("First save");
  await pause();
  expect(JSON.parse(await (await db.blobs.get(id))!.blob.text())).toMatchObject({ packs: [{ name: "Old main" }], legacyAddons: ["Old addon"] });
  const read = await readStoredCatalog((await db.blobs.get(id))!.blob);
  expect(read.resources["sample:token"].names.zh_CN).toBe("main");
});

it("removes cached icons, reports field errors, persists tombstones and cannot undo removal after reopening", async () => {
  await state().createProject();
  await state().importMainPack([await file("base")]);
  await state().importMainPack([await file("addon", "sample:extra")], true);
  const quest = state().config.campaigns[0].quests[0];
  await state().updateQuest(quest.id, { conditions: [{ type: "collect", id: "target", itemId: "sample:extra", count: 1 }] });
  const config = state().config;
  expect(state().iconUrls["sample:extra"]).toBeTruthy();
  const revoke = vi.spyOn(URL, "revokeObjectURL");
  const url = state().iconUrls["sample:extra"];
  state().removeImportedPack(state().packCatalog.packs[1].id);
  expect(state().config).toBe(config);
  expect(state().iconUrls["sample:extra"]).toBeUndefined();
  expect(revoke).toHaveBeenCalledWith(url);
  const missing = () => validate(state().config, { ...context(), removedResourceIds: state().packCatalog.removedIds }).filter(issue => issue.code === "pack.removed");
  expect(missing()).toMatchObject([{ severity: "error", loc: { questId: quest.id, field: "conditions.0.itemId" } }]);
  const backup = await state().backupProject();
  state().undo(); expect(missing()).toEqual([]);
  state().redo(); expect(missing()).toHaveLength(1);
  await pause();
  const projectId = state().projectId!;
  await state().selectProject(projectId);
  state().undo();
  expect(state().packCatalog.packs).toHaveLength(1);
  await state().restoreProject(backup);
  expect(state().packCatalog.packs).toHaveLength(1);
  expect(state().packCatalog.removedIds).toContain("sample:extra");
});

it("exports dependencies only for surviving providers, including nested rewards", async () => {
  const baseFile = await file("base"), addonFile = await file("addon");
  const read = await readPackImport([await baseFile.arrayBuffer(), await addonFile.arrayBuffer()]);
  const packs = catalog(...[0, 1].map((i) => ({ ...pack(i ? "addon" : "main"), resources: read.catalogs.get(i)!, references: read.references.get(i) })));
  const remaining = mergePackResources(removePack(packs, "addon").packs);
  const config = loadSampleConfig();
  config.campaigns[0].quests[0].rewards = [{ id: "choice", type: "choice", options: [{ type: "item", itemId: "sample:token", count: 1 }, { type: "xp", amount: 1, unit: "points" }] }];
  const required = requiredMainPacks(usedImportedResources(config, remaining).values());
  expect(required.map(ref => ref.name)).toEqual(["base"]);
  const { lang, skin } = context();
  const result = await buildPackFiles({ config, lang, skin, importedResources: remaining, identity: newIdentity(), template: loadTemplate(), loadFrame: loadPublicFrame, includeMainPackDependencies: true, confirmOverLimit: true });
  const manifest = JSON.parse(new TextDecoder().decode(result.files.get("Quests_BP/manifest.json")));
  const dependencies = manifest.dependencies.filter((dep: { uuid?: string }) => dep.uuid);
  expect(dependencies.map((dep: { uuid: string }) => dep.uuid)).toContain("11111111-1111-4111-8111-111111111111");
  expect(dependencies.map((dep: { uuid: string }) => dep.uuid)).not.toContain("22222222-2222-4222-8222-222222222222");
  expect(new TextDecoder().decode(result.files.get("Quests_RP/ui/chest_screen.json"))).not.toContain("addon");
});

it("resolves logical and multi-frame icons and distinguishes entities sharing an item ID", () => {
  const config = loadSampleConfig(), quest = config.campaigns[0].quests[0];
  quest.icon = "book";
  quest.iconIds = ["wood", "entity:sample:token"];
  quest.conditions = [{ id: "kill", type: "kill", entityId: "sample:token", count: 1 }];
  const itemRefs = resourceReferences(config, new Set(["sample:token", "minecraft:book", "minecraft:oak_planks"]));
  expect(itemRefs.some(ref => ref.loc.field === "conditions.0.entityId")).toBe(false);
  expect(itemRefs.filter(ref => ref.loc.questId === quest.id).map(ref => ref.key)).toEqual(["minecraft:book", "minecraft:oak_planks"]);
  const entityRefs = resourceReferences(config, new Set(["entity:sample:token"]));
  expect(entityRefs.map(ref => ref.loc.field).sort()).toEqual(["conditions.0.entityId", "iconIds.1"]);
});

it("drops the removed RP companion dependency and its cached artwork even when the definition survives", () => {
  const main = pack("main"), addon = pack("addon", []);
  main.references = [{ name: "BP", uuid: "bp" }]; addon.references = [{ name: "RP", uuid: "rp" }];
  main.resources["sample:token"].packs = [...main.references, ...addon.references];
  main.resources["sample:token"].icon = { url: "data:image/png;base64,AA==", path: "textures/items/token" };
  const remaining = mergePackResources(removePack(catalog(main, addon), "addon").packs);
  expect(remaining["sample:token"].packs).toEqual(main.references);
  expect(remaining["sample:token"].icon).toBeUndefined();
});

it("undoes importing a library all the way back to an empty saved catalog", async () => {
  await state().createProject();
  const projectId = state().projectId!;
  await state().importMainPack([await file("base")]);
  state().undo();
  expect(state().packCatalog.packs).toEqual([]);
  await pause();
  await state().selectProject(projectId);
  expect(state().packCatalog.packs).toEqual([]);
  expect(await db.blobs.get(`${projectId}:${MAIN_PACK_CATALOG}`)).toBeUndefined();
});

it("does not mistake signals, entity families, item tags or player tags for resource references", () => {
  const config = loadSampleConfig(), quest = config.campaigns[0].quests[0];
  quest.conditions = [
    { id: "signal", type: "script_event", eventId: "sample:token" },
    { id: "tag", type: "has_tag", tag: "sample:token" },
    { id: "family", type: "kill", family: "sample:token", count: 1 },
    { id: "item_tag", type: "collect", itemId: "minecraft:stone", itemTag: "sample:token", count: 1 },
  ];
  expect(resourceReferences(config, new Set(["sample:token", "entity:sample:token"]))).toEqual([]);
});

it("writes the catalog once per import, removal, undo or redo and never for task edits", async () => {
  await state().createProject();
  const id = state().projectId!;
  const put = vi.spyOn(db.blobs, "put");
  const writes = () => put.mock.calls.filter(([row]) => row.id === `${id}:${MAIN_PACK_CATALOG}`).length;
  await state().importMainPack([await file("base")]);
  await state().importMainPack([await file("addon")], true);
  await pause();
  expect(writes()).toBe(2);
  await state().selectProject(id);
  put.mockClear();
  const questId = state().config.campaigns[0].quests[0].id;
  for (const frameSize of [36, 38, 40]) {
    await state().updateQuest(questId, { frameSize });
    await pause();
    expect((await db.projects.get(id))!.config.campaigns[0].quests[0].frameSize).toBe(frameSize);
    expect(writes()).toBe(0);
  }
  state().removeImportedPack(state().packCatalog.packs[1].id);
  await pause();
  expect(writes()).toBe(1);
  state().undo();
  await pause();
  expect(writes()).toBe(2);
  state().redo();
  await pause();
  expect(writes()).toBe(3);
});

it("manages an inactive project with its own resources without switching or replacing undo history", async () => {
  await state().createProject("Source");
  const id = state().projectId!;
  await state().importMainPack([await file("base")]);
  state().setSkin("btb");
  state().setZoom(1.5, { x: 10, y: 20 });
  const original = JSON.parse(await state().backupProject());
  await state().createProject("Current", "blank");
  state().setName("Working");
  state().setLang("en_US", "pack.name", "Working copy");
  const current = state();
  const changes: unknown[] = [];
  const stop = useEditor.subscribe(next => {
    if (next.projectId !== current.projectId || next.config !== current.config || next.lang !== current.lang ||
        next.history !== current.history || next.historyIndex !== current.historyIndex || next.name !== current.name ||
        next.packCatalog !== current.packCatalog || next.selection !== current.selection) changes.push(next.projectId);
  });
  try {
    await state().setName("Archived", id);
    expect((await db.projects.get(id))?.name).toBe("Archived");
    expect(JSON.parse(await state().backupProject(id))).toEqual({ ...original, name: "Archived" });
    await state().duplicate(id);
    const copy = state().projects.at(-1)!;
    expect(copy.name).toContain("Archived");
    expect((await db.projects.get(copy.id))?.skinId).toBe("btb");
    expect(JSON.parse(await state().backupProject(copy.id)).blobs).toEqual(original.blobs);
    expect(original.blobs.some((b: { logicalId: string }) => b.logicalId === MAIN_PACK_CATALOG)).toBe(true);
    await state().removeProject(id);
    expect(await db.projects.get(id)).toBeUndefined();
    expect(await db.sessions.get(id)).toBeUndefined();
    expect(await db.blobs.where("projectId").equals(id).count()).toBe(0);
    expect(state().projects.some(p => p.id === id)).toBe(false);
    expect(changes).toEqual([]);
  } finally { stop(); }
  await state().removeProject();
  expect(state().projectId).not.toBe(current.projectId);
});

it("keeps vanilla IDs valid after removing an add-on that changed them", () => {
  const next = removePack(catalog(pack("addon", ["entity:minecraft:zombie", "minecraft:stick", "sample:token"])), "addon");
  expect(next.removedIds).toEqual(["sample:token"]);
});
it("drops vanilla IDs that an earlier version saved as removed", async () => {
  const stored = { ...catalog(), removedIds: ["entity:minecraft:zombie", "sample:token"] };
  expect((await readStoredCatalog(new Blob([JSON.stringify(stored)]))).removedIds).toEqual(["sample:token"]);
});
