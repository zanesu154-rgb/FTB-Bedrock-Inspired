import { readFile, writeFile } from "node:fs/promises";
import JSZip from "jszip";
import { selfCheck } from "../../src/export/selfCheck";
import { DETAIL_MARKER, detailPanel } from "./panel";

const [input, output] = process.argv.slice(2);
if (!input || !output) throw Error("Usage: tsx scripts/detail-prototype/build.ts sample.mcaddon prototype.mcaddon");

const source = await JSZip.loadAsync(await readFile(input), { checkCRC32: true });
const files = new Map<string, Uint8Array>();
for (const path in source.files) {
  const entry = source.files[path];
  if (!entry.dir) files.set(path, await entry.async("uint8array"));
}
const text = (path: string) => {
  const bytes = files.get(path);
  if (!bytes) throw Error(`Baseline missing ${path}`);
  return new TextDecoder().decode(bytes);
};
const put = (path: string, value: string) => files.set(path, new TextEncoder().encode(value));
const putJson = (path: string, value: unknown) => put(path, JSON.stringify(value, null, 2) + "\n");

const generated = text("Quests_BP/scripts/generated/layout.js");
const layout = JSON.parse(JSON.parse(generated.slice(generated.indexOf("JSON.parse(") + 11, generated.lastIndexOf(")"))));
if (!layout.trail?.start?.route?.actions?.some((action: { kind: string; id: string }) => action.kind === "quest" && action.id === "ready")) {
  throw Error("Baseline must contain the built-in route/ready task");
}
const prototypePage = layout.trail.start.route;
if (prototypePage.actions.length + prototypePage.edges.length >= 16) {
  throw Error("Prototype slots overlap its graph slots");
}

const chestUi = "Quests_RP/ui/chest_screen.json";
const ui = JSON.parse(text(chestUi));
const controls = ui.tzgq_quest_book.controls[0].tzgq_data.controls;
if (controls.some((group: Record<string, unknown>) => group.tzgq_detail_prototype)) throw Error("Baseline already patched");
for (const group of controls) {
  for (const [name, route] of Object.entries(group) as [string, { bindings?: unknown[] }][]) {
    if (!name.startsWith("tzgq_page_")) continue;
    route.bindings?.push({
      binding_type: "view", target_property_name: "#enabled",
      source_property_name: `((#hover_text - '${DETAIL_MARKER}') = #hover_text)`,
    });
  }
}
controls.push({ tzgq_detail_prototype: detailPanel });
putJson(chestUi, ui);

const chestPath = "Quests_BP/scripts/ui/chest.js";
let chest = text(chestPath);
function replace(before: string, after: string) {
  if (chest.split(before).length !== 2) throw Error(`Baseline chest.js patch did not match: ${before}`);
  chest = chest.replace(before, after);
}
replace('import { chestSlots } from "./chestSlots.js";', 'import { chestSlots } from "./chestSlots.js";\nimport { isPrototypeTask, pollDetail, writeDetail } from "./detailPrototype.js";');
replace('  if (action.kind === "quest") {', `  if (isPrototypeTask(view, action)) {
    view.prototypePage = view.container.getItem(0);
    writeDetail(view, ItemStack, BUTTON);
    return;
  }
  if (action.kind === "quest") {`);
replace("          if (view.open) {", "          if (view.open && !pollDetail(view, ItemStack, BUTTON, clearButtons)) {");
put(chestPath, chest);
const runtime = await readFile(new URL("./runtime.js", import.meta.url), "utf8");
if (!runtime.includes(`export const DETAIL_MARKER = ${JSON.stringify(DETAIL_MARKER)};`)) {
  throw Error("Prototype runtime and panel use different markers");
}
put("Quests_BP/scripts/ui/detailPrototype.js", runtime);

const strings = {
  en_US: ["Prototype — Set Out", "Task goal", "Task reward", "Ready", "Claimed", "Claim (test)", "Back", "3/10", "4/10"],
  zh_CN: ["原型 — 准备出发", "任务目标", "任务奖励", "可领取", "已领取", "领取（测试）", "返回", "3/10", "4/10"],
};
const labels = ["title", "goal", "reward", "ready", "claimed", "claim", "back", "progress_0", "progress_1"];
for (const [locale, localized] of Object.entries(strings)) {
  const lang = `Quests_RP/texts/${locale}.lang`;
  put(lang, text(lang) + "\n" + labels.map((label, i) => `tzgq.prototype.${label}=${localized[i]}`).join("\n") + "\n");
}

const bpPath = "Quests_BP/manifest.json";
const rpPath = "Quests_RP/manifest.json";
const bp = JSON.parse(text(bpPath));
const rp = JSON.parse(text(rpPath));
const oldRpId = rp.header.uuid;
for (const [pack, ids] of [
  [bp, ["62b48004-4889-49c0-836d-ddaf219bfbe7", "70812584-26bc-4bd2-b689-efc4f92dbc90", "faac2f84-bb79-4ba3-afc3-d64be6b5f343"]],
  [rp, ["0b28b534-64e8-47fd-9395-6dd09e29d8e8", "9c59afb4-49d5-4862-864e-7df7fa6544fa"]],
] as const) {
  pack.header.name = "TZGQ Chest Detail Prototype";
  pack.header.uuid = ids[0];
  pack.header.version = [1, 0, 3];
  pack.modules.forEach((module: { uuid: string; version: number[] }, i: number) => {
    module.uuid = ids[i + 1];
    module.version = [1, 0, 3];
  });
}
Object.assign(bp.dependencies.find((dep: { uuid?: string }) => dep.uuid === oldRpId), { uuid: rp.header.uuid, version: [1, 0, 3] });
putJson(bpPath, bp);
putJson(rpPath, rp);

const required = [...files.keys()].filter(path => path.startsWith("Quests_RP/textures/tzgq/") && path.endsWith(".png"))
  .map(path => path.slice("Quests_RP/".length));
const errors = selfCheck(files, required);
if (errors.length) throw Error(errors.join("\n"));

const target = new JSZip();
for (const [name, bytes] of files) target.file(name, bytes, { date: new Date("1980-01-01T00:00:00Z"), createFolders: false });
await writeFile(output, await target.generateAsync({ type: "uint8array", compression: "DEFLATE", compressionOptions: { level: 6 } }));
console.log(output);
