import { addonScript } from "../../src/export/addonRuntime";
import ts from "typescript";
import { expect, it } from "vitest";
import { editScript, buildPackFiles, tameScript, toolScript, exclusiveScript } from "../../src/export/mcaddon";
import { resolveScriptImport } from "../../src/export/selfCheck";
import { newIdentity } from "../../src/store/progressMode";
import { context, loadPublicFrame, loadSampleConfig, loadTemplate } from "../helpers";

const root = "Quests_BP/scripts/";
const poll = root + "conditions/poll.js";
const core = root + "conditions/pollCore.js";
const generated = root + "generated/pollers.js";
const nearby = root + "conditions/nearbyBlock.js";
const structures = root + "conditions/structures.js";

// Run the exported entry point and its real registry. Only the engine and
// unrelated game services are stubbed. Attribute intervals to the calling file.
function loadPolling(files: Map<string, Uint8Array>, starts: string[]) {
  function load(path: string) {
    const source = files.get(path);
    if (!source) throw Error("Missing module: " + path);
    const { outputText } = ts.transpileModule(new TextDecoder().decode(source), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    });
    const exports: Record<string, unknown> = {};
    const require = (id: string): unknown => {
      if (id === "@minecraft/server") return { system: {
        runInterval: (_callback: unknown, period: number) => starts.push(path + ":" + period),
      } };
      if (id === "../config/index.js") return { campaigns: new Map() };
      const imported = resolveScriptImport(path, id);
      return [core, generated, nearby, structures].includes(imported) ? load(imported) : {};
    };
    new Function("exports", "require", outputText)(exports, require);
    return exports;
  }
  return load(poll).startPolling as () => void;
}

it.each([
  [false, false], [true, false], [false, true], [true, true],
])("ships and starts only selected pollers (nearby %s, structures %s)", async (blocks, ruins) => {
  const config = loadSampleConfig();
  const quest = config.campaigns[0].quests[0];
  if (blocks) quest.conditions.push({ id: "near", type: "nearby_block", blockId: "minecraft:stone", count: 1, radius: 6 });
  if (ruins) quest.conditions.push({ id: "visit", type: "enter_structure", structureId: "ms:ruin", radius: 32 });
  const template = loadTemplate();
  const { files } = await buildPackFiles({ config, ...context(), template, identity: newIdentity(),
    loadFrame: loadPublicFrame, confirmOverLimit: true, importedResources: {
      "structure:ms:ruin": { kind: "structure", id: "ms:ruin", names: {}, packs: [{ name: "Ruins" }],
        placement: { salt: 8, spacing: 24, separation: 8, spread_type: "linear", dimensionId: "minecraft:overworld" } },
    },
  });
  const extended = blocks || ruins;
  expect(files.has(generated)).toBe(extended);
  expect(files.has(core)).toBe(extended);
  expect(files.has(nearby)).toBe(blocks);
  expect(files.has(structures)).toBe(ruins);
  const entry = new TextDecoder().decode(files.get(root + "main.js"));
  expect(entry).toBe(editScript(toolScript(tameScript(new TextDecoder().decode(template.get(root + "main.js")), false), false), false));
  expect(entry).not.toContain("playerInteractWithBlock");
  const source = new TextDecoder().decode(template.get(extended ? poll : core));
  expect(new TextDecoder().decode(files.get(poll))).toBe(exclusiveScript(addonScript(source, ruins), false));
  const starts: string[] = [];
  const start = loadPolling(files, starts);
  expect(starts).toEqual([]);
  start();
  if (extended) start(); // Re-entering the dispatcher must not schedule duplicate intervals.
  expect(starts).toEqual([
    (extended ? core : poll) + ":1",
    ...(blocks ? [nearby + ":1"] : []),
    ...(ruins ? [structures + ":60"] : []),
  ]);
});

it("ships the energy poller only for books that use it", async () => {
  const energy = root + "conditions/nearbyEnergy.js";
  const build = async (used: boolean) => {
    const config = loadSampleConfig();
    if (used) config.campaigns[0].quests[0].conditions.push({ id: "power", type: "nearby_energy", target: "battery", amount: 64000, radius: 8 });
    return (await buildPackFiles({ config, ...context(), template: loadTemplate(), identity: newIdentity(), loadFrame: loadPublicFrame, confirmOverLimit: true })).files;
  };
  expect((await build(false)).has(energy)).toBe(false);
  const files = await build(true);
  expect(files.has(energy)).toBe(true);
  expect(files.has(nearby)).toBe(false);
  expect(new TextDecoder().decode(files.get(generated))).toContain('registerPoller("nearby_energy", startEnergy)');
});

it("ships the enchantment check only for books that use it", async () => {
  const enchanted = root + "conditions/enchanted.js";
  const build = async (used: boolean) => {
    const config = loadSampleConfig();
    if (used) config.campaigns[0].quests[0].conditions.push({ id: "magic", type: "enchanted_item", target: "weapon", enchantments: [{ id: "minecraft:sharpness", level: 1 }], count: 1 });
    return (await buildPackFiles({ config, ...context(), template: loadTemplate(), identity: newIdentity(), loadFrame: loadPublicFrame, confirmOverLimit: true })).files;
  };
  expect((await build(false)).has(enchanted)).toBe(false);
  const files = await build(true);
  expect(files.has(enchanted)).toBe(true);
  expect(new TextDecoder().decode(files.get(generated))).toContain('registerPoller("enchanted_item", startEnchanted)');
});
