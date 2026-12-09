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

/** Sidebar row geometry (GUI units). Chapter and group rows are one line tall. */
export const SIDEBAR_ROW = 12;
/**
 * Room for a name, in font units of `sidebarLines` (one unit is one GUI unit at scale 0.8; names use 0.75).
 * A row is 83 wide: the icon takes 13 (18 inside a group) and the progress 17. The current chapter also
 * shows its marker, so its name gets a second, shorter line ([normal, current]).
 */
export const SIDEBAR_NAME_SCALE = 0.75;
export const SIDEBAR_MARKER_WIDTH = 7;
export const SIDEBAR_NAME_WIDTH = { chapter: 56, member: 51, group: 76 } as const;

export type SidebarKind = "chapter" | "member" | "group" | "campaign";

/** One line that fits `width`, ending in “…” when the text is cut. */
export function sidebarLine(text: string, width: number): string {
  const glyphWidth = (char: string) => /[^\x00-\x7f]/u.test(char) ? 8 : char === " " ? 3 : 5;
  const chars = [...text.trim()];
  const widthOf = (list: readonly string[]) => list.reduce((sum, char) => sum + glyphWidth(char), 0);
  if (widthOf(chars) <= width) return chars.join("");
  while (chars.length > 1 && widthOf(chars) + glyphWidth("…") > width) chars.pop();
  return chars.join("").trimEnd() + "…";
}

export function sidebarKey(key: string, kind: SidebarKind, line: number) {
  return `${key}.sidebar_${kind}_${line}`;
}

export function sidebarLabel(text: string, kind: SidebarKind): [string, string] {
  if (kind === "campaign") return sidebarLines(text, BOOK_SIDEBAR_WIDTH - 15);
  if (kind === "group") return [sidebarLine(text, SIDEBAR_NAME_WIDTH.group), ""];
  const width = SIDEBAR_NAME_WIDTH[kind];
  return [sidebarLine(text, width), sidebarLine(text, width - Math.ceil(SIDEBAR_MARKER_WIDTH / SIDEBAR_NAME_SCALE * 0.8))];
}

export function addSidebarLanguage(language: LangPack, pages: readonly {
  campaignTitleKey: string; chapterTitles: Record<string, string>; groupTitles?: Record<string, string>;
  actions?: readonly { kind: string; id?: string; group?: string }[];
}[]) {
  for (const strings of Object.values(language)) {
    const write = (key: string, kind: SidebarKind) => {
      sidebarLabel(strings[key] ?? language.en_US[key] ?? key, kind).forEach((line, index) => {
        strings[sidebarKey(key, kind, index)] = line || EMPTY_SIDEBAR_LINE;
      });
    };
    for (const page of pages) {
      write(page.campaignTitleKey, "campaign");
      const grouped = new Set(page.actions?.flatMap(action => action.kind === "chapter" && action.group && action.id ? [action.id] : []));
      for (const [id, key] of Object.entries(page.chapterTitles)) write(key, grouped.has(id) ? "member" : "chapter");
      for (const key of Object.values(page.groupTitles ?? {})) write(key, "group");
    }
  }
}
