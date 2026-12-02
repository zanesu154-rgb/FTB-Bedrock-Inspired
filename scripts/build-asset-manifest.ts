import fs from "node:fs";
import path from "node:path";

const root = path.resolve("public/assets/quests");
if (!fs.existsSync(root)) {
  console.error("缺少任务图素材目录，已停止。不要联网下载：");
  console.error(root);
  process.exit(1);
}
const files = fs.readdirSync(root).filter((name) => name.endsWith(".png") || name.endsWith(".json")).sort();
if (files.length !== 573) {
  console.error(`期望 573 项，实际 ${files.length}。目录：${root}`);
  process.exit(1);
}
const manifest = files.map((name) => ({
  sourcePath: name,
  role: roleOf(name),
  logicalName: name.replace(/\.(png|json)$/, ""),
}));
fs.mkdirSync(path.resolve("src/skin"), { recursive: true });
fs.writeFileSync(path.resolve("src/skin/asset-manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`wrote ${manifest.length} quest asset rows`);

function roleOf(name: string): string {
  if (name.startsWith("arrow_")) return "arrow";
  if (name.startsWith("background_")) return "frame";
  if (name.endsWith(".json")) return "nineslice";
  if (name.includes("hover")) return "hover";
  if (name.includes("uncollected") || name.includes("check")) return "badge";
  return "panel";
}
