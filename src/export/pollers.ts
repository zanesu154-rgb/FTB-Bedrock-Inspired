import { STRUCTURE_SCRIPT } from "./packVersions";

const root = "Quests_BP/scripts/conditions/";
const extensions = [
  { name: "nearby_block", path: root + "nearbyBlock.js", start: "startNearby" },
  { name: "nearby_energy", path: root + "nearbyEnergy.js", start: "startEnergy" },
  { name: "build_structure", path: root + "buildStructure.js", start: "startStructures" },
  { name: "active_multiblock", path: root + "multiblock.js", start: "startMultiblocks" },
  { name: "enchanted_item", path: root + "enchanted.js", start: "startEnchanted" },
  { name: "enter_structure", path: STRUCTURE_SCRIPT, start: "startStructurePolling" },
] as const;

/** The conditions that need a script of their own. The others are part of every pack. */
export type Polled = (typeof extensions)[number]["name"];

export function pollerPlan(used: ReadonlySet<string>) {
  const active = extensions.filter(entry => used.has(entry.name));
  return {
    outputPath(path: string) {
      // Without extensions, ship the original module directly under its original name.
      if (!active.length && path === root + "poll.js") return;
      if (!active.length && path === root + "pollCore.js") return root + "poll.js";
      const extension = extensions.find(entry => entry.path === path);
      if (!extension || used.has(extension.name)) return path;
    },
    source: active.length ? [
      ...active.map(({ path, start }) => `import { ${start} } from "../conditions/${path.slice(root.length)}";`),
      "export function registerPollers(registerPoller) {",
      ...active.map(({ name, start }) => `  registerPoller("${name}", ${start});`),
      "}", "",
    ].join("\n") : undefined,
  };
}
