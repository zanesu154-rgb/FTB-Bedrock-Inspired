import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";

const read = file => JSON.parse(readFileSync("src/i18n/" + file + ".json", "utf8"));
const source = read("messages/zh_CN");
const english = read("messages/en_US");
const official = read("official-keys");
const keys = Object.keys(source);
const directory = process.argv[2] ?? "docs/i18n";
mkdirSync(directory, { recursive: true });
const rows = [["key","source_locale","source","target_locale","translation","source_fingerprint","layer","context","max_width","term_refs","status","reviewer","notes"]];
const report = [
  "# 阶段 B 译文差异",
  "",
  "以简体中文为基准，使用对齐的英文和 NLLB-200 distilled 600M 生成初稿，再按[术语约定和来源](../spec/i18n.md#6-术语和校对)调整。仓库不含模型。原版名称引用 Mojang bedrock-samples，见 src/i18n/official-keys.json。未获授权的越南语名称未收录，原版名称回退英文。",
  "",
  "英文同文计数包含缩写、标识符和显式英文回填，不能直接当作漏译数。下表只统计静态词典，不含作者项目。使用 node scripts/i18n-review.mjs /tmp/review 另存新一批，按键、目标语言和原文指纹核对，保留已批准的校对记录。",
  "",
  "| 语言 | 总键数 | 缺失或空值 | 多余 | 需运行时回退 | 与英文相同 | 待校对 |",
  "|---|---:|---:|---:|---:|---:|---:|",
];
for (const [id, entry] of Object.entries(read("locales"))) {
  if (!entry.published || ["zh_CN","en_US"].includes(id)) continue;
  const target = read("messages/" + id);
  const missing = keys.filter(key => !target[key]?.trim());
  const extra = Object.keys(target).filter(key => !Object.hasOwn(source, key));
  const same = keys.filter(key => target[key] === english[key]);
  report.push(`| ${id} | ${Object.keys(target).length} | ${missing.length} | ${extra.length} | ${missing.length} | ${same.length} | ${keys.length} |`);
  for (const key of keys) {
    const value = source[key].replace(/\r\n?/g, "\n");
    const fingerprint = createHash("sha256").update(JSON.stringify([key, "zh_CN", value])).digest("hex");
    const ref = official[key];
    const notes = ref ? entry.source === "official" ? "bedrock-samples" : "英文回退" : "";
    rows.push([key, "zh_CN", value, id, target[key] ?? "", "sha256:" + fingerprint,
      /^(tzgq|ba|game)\./.test(key) ? "2" : "1", key.split(".")[0], "", ref ?? "", "待校对", "", notes]);
  }
}
function quote(value) {
  const escaped = /^('|\s*[=+@-]|\d)/.test(value) ? "'" + value : value;
  return '"' + escaped.replaceAll('"', '""') + '"';
}
writeFileSync(directory + "/review.csv", "\uFEFF" + rows.map(row => row.map(quote).join(",")).join("\n") + "\n");
writeFileSync(directory + "/report.md", report.join("\n") + "\n");
