import type { LangPack } from "../schema/lang";
import { resolveProjectText } from "../schema/projectText";
import type { Stations } from "../schema/recipe";
import { blockHeight } from "./blocks";
import { guideLines, guideTextWidth } from "./lines";
import { GUIDE_LIMITS, iconRows, type Guide, type GuideContents, type GuidePart } from "./schema";

/** The open book in GUI pixels, as src/guide/ui.ts draws it. The preview and the checks measure with it. */
export const GUIDE_BOOK = { width: 320, height: 224, cover: 207, left: 22, right: 172, top: 16, page: 126,
  /** What fits on a page above the arrows. */
  room: 158,
  /** The name of the entry above its first page. */
  heading: 28, text: 10, line: 7, introLines: 10, listName: 98, iconRow: 26, listRow: 14 } as const;
/** A larger name than this stands on two lines, in the normal size. */
export const GUIDE_WIDE_TITLE = GUIDE_BOOK.page / 1.5;

export { guideLines, guideTextWidth };

type Entry = Guide["entries"][number];
const textOf = (lang: LangPack, locale: string, key: string) => resolveProjectText(lang, locale, key).value;

export const partHeight = (part: GuidePart, lang: LangPack, locale: string, stations?: Stations) =>
  part.kind === "line" ? GUIDE_BOOK.line : part.kind !== "text" ? blockHeight(part, lang, locale, stations) : guideLines(textOf(lang, locale, part.textKey)).length * GUIDE_BOOK.text;

/** How a page fits: `from` is the first part that goes over the edge, `over` how many lines are too many. */
export function pageFit(entry: Entry, index: number, lang: LangPack, locale: string, stations?: Stations) {
  let height = index ? 0 : GUIDE_BOOK.heading, from: number | undefined;
  entry.pages[index].parts.forEach((part, spot) => {
    height += partHeight(part, lang, locale, stations);
    if (height > GUIDE_BOOK.room) from ??= spot;
  });
  return { height, from, over: Math.max(0, Math.ceil((height - GUIDE_BOOK.room) / GUIDE_BOOK.text)) };
}

/** The names of the contents page by page and row by row, as Guide_BP/scripts/place.js lays them out. */
export function contentsPages<T>(items: readonly T[], contents: GuideContents): T[][][] {
  const sizes = contents.style === "list" ? items.map(() => 1) : iconRows(items.length, contents.rows);
  const perPage = contents.style === "list" ? GUIDE_LIMITS.pageNames : GUIDE_LIMITS.pageRows;
  const pages: T[][][] = [];
  let next = 0;
  sizes.forEach((size, row) => {
    if (row % perPage === 0) pages.push([]);
    pages.at(-1)!.push(items.slice(next, next + size));
    next += size;
  });
  return pages;
}

/** With one category its entries stand on the first page. */
export const onlyCategory = (guide: Guide) => guide.categories.length === 1 ? guide.categories[0] : undefined;
/** The first two pages hold the introduction and one page of names, the others two pages of names. */
export const contentsSpreads = (pages: number) => pages > 1 ? 1 + Math.floor(pages / 2) : 1;

/** Languages in which the game draws the name on two lines instead of large. */
export const wideTitle = (lang: LangPack, locales: readonly string[], key: string) =>
  locales.some(locale => guideTextWidth(textOf(lang, locale, key)) > GUIDE_WIDE_TITLE);

const ends = /[。！？；.!?;]["'”’」』）)]*\s*$/;
const closing = /[\s。，、！？；：）」』】》〉’”.,!?;:)\]}'"%-]/;
const wide = /[\u2e80-\u9fff\uac00-\ud7af\uff00-\uffef]/;
/** Not inside a colour code or an emoji. */
const inOnePiece = (text: string, i: number) => text[i - 1] !== "§" && !/^§.$/.test(text.slice(i - 2, i)) && !/[\udc00-\udfff]/.test(text[i]);
/** Not inside a word either, and not before a punctuation mark. */
const canCut = (text: string, i: number) => inOnePiece(text, i) &&
  (/\s/.test(text[i]) || !closing.test(text[i]) && (/\s/.test(text[i - 1]) || wide.test(text[i - 1]) || wide.test(text[i])));
/** The longest beginning of a text that takes no more than `lines`. Ends with a sentence when that costs little. */
export function cutAt(text: string, lines: number) {
  const all = Array.from({ length: Math.max(0, text.length - 1) }, (_, i) => i + 1);
  const fitting = (spots: number[]) => {
    let low = 0, high = spots.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (guideLines(text.slice(0, spots[middle]).trimEnd()).length <= lines) low = middle + 1;
      else high = middle;
    }
    return low;
  };
  let spots = all.filter(i => canCut(text, i)), low = fitting(spots);
  // One word that fills more than the page.
  if (!low) { spots = all.filter(i => inOnePiece(text, i)); low = fitting(spots); }
  if (!low) return 0;
  const last = spots[low - 1];
  const sentence = spots.slice(0, low).filter(i => ends.test(text.slice(0, i)) || text[i - 1] === "\n").at(-1);
  return sentence && sentence >= last * 0.6 ? sentence : last;
}
