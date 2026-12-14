import { expect, it } from "vitest";
import { applyProjectCsv, exportProjectCsv, previewProjectCsv } from "../../src/editor/projectCsv";
import type { QuestConfig } from "../../src/schema/quest";
import type { LangPack } from "../../src/schema/lang";

const title = "tzgq.campaign.demo.quest.start.title";
const description = "tzgq.campaign.demo.quest.start.description";
const config = {
  campaigns: [{ quests: [{ titleKey: title, descriptionKey: description }] }],
} as unknown as QuestConfig;

const en = (value: string): LangPack => ({ en_US: { [title]: value }, zh_CN: {} });
const csv = async (text: string, translated: string) => (await exportProjectCsv(config,
  { ...en(text), ja_JP: { [title]: translated } }, "en_US", "ja_JP")).csv;

it("uses the specified fingerprint and omits missing sources without applying fallbacks", async () => {
  const lang = { zh_CN: { [title]: "收集 %1 个石头" }, en_US: { [description]: "Notes" } };
  const result = await exportProjectCsv(config, lang, "zh_CN", "ja_JP");
  expect(result.missing).toEqual([description]);
  expect(result.csv).toBe("\ufeffkey,source_locale,source,target_locale,translation,source_fingerprint\n" +
    title + ",zh_CN,收集 %1 个石头,ja_JP,,sha256:60ef792a3a4f5912bded2be00230ebc628a64554cda30922df0d11af5b37e106\n");
  expect((await previewProjectCsv(config, lang, result.csv))[0]).toMatchObject({ status: "unchanged", issue: "csv.empty" });
});

it.each(["  =5+2", "'example", "''", "01/03", "@user", "1E10", "+2", "-3", " comma, quote \" "])(
  "preserves Excel-sensitive text %j", async value => {
    const lang: LangPack = { ...en(value), ja_JP: { [title]: value } };
    const input = await csv(value, value);
    if (!value.startsWith(" comma")) expect(input).toContain(",'" + value + ",");
    const rows = await previewProjectCsv(config, lang, input);
    expect(rows[0]).toMatchObject({ status: "unchanged", source: value, translation: value });
    expect(applyProjectCsv(lang, rows)).toBe(lang);
  },
);

it("round-trips quoted multiline text, literal escapes, doubled quotes and field spaces", async () => {
  const value = ' First, "quoted";\r\n\n\\n ';
  const lang: LangPack = { ...en("Title"), vi_VN: { [description]: value } };
  lang.en_US[description] = value;
  const { csv: input } = await exportProjectCsv(config, lang, "en_US", "vi_VN");
  const rows = await previewProjectCsv(config, lang, new TextEncoder().encode(input.replaceAll("\n", "\r\n")));
  expect(rows[0]).toMatchObject({ source: value.replace("\r", ""), status: "unchanged" });
  expect(rows[1]).toMatchObject({ record: 3, line: 7, issue: "csv.empty" });
  expect(applyProjectCsv(lang, rows)).toBe(lang);
});

it("groups mixed targets and accepts Excel separators, reordered columns and exact locale aliases only", async () => {
  const [header, body] = (await csv("A", "B")).slice(1).trimEnd().split("\n");
  const reverse = (line: string) => line.split(",").reverse().join(";");
  const file = [reverse(header), reverse(body), reverse(body.replace("ja_JP", "VI-vn")),
    reverse(body.replace("ja_JP", "pt-PT")), reverse(body.replace("ja_JP", "en-US"))].join("\r");
  const lang: LangPack = { ...en("A"), ja_JP: { [title]: "old" } };
  for (const prefix of ["", "sep=;\r\n"]) {
    const rows = await previewProjectCsv(config, lang, prefix + file);
    expect(rows.map(row => row.status)).toEqual(["modified", "added", "problem", "problem"]);
    const next = applyProjectCsv(lang, rows);
    expect(next).toEqual({ ...lang, ja_JP: { [title]: "B" }, vi_VN: { [title]: "B" } });
    expect(lang.ja_JP[title]).toBe("old");
    expect(next.en_US).toBe(lang.en_US);
  }
});

