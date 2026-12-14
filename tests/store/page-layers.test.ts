import "fake-indexeddb/auto";
import { expect, it, vi } from "vitest";
import { encodePNG } from "../../src/export/png";
import type { BackgroundLayer } from "../../src/schema/quest";
import { db } from "../../src/store/db";
import { useEditor } from "../../src/store/editorStore";

const state = useEditor.getState;
const page = () => state().config.campaigns[0].chapters[0].pages[0];
const png = (red: number) => new Uint8Array(encodePNG(new Uint8Array([red, 42, 63, 255]), 1, 1));
const layers: BackgroundLayer[] = [
  { id: "base", assetId: "paper", visible: true, aboveGraph: false, fileName: "paper.png",
    fit: "tile", scroll: "scroll", opacity: 0.4 },
  { id: "overlay", assetId: "badge", visible: false, aboveGraph: true, fileName: "badge.png",
    fit: "original", scroll: "fixed", lockAspect: true, opacity: 0.9,
    placement: { x: -5, y: 7, width: 12, height: 12 } },
];

it("round-trips ordered page layers including hidden foreground artwork in a v3 backup", async () => {
  await state().createProject("Layers", "blank");
  expect(await state().saveBackground("paper", png(1))).toBeNull();
  expect(await state().saveBackground("badge", png(2))).toBeNull();
  state().setLayers(layers);
  const text = await state().backupProject();
  expect(JSON.parse(text)).toMatchObject({ backupVersion: 3, editorSchemaVersion: 3 });
  const original = state().projectId;
  await state().restoreProject(text);
  expect(state().projectId).not.toBe(original);
  expect(page().backgroundLayers).toEqual(layers);
  expect(state().backgroundFiles.paper).toEqual(png(1));
  expect(state().backgroundFiles.badge).toEqual(png(2));
  expect(state().backgroundUrls.badge).toMatch(/^blob:/);
});

it("keeps a removed layer's image available for undo and distinguishes clear from inherit", async () => {
  await state().createProject("Undo", "blank");
  expect(await state().saveBackground("paper", png(3))).toBeNull();
  state().setLayers([layers[0]]);
  state().setLayers([]);
  expect(page().backgroundLayers).toEqual([]);
  state().undo();
  expect(page().backgroundLayers).toEqual([layers[0]]);
  expect(state().backgroundFiles.paper).toEqual(png(3));
  expect(state().backgroundUrls.paper).toMatch(/^blob:/);
  expect(await db.blobs.get(state().projectId + ":bg:paper")).toBeDefined();
  state().redo();
  expect(page().backgroundLayers).toEqual([]);
  state().setLayers(undefined);
  expect(page().backgroundLayers).toBeUndefined();
});

it("migrates v2 page overrides in memory and defers IndexedDB upgrades until the first edit", async () => {
  await state().createProject("Legacy", "blank");
  const row = (await db.projects.get(state().projectId!))!;
  const id = crypto.randomUUID();
  const old = { ...row, id, editorSchemaVersion: 2 };
  const pages = old.config.campaigns[0].chapters[0].pages;
  pages.push({ ...pages[0], id: "cleared", background: null }, { ...pages[0], id: "inherited" });
  pages[0].background = { assetId: "paper", opacity: 0.8, scroll: "scroll" };
  await db.projects.add(old);
  await state().selectProject(id);
  expect(state().corrupt).toBeNull();
  const [override, cleared, inherited] = state().config.campaigns[0].chapters[0].pages;
  expect(override.backgroundLayers).toEqual([{ ...pages[0].background, id: "legacy", visible: true, aboveGraph: false, fit: "cover" }]);
  expect(override).not.toHaveProperty("background");
  expect(cleared.backgroundLayers).toEqual([]);
  expect(inherited.backgroundLayers).toBeUndefined();
  await state().backupProject();
  expect(await db.projects.get(id)).toEqual(old);
  state().setLayers([]);
  await vi.waitFor(async () => expect((await db.projects.get(id))?.editorSchemaVersion).toBe(3));
});
