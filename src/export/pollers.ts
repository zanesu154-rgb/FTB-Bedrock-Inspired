import { STRUCTURE_SCRIPT } from "./packVersions";

const root = "Quests_BP/scripts/conditions/";
const extensions = [
  { name: "nearby_block", path: root + "nearbyBlock.js", start: "startNearby" },
  { name: "nearby_energy", path: root + "nearbyEnergy.js", start: "startEnergy" },
  { name: "enchanted_item", path: root + "enchanted.js", start: "startEnchanted" },
  { name: "enter_structure", path: STRUCTURE_SCRIPT, start: "startStructurePolling" },
] as const;

export function pollerPlan(nearby_block: boolean, enter_structure: boolean, nearby_energy = false, enchanted_item = false) {
  const enabled = { nearby_block, nearby_energy, enchanted_item, enter_structure };
  const active = extensions.filter(entry => enabled[entry.name]);
  return {
    outputPath(path: string) {
      // Without extensions, ship the original module directly under its original name.
      if (!active.length && path === root + "poll.js") return;
      if (!active.length && path === root + "pollCore.js") return root + "poll.js";
      const extension = extensions.find(entry => entry.path === path);
      if (!extension || enabled[extension.name]) return path;
    },
    source: active.length ? [
      ...active.map(({ path, start }) => `import { ${start} } from "../conditions/${path.slice(root.length)}";`),
      "export function registerPollers(registerPoller) {",
      ...active.map(({ name, start }) => `  registerPoller("${name}", ${start});`),
      "}", "",
    ].join("\n") : undefined,
  };
}
