import type { LangPack } from "../schema/lang";
import { BOOK_SIDEBAR_WIDTH } from "../editor/canvasFit";

// Bedrock can treat an empty translation as missing. NBSP keeps the row blank
// while ensuring it resolves in the active locale.
const EMPTY_SIDEBAR_LINE = "\u00a0";

const CJK = /[\u3400-\u9fff\uf900-\ufaff]/u;

function isCjk(char: string) {
  return CJK.test(char);
}

function lastIndex(chars: readonly string[], match: (char: string) => boolean) {
  for (let index = chars.length - 1; index >= 0; index--) if (match(chars[index])) return index;
  return -1;
}

export function sidebarLines(text: string, width: number): [string, string] {
  const glyphWidth = (char: string) => /[^\x00-\x7f]/u.test(char) ? 8 : char === " " ? 3 : 5;
  const widthOf = (chars: readonly string[]) => chars.reduce((sum, char) => sum + glyphWidth(char), 0);
  const mixed = [...text].some(isCjk);
  const remaining = [...text];
  const fill = () => {
    let used = 0;
    const line: string[] = [];
    while (remaining.length && used + glyphWidth(remaining[0]) <= width) {
      const char = remaining.shift()!;
      line.push(char);
      used += glyphWidth(char);
    }
    return line;
  };
  const firstLine = fill();
  // A line of only letters, digits and spaces uses the Latin pixel font. Keep the
  // leading number on the same row as the following Chinese, and break Chinese anywhere.
  if (mixed && !firstLine.some(isCjk)) {
    while (remaining.length && !firstLine.some(isCjk)) firstLine.push(remaining.shift()!);
  }
  if (remaining.length && firstLine.at(-1) !== " " && remaining[0] !== " ") {
    const space = firstLine.lastIndexOf(" ");
    if (space > 0) {
      const kept = firstLine.slice(0, space);
      if (!mixed || kept.some(isCjk)) remaining.unshift(...firstLine.splice(space + 1));
    }
  }
  const first = firstLine.join("").trimEnd();
  while (remaining[0] === " ") remaining.shift();
  const second = fill();
  if (mixed && second.length && !second.some(isCjk)) {
    const donor = lastIndex(firstLine, isCjk);
    if (donor > 0 && firstLine.slice(0, donor).some(isCjk)) second.unshift(...firstLine.splice(donor));
  }
  if (remaining.length) {
    while (second.length > 1 && widthOf(second) + glyphWidth("…") > width) {
      const last = second[second.length - 1];
      if (mixed && isCjk(last) && !second.slice(0, -1).some(isCjk)) break;
      second.pop();
    }
    second.push("…");
  }
  return [firstLine.join("").trimEnd() || first, second.join("").trimStart()];
}

export function sidebarKey(key: string, kind: "chapter" | "campaign", line: number) {
  return `${key}.sidebar_${kind}_${line}`;
}

export function sidebarLabel(text: string, kind: "chapter" | "campaign") {
  return sidebarLines(text, BOOK_SIDEBAR_WIDTH - (kind === "chapter" ? 48 : 15));
}

export function addSidebarLanguage(language: LangPack, pages: readonly { campaignTitleKey: string; chapterTitles: Record<string, string> }[]) {
  for (const strings of Object.values(language)) {
    const write = (key: string, kind: "chapter" | "campaign") => {
      sidebarLabel(strings[key] ?? language.en_US[key] ?? key, kind).forEach((line, index) => {
        strings[sidebarKey(key, kind, index)] = line || EMPTY_SIDEBAR_LINE;
      });
    };
    for (const page of pages) {
      write(page.campaignTitleKey, "campaign");
      for (const key of Object.values(page.chapterTitles)) write(key, "chapter");
    }
  }
}
