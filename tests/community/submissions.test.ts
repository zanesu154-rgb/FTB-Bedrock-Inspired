import { it, expect } from "vitest";
import { licenses, multipart, reusable, MiB, type Meta, type Item } from "../../src/community/api";
import { withoutIcons } from "../../src/community/files";

const meta: Meta = {
  type: "template",
  title: "<b>Story</b>",
  author: "A",
  language: "zh_CN",
  description: "Demo",
  license: licenses[1],
  hasScripts: false,
  requiredAddons: [],
};
const backup = new Blob(["{}"]);
const image = new Blob(["png"], { type: "image/png" });
it("checks rights, editable licenses, fields, attachments and size limits", () => {
  const send = (patch: Partial<Meta> = {}, images = [image], rights = true, modify = true) =>
    multipart({ ...meta, ...patch }, { backup }, images, rights, modify, "token");
  expect(JSON.parse(String(send().get("meta"))).title).toBe("Story");
  for (const patch of [
    { title: " " },
    { author: "" },
    { description: "a".repeat(2001) },
    { contact: "invalid" },
    { license: licenses[0] },
    { type: "work" },
  ] as Partial<Meta>[])
    expect(() => send(patch)).toThrow();
  expect(() => send({}, [image], false)).toThrow();
  expect(() => send({}, [image], true, false)).toThrow();
  expect(() => send({}, [])).toThrow();
  expect(() => send({}, Array(5).fill(image))).toThrow();
  expect(() => send({}, [new Blob([new Uint8Array(2 * MiB + 1)], { type: "image/png" })])).toThrow();
  expect(() =>
    multipart(
      { ...meta, type: "work" },
      {
        mcaddon_pc: new Blob([new Uint8Array(16 * MiB)]),
        mcaddon_mobile: new Blob([new Uint8Array(14 * MiB)]),
      },
      [image],
      true,
      false,
      "token",
    ),
  ).toThrow("limits");
});
it("requires permission and a backup, including for direct template URLs", () => {
  const item = {
    ...meta,
    id: "id",
    downloads: { backup: "https://example.org/file" },
    screenshots: [],
    approvedAt: "",
  } as Item;
  expect(reusable(item)).toBe(true);
  expect(reusable({ ...item, downloads: {} })).toBe(false);
  expect(reusable({ ...item, license: licenses[0] })).toBe(false);
  expect(reusable({ ...item, type: "work" })).toBe(false);
});
it("strips flat and generated third-party artwork without mutating the catalog", () => {
  const resource = { kind: "item" as const, id: "a:b", packs: [], names: {} };
  const resources = {
    a: { ...resource, icon: { url: "data:", path: "textures/items/item" } },
    b: { ...resource, icon: { url: "data:" } },
  };
  expect(withoutIcons(resources)).toEqual({ a: resource, b: resource });
  expect(resources.a.icon.path).toBeTruthy();
});

it("prepares a backup-only template with stripped catalog artwork by default", async () => {
  const { useEditor } = await import("../../src/store/editorStore");
  const { prepare } = await import("../../src/community/files");
  const old = useEditor.getState();
  const packCatalog = {
    legacyAddons: [],
    removedIds: [],
    packs: [
      {
        id: "pack",
        name: "Pack",
        kind: "main" as const,
        importedAt: 1,
        structures: {},
        resources: {
          x: {
            kind: "item" as const,
            id: "a:x",
            names: {},
            packs: [],
            icon: { url: "data:image/png;base64,abc" },
          },
        },
      },
    ],
  };
  try {
    useEditor.setState({ packCatalog, backupProject: async (catalog) => JSON.stringify(catalog) });
    for (const copy of [false, true]) {
      const { files } = await prepare("template", true, true, false, copy);
      expect(Object.keys(files)).toEqual(["backup"]);
      expect((await files.backup!.text()).includes("data:image")).toBe(copy);
    }
    // Editing in the game is only for the author.
    useEditor.setState({ backupProject: async () => JSON.stringify({ config: { ingameEditing: true, schemaVersion: 2 } }) });
    expect(JSON.parse(await (await prepare("template", true, true, false, false)).files.backup!.text())).toEqual({ config: { schemaVersion: 2 } });
  } finally {
    useEditor.setState(old);
  }
});
