import { expect, it } from "vitest";
import { skinView } from "../../src/skin/vanilla-icons";
import { resolveIconBlobs } from "../../src/skin/uploads";
import { editorArtwork } from "../../src/editor/releaseArt";
import { buildPackFiles } from "../../src/export/mcaddon";
import { encodePNG } from "../../src/export/png";
import { newIdentity } from "../../src/store/progressMode";
import { context, loadPublicFrame, loadSampleConfig, loadTemplate } from "../helpers";

it("uses Release artwork for logical icons, with genuine uploads taking precedence", async () => {
  const release = { blocks: new Set<string>(), items: new Set(["book"]) };
  const overrides = { book: "blob:skin" };
  expect(editorArtwork("book", overrides, release, new Set())).toMatch(/editor-art\/items\/book.png$/);
  expect(editorArtwork("book", overrides, release, new Set(["book"]))).toBe("blob:skin");
  const { lang, skin } = context();
  const config = loadSampleConfig();
  const png = encodePNG(new Uint8Array(64 * 64 * 4), 64, 64);
  const uploads = new Map([["book", png]]);
  const input = { config, lang, skin, template: loadTemplate(), loadFrame: loadPublicFrame, identity: newIdentity(),
    releaseIcons: new Map([["minecraft:book", png]]), uploads };
  const path = "Quests_RP/textures/tzgq/icons/book.png";
  const withoutUpload = await buildPackFiles({ ...input, uploadedIconIds: new Set() });
  expect(withoutUpload.files.has(path)).toBe(true);
  expect(new TextDecoder().decode(withoutUpload.files.get("Quests_RP/ui/chest_screen.json"))).toContain("textures/tzgq/icons/book");
  const uploaded = await buildPackFiles({ ...input, uploadedIconIds: new Set(["book"]) });
  expect(uploaded.files.has(path)).toBe(false);
  const skinOnly = await buildPackFiles({ ...input, skin: skinView("adrift"), uploads: undefined, releaseIcons: undefined });
  expect(new TextDecoder().decode(skinOnly.files.get("Quests_RP/ui/chest_screen.json"))).toContain("textures/items/book_written");
  expect(editorArtwork("book", {}, undefined, new Set())).toMatch(/skin\/vanilla\/book_written.png$/);
  expect(new TextDecoder().decode(uploaded.files.get("Quests_RP/ui/chest_screen.json"))).toContain("textures/tzgq/book_active");
});


it("does not let a skin alias replace a directly uploaded icon", async () => {
  const png = encodePNG(new Uint8Array(64 * 64 * 4), 64, 64);
  const user = new Blob([new Uint8Array(png)]);
  const skin = new Blob([new Uint8Array(png)]);
  const result = await resolveIconBlobs([{ logicalId: "book", blob: user }, { logicalId: "skin/book.png", blob: skin }],
    { book: "skin/book.png" });
  expect(result.get("book")).toBe(user);
});
