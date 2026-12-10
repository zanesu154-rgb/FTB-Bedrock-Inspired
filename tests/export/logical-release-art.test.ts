import { expect, it } from "vitest";
import { skinView } from "../../src/skin/vanilla-icons";
import { resolveIconBlobs } from "../../src/skin/uploads";
import { editorArtwork } from "../../src/editor/releaseArt";
import { buildPackFiles } from "../../src/export/mcaddon";
import type { UiControl } from "../../src/export/jsonUi";
import { encodePNG } from "../../src/export/png";
import { newIdentity } from "../../src/store/progressMode";
import { context, loadPublicFrame, loadSampleConfig, loadTemplate, minimal, withLang } from "../helpers";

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

it("uses redstone dust art for collecting, placing and breaking while retaining the wire block ID", async () => {
  const config = minimal();
  config.campaigns[0].quests[0].conditions = [
    { id: "collect", type: "collect", itemId: "minecraft:redstone", count: 24 },
    { id: "place", type: "place_block", blockId: "minecraft:redstone_wire", count: 8 },
    { id: "break", type: "break_block", blockId: "minecraft:redstone_wire", count: 8 },
  ];
  const release = { blocks: new Set(["redstone_wire"]), items: new Set(["redstone"]) };
  expect(editorArtwork("minecraft:redstone_wire", {}, release)).toMatch(/editor-art\/items\/redstone.png$/);
  expect(editorArtwork("minecraft:redstone_wire", {})).toMatch(/skin\/vanilla\/redstone_dust.png$/);

  const dust = encodePNG(new Uint8Array(64 * 64 * 4).fill(127), 64, 64);
  const wire = encodePNG(new Uint8Array(64 * 64 * 4).fill(255), 64, 64);
  const input = { config, ...withLang(config), template: loadTemplate(), loadFrame: loadPublicFrame, identity: newIdentity() };
  const packed = await buildPackFiles({ ...input, releaseIcons: new Map([["minecraft:redstone", dust], ["minecraft:redstone_wire", wire]]) });
  expect(packed.files.get("Quests_RP/textures/tzgq/icons/redstone.png")).toEqual(dust);
  expect(packed.files.has("Quests_RP/textures/tzgq/icons/redstone_wire.png")).toBe(false);
  const exportConfig = new TextDecoder().decode(packed.files.get("Quests_BP/scripts/config/quests_config.js"));
  expect(exportConfig.match(/"blockId":\s*"minecraft:redstone_wire"/g)).toHaveLength(2);

  const fallback = await buildPackFiles(input);
  for (const [result, texture] of [[packed, "textures/tzgq/icons/redstone"], [fallback, "textures/items/redstone_dust"]] as const) {
    const chest = new TextDecoder().decode(result.files.get("Quests_RP/ui/chest_screen.json"));
    const book: UiControl = JSON.parse(chest).tzgq_quest_book.controls[0].tzgq_data;
    const details = book.controls ?? [];
    const detail = details.flatMap(group => Object.entries(group)).find(([key]) => key.startsWith("tzgq_detail_"))?.[1];
    const body = detail?.controls?.find(group => group.body)?.body;
    for (const index of [0, 1, 2]) {
      const icon = `condition_icon_${index}`;
      expect(body?.controls?.find(group => group[icon])?.[icon].texture).toBe(texture);
    }
    expect(chest).not.toContain("textures/tzgq/icons/redstone_wire");
  }
});

it("renders the Bedrock magma reward using the static magma block icon, including offline", async () => {
  const blocks = new Set(["magma", "magma_block"]);
  expect(editorArtwork("minecraft:magma", {}, { blocks, items: new Set() })).toMatch(/editor-art\/blocks\/magma_block.png$/);
  expect(editorArtwork("minecraft:magma", {})).toMatch(/template\/Quests_RP\/textures\/tzgq\/icons\/magma_block.png$/);

  const config = minimal();
  const quest = config.campaigns[0].quests[0];
  const magma = { type: "item", itemId: "minecraft:magma", count: 2 } as const;
  quest.rewards = [{ id: "magma_reward", ...magma }];
  const template = loadTemplate();
  const input = { config, ...withLang(config), template, loadFrame: loadPublicFrame, identity: newIdentity() };
  const path = "Quests_RP/textures/tzgq/icons/magma_block.png";
  const staticIcon = encodePNG(new Uint8Array(64 * 64 * 4).fill(127), 64, 64);
  const packed = await buildPackFiles({ ...input, releaseIcons: new Map([["minecraft:magma_block", staticIcon]]) });
  expect(packed.files.get(path)).toEqual(staticIcon);
  const chest = new TextDecoder().decode(packed.files.get("Quests_RP/ui/chest_screen.json"));
  expect(chest).toContain("textures/tzgq/icons/magma_block");
  const configSource = new TextDecoder().decode(packed.files.get("Quests_BP/scripts/config/quests_config.js"));
  expect(configSource).toMatch(/"itemId":\s*"minecraft:magma"/);

  quest.rewards = [{ id: "magma_draw", type: "random", pool: [{ weight: 1, reward: magma }] }];
  const offline = await buildPackFiles(input);
  expect(offline.files.get(path)).toEqual(template.get(path));
  expect(new TextDecoder().decode(offline.files.get("Quests_BP/scripts/generated/lottery.js"))).toContain("textures/tzgq/icons/magma_block");

  quest.rewards = [];
  expect((await buildPackFiles(input)).files.has(path)).toBe(false);
});
