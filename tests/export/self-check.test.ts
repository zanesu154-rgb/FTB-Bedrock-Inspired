import { describe, expect, it } from "vitest";
import { buildPackFiles } from "../../src/export/mcaddon";
import { forbidden, importedSpecifiers, missingScriptImports, selfCheck } from "../../src/export/selfCheck";
import { newIdentity } from "../../src/store/progressMode";
import { context, loadPublicFrame, loadSampleConfig, loadTemplate } from "../helpers";

describe("self check", () => {
  it("does not treat minecraft: as raft:", () => {
    expect(forbidden("minecraft:oak_planks")).toEqual([]);
    expect(forbidden("raft:quest_book")).toContain("raft:");
  });

  it("reads static, multiline, and re-exported specifiers and ignores engine modules", () => {
    const source = `
      import { world } from "@minecraft/server";
      import {
        scopeFor
      } from "../progress/store.js";
      import config from "./quests_config.js";
      export { buildId } from "./generated/build.js";
      /** @type {import("@minecraft/server").Player} */
      export const layouts = JSON.parse("{\\"from\\":\\"ready\\"}");
    `;
    expect(importedSpecifiers(source)).toEqual([
      "@minecraft/server",
      "../progress/store.js",
      "./quests_config.js",
      "./generated/build.js",
      "@minecraft/server",
    ]);
  });

  it("rejects an export whose behavior pack is missing a script it imports", async () => {
    const { lang, skin } = context();
    const { files } = await buildPackFiles({
      config: loadSampleConfig(), lang, skin, identity: newIdentity(),
      template: loadTemplate(), loadFrame: loadPublicFrame,
    });
    expect(missingScriptImports(files)).toEqual([]);
    expect(files.has("Quests_BP/scripts/ui/toast.js")).toBe(true);
    files.delete("Quests_BP/scripts/ui/toast.js");
    const required = [...files.keys()].filter(path => path.startsWith("Quests_RP/textures/tzgq/") && path.endsWith(".png"))
      .map(path => path.slice("Quests_RP/".length));
    const problems = selfCheck(files, required);
    expect(problems).toContain("Quests_BP/scripts/main.js 引用了缺失脚本 ./ui/toast.js");
    expect(problems).toContain("Quests_BP/scripts/conditions/index.js 引用了缺失脚本 ../ui/toast.js");
  });
});
