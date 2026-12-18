import "fake-indexeddb/auto";
import { expect, it } from "vitest";
import { encodePNG } from "../../src/export/png";
import { bookItemSchema, type BookItem } from "../../src/schema/bookItem";
import { validate } from "../../src/schema/validate";
import { parseConfig } from "../../src/schema/quest";
import { useEditor } from "../../src/store/editorStore";
import { decodeBackup } from "../../src/store/backup";
import { minimal, withLang } from "../helpers";

const paper = { itemId: "minecraft:paper", data: 0 };
const book: BookItem = {
  name: { en_US: "Notebook", ja_JP: "冒険の書" },
  recipe: { kind: "shaped", pattern: [paper, null, null, null, paper, null, null, null, paper] },
  unlock: { kind: "items", items: [paper] }, glint: true,
  icon: "my_book", packIcon: { kind: "upload", asset: "my_pack" },
};

it("adds no defaults to old configs and enforces the optional book schema", () => {
  const config = minimal();
  expect(parseConfig({ ...config, schemaVersion: 1 })).not.toHaveProperty("bookItem");
  expect(parseConfig(config)).not.toHaveProperty("bookItem");
  expect(bookItemSchema.parse(book)).toEqual(book);
  expect(bookItemSchema.parse({ name: { en_US: "📖".repeat(48) } })).toBeTruthy();
  for (const invalid of [
    { id: "custom:book" }, { name: { en_US: "📖".repeat(49) } }, { name: { zz_ZZ: "?" } },
    { name: { en_US: "bad\nvalue" } }, { recipe: { kind: "shaped", pattern: Array(9).fill(null) } },
    { recipe: { kind: "shaped", pattern: [paper] } }, { recipe: { kind: "shapeless", ingredients: [] } },
    { recipe: { kind: "shapeless", ingredients: Array(10).fill(paper) } },
    { unlock: { kind: "items", items: Array(9).fill(paper) } },
    { unlock: { kind: "items", items: [{ ...paper, data: -1 }] } },
  ]) expect(bookItemSchema.safeParse(invalid).success).toBe(false);
});

it("round trips uploaded art and book settings, with undo and no starter setting migration", async () => {
  const editor = useEditor.getState();
  await editor.createProject();
  const legacy = await editor.backupProject();
  expect((await decodeBackup(legacy)).config).not.toHaveProperty("bookItem");
  const file = (logicalId: string, size: number) => ({ logicalId, blob: new Blob([
    new Uint8Array(encodePNG(new Uint8Array(size * size * 4).fill(255), size, size)),
  ], { type: "image/png" }) });
  await editor.importBlobs([file("my_book", 16), file("my_pack", 128)]);
  editor.setBookItem(book);
  editor.undo();
  expect(useEditor.getState().config.bookItem).toBeUndefined();
  editor.redo();
  expect(useEditor.getState().config.bookItem).toEqual(book);
  const text = await editor.backupProject();
  await editor.restoreProject(text);
  expect(useEditor.getState().config.bookItem).toEqual(book);
  expect(useEditor.getState().grantStarterBook).toBe(true);
  expect(JSON.parse(await editor.backupProject())).toEqual(JSON.parse(text));
  const broken = JSON.parse(text);
  broken.config.bookItem.packIcon.asset = "my_book";
  await expect(decodeBackup(JSON.stringify(broken))).rejects.toThrow();
  broken.config.bookItem.packIcon.asset = "missing";
  await expect(decodeBackup(JSON.stringify(broken))).rejects.toThrow();
});

it("reports missing recipe items and optional add-ons once per provider", () => {
  const gem = { itemId: "x:gem" };
  const config = minimal();
  config.bookItem = { recipe: { kind: "shapeless", ingredients: [gem, gem] }, unlock: { kind: "items", items: [gem] } };
  const ctx = withLang(config);
  const issues = () => validate(config, ctx).filter(issue => issue.code.startsWith("bookItem."));
  expect(issues()).toMatchObject([{ severity: "error", code: "bookItem.missing" }]);
  ctx.importedResources = { "x:gem": { kind: "item", id: "x:gem", names: { en_US: "Gem" }, packs: [{ name: "Gems" }] } };
  expect(issues()).toMatchObject([{ severity: "warning", code: "bookItem.addon" }]);
  config.addonDependencyMode = "required";
  expect(issues()).toEqual([]);
});
