// World seed access became stable in Bedrock 26.10 (@minecraft/server 2.6.0).
export const STRUCTURE_SCRIPT = "Quests_BP/scripts/conditions/structures.js";
export function packVersions(hasStructures: boolean) {
  return hasStructures
    ? { engine: [1, 26, 10], server: "2.6.0" }
    : { engine: [1, 26, 0], server: "2.4.0" };
}
