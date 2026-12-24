import official from "../../src/editor/officialCatalog.generated.json";
import type { OfficialCatalog } from "../../src/editor/officialCatalog";
import { validate } from "../../src/schema/validate";
import { context, loadSampleConfig } from "../helpers";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import aliases from "../../src/editor/itemArtAliases.json";
import releaseIndex from "../fixtures/release-name-index.json";
import { GENERATED_VANILLA_NAMES } from "../../src/skin/vanilla-icons.generated";
import { detailName } from "../../src/export/detailUi";
import { resourceName } from "../../src/editor/forms/summaries";

// Art-only variants, Java-only IDs, and placeholder textures without a paired Bedrock name.
const knownMissing = new Set([
  "abandoned_camp_map", "blue_geode_crystal", "debug_stick", "end_portal_block", "knowledge_book",
  "lingering_potion_luck", "mushroom_block_inside", "mushroom_stem_block", "nether_portal",
  "petrified_oak_slab", "potion_luck", "potion_overlay", "spectral_arrow", "splash_potion_luck",
  "test_block", "test_block_accept", "test_block_fail", "test_block_log", "test_block_start", "test_instance_block",
]);

it("has bilingual names for Release blocks and items outside the documented allowlist", () => {
  const index: typeof releaseIndex & { sources?: Record<string, string>; catalog?: OfficialCatalog } = process.env.TZGQ_RELEASE_INDEX
    ? JSON.parse(readFileSync(process.env.TZGQ_RELEASE_INDEX, "utf8")) : releaseIndex;
  const ids = [...new Set([...index.blocks, ...index.items])].filter(id =>
    [index.sources?.[`items/${id}`], index.sources?.[`blocks/${id}`]].some(source => source === "release") || !index.sources);
  for (const [path, source] of Object.entries(index.sources ?? {})) {
    if (path.startsWith("entities/") || source === "release") continue;
    expect((index.catalog ?? official as OfficialCatalog).items[`minecraft:${path.split("/")[1]}`], path).toBeDefined();
  }
  const missing = ids.filter(id => {
    const name = GENERATED_VANILLA_NAMES[`item/minecraft:${id}`];
    return !name?.en_US.trim() || !name.zh_CN.trim();
  }).sort();
  console.log(`Release name coverage: ${ids.length - missing.length}/${ids.length}. Known missing: ${missing.filter(id => knownMissing.has(id)).join(", ") || "none"}`);
  expect(missing.filter(id => !knownMissing.has(id))).toEqual([]);
});

// The deployment checks the finished artwork, which is too late to find out about an alias.
it("gives artwork only to IDs that have a name", () => {
  expect(Object.keys(aliases).filter(id => {
    const name = GENERATED_VANILLA_NAMES[`item/minecraft:${id}`];
    return !knownMissing.has(id) && (!name?.en_US.trim() || !name.zh_CN.trim());
  })).toEqual([]);
});

it("resolves legacy variants and honors imported names in the editor and export", () => {
  expect(detailName("minecraft:oak_log", "collect")).toEqual(["Oak Log", "橡木原木"]);
  expect(detailName("minecraft:bamboo_chest_raft", "item")).toEqual(expect.arrayContaining(["Bamboo Raft with Chest"]));
  const itemNames = { "minecraft:oak_log": { en_US: "Oak Token", zh_CN: "橡木代币" } };
  expect(resourceName("minecraft:oak_log", "collect", { locale: "zh_CN", itemNames })).toBe("橡木代币");
  expect(detailName("minecraft:oak_log", "item", itemNames)).toEqual(["Oak Token", "橡木代币"]);
});

it("recognizes newly catalogued vanilla names during condition validation", () => {
  const config = loadSampleConfig();
  const quest = config.campaigns[0].quests[0];
  quest.conditions = [{ id: "example", type: "collect", itemId: "minecraft:amethyst_shard", count: 1 }];
  const issues = validate(config, context());
  expect(issues.some(issue => issue.code === "detail.name" && issue.loc?.questId === quest.id)).toBe(false);
});
