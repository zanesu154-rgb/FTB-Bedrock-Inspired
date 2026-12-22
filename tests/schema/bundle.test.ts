import { expect, it } from "vitest";
import { minimal } from "../helpers";
import { parseConfig, type Reward } from "../../src/schema/quest";
import { parseLocalDraft } from "../../src/schema/migrate";
import { bountyArtConfig } from "../../src/schema/bounty";
import { canonicalize } from "../../src/export/configJs";
import { resourceReferences } from "../../src/editor/packReferences";
import { chapterRequirements } from "../../src/export/chapterRequirements";
import { requiredMainPacks, usedImportedResources } from "../../src/export/importedIcons";
import type { ImportedResources } from "../../src/editor/mainPack";

const bundle = {
  type: "bundle" as const, textKey: "tzgq.kit", rarity: "epic" as const, icon: "minecraft:book",
  items: [{ itemId: "kit:sword", count: 1 }, { itemId: "food:bread", count: "2-5" }],
};
const choice = (leaf: unknown) => ({ type: "choice", id: "r1", options: [leaf, { type: "xp", amount: 1, unit: "levels" }] });
const random = (leaf: unknown) => ({ type: "random", id: "r2", pool: [{ reward: leaf, weight: 3 }] });
function book(...rewards: unknown[]) {
  const config = minimal();
  config.campaigns[0].quests[0].rewards = rewards as Reward[];
  return config;
}

it("keeps old books unchanged and only allows bundles in choice and random leaves", () => {
  const legacy = minimal();
  expect(parseConfig(JSON.parse(JSON.stringify(legacy)))).toEqual(legacy);
  for (const size of [2, 8]) {
    const leaf = { ...bundle, items: Array.from({ length: size }, (_, i) => bundle.items[i % 2]) };
    const config = book(choice(leaf), random(leaf));
    expect(parseConfig(config)).toEqual(config);
    expect(canonicalize(config).campaigns[0].quests[0]).toMatchObject({ rewards: config.campaigns[0].quests[0].rewards });
  }
  expect(() => parseConfig(book({ ...bundle, id: "r" }))).toThrow();
  for (const patch of [{ textKey: undefined }, { items: bundle.items.slice(1) },
    { items: Array(9).fill(bundle.items[0]) }, { items: [bundle.items[0], { itemId: "kit:a", count: "4-2" }] }]) {
    for (const wrap of [choice, random]) expect(() => parseConfig(book(wrap({ ...bundle, ...patch })))).toThrow();
  }
});

it("restores blank bundle selectors in local drafts only", () => {
  const blank = { ...bundle, items: [{ itemId: "", count: 1 }, { itemId: "", count: 1 }] };
  const config = book(choice(blank), random(blank));
  expect(parseLocalDraft(config)).toEqual(config);
  expect(() => parseConfig(config)).toThrow();
  expect(() => parseLocalDraft(book(choice({ type: "item", itemId: "", count: 1 })))).toThrow();
  expect(() => parseLocalDraft(book(choice({ ...blank, items: [blank.items[0], { itemId: "BAD", count: 1 }] })))).toThrow();
});

it("includes every member in pack removal, optional probes, required dependencies and bounty rewards", () => {
  const resources: ImportedResources = {
    "kit:sword": { id: "kit:sword", kind: "item", names: {}, packs: [{ name: "Kit" }] },
    "food:bread": { id: "food:bread", kind: "item", names: {}, packs: [{ name: "Food" }] },
  };
  const ids = Object.keys(resources);
  for (const wrap of [choice, random]) {
    const config = book(wrap(bundle));
    expect(resourceReferences(config, new Set(ids)).map(ref => ref.key)).toEqual(ids);
    expect(chapterRequirements(config, resources).trail.start.probes.map(p => p.id).sort()).toEqual([...ids].sort());
    expect(requiredMainPacks(usedImportedResources(config, resources).values()).map(p => p.name)).toEqual(["Food", "Kit"]);
  }
  const config = minimal();
  const { titleKey, descriptionKey, conditions, icon } = config.campaigns[0].quests[0];
  const offer = { id: "offer", titleKey, descriptionKey, icon, conditions, weight: 1, rewards: [choice(bundle), random(bundle)] };
  const board = { titleKey, icon, pools: [{ id: "p", weight: 1, bounties: [offer] }] };
  const parsed = parseConfig({ ...config, bounty: board });
  // A project from before several boards keeps its board as the first one.
  expect(parsed.bounties).toMatchObject([{ id: "bounty", ...board }]);
  expect(parsed).not.toHaveProperty("bounty");
  expect(requiredMainPacks(usedImportedResources(bountyArtConfig(parsed), resources).values()).map(p => p.name)).toEqual(["Food", "Kit"]);
});
