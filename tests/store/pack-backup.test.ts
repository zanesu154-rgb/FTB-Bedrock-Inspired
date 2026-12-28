import "fake-indexeddb/auto";
import { strToU8, zipSync } from "fflate";
import { beforeEach, expect, it } from "vitest";
import { createExportJob } from "../../src/editor/exportJob";
import { MAIN_PACK_CATALOG, mergePackResources, readStoredCatalog, type ImportedPack } from "../../src/editor/mainPack";
import { encodePNG } from "../../src/export/png";
import { skinView } from "../../src/skin/vanilla-icons";
import { useEditor } from "../../src/store/editorStore";
import { backupAddons, PACK_BACKUP, PACK_BACKUP_LIMIT, readPackBackup } from "../../src/store/packBackup";
import { newIdentity } from "../../src/store/progressMode";
import { loadPublicFrame, loadTemplate } from "../helpers";

const editor = () => useEditor.getState();
const quest = (id: string) => editor().config.campaigns[0].quests.find(entry => entry.id === id)!;
const png = new Uint8Array(encodePNG(new Uint8Array([20, 40, 60, 255]), 1, 1));
const picture = "data:image/png;base64," + btoa(String.fromCharCode(...png));

beforeEach(async () => { await editor().createProject(); });

async function exported(embed = true) {
  const s = editor();
  const job = createExportJob(s.identity ?? newIdentity("Pack"), "desktop", async () => ({ config: s.config, lang: s.lang, skin: skinView(s.skinId),
    uploads: await s.readUploads(), template: loadTemplate(), loadFrame: loadPublicFrame, confirmOverLimit: true, progressModeLocked: s.progressModeLocked, lockedModes: s.lockedModes }));
  await job.preview();
  const { packs, stored } = await job.download(s.identity ? "1.0.1" : "1.0.0", s.identity ?? undefined, false,
    embed ? identity => s.packBackup(identity, false) : undefined);
  s.noteIdentity(stored);
  s.noteExported();
  return { packs, stored };
}

it("puts the project into the add-on and brings it back as the next version", async () => {
  useEditor.setState({ skinOverrides: { custom_icon: "assets/test.png" } });
  await editor().importBlobs([{ logicalId: "assets/test.png", blob: new Blob([png], { type: "image/png" }) }, { logicalId: "textures/other.png", blob: new Blob([png]) }]);
  await editor().updateQuest("ready", { icon: "custom_icon" });
  editor().setLang("en_US", quest("ready").titleKey, "Edited title");
  editor().setZoom(1.5, { x: -25, y: 12 });
  const plain = await exported(false);
  expect(plain.packs[0].result.files.has(PACK_BACKUP)).toBe(false);
  useEditor.setState({ identity: null });
  const { packs, stored } = await exported();
  const found = readPackBackup(packs[0].result.bytes)!.text!;
  expect(found).not.toContain("textures/other.png");
  expect(JSON.parse(found).view).toMatchObject({ zoom: 1, panX: 0, selection: null });

  const { config, lang } = editor();
  await editor().restoreProject(found);
  expect(editor().config).toEqual(config);
  expect(editor().lang).toEqual(lang);
  expect(editor().identity).toEqual(stored);
  expect(editor().progressModeLocked).toBe(true);
  expect(await editor().readUploads()).toEqual(new Map([["custom_icon", png]]));

  await editor().restoreProject(found, true);
  expect(editor().config).toEqual(config);
  expect([editor().identity, editor().progressModeLocked, editor().lockedModes]).toEqual([null, false, {}]);
});

it("gives the desktop and the phone pack the same backup, and none to the preview", async () => {
  const job = createExportJob(newIdentity("Pack"), "desktop", async () => ({}) as never,
    async () => ({ files: new Map([["Quests_BP/manifest.json", strToU8("{}")]]), bytes: new Uint8Array() }) as never);
  const { result } = await job.preview();
  const { packs, stored } = await job.download("1.0.0", undefined, true, async identity => JSON.stringify(identity.version));
  expect(packs.map(pack => readPackBackup(pack.result.bytes))).toEqual([{ text: "[1,0,0]" }, { text: "[1,0,0]" }]);
  expect(result.files.has(PACK_BACKUP)).toBe(false);
  expect(stored.contentHash).toBe(job.contentHash);
});

it("remembers when the author leaves the backup out", () => {
  editor().setEmbedBackup(false);
  expect(editor().config.embedBackup).toBe(false);
  editor().setEmbedBackup(true);
  expect("embedBackup" in editor().config).toBe(false);
});

it("keeps only what the project uses of its add-ons, without their pictures", async () => {
  const item = (id: string) => ({ id, kind: "item" as const, names: { en_US: id }, packs: [{ name: "Magic", uuid: "m" }], icon: { url: picture, path: "textures/items/x" } });
  const pack: ImportedPack = { id: "one", name: "Magic", kind: "main", importedAt: 1, resources: { "magic:wand": item("magic:wand"), "magic:orb": item("magic:orb") },
    structures: {}, recipes: ["secret recipe"], lootTables: { "loot_tables/a.json": { items: ["magic:orb"], tables: [] } }, references: [{ name: "Magic", uuid: "m" }] as ImportedPack["references"] };
  useEditor.setState({ packCatalog: { packs: [pack], legacyAddons: [], removedIds: [] }, importedResources: mergePackResources([pack]) });
  await editor().updateQuest("ready", { conditions: [{ id: "c", type: "collect", itemId: "magic:wand", count: 1 }] });
  const read = async (text: string) => {
    const { base64 } = JSON.parse(text).blobs.find((row: { logicalId: string }) => row.logicalId === MAIN_PACK_CATALOG);
    return (await readStoredCatalog(new Blob([atob(base64)]))).packs[0];
  };
  const text = await editor().packBackup(null, false);
  const kept = await read(text);
  expect(Object.keys(kept.resources)).toEqual(["magic:wand"]);
  expect(kept.resources["magic:wand"].icon).toBeUndefined();
  expect([kept.recipes, kept.lootTables]).toEqual([undefined, undefined]);
  expect(backupAddons(text)).toEqual(["Magic"]);
  expect((await read(await editor().packBackup(null, true))).resources["magic:wand"].icon?.url).toBe(picture);
  await editor().restoreProject(text);
  expect(editor().importedResources["magic:wand"].names.en_US).toBe("magic:wand");
});

it("tells add-ons without a backup from other files", () => {
  const zip = (files: Record<string, string>) => zipSync(Object.fromEntries(Object.entries(files).map(([name, text]) => [name, strToU8(text)])));
  expect(readPackBackup(strToU8("{}"))).toBeUndefined();
  expect(readPackBackup(zip({ "a.json": "{}" }))).toBeUndefined();
  expect(readPackBackup(zip({ "BP/manifest.json": "{}" }))).toEqual({ error: "missing" });
  expect(readPackBackup(zip({ "BP/manifest.json": "{}", [PACK_BACKUP]: "{}" }))).toEqual({ text: "{}" });
  const bomb = zipSync({ [PACK_BACKUP]: new Uint8Array(PACK_BACKUP_LIMIT + 1) }, { level: 9 });
  expect(readPackBackup(bomb)).toEqual({ error: "large" });
});
