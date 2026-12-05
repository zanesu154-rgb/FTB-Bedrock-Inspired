import type { LangPack } from "../schema/lang";
import { BOOK_SIDEBAR_WIDTH } from "../editor/canvasFit";

// Bedrock can treat an empty translation as missing. NBSP keeps the row blank
// while ensuring it resolves in the active locale.
const EMPTY_SIDEBAR_LINE = "\u00a0";

export function sidebarLines(text: string, width: number): [string, string] {
  const glyphWidth = (char: string) => /[^\x00-\x7f]/u.test(char) ? 8 : char === " " ? 3 : 5;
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
  if (remaining.length && firstLine.at(-1) !== " " && remaining[0] !== " ") {
    const space = firstLine.lastIndexOf(" ");
    if (space > 0) remaining.unshift(...firstLine.splice(space + 1));
  }
  const first = firstLine.join("").trimEnd();
  while (remaining[0] === " ") remaining.shift();
  const second = fill();
  if (remaining.length) {
    while (second.length && second.reduce((sum, char) => sum + glyphWidth(char), 8) > width) second.pop();
    second.push("…");
  }
  return [first, second.join("").trimStart()];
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
