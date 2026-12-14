import { qualityIssue } from "./i18n-quality.mjs";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";

export const columns = ["key", "context", "english", "translation", "status", "reviewer", "notes",
  "max_width", "term_refs", "chinese", "source_fingerprint"];
const legacyStatuses = new Map([["待校对", "pending"], ["已批准", "approved"], ["退回", "rejected"]]);
export const statuses = [...legacyStatuses.values()];
export function normalizeStatus(value) {
  const status = value?.trim();
  return statuses.includes(status) ? status : legacyStatuses.get(status);
}
export const read = path => JSON.parse(readFileSync(path, "utf8"));
export const dictionary = id => `src/i18n/messages/${id}.json`;
export const metadata = id => `src/i18n/review-status/${id}.json`;
export function records(id) {
  const reviews = existsSync(metadata(id)) ? read(metadata(id)) : {};
  for (const [key, review] of Object.entries(reviews)) {
    const status = normalizeStatus(review.status);
    if (!status) throw Error(key + " 校对记录状态无效");
    review.status = status;
  }
  return reviews;
}
export const english = read(dictionary("en_US"));
export const targets = Object.entries(read("src/i18n/locales.json"))
  .filter(([id, row]) => row.published && !["en_US", "zh_CN"].includes(id))
  .map(([id]) => id);

export function fingerprint(key) {
  const source = JSON.stringify([key, "en_US", english[key].replace(/\r\n?/g, "\n")]);
  return "sha256:" + createHash("sha256").update(source).digest("hex");
}

export function current(record, key, translation) {
  return record?.source_fingerprint === fingerprint(key) && record.translation === translation;
}

const protectedColumns = new Set(["english", "translation", "reviewer", "notes", "chinese"]);
const dangerous = /^('|\s*[=+@-]|\d)/;
export function protect(column, text) {
  return protectedColumns.has(column) && dangerous.test(text) ? "'" + text : text;
}
export function unprotect(column, text) {
  return protectedColumns.has(column) && text.startsWith("'") && dangerous.test(text.slice(1)) ? text.slice(1) : text;
}

const params = text => (text.match(/\{\w+\}|%\d+/g) ?? []).sort().join(",");
const codes = text => (text.match(/§.?/gu) ?? []).join("");
export function issue(key, value, locale) {
  if (!Object.hasOwn(english, key)) return "未知键";
  if (typeof value !== "string" || !value.trim()) return "空译文";
  if (/[\x00-\x1f\x7f-\x9f\u2028\u2029\ufeff\ufffd]/u.test(value)) return "非法字符或换行";
  if (/^(tzgq\.ui|ba)\./.test(key) && value.includes("\\n")) return "多余换行";
  if (/[{}]/.test(value.replace(/\{\w+\}/g, "")) || params(value) !== params(english[key])) return "占位符不一致";
  if (codes(value) !== codes(english[key])) return "§ 格式码不一致";
  return qualityIssue(locale, english[key], value);
}

export function checkDictionary(table, locale) {
  for (const key of new Set([...Object.keys(english), ...Object.keys(table)])) {
    const problem = issue(key, table[key], locale);
    if (problem) throw Error(key + " " + problem);
  }
}
