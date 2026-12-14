import { expandTechnical } from "./i18n-quality.mjs";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { basename, dirname } from "node:path";
import { parse } from "csv-parse/sync";
import { checkDictionary, columns, current, dictionary, english, fingerprint, issue, metadata, read, records, normalizeStatus, targets, unprotect } from "./i18n-review-data.mjs";

function load(path) {
  let text = new TextDecoder("utf-8", { fatal: true }).decode(readFileSync(path));
  text = text.replace(/^sep=[;,]\r?\n/i, "");
  const delimiter = text.split(/\r?\n/, 1)[0].includes(";") ? ";" : ",";
  const rows = parse(text, {
    delimiter, skip_empty_lines: true,
    columns(header) {
      const names = header.map(name => name.trim());
      if (new Set(names).size !== names.length || !columns.every(name => names.includes(name))) {
        throw Error("表头缺列或重复");
      }
      return names;
    },
  });
  if (!rows.length) throw Error("没有校对行");
  const ids = new Set(rows.flatMap(row => [row.target, row.target_locale]).filter(Boolean));
  const fileId = basename(path).replace(/\.csv$/i, "");
  if (!ids.size || /^[a-z]{2}_[A-Z]{2}$/.test(fileId)) ids.add(fileId);
  const [id] = ids;
  if (ids.size !== 1 || !targets.includes(id)) throw Error("目标语言不支持或不一致");
  for (const row of rows) {
    for (const column of columns) row[column] = unprotect(column, row[column]);
  }
  return { id, rows };
}

function save(path, text) {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = path + "." + process.pid + ".tmp";
  writeFileSync(tmp, text);
  renameSync(tmp, path);
}

function apply(path, write) {
  const { id, rows } = load(path);
  const table = read(dictionary(id));
  const reviews = records(id);
  const seen = new Set();
  const changed = new Set();
  const counts = { 新增: 0, 修改: 0, 未变: 0, 有问题: 0, 跳过: 0 };
  for (const row of rows) {
    const { key, translation, reviewer, notes, source_fingerprint } = row;
    const status = normalizeStatus(row.status);
    const reject = (reason, category = "有问题") => {
      counts[category]++;
      console.log(key, reason);
    };
    if (seen.has(key)) { reject("重复键"); continue; }
    seen.add(key);
    if (!Object.hasOwn(english, key)) { reject("未知键"); continue; }
    if (source_fingerprint !== fingerprint(key)) { reject("英文已变更", "跳过"); continue; }
    if (row.english !== english[key]) { reject("英文列被修改"); continue; }
    const problem = issue(key, translation, id);
    if (problem || !status) { reject(problem ?? "状态无效"); continue; }
    const previous = reviews[key];
    if (current(previous, key, table[key]) && previous.status === "approved" && status === "pending") {
      reject("保留已批准译文", "跳过");
      continue;
    }
    if (table[key] === translation) counts.未变++;
    else {
      if (table[key]?.trim()) counts.修改++;
      else counts.新增++;
      table[key] = translation;
      changed.add(key);
    }
    reviews[key] = { source_fingerprint, translation, status, reviewer, notes };
  }
  console.log(id, "预览", Object.entries(counts).map(([label, n]) => label + " " + n).join("，"));
  if (counts.有问题) throw Error("请修复有问题的行，未写入");
  if (!write || counts.跳过 === rows.length) return;

  checkDictionary(table, id);
  // Fixed game strings are also checked against their resource-pack copies.
  const template = `public/template/Quests_RP/texts/${id}.lang`;
  if (existsSync(template)) {
    const original = readFileSync(template, "utf8");
    const updated = original.replace(/^([^=\r\n]+)=.*$/gm, (line, key) =>
      changed.has(key) ? key + "=" + expandTechnical(table[key]) : line);
    if (original !== updated) save(template, updated);
  }
  if (changed.size) save(dictionary(id), JSON.stringify(table, null, 2) + "\n");
  save(metadata(id), JSON.stringify(reviews, null, 2) + "\n");
  checkDictionary(read(dictionary(id)), id);
  console.log("已写入，词典完整性检查通过");
}

try {
  const args = process.argv.slice(2);
  const paths = args.filter(arg => arg !== "--write");
  if (paths.length !== 1 || paths[0].startsWith("--")) throw Error("node scripts/i18n-apply.mjs <csv> [--write]");
  apply(paths[0], args.includes("--write"));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
