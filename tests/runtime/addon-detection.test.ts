import { expect, it, vi } from "vitest";
import { parse } from "acorn";
import { buildPackFiles } from "../../src/export/mcaddon";
import { bountyBoardSchema } from "../../src/schema/quest";
import { newIdentity } from "../../src/store/progressMode";
import { loadPublicFrame, loadTemplate, minimal, withLang } from "../helpers";

const path = "Quests_BP/scripts/";
async function fixture(withChapter: boolean, required = false) {
  const config = minimal();
  if (required) config.addonDependencyMode = "required";
  const quest = config.campaigns[0].quests[0];
  const { titleKey, descriptionKey } = quest;
  const gem = { id: "loot", type: "item" as const, itemId: "test:gem", count: 1 };
  if (withChapter) {
    quest.rewards = [gem];
    quest.conditions = [
      { type: "reach_dimension", id: "dim", dimensionId: "extra:world" },
      { type: "kill", id: "mob", entityId: "test:mob", count: 1 },
      { type: "nearby_block", id: "block", blockId: "test:ore", radius: 6, count: 1 },
    ];
    config.missingChapterPolicy = "blocked";
  }
  config.bounties = [bountyBoardSchema.parse({
    titleKey, icon: "book", reroll: { cost: { type: "xp", unit: "levels", amount: 0 } },
    pools: [{ id: "pool", weight: 1, bounties: [{
      id: "offer", titleKey, descriptionKey, icon: "book", weight: 1,
      conditions: [{ id: "check", type: "checkmark" }], rewards: [gem],
    }] }],
  })];
  const version: [number, number, number] = [1, 0, 0];
  const packs = [{ name: "Mining", uuid: "bp", version },
    { name: "Textures", uuid: "rp", addon: { name: "Mining", version } }];
  const { files } = await buildPackFiles({
    ...withLang(config), config, identity: newIdentity(), template: loadTemplate(), loadFrame: loadPublicFrame, confirmOverLimit: true,
    importedResources: {
      "test:gem": { kind: "item", id: "test:gem", names: {}, packs },
      "test:ore": { kind: "block", id: "test:ore", names: {}, packs },
      "entity:test:mob": { kind: "entity", id: "test:mob", names: {}, packs },
      "dimension:extra:world": { kind: "dimension", id: "extra:world", names: {}, packs: [{ name: "Sky" }] },
    },
  });
  const read = (name: string) => new TextDecoder().decode(files.get(name));
  for (const name of files.keys()) if (name.startsWith(path) && name.endsWith(".js")) {
    expect(read(name).includes("@addons"), name).toBe(false);
    parse(read(name), { ecmaVersion: "latest", sourceType: "module" });
  }
  return { read, script: (name: string) => read(path + name + ".js") };
}

// Run the generated module graph, with only the stable Bedrock API mocked.
function boot(script: (name: string) => string, installed: boolean) {
  const lookup = () => vi.fn(() => installed ? {} : undefined);
  const getDimension = vi.fn(() => { if (!installed) throw Error("Unknown dimension"); return {}; });
  let load!: () => void;
  const api = {
    world: { getDimension, afterEvents: { worldLoad: { subscribe(callback: () => void) { load = callback; } } } },
    ItemTypes: { get: lookup() }, EntityTypes: { get: lookup() }, BlockTypes: { get: lookup() },
  };
  function run(name: string, deps: Record<string, unknown>, result: string) {
    const source = script(name).replace(/^import .*;$/gm, "").replace(/^export default /gm, "return ").replace(/^export /gm, "");
    return new Function(...Object.keys(deps), source + "\nreturn " + result)(...Object.values(deps));
  }
  const [bounty] = run("generated/bounty", {}, "null");
  const config = run("config/quests_config", { bounties: [bounty] }, "null");
  const installAddonChecks = run("generated/optionalAddons", api, "installAddonChecks");
  const campaigns = run("config/index", { config, installAddonChecks }, "campaigns");
  return { api, load, bounty, campaign: campaigns.get("trail") };
}

it("checks each distinct probe once per world, sharing lookups between chapters and bounties", async () => {
  const { read, script } = await fixture(true);
  const { api, load, campaign, bounty } = boot(script, false);
  expect(campaign.missingChapterPolicy).toBe("blocked");
  expect(api.ItemTypes.get).not.toHaveBeenCalled();
  expect(campaign.missingAddons("start").length).toBeGreaterThan(0);
  load();
  for (let i = 0; i < 5; i++) {
    expect(campaign.missingAddons("start")).toEqual(["Sky", "Mining · 1.0.0"]);
    expect(campaign.missingAddons("other")).toEqual([]);
    expect(bounty.missingAddons("offer")).toEqual(["Mining · 1.0.0"]);
  }
  for (const lookup of [api.ItemTypes.get, api.BlockTypes.get, api.EntityTypes.get, api.world.getDimension]) {
    expect(lookup).toHaveBeenCalledTimes(1);
  }
  expect(read("Quests_RP/texts/zh_CN.lang")).toContain("tzgq.ui.missing_addons=需要附属包：");
  expect(read("Quests_RP/texts/en_US.lang")).toContain("tzgq.ui.missing_addons=Requires add-ons:");
  const again = boot(script, true);
  again.load();
  expect(again.campaign.missingAddons("start")).toEqual([]);
  expect(again.bounty.missingAddons("offer")).toEqual([]);
});

it("supports bounty-only requirements and omits detection entirely in required mode", async () => {
  const optional = await fixture(false);
  const { load, bounty, campaign } = boot(optional.script, false);
  load();
  expect(bounty.missingAddons("offer")).toEqual(["Mining · 1.0.0"]);
  expect(campaign.missingAddons).toBeUndefined();
  expect(optional.read("Quests_RP/texts/en_US.lang")).not.toContain("tzgq.ui.missing_addons");
  const required = await fixture(true, true);
  expect(required.script("generated/optionalAddons")).toBe("");
  expect(required.script("config/quests_config")).not.toContain("Requirements");
  expect(required.script("progress/store")).not.toContain("missingAddons");
});
