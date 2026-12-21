import JSZip from "jszip";
import { expect, it } from "vitest";
import { expandChestTemplates } from "../../src/export/chestTemplates";
import { buildPack } from "../../src/export/mcaddon";
import { bountyBoardSchema } from "../../src/schema/quest";
import { sampleLang } from "../../src/schema/sample";
import { skinView } from "../../src/skin/vanilla-icons";
import { newIdentity } from "../../src/store/progressMode";
import { loadPublicFrame, loadSampleConfig, loadTemplate } from "../helpers";

// Bedrock logs "Unknown property [collection_index]" for a control whose parent is a
// plain panel (content log, journal rows' hover arrow, 2026-12-22).
it.each(["journal", "adrift", "btb"] as const)("writes valid control lists and collection indices (%s)", async skin => {
  const config = loadSampleConfig();
  const { titleKey, descriptionKey } = config.campaigns[0].quests[0];
  config.bounty = bountyBoardSchema.parse({ titleKey, slots: 1, icon: "book",
    pools: [{ id: "pool", weight: 1, bounties: [{ id: "hunt", titleKey, descriptionKey, icon: "book", weight: 1,
      conditions: [{ id: "check", type: "checkmark" }], rewards: [{ type: "xp", id: "xp", amount: 1, unit: "points" }] }] }] });
  const { bytes } = await buildPack({ config, lang: sampleLang, skin: skinView(skin), identity: newIdentity(),
    template: loadTemplate(), loadFrame: loadPublicFrame });
  const zip = await JSZip.loadAsync(bytes);
  const name = Object.keys(zip.files).find(file => file.endsWith("ui/chest_screen.json"))!;
  const ui = expandChestTemplates(JSON.parse(await zip.file(name)!.async("string")));
  const found = new Set<string>();
  const merged = new Set<string>();
  const walk = (node: unknown, path: string[], parent?: string) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) return node.forEach(child => walk(child, path, parent));
    const control = node as Record<string, unknown>;
    if (control.collection_index !== undefined && parent === "panel") found.add(path.slice(-4).join("/"));
    for (const [key, value] of Object.entries(control)) {
      if (key === "controls") {
        // Each entry of a controls array must name exactly one child.
        for (const entry of value as Record<string, unknown>[]) if (Object.keys(entry).length !== 1) merged.add([...path, ...Object.keys(entry)].slice(-4).join("/"));
        walk(value, path, control.type as string | undefined);
      }
      else walk(value, [...path, key], parent);
    }
  };
  walk(ui, []);
  expect([...found]).toEqual([]);
  expect([...merged]).toEqual([]);
}, 120000);
