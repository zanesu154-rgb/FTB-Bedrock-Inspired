import fs from "node:fs";
import path from "node:path";
import { buildPack } from "../../src/export/mcaddon";
import type { ScrollThroughExperiment } from "../../src/export/chestUi";
import { parseConfig } from "../../src/schema/quest";
import { sampleLang } from "../../src/schema/sample";
import { skinView } from "../../src/skin/vanilla-icons";
import type { ExportIdentity } from "../../src/store/progressMode";

type Variant = {
  mode: Exclude<ScrollThroughExperiment, "off">;
  fileName: string;
  packName: string;
  label: string;
  uuidPrefix: string;
};

const VARIANTS: Variant[] = [
  {
    mode: "a1",
    fileName: "scroll-proto-a1-listen-false.mcaddon",
    packName: "BTB Scroll Proto A1 (always_listen_to_input=false)",
    label: "方案 A1：always_listen_to_input = false",
    uuidPrefix: "63a10000-0000-4000-8000-0000000000",
  },
  {
    mode: "a2",
    fileName: "scroll-proto-a2-listen-pointer-false.mcaddon",
    packName: "BTB Scroll Proto A2 (listen=false, pointer=false)",
    label: "方案 A2：always_listen_to_input = false + always_handle_pointer = false",
    uuidPrefix: "63a20000-0000-4000-8000-0000000000",
  },
  {
    mode: "b",
    fileName: "scroll-proto-b-bind-enabled.mcaddon",
    packName: "BTB Scroll Proto B (#enabled=not |overlay|)",
    label: "方案 B：scroll_view 绑定 #enabled = (not hasTag('|overlay|'))",
    uuidPrefix: "63b00000-0000-4000-8000-0000000000",
  },
];

function loadTemplate(): Map<string, Uint8Array> {
  const root = path.resolve("public/template");
  const map = new Map<string, Uint8Array>();
  const walk = (dir: string) => {
    for (const name of fs.readdirSync(dir)) {
      const abs = path.join(dir, name);
      const rel = path.relative(root, abs).split(path.sep).join("/");
      if (rel === "manifest.json") continue;
      if (fs.statSync(abs).isDirectory()) walk(abs);
      else map.set(rel, new Uint8Array(fs.readFileSync(abs)));
    }
  };
  walk(root);
  return map;
}

async function loadPublicFrame(rel: string): Promise<Uint8Array> {
  return new Uint8Array(fs.readFileSync(path.resolve("public", rel)));
}

function makeIdentity(variant: Variant): ExportIdentity {
  const id = (suffix: string) => `${variant.uuidPrefix}${suffix}`;
  return {
    name: variant.packName,
    version: [1, 0, 0],
    bpHeader: id("01"),
    bpData: id("02"),
    bpScript: id("03"),
    rpHeader: id("04"),
    rpModule: id("05"),
  };
}

function makeTestProject(variant: Variant) {
  const rows = [
    { id: "q_row1", y: 40, deps: [] as string[] },
    { id: "q_row2", y: 140, deps: ["q_row1"] },
    { id: "q_row3", y: 240, deps: ["q_row2"] },
    { id: "q_row4", y: 340, deps: ["q_row3"] },
    { id: "q_row5", y: 440, deps: ["q_row4"] },
    { id: "q_row6", y: 540, deps: ["q_row5"] },
  ];
  const config = parseConfig({
    schemaVersion: 1,
    campaigns: [{
      id: "scroll_test",
      titleKey: "tzgq.campaign.scroll_test.title",
      progressMode: "solo",
      chapters: [{
        id: "tall",
        titleKey: "tzgq.campaign.scroll_test.tall",
        icon: "book",
        order: 1,
        pages: [{ id: "main", width: 320, height: 620, edges: [] }],
      }],
      quests: rows.map((row, index) => ({
        id: row.id,
        chapterId: "tall",
        pageId: "main",
        x: 120 + (index % 2 === 0 ? -40 : 40),
        y: row.y,
        titleKey: `tzgq.campaign.scroll_test.${row.id}`,
        descriptionKey: `tzgq.campaign.scroll_test.${row.id}_desc`,
        icon: "book",
        shape: "normal",
        deps: row.deps,
        depMode: "all",
        conditions: [{ id: "c1", type: "checkmark" }],
        rewards: [],
      })),
    }],
  });

  const longZh = Array.from({ length: 18 }, (_, i) =>
    `第 ${String(i + 1).padStart(2, "0")} 行：滚动穿透测试 ${variant.mode.toUpperCase()}，请滚动观察底图。`,
  ).join("\n");
  const longEn = Array.from({ length: 18 }, (_, i) =>
    `Line ${String(i + 1).padStart(2, "0")} [${variant.mode.toUpperCase()}]: Scroll here and check graph.`,
  ).join("\n");

  const lang = structuredClone(sampleLang);
  lang.zh_CN["tzgq.campaign.scroll_test.title"] = `滚动验证 ${variant.mode.toUpperCase()}`;
  lang.en_US["tzgq.campaign.scroll_test.title"] = `Scroll Test ${variant.mode.toUpperCase()}`;
  lang.zh_CN["tzgq.campaign.scroll_test.tall"] = "长图滚动页";
  lang.en_US["tzgq.campaign.scroll_test.tall"] = "Tall Scroll Page";
  rows.forEach((row, index) => {
    lang.zh_CN[`tzgq.campaign.scroll_test.${row.id}`] = `节点 ${index + 1} · y=${row.y}`;
    lang.en_US[`tzgq.campaign.scroll_test.${row.id}`] = `Node ${index + 1} · y=${row.y}`;
    lang.zh_CN[`tzgq.campaign.scroll_test.${row.id}_desc`] = longZh;
    lang.en_US[`tzgq.campaign.scroll_test.${row.id}_desc`] = longEn;
  });

  return { config, lang };
}

const outDir = path.resolve(process.argv[2] ?? "dist/scroll-through-prototype");
fs.mkdirSync(outDir, { recursive: true });
const template = loadTemplate();
const skin = skinView("btb");

for (const variant of VARIANTS) {
  const { config, lang } = makeTestProject(variant);
  const result = await buildPack({
    config,
    lang,
    skin,
    template,
    loadFrame: loadPublicFrame,
    identity: makeIdentity(variant),
    scrollThroughExperiment: variant.mode,
  });
  const target = path.join(outDir, variant.fileName);
  fs.writeFileSync(target, result.bytes);
  console.log(`[${variant.mode}] ${target} (${result.bytes.byteLength} bytes) — ${variant.label}`);
}