it("rejects broken files with logical record and starting line", async () => {
  const lang = en("A");
  const input = await csv("A", "B");
  for (const broken of ['"unclosed\nvalue', "missing,fields", 'a,"foo"x']) {
    await expect(previewProjectCsv(config, lang, input + "\n" + broken))
      .rejects.toMatchObject({ issue: "csv.syntax", record: 3, line: 4 });
  }
  await expect(previewProjectCsv(config, lang, input.replace("translation", "source")))
    .rejects.toMatchObject({ issue: "csv.header" });
  await expect(previewProjectCsv(config, lang, new Uint8Array([0xff])))
    .rejects.toMatchObject({ issue: "csv.encoding" });
});

it("rejects all copies of duplicate targets, deleted keys and unsafe names", async () => {
  const lang = en("A");
  const file = await csv("A", "B");
  const rows = await previewProjectCsv(config, lang, file + file.split("\n")[1].replace("ja_JP", "ja-jp"));
  expect(rows.map(r => r.issue)).toEqual(["csv.duplicate", "csv.duplicate"]);
  for (const key of ["deleted", "__proto__", "constructor", "tzgq.ui.book"]) {
    expect((await previewProjectCsv(config, lang, file.replace(title, key)))[0].issue).toBe("csv.key");
  }
});

it("allows explicit approval of stale source only after validating the file and current parameters", async () => {
  const file = await csv("Before", "Translated");
  const approved = new Set([2]);
  const lang = en("After");
  expect((await previewProjectCsv(config, lang, file))[0]).toMatchObject({ issue: "csv.stale", source: "Before", current: "After" });
  expect((await previewProjectCsv(config, lang, file, approved))[0].status).toBe("added");
  expect((await previewProjectCsv(config, lang, file.replace("Before", "Edited"), approved))[0].issue).toBe("csv.fingerprint");
  expect((await previewProjectCsv(config, en(""), file, approved))[0].issue).toBe("csv.missing");
  expect((await previewProjectCsv(config, en("%2"), file, approved))[0].issue).toBe("csv.format");
});

it("keeps parameter multiplicity and styles while allowing reordering in a style span", async () => {
  const source = "§e%10 %2 %2§r {name} %%";
  for (const text of ["§e%2 %10 %2§r {name} %%", "§e%2 %10§r %2 {name}", "§e%1 %2 %2§r {name}",
    "§e%10 %2§r {name}", source + "§", source + "§z", source + "§ r", source + "\n", source + "\x00"]) {
    const [row] = await previewProjectCsv(config, en(source), await csv(source, text));
    expect(row.status, text).toBe(text.startsWith("§e%2 %10 %2") ? "added" : "problem");
  }
});

it("reports the physical start of invalid UTF-8 after multiline data", async () => {
  const lang = en("A");
  const bytes = new TextEncoder().encode(await csv("A", "B\nC") + "k,en_US,A,ja_JP,X,hash");
  bytes[bytes.length - 6] = 0xff;
  await expect(previewProjectCsv(config, lang, bytes))
    .rejects.toMatchObject({ issue: "csv.encoding", record: 3, line: 4 });
});

it("distinguishes literal percent escapes, named parameters and numbered format suffixes", async () => {
  const source = "%%1 %2$s {count} {count}";
  for (const text of ["%1 %2$s {count} {count}", "%%1 %2$d {count} {count}", "%%1 %2$s {count}"]) {
    expect((await previewProjectCsv(config, en(source), await csv(source, text)))[0].issue).toBe("csv.format");
  }
});

it("rejects invalid export pairs and does not invent a translation from the fallback chain", async () => {
  const lang = en("Title");
  for (const [from, to] of [["vi_VN", "en_US"], ["en_US", "en_US"], ["en_US", "pt_PT"]]) {
    await expect(exportProjectCsv(config, lang, from, to)).rejects.toMatchObject({ issue: "csv.locale" });
  }
  const file = await csv("Title", "");
  const current = { ...lang, ja_JP: { [title]: "Original" } };
  expect(applyProjectCsv(current, await previewProjectCsv(config, current, file))).toBe(current);
});
