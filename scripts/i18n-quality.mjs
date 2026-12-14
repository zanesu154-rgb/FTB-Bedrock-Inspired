import { readFileSync } from "node:fs";

const technical = JSON.parse(readFileSync(new URL("../src/i18n/technical.json", import.meta.url), "utf8"));
export function expandTechnical(text) {
  return text.replace(/\{(\w+)\}/g, (token, name) => Object.hasOwn(technical, name) ? technical[name] : token);
}

const literal = /^(?:https?:\/\/\S+|[a-z][\w.-]*:[\w./-]+|\.[a-z0-9]+|[a-z][a-z0-9]*_\w+|(?:\.{0,2}\/)?(?:[\w.-]+\/)+[\w.-]+|[\w.-]+\.(?:png|json|js|mcaddon|mcpack|zip|lang))$/;
export function isTechnical(text) {
  return literal.test(text) || Object.values(technical).includes(text);
}

const prefix = /^\s*([-–—'’•*]+)/u;
const suffix = /\s+([.,，。、!?;:！？；：])$/u;
const code = /https?:\/\/[\w./?#=&%-]*[\w/]|\b\w+(?:\.\w+)+|\.(?:png|json|js|mcaddon|mcpack|zip|lang)\b|\d+(?:[.,]\d+)+/g;
export function qualityIssue(locale, source, text) {
  if (isTechnical(source) && text !== source) return "技术值必须保持原样";
  const lead = text.match(prefix)?.[1];
  if (lead && source.match(prefix)?.[1] !== lead) return "额外前缀";
  const tail = text.match(suffix)?.[1];
  // French typography separates high punctuation from the preceding word.
  if (tail && !(locale === "fr_FR" && /[!?;:]/.test(tail)) && source.match(suffix)?.[1] !== tail) return "孤立尾标点";
  if (["ja_JP", "zh_CN"].includes(locale) && /[.,]/.test(text.replace(code, ""))) return "请使用全角句读";
}
