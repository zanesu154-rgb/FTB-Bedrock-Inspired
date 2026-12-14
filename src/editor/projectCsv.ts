import { parse } from "csv-parse/browser/esm/sync";
import { isProjectLocale } from "../i18n/registry";
import type { LangPack } from "../schema/lang";
import { multilineKeys, projectKeys } from "../schema/projectText";
import type { QuestConfig } from "../schema/quest";

const columns = ["key", "source_locale", "source", "target_locale", "translation", "source_fingerprint"] as const;
export type CsvIssue = "csv.syntax" | "csv.encoding" | "csv.header" | "csv.locale" | "csv.key"
  | "csv.duplicate" | "csv.fingerprint" | "csv.missing" | "csv.stale" | "csv.empty" | "csv.format" | "csv.characters";

export class CsvError extends Error {
  constructor(readonly issue: CsvIssue, readonly record = 1, readonly line = 1) {
    super(issue);
  }
}

export interface CsvRow {
  record: number;
  line: number;
  key: string;
  sourceLocale: string;
  targetLocale: string;
  source: string;
  current: string;
  previous: string;
  translation: string;
  status: "added" | "modified" | "unchanged" | "problem";
  issue?: CsvIssue;
}

const normalize = (text: string) => text.replace(/\r\n?/g, "\n");
const protect = /^('|\s*(?:[=+@-]|\d|\.\d|true$|false$|#))/i;
const unescapeCell = (text: string) => text.startsWith("'") && protect.test(text.slice(1)) ? text.slice(1) : text;

function escapeCell(value: string) {
  const text = protect.test(value) ? "'" + value : value;
  return /[,"\n]|^\s|\s$/.test(text) ? '"' + text.replaceAll('"', '""') + '"' : text;
}

async function fingerprint(key: string, locale: string, text: string) {
  const bytes = new TextEncoder().encode(JSON.stringify([key, locale, text]));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return "sha256:" + Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, "0")).join("");
}

function locale(code: string) {
  return code.replace(/^([a-z]{2})[-_]([a-z]{2})$/i, (_, language, region) =>
    language.toLowerCase() + "_" + region.toUpperCase());
}

function validPair(lang: LangPack, source: string, target: string) {
  return source !== target && /^[a-z]{2}_[A-Z]{2}$/.test(source) && Object.hasOwn(lang, source)
    && isProjectLocale(target);
}

function cell(lang: LangPack, id: string, key: string) {
  return Object.hasOwn(lang, id) && Object.hasOwn(lang[id], key) ? normalize(lang[id][key]) : "";
}

export async function exportProjectCsv(config: QuestConfig, lang: LangPack, sourceLocale: string, targetLocale: string) {
  if (!validPair(lang, sourceLocale, targetLocale)) throw new CsvError("csv.locale");
  const missing: string[] = [];
  const records = await Promise.all(projectKeys(config, lang).map(async key => {
    const source = cell(lang, sourceLocale, key);
    if (!source.trim()) {
      missing.push(key);
      return;
    }
    return [key, sourceLocale, source, targetLocale, cell(lang, targetLocale, key),
      await fingerprint(key, sourceLocale, source)].map(escapeCell).join(",");
  }));
  return { csv: "\ufeff" + [columns.join(","), ...records.filter(Boolean)].join("\n") + "\n", missing };
}

function readRecords(input: string | Uint8Array) {
  let text: string;
  let malformed = false;
  try {
    text = normalize(typeof input === "string" ? input : new TextDecoder("utf-8", { fatal: true }).decode(input));
  } catch {
    // Recover boundaries solely to point at the invalid record. Never import a repaired file.
    if (typeof input === "string") throw new CsvError("csv.encoding");
    malformed = true;
    text = normalize(new TextDecoder().decode(input));
  }
  text = text.replace(/^\ufeff/, "");
  const hint = /^sep=([;,])\n/i.exec(text);
  const offset = hint ? 1 : 0;
  text = text.slice(hint?.[0].length);
  const first = text.match(/^\n*/)?.[0].length ?? 0;
  const headerLine = first + offset + 1;
  const candidates = (hint ? [hint[1]] : [",", ";"]).filter(delimiter => {
    try {
      const [header] = parse(text, { delimiter, skip_empty_lines: true, to: 1 }) as string[][];
      return header?.length === columns.length && columns.every(name => header.includes(name));
    } catch {
      return false;
    }
  });
  if (candidates.length !== 1) throw new CsvError(malformed ? "csv.encoding" : "csv.header", 1, headerLine);

  const records: { record: number; line: number; values: Record<string, string> }[] = [];
  let line = headerLine;
  let record = 1;
  let cursor = first;
  let header: string[] = [];
  try {
    parse(text, {
      delimiter: candidates[0], skip_empty_lines: true,
      on_record(fields: string[], info) {
        if (malformed && fields.some(field => field.includes("\ufffd"))) throw new CsvError("csv.encoding", record, line);
        if (record === 1) header = fields;
        else records.push({ record, line, values: Object.fromEntries(header.map((name, i) => [name, unescapeCell(fields[i])])) });
        // Remember the next physical start even if the next quoted record is malformed.
        while (line <= info.lines + offset) {
          const end = text.indexOf("\n", cursor);
          if (end < 0) break;
          cursor = end + 1;
          line++;
        }
        while (text[cursor] === "\n") { line++; cursor++; }
        record++;
        return null;
      },
    });
  } catch {
    throw new CsvError(malformed ? "csv.encoding" : "csv.syntax", record, line);
  }
  if (malformed) throw new CsvError("csv.encoding", record, line);
  return records;
}

