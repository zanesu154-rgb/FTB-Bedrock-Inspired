import "fake-indexeddb/auto";
import { expect, it } from "vitest";
import { validate } from "../../src/schema/validate";
import { skinView } from "../../src/skin/vanilla-icons";
import { BOOK_BACKGROUND_ID } from "../../src/export/background";
import { encodePNG } from "../../src/export/png";
import { useEditor } from "../../src/store/editorStore";
import { db } from "../../src/store/db";
import { newIdentity } from "../../src/store/progressMode";

it("round-trips the complete backup and leaves the database intact when import fails", async () => {
  await useEditor.getState().createProject();
  const editor = useEditor.getState();
  const originalId = editor.projectId!;
  const identity = { ...newIdentity("任务包"), version: [2, 3, 4] as [number, number, number],
    // Every exported project has these two as well.
    rpTarget: "full" as const, contentHash: "1a2b3c4d" };
  const png = new Uint8Array(encodePNG(new Uint8Array([20, 40, 60, 255]), 1, 1));
  useEditor.setState({ skinOverrides: { custom_icon: "assets/test.png" } });
  await editor.importBlobs([{ logicalId: "assets/test.png", blob: new Blob([png], { type: "image/png" }) }]);
  editor.updateQuest("ready", { icon: "custom_icon" });
  editor.setLang("en_US", "tzgq.campaign.trail.ready", "Edited title");
  editor.setName("备份示例");
  editor.setSkin("adrift");
  editor.setZoom(1.5, { x: -25, y: 12 });
  editor.setDisplay("list");
  editor.setPreview("claimable");
  editor.select({ kind: "edge", index: 0 });
  editor.noteIdentity(identity);
  editor.noteExported();

  const text = await editor.backupProject();
  await editor.restoreProject(text);
  const restored = useEditor.getState();
  expect(restored.projectId).not.toBe(originalId);
  expect(restored.identity).toEqual(identity);
  expect(await restored.readUploads()).toEqual(new Map([["custom_icon", png]]));
  expect(JSON.parse(await restored.backupProject())).toEqual(JSON.parse(text));

  const projects = await db.projects.count();
  const blobs = await db.blobs.count();
  const bad = JSON.parse(text);
  bad.blobs[0].base64 = "invalid!!!";
  await expect(restored.restoreProject(JSON.stringify(bad))).rejects.toThrow();
  expect(await db.projects.count()).toBe(projects);
  expect(await db.blobs.count()).toBe(blobs);
  expect(useEditor.getState().projectId).toBe(restored.projectId);
  expect(await restored.backupProject()).toBe(text);

  await restored.duplicate();
  expect(useEditor.getState().projectId).toBe(restored.projectId);
  await restored.selectProject(useEditor.getState().projects.at(-1)!.id);
  const copy = useEditor.getState();
  expect(copy.projectId).not.toBe(restored.projectId);
  expect(copy.config).toEqual(restored.config);
  expect(copy.lang).toEqual(restored.lang);
  expect(copy.skinOverrides).toEqual(restored.skinOverrides);
  expect(await copy.readUploads()).toEqual(new Map([["custom_icon", png]]));
  expect(copy.progressModeLocked).toBe(false);
  expect(copy.lockedModes).toEqual({});
  const uuidKeys = ["bpHeader", "bpData", "bpScript", "rpHeader", "rpModule"] as const;
  expect(new Set(uuidKeys.flatMap((key) => [copy.identity?.[key], restored.identity?.[key]])).size).toBe(10);
  expect(await db.projects.get(originalId)).toBeDefined();
});

it("keeps a book background image in the backup round trip", async () => {
  await useEditor.getState().createProject();
  const editor = useEditor.getState();
  const png = new Uint8Array(encodePNG(new Uint8Array([1, 2, 3, 255]), 1, 1));
  expect(await editor.saveBackground(BOOK_BACKGROUND_ID, png)).toBeNull();
  editor.setBookBackground({ assetId: BOOK_BACKGROUND_ID, fit: "cover", opacity: 0.6, scroll: "fixed" });
  const text = await useEditor.getState().backupProject();
  await useEditor.getState().restoreProject(text);
  const restored = useEditor.getState();
  expect(restored.config.backgroundLayers).toEqual([{ id: "legacy", visible: true, aboveGraph: false, assetId: BOOK_BACKGROUND_ID, fit: "cover", opacity: 0.6, scroll: "fixed" }]);
  expect(restored.backgroundFiles[BOOK_BACKGROUND_ID]).toEqual(png);
  expect(restored.backgroundUrls[BOOK_BACKGROUND_ID]).toMatch(/^blob:/);
});

it("migrates the retired prototype skin when opening projects and importing backups", async () => {
  await useEditor.getState().createProject();
  const editor = useEditor.getState();
  const id = editor.projectId!;
  const backup = JSON.parse(await editor.backupProject());
  await db.projects.update(id, { skinId: "prototype" });
  await editor.selectProject(id);
  expect(useEditor.getState().skinId).toBe("adrift");
  expect((await db.projects.get(id))?.skinId).toBe("prototype");

  await editor.restoreProject(JSON.stringify({ ...backup, skinId: "prototype" }));
  expect(useEditor.getState().skinId).toBe("adrift");
});

it("restores missing task and chapter icons as editable warnings until replaced", async () => {
  const state = useEditor.getState;
  await state().createProject();
  const backup = JSON.parse(await state().backupProject());
  const campaign = backup.config.campaigns[0];
  const quest = campaign.quests[0];
  const chapter = campaign.chapters[0];
  quest.icon = chapter.icon = "mortar";
  await state().restoreProject(JSON.stringify(backup));
  const warnings = () => validate(state().config, {
    missingIconSeverity: "warning", siteLocale: "zh_CN", lang: state().lang,
    skin: skinView(state().skinId, Object.keys(state().iconUrls)),
  }).filter(issue => issue.code === "texture.unknown");
  expect(warnings()).toEqual(expect.arrayContaining([
    expect.objectContaining({ severity: "warning", message: `任务 ${quest.id} 的图标 mortar 缺少素材` }),
    expect.objectContaining({ severity: "warning", message: `章节 ${chapter.id} 的图标 mortar 缺少素材` }),
  ]));
  await state().updateQuest(quest.id, { icon: "minecraft:stone" });
  state().setChapterIcon(chapter.id, "minecraft:book");
  expect(warnings()).toEqual([]);
});
