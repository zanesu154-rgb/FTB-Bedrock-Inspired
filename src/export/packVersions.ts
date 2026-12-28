// World seed access became stable in Bedrock 26.10 (@minecraft/server 2.6.0).
export const STRUCTURE_SCRIPT = "Quests_BP/scripts/conditions/structures.js";
/** Only in packs whose quests can be changed in the game. Its windows need Bedrock 26.50. */
export const EDIT_SCRIPTS = "Quests_BP/scripts/edit/";
export function packVersions(hasStructures: boolean, editing = false) {
  if (editing) return { engine: [1, 26, 50], server: "2.10.0", serverUi: "2.2.0" };
  return hasStructures
    ? { engine: [1, 26, 10], server: "2.6.0", serverUi: "2.0.0" }
    : { engine: [1, 26, 0], server: "2.4.0", serverUi: "2.0.0" };
}
