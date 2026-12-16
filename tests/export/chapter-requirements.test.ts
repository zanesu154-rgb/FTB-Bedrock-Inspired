import { expect, it } from "vitest";
import type { ImportedResource, ImportedResources } from "../../src/editor/mainPack";
import { chapterRequirements } from "../../src/export/chapterRequirements";
import { loadSampleConfig, node } from "../helpers";

const a = { name: "A", uuid: "a" }, b = { name: "B", uuid: "b" };
function resource(kind: ImportedResource["kind"], id: string, packs = [a]): ImportedResource {
  return { kind, id, packs, names: {} };
}

it("includes target alternatives, filters and nested rewards, not icons or commands", () => {
  const config = loadSampleConfig(), campaign = config.campaigns[0];
  const resources: ImportedResources = {
    "mod:art": resource("item", "mod:art", [{ name: "Art", uuid: "art" }]),
    "mod:part": resource("item", "mod:part"),
    "mod:ore": resource("block", "mod:ore", [b]),
    "entity:mod:mob": resource("entity", "mod:mob"),
    "dimension:mod:realm": resource("dimension", "mod:realm", [b]),
  };
  campaign.chapters[0].icon = "mod:art";
  campaign.quests = [
    node("first", {
      icon: "mod:art",
      conditions: [
        { id: "c", type: "kill", entityId: "minecraft:zombie", entityIds: ["mod:mob"], count: 1, when: { dimension: "mod:realm" } },
        { id: "d", type: "nearby_block", blockId: "mod:ore", radius: 3, count: 1 },
      ],
      rewards: [
        { id: "r", type: "choice", icon: "mod:art", options: [
          { type: "item", itemId: "mod:part", count: 1 },
          { type: "command", command: "give @s mod:art", textKey: "custom", icon: "mod:art" },
        ] },
      ],
    }),
    node("second", { rewards: [{ id: "r", type: "item", itemId: "mod:part", count: 2 }] }),
    node("third", { icon: "mod:art", chapterId: "art" }),
  ];
  const chapters = chapterRequirements(config, resources)[campaign.id];
  expect(Object.keys(chapters)).toEqual(["start"]);
  expect(chapters.start).toEqual({ packs: [a, b], undetectable: [], probes: [
    { kind: "entity", id: "mod:mob", packs: [0] },
    { kind: "dimension", id: "mod:realm", packs: [1] },
    { kind: "block", id: "mod:ore", packs: [1] },
    { kind: "item", id: "mod:part", packs: [0] },
  ] });
  expect(chapterRequirements(config, { "mod:art": resources["mod:art"] })).toEqual({});
});

it("selects a stable nontechnical in-pack proxy and records providers without one", () => {
  const config = loadSampleConfig(), campaign = config.campaigns[0];
  campaign.quests = [node("visit", { conditions: [
    { id: "b", type: "reach_biome", biomeId: "mod:grove" },
    { id: "s", type: "enter_structure", structureId: "mod:fort", radius: 32 },
  ] })];
  const resources: ImportedResources = {
    "biome:mod:grove": resource("biome", "mod:grove", [a, b]),
    "structure:mod:fort": resource("structure", "mod:fort", [a, b]),
    "mod:aa": { ...resource("item", "mod:aa"), technical: true },
    "mod:cc": resource("block", "mod:cc"),
    "entity:mod:bb": resource("entity", "mod:bb"),
    "dimension:mod:realm": resource("dimension", "mod:realm", [b]),
  };
  for (const source of [resources, Object.fromEntries(Object.entries(resources).reverse())]) {
    expect(chapterRequirements(config, source)[campaign.id].start).toEqual({
      packs: [a, b], undetectable: [1], probes: [{ kind: "entity", id: "mod:bb", packs: [0] }],
    });
  }
});

it("resolves normalized loot table paths in lotteries, with one probe per item across packs", () => {
  const config = loadSampleConfig(), campaign = config.campaigns[0];
  campaign.quests = [node("loot", { rewards: [
    { id: "draw", type: "random", pool: [{ weight: 1, reward: { type: "loot_table", table: "loot_tables/mod/chest.json" } }] },
  ] })];
  const actual = chapterRequirements(config, {
    "mod:item": { ...resource("item", "mod:item", [a, b]), lootTables: ["mod/chest"] },
  });
  expect(actual[campaign.id].start).toEqual({
    packs: [a, b], undetectable: [], probes: [{ kind: "item", id: "mod:item", packs: [0, 1] }],
  });
});