// Bedrock colors and materials, obfuscation, bold, italic and reset.
// Keep each parameter in the same formatting span while allowing reordering within it.
function formatSignature(text: string) {
  const spans: string[][] = [[]];
  const codes: string[] = [];
  for (const [token] of text.matchAll(/§[\s\S]?|%%|%\d+(?:\$[a-zA-Z])?|%[sdf]|\{\w+(?::[^{}\n]+)?\}/g)) {
    if (token.startsWith("§")) {
      if (!/^§[0-9a-u]$/i.test(token)) return;
      codes.push(token);
      spans.push([]);
    } else if (token !== "%%") spans[spans.length - 1].push(token);
  }
  return JSON.stringify([codes, spans.map(span => span.sort())]);
}

export async function previewProjectCsv(config: QuestConfig, lang: LangPack, input: string | Uint8Array,
  approved: ReadonlySet<number> = new Set()): Promise<CsvRow[]> {
  const rows = readRecords(input);
  const keys = new Set(projectKeys(config, lang));
  const multiline = multilineKeys(config);
  const counts = new Map<string, number>();
  for (const { values } of rows) {
    const pair = JSON.stringify([locale(values.target_locale), values.key]);
    counts.set(pair, (counts.get(pair) ?? 0) + 1);
  }
  return Promise.all(rows.map(async ({ record, line, values }): Promise<CsvRow> => {
    const { key, source, translation, source_fingerprint: hash } = values;
    const sourceLocale = locale(values.source_locale);
    const targetLocale = locale(values.target_locale);
    const current = cell(lang, sourceLocale, key);
    const previous = cell(lang, targetLocale, key);
    const signature = formatSignature(current);
    const row: CsvRow = { record, line, key, sourceLocale, targetLocale, source, current, previous, translation, status: "problem" };
    if (!validPair(lang, sourceLocale, targetLocale)) row.issue = "csv.locale";
    else if (!keys.has(key)) row.issue = "csv.key";
    else if (counts.get(JSON.stringify([targetLocale, key])) !== 1) row.issue = "csv.duplicate";
    else if (hash !== await fingerprint(key, sourceLocale, source)) row.issue = "csv.fingerprint";
    else if (!current.trim()) row.issue = "csv.missing";
    else if ([translation, current, source].some(text =>
      /[\x00-\x09\x0b-\x1f\x7f-\x9f\u2028\u2029\ufeff\ufffd]/u.test(text)
      || (!multiline.has(key) && text.includes("\n")))) row.issue = "csv.characters";
    else if (!translation.trim()) {
      row.status = "unchanged";
      row.issue = "csv.empty";
    } else if (!signature || signature !== formatSignature(translation)) row.issue = "csv.format";
    else if (source !== current && !approved.has(record)) row.issue = "csv.stale";
    else row.status = previous === translation ? "unchanged" : previous.trim() ? "modified" : "added";
    return row;
  }));
}

export function applyProjectCsv(lang: LangPack, rows: CsvRow[]): LangPack {
  const next = { ...lang };
  let changed = false;
  for (const { status, targetLocale, key, translation } of rows) {
    if (status !== "added" && status !== "modified") continue;
    if (next[targetLocale] === lang[targetLocale]) next[targetLocale] = { ...lang[targetLocale] };
    next[targetLocale][key] = translation;
    changed = true;
  }
  return changed ? next : lang;
}
