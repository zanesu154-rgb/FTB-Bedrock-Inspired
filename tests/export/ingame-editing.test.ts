import { transform } from "esbuild";
import { expect, it } from "vitest";
import { context, loadPublicFrame, loadSampleConfig, loadTemplate } from "../helpers";
import { buildPackFiles } from "../../src/export/mcaddon";
import { newIdentity } from "../../src/store/progressMode";

const text = (bytes?: Uint8Array) => new TextDecoder().decode(bytes);
async function build(editing: boolean, skin?: "journal") {
  const config = { ...loadSampleConfig(), ...(editing ? { ingameEditing: true as const } : {}) };
  const base = context();
  return (await buildPackFiles({ config, ...base, ...(skin ? { skin: { ...base.skin, id: skin } } : {}),
    resourceNames: { en_US: { "item/minecraft:stone": "Stone", "entity/minecraft:cow": "Cow" }, zh_CN: { "item/minecraft:stone": "\u77f3\u5934" } }, template: loadTemplate(), loadFrame: loadPublicFrame, identity: newIdentity() })).files;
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
  expect(scripts.filter(path => !off.has(path))).toEqual(["codePage", "codes", "deflate", "display", "index", "qr", "store", "text", "window"].map(name => `Quests_BP/scripts/edit/${name}.js`).concat("Quests_BP/scripts/generated/edit.js"));
  for (const path of [...off.keys()].filter(name => name.endsWith(".js"))) expect(text(off.get(path))).not.toMatch(/@edit|\bedited\b|settleEdited/);
  for (const path of scripts) {
    expect(text(on.get(path))).not.toContain("@edit");
    await transform(text(on.get(path)), { loader: "js", format: "esm" });
  }
  expect(text(on.get("Quests_BP/scripts/main.js"))).toContain("settlePlayer(player);");
});

it("brings the button, the words of the window and the names to search by", async () => {
  for (const skin of [undefined, "journal"] as const) {
    const [off, on] = [await build(false, skin), await build(true, skin)];
    const ui = "Quests_RP/ui/chest_screen.json", lang = "Quests_RP/texts/ja_JP.lang";
    expect(text(off.get(ui))).not.toContain("|edit|");
    expect(text(on.get(ui))).toContain("|edit|");
    expect(text(off.get(lang))).not.toMatch(/tzgq\.ui\.edit|\.plain=/);
    expect(text(on.get(lang))).toMatch(/^tzgq\.ui\.edit_save=/m);
    const plain = [...text(on.get(lang)).matchAll(/^.*\.plain=(.*)$/gm)].map(match => match[1]);
    expect(plain.length).toBeGreaterThan(10);
    expect(plain.join("")).not.toMatch(/\u00a7|\\n/);
  }
  const data = text((await build(true)).get("Quests_BP/scripts/generated/edit.js"));
  expect(data).toContain('"stone":"stone\\n\u77f3\u5934"');
  expect(data).toContain('"cow":"cow"');
  expect(data).toContain("export const questTexts = {\"en_US\":{\"trail\"");
});
