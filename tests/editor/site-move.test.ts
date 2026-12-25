import "fake-indexeddb/auto";
import { beforeEach, expect, it } from "vitest";
import { samePage } from "../../src/site/move/config";
import { packProject, storeProject, type PackedProject } from "../../src/site/move/data";
import { db, type ProjectRow } from "../../src/store/db";

const project = (id: string, name: string) => ({ id, name, config: {}, lang: {}, createdAt: 1, updatedAt: 2 }) as unknown as ProjectRow;
const bytes = (text: string) => new TextEncoder().encode(text).buffer as ArrayBuffer;
const packed = (name: string, text = "picture"): PackedProject => ({ project: project("one", name),
  blobs: [{ logicalId: "bg:a", type: "image/png", bytes: bytes(text) }], packUi: [] });
beforeEach(async () => { for (const table of db.tables) await table.clear(); });

it("keeps the path, parameters and hash of a link", () => {
  const at = (pathname: string, search = "", hash = "") => samePage("https://new.example/", { pathname, search, hash } as Location, "/old/");
  expect(at("/old/", "?template=a&move=start", "#x")).toBe("https://new.example/?template=a#x");
  expect(at("/old/community/", "", "#/item/a")).toBe("https://new.example/community/#/item/a");
  expect(at("/elsewhere")).toBe("https://new.example/");
});

it("skips a project that is already here and never replaces a different one", async () => {
  const copy = (name: string) => name + " (old)";
  expect(await storeProject(packed("Book"), copy)).toBe("added");
  expect(await storeProject(packed("Book"), copy)).toBe("same");
  expect(await storeProject(packed("Book", "changed"), copy)).toBe("copied");
  expect((await db.projects.toArray()).map(row => row.name).sort()).toEqual(["Book", "Book (old)"]);
  expect((await packProject("one")).blobs[0].bytes.byteLength).toBe(7);
});

it("leaves nothing behind when a project cannot be written completely", async () => {
  const broken = packed("Book");
  broken.blobs.push(broken.blobs[0]);
  await expect(storeProject(broken, name => name)).rejects.toThrow();
  expect(await db.projects.count() + await db.blobs.count()).toBe(0);
});
