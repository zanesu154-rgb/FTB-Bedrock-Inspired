import { transform } from "esbuild";
import { expect, it } from "vitest";
import { context, loadPublicFrame, loadSampleConfig, loadTemplate } from "../helpers";
import { buildPackFiles } from "../../src/export/mcaddon";
import { newIdentity } from "../../src/store/progressMode";

const text = (bytes?: Uint8Array) => new TextDecoder().decode(bytes);
async function build(editing: boolean) {
  const config = { ...loadSampleConfig(), ...(editing ? { ingameEditing: true as const } : {}) };
  return (await buildPackFiles({ config, ...context(), template: loadTemplate(), loadFrame: loadPublicFrame, identity: newIdentity() })).files;
}
const versions = (files: Map<string, Uint8Array>) => {
  const [bp, rp] = ["BP", "RP"].map(pack => JSON.parse(text(files.get(`Quests_${pack}/manifest.json`))));
  return [bp.header.min_engine_version, rp.header.min_engine_version,
    ...bp.dependencies.filter((entry: { module_name?: string }) => entry.module_name).map((entry: { version: string }) => entry.version)];
};

it("ships the editing scripts, and asks for the newer game, only when the project wants them", async () => {
  const [off, on] = [await build(false), await build(true)];
  expect(versions(off)).toEqual([[1, 26, 0], [1, 26, 0], "2.4.0", "2.0.0"]);
  expect(versions(on)).toEqual([[1, 26, 50], [1, 26, 50], "2.10.0", "2.2.0"]);
  const scripts = [...on.keys()].filter(path => path.startsWith("Quests_BP/scripts/"));
  expect(scripts.filter(path => !off.has(path))).toEqual(["Quests_BP/scripts/edit/index.js", "Quests_BP/scripts/edit/store.js"]);
  for (const path of [...off.keys()].filter(name => name.endsWith(".js"))) expect(text(off.get(path))).not.toMatch(/@edit|\bedited\b|settleEdited/);
  for (const path of scripts) {
    expect(text(on.get(path))).not.toContain("@edit");
    await transform(text(on.get(path)), { loader: "js", format: "esm" });
  }
  expect(text(on.get("Quests_BP/scripts/main.js"))).toContain("settlePlayer(player);");
});
