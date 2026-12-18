import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parse } from "csv-parse/sync";
import { afterEach, beforeEach, expect, it } from "vitest";

let cwd: string;
const file = "docs/i18n/review/ja_JP.csv";
const dict = "src/i18n/messages/ja_JP.json";
const state = "src/i18n/review-status/ja_JP.json";
const template = "public/template/Quests_RP/texts/ja_JP.lang";
const read = (path: string) => readFileSync(join(cwd, path), "utf8");
const save = (path: string, text: string) => writeFileSync(join(cwd, path), text);
function run(script: string, args: string[] = [], success = true) {
  const result = spawnSync(process.execPath, [resolve("scripts/i18n-" + script + ".mjs"), ...args], { cwd, encoding: "utf8" });
  expect(result.status, result.stdout + result.stderr).toBe(success ? 0 : 1);
  return result.stdout + result.stderr;
}
type Row = Record<string, string>;
const rows = (): Row[] => parse(read(file), { columns: true, bom: true });
function excel(entries: Row[], path = file) {
  const fields = Object.keys(entries[0]);
  const quote = (v: string) => '"' + v.replaceAll('"', '""') + '"';
  save(path, [fields, ...entries.map(row => fields.map(key => row[key]))]
    .map(values => values.map(quote).join(";")).join("\r\n") + "\r\n");
}

beforeEach(() => {
  cwd = mkdtempSync(join(tmpdir(), "review-"));
  for (const path of ["src/whatsNew", "src/i18n/messages", "src/i18n/official-keys.json", "src/i18n/locales.json", template]) {
    cpSync(path, join(cwd, path), { recursive: true });
  }
  run("review");
});
afterEach(() => rmSync(cwd, { recursive: true, force: true }));

it("round-trips every generated file without changing dictionaries", () => {
  const registry = JSON.parse(read("src/i18n/locales.json"));
  expect(read(file).charCodeAt(0)).toBe(0xfeff);
  expect(Object.keys(rows()[0])).toEqual("key context english translation status reviewer notes max_width term_refs chinese source_fingerprint".split(" "));
  for (const id of Object.keys(registry).filter(id => registry[id].published && !["zh_CN","en_US"].includes(id))) {
    const path = file.replace("ja_JP", id);
    const target = dict.replace("ja_JP", id);
    const original = read(target);
    expect(read("docs/i18n/report.md")).toContain("review/" + id + ".csv");
    expect(run("apply", [path, "--write"])).toContain("有问题 0，跳过 0");
    expect(read(target)).toBe(original);
  }
});

it("previews without writing, accepts Excel quoting and reordered parameters, and preserves review state", () => {
  const original = read(dict);
  const [first, second] = rows();
  const game = rows().find(row => row.key === "tzgq.ui.collect")!;
  expect(game.source_fingerprint).toBe("sha256:" + createHash("sha256").update(JSON.stringify([game.key,"en_US",game.english])).digest("hex"));
  Object.assign(first, { translation: '変更;"一"', status: "已批准", reviewer: "A", notes: "=1+1" });
  second.translation = "変更二";
  game.translation = "§e%1§r × %2";
  excel([first, second, game]);
  expect(run("apply", [file])).toContain("修改 3");
  expect(read(dict)).toBe(original);
  expect(existsSync(join(cwd, state))).toBe(false);
  run("apply", [file, "--write"]);
  expect(JSON.parse(read(dict))).toEqual({ ...JSON.parse(original), [first.key]: first.translation,
    [second.key]: second.translation, [game.key]: game.translation });
  expect(read(template)).toContain(game.key + "=" + game.translation);
  expect(JSON.parse(read(state))[first.key].status).toBe("approved");
  run("review");
  expect(rows()[0]).toMatchObject({ status: "approved", reviewer: "A", notes: "'=1+1" });
  expect(run("apply", [file, "--write"])).toContain("修改 0");
  expect(JSON.parse(read(state))[first.key].notes).toBe("=1+1");
});

