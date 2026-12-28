import { execSync } from "node:child_process";
import fs from "node:fs";
import JSZip from "jszip";
import { buildPackFiles } from "../src/export/mcaddon";
import { encodePNG } from "../src/export/png";
import { parseConfig } from "../src/schema/quest";
import { skinView, VANILLA_ICONS } from "../src/skin/vanilla-icons";
import { loadPublicFrame, loadTemplate } from "../tests/helpers";

const out = process.argv[2];
const version = Number(process.argv[3] ?? 1);
const identity = { name: "BTB 编辑测试", version: [0, 1, version] as [number, number, number],
  bpHeader: "6b0c3f7e-31a4-4c1e-9a55-0c1f5b7d2e01", bpData: "6b0c3f7e-31a4-4c1e-9a55-0c1f5b7d2e02", bpScript: "6b0c3f7e-31a4-4c1e-9a55-0c1f5b7d2e03",
  rpHeader: "6b0c3f7e-31a4-4c1e-9a55-0c1f5b7d2e04", rpModule: "6b0c3f7e-31a4-4c1e-9a55-0c1f5b7d2e05" };
const texts: Record<string, string> = {};
const t = (key: string, value: string) => { texts[key] = value; return key; };
const quest = (id: string, x: number, y: number, title: string, about: string, icon: string, condition: object, deps: string[] = [], reward = "minecraft:bread") => ({
  id, chapterId: "start", pageId: "main", x, y, titleKey: t(`tzgq.campaign.edit.${id}`, title), descriptionKey: t(`tzgq.campaign.edit.${id}_desc`, about), icon, shape: "circle", deps, depMode: "all",
  conditions: [{ id: "goal", ...condition }], rewards: [{ id: "gift", type: "item", itemId: reward, count: 3 }],
});
const config = parseConfig({
  schemaVersion: 2,
  campaigns: [{
    id: "edit", titleKey: t("tzgq.campaign.edit.title", "编辑测试"), progressMode: "solo",
    chapters: [{ id: "start", titleKey: t("tzgq.campaign.edit.start", "测试章节"), icon: "minecraft:book", order: 1, pages: [{ id: "main", width: 240, height: 120 }] }],
    quests: [
      quest("stone", 40, 60, "收集圆石", "点右上角的「编辑」来改这个任务。", "minecraft:cobblestone", { type: "collect", itemId: "minecraft:cobblestone", count: 16 }),
      quest("dig", 100, 60, "挖泥土", "也可以改成别的方块。", "minecraft:dirt", { type: "break_block", blockId: "minecraft:dirt", count: 5 }, ["stone"], "minecraft:apple"),
      quest("fight", 160, 60, "打僵尸", "也可以改成别的生物。", "minecraft:iron_sword", { type: "kill", entityId: "minecraft:zombie", count: 3 }, ["dig"], "minecraft:emerald"),
    ],
  }],
});
const lang = Object.fromEntries(["zh_CN", "en_US"].map(locale => [locale, { ...texts }]));

const files = (dir: string) => execSync(`git -C /tmp/bs ls-tree --name-only HEAD resource_pack/textures/${dir}/`).toString().split("\n")
  .flatMap(path => /\/([a-z0-9_]+)\.png$/.exec(path)?.[1] ?? []);
const icons: Record<string, string> = {};
for (const dir of ["blocks", "items"]) for (const name of files(dir)) icons[`minecraft:${name}`] = `textures/${dir}/${name}`;
for (const name of files("items/spawn_eggs")) if (name.startsWith("spawn_egg_")) icons[`minecraft:${name.slice(10)}_spawn_egg`] = `textures/items/spawn_eggs/${name}`;
Object.assign(icons, VANILLA_ICONS);

const template = loadTemplate();
const encode = (value: string) => new TextEncoder().encode(value);
template.set("Quests_BP/scripts/edit/index.js", encode(fs.readFileSync("proto/edit.js", "utf8")));
template.set("Quests_BP/scripts/edit/data.js", encode(`export const PACK = ${JSON.stringify(identity.rpHeader)};\nexport const ICONS = ${JSON.stringify(icons)};\n`));
const { files: built } = await buildPackFiles({ config, lang, identity, template, loadFrame: loadPublicFrame, skin: skinView("adrift"), confirmOverLimit: true, bookTarget: { kind: "full" }, siteLocale: "zh_CN" });
const text = (path: string) => new TextDecoder().decode(built.get(path));

for (const path of ["Quests_BP/manifest.json", "Quests_RP/manifest.json"]) {
  const manifest = JSON.parse(text(path));
  manifest.header.min_engine_version = [1, 26, 50];
  for (const entry of manifest.dependencies ?? []) {
    if (entry.module_name === "@minecraft/server") entry.version = "2.10.0";
    if (entry.module_name === "@minecraft/server-ui") entry.version = "2.2.0";
  }
  built.set(path, encode(JSON.stringify(manifest, null, 2)));
}
for (const path of built.keys()) if (/^Quests_RP\/texts\/\w+\.lang$/.test(path)) built.set(path, encode(`${text(path).trimEnd()}\ntzgq.ui.edit=编辑\ntzgq.edit.collect=收集 %1 x §e%2§r\ntzgq.edit.break_block=破坏 %1 x §e%2§r\ntzgq.edit.kill=击杀 %1 x §e%2§r\ntzgq.edit.reward=奖励 %1 x §e%2§r\n`));
/** Two font pages: every byte as eight dots, and the markers at both ends of a row. */
const page = (draw: (code: number, x: number, y: number) => number[] | undefined) => {
  // Eight pixels are as tall as the letters. Sixteen would run into the next line.
  const rgba = new Uint8Array(128 * 128 * 4);
  for (let code = 0; code < 256; code++) for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    const color = draw(code, x, y);
    if (color) rgba.set([...color, 255], (((code >> 4) * 8 + y) * 128 + (code & 15) * 8 + x) * 4);
  }
  return new Uint8Array(encodePNG(rgba, 128, 128));
};
for (const name of ["ED", "E2"]) built.set(`Quests_RP/font/glyph_${name}.png`, page((code, x, y) => code >> ((y >> 1) * 2 + (x >> 2)) & 1 ? [255, 255, 255] : [0, 0, 0]));
for (const name of ["EE", "E3"]) built.set(`Quests_RP/font/glyph_${name}.png`, page(code => code === 0 ? [255, 0, 0] : code === 1 ? [0, 0, 255] : undefined));

const zip = new JSZip();
for (const [path, bytes] of built) zip.file(path, bytes);
fs.writeFileSync(out, await zip.generateAsync({ type: "uint8array", compression: "DEFLATE" }));
console.log(out, built.size, text("Quests_BP/manifest.json").slice(0, 900));
