import { isTechnical } from "./i18n-quality.mjs";
import { mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { columns, current, dictionary, english, fingerprint, protect, read, records, statuses, targets } from "./i18n-review-data.mjs";

const chinese = read(dictionary("zh_CN"));
const official = read("src/i18n/official-keys.json");
const registry = read("src/i18n/locales.json");
const keys = Object.keys(english).filter(key => !isTechnical(english[key]));
const directory = process.argv[2] ?? "docs/i18n";
mkdirSync(directory + "/review", { recursive: true });
const report = [`# Translation review / 翻译校对

## For reviewers

1. Download your language file below and open it as UTF-8 CSV. Keep its filename and header.
2. Compare **english** with **translation**. Edit **translation** directly. Use **context** and **term_refs** for guidance. **chinese** is optional reference. Keep placeholders such as %1, {name} and {dayClock} (fixed technical values), § formatting codes and spacing intact. Use a single line per translation.
3. Set **status** to **pending** (待校对), **approved** (已批准) or **rejected** (退回). Add your name in **reviewer** and explain any concerns in **notes**. To request a revision without replacing the current wording, keep the translation unchanged.
4. Save as UTF-8 CSV and send the file back to the author. Leave all other columns unchanged.

## 给校对者

下载下表中自己语言的文件，按 UTF-8 CSV 打开。对照 **english** 直接修改 **translation**，中文仅供参考。路径、命令等由程序填入，请保留 {dayClock} 等占位符、§ 格式码和空格，不在译文中换行。**status** 填 pending（待校对）、approved（已批准）或 rejected（退回）。导回时也接受中文状态，保存时统一转为英文。请在 **reviewer** 署名，在 **notes** 说明退回原因。只提意见时保留原译文。其他列、表头和文件名请保持不变，保存为 UTF-8 CSV 后交回作者。

| File / 文件 | Keys / 总数 | Pending / 待校对 | Approved / 已批准 | Rejected / 退回 | Missing / 缺失或空值 | Extra / 多余 | Same as English / 英文同文 |
|---|---:|---:|---:|---:|---:|---:|---:|`];

function quote(text) {
  return '"' + text.replaceAll('"', '""') + '"';
}
for (const id of targets) {
  const target = read(dictionary(id));
  const reviews = records(id);
  const counts = Object.fromEntries(statuses.map(status => [status, 0]));
  const rows = [columns.map(quote).join(",")];
  for (const key of keys) {
    const translation = target[key] ?? "";
    const review = reviews[key];
    const status = current(review, key, translation) ? review.status : "pending";
    counts[status]++;
    const term = official[key] ?? "";
    const origin = term ? (registry[id].source === "official" ? "bedrock-samples" : "英文回退") : "";
    const row = {
      key, context: key.split(".")[0], english: english[key], translation, status,
      reviewer: review?.reviewer ?? "", notes: review?.notes ?? origin,
      max_width: "", term_refs: term, chinese: chinese[key] ?? "", source_fingerprint: fingerprint(key),
    };
    rows.push(columns.map(column => quote(protect(column, row[column]))).join(","));
  }
  writeFileSync(directory + "/review/" + id + ".csv", "\uFEFF" + rows.join("\n") + "\n");
  const missing = keys.filter(key => !target[key]?.trim());
  const extra = Object.keys(target).filter(key => !Object.hasOwn(english, key));
  const same = keys.filter(key => target[key] === english[key]);
  report.push("| " + [`[${registry[id].label} (${id})](review/${id}.csv)`, keys.length,
    ...Object.values(counts), missing.length, extra.length, same.length].join(" | ") + " |");
}
report.push(`
## Author workflow / 作者导回

    node scripts/i18n-apply.mjs docs/i18n/review/ja_JP.csv
    node scripts/i18n-apply.mjs docs/i18n/review/ja_JP.csv --write
    node scripts/i18n-review.mjs

第一条只预览。第二条写入所有通过检查且未跳过的译文和校对状态。退回时如不希望替换译文，请只改备注和状态。游戏固定文字会同步到对应的 .lang 文件，提交前须逐文件比对导出包并按项目规则处理 parity 快照。英文已变更的行跳过。旧的待校对记录不会覆盖已批准译文。有问题时整批不写入。最后一条按最新词典和 src/i18n/review-status 下的校对记录重新生成表格。请先保留校对者交回的原文件。可用 node scripts/i18n-review.mjs /tmp/review 另存新批次。

六种语言的项目文案由大语言模型按英文原文重译，中文用于辅助消歧。未经人工批准的译文仍需校对，参见[术语约定和来源](../spec/i18n.md#6-术语和校对)。原版名称引用 Mojang bedrock-samples，键映射见 src/i18n/official-keys.json。越南语原版名称回退英文。英文同文统计包括缩写、标识符和英文回填，不能直接当作漏译数。`);
report.push("", "## Release notes / 更新说明", "");
for (const file of readdirSync("src/whatsNew").filter(name => name.endsWith(".json")).sort()) {
  const { version, items } = read("src/whatsNew/" + file);
  const missing = Object.keys(registry).filter(id => registry[id].published && !items[id]?.length);
  report.push("- " + version + " · Missing / 缺少翻译 " + (missing.join(", ") || "—"));
}
writeFileSync(directory + "/report.md", report.join("\n") + "\n");