it("rejects invalid rows without partially writing a batch", () => {
  const original = read(dict);
  const [a,b,c,d,e,f] = rows();
  const game = rows().find(row => row.key === "tzgq.ui.collect")!;
  excel([{ ...a, translation: "ok" }, { ...b, key: "unknown" }, { ...c, translation: "bad\nline" },
    { ...d, translation: "bad\0value" }, { ...e, translation: "{extra}" },
    { ...f, translation: "§" }, { ...game, translation: "§e%1§x %2" }, a]);
  const output = run("apply", [file, "--write"], false);
  for (const problem of ["有问题 7", "占位符", "未知键", "格式码", "重复键", "非法字符"]) expect(output).toContain(problem);
  expect(read(dict)).toBe(original);
  expect(existsSync(join(cwd, state))).toBe(false);
});

it("skips changed English, detects an explicit locale and resets stale approval", () => {
  const [a,b] = rows();
  a.status = "已批准";
  excel([a]);
  run("apply", [file, "--write"]);
  const source = dict.replace("ja_JP","en_US");
  save(source, JSON.stringify({ ...JSON.parse(read(source)), [a.key]: "Updated" }));
  excel([{ ...a, target_locale: "ja_JP", translation: "obsolete" },
    { ...b, target_locale: "ja_JP", translation: "変更" }], "edited.csv");
  expect(run("apply", ["edited.csv", "--write"])).toContain("英文已变更");
  expect(JSON.parse(read(dict))[a.key]).toBe(a.translation);
  expect(JSON.parse(read(dict))[b.key]).toBe("変更");
  run("review");
  expect(rows()[0].status).toBe("pending");
});

it("repairs a missing translation, protects approved text and rejects mismatched locales", () => {
  const [row] = rows();
  const table = JSON.parse(read(dict));
  delete table[row.key];
  save(dict, JSON.stringify(table));
  excel([{ ...row, target: "ru_RU" }]);
  expect(run("apply", [file, "--write"], false)).toContain("目标语言");
  excel([{ ...row, translation: "確認済み", status: "已批准" }]);
  expect(run("apply", [file, "--write"])).toContain("新增 1");
  excel([row]);
  expect(run("apply", [file, "--write"])).toContain("保留已批准译文");
  expect(JSON.parse(read(dict))[row.key]).toBe("確認済み");
});

it("normalizes mixed English and Chinese statuses in CSV and legacy metadata", () => {
  const input = ["pending", "approved", "rejected", "待校对", "已批准", "退回"];
  const expected = ["pending", "approved", "rejected", "pending", "approved", "rejected"];
  const batch: Row[] = rows().slice(0, input.length).map((row, i) => ({ ...row, status: input[i] }));
  excel(batch);
  run("apply", [file, "--write"]);
  const saved = JSON.parse(read(state));
  expect(batch.map(row => saved[row.key].status)).toEqual(expected);

  saved[batch[1].key].status = "已批准";
  saved[batch[2].key].status = "退回";
  save(state, JSON.stringify(saved));
  run("review");
  expect(rows().slice(0, batch.length).map(row => row.status)).toEqual(expected);
  excel([{ ...batch[1], status: "待校对" }, batch[0]]);
  expect(run("apply", [file, "--write"])).toContain("保留已批准译文");
  const updated = JSON.parse(read(state));
  expect(batch.map(row => updated[row.key].status)).toEqual(expected);
  excel([{ ...batch[0], status: "unknown" }]);
  expect(run("apply", [file, "--write"], false)).toContain("状态无效");
});

it("exports only the command placeholder and restores its fixed value in the game template", () => {
  const row = rows().find(entry => entry.key === "tzgq.ui.bounty_timer_usage")!;
  expect(row.english).toContain("{bountyCommand}");
  expect(read(file)).not.toContain("/tzgq:bounty_settings");
  expect(read(file)).not.toContain("editor-art/items/");
  row.translation = "使い方：{bountyCommand} <分>";
  excel([row]);
  run("apply", [file, "--write"]);
  expect(read(template)).toContain("使い方：/tzgq:bounty_settings <refresh|failed|abandon> <分>");
  expect(JSON.parse(read(dict))[row.key]).toBe(row.translation);
});

it("reports release notes that fall back to English", () => {
  save("src/whatsNew/9.9.9.json", JSON.stringify({ version: "9.9.9", items: { en_US: ["Test"] } }));
  run("review");
  const line = read("docs/i18n/report.md").split("\n").find(row => row.startsWith("- 9.9.9 "));
  expect(line).toContain("ja_JP");
  expect(line).not.toContain("en_US");
});
