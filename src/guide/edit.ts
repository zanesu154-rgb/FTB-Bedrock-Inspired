import { defaultText } from "../i18n/messages";
import type { SiteLocale } from "../i18n/registry";
import { cloneLang, type LangPack } from "../schema/lang";
import { resolveProjectText } from "../schema/projectText";
import { cutAt, GUIDE_BOOK, pageFit } from "./layout";
import type { Stations } from "../schema/recipe";
import { GUIDE_LIMITS, iconRows, isBlock, type Guide, type GuideContents, type GuidePart } from "./schema";

/** Changes of a guide. They return the new book, and its texts when these change too. */
export type GuideDraft = { guide: Guide; lang: LangPack };
type Entry = Guide["entries"][number];
type Category = Guide["categories"][number];

const spliced = <T>(items: readonly T[], at: number, remove: number, ...added: T[]) => [...items.slice(0, at), ...added, ...items.slice(at + remove)];
/** Never used twice: what a player has read is remembered by the id of the entry. */
const fresh = () => crypto.randomUUID().replaceAll("-", "").slice(0, 10);
const textPart = (): GuidePart => ({ kind: "text", textKey: "guide.text." + fresh() });
const name = (lang: LangPack, locales: readonly SiteLocale[], key: string, text: string) => {
  for (const locale of locales) (lang[locale] ??= {})[key] = defaultText(text, locale);
};

function newCategory(lang: LangPack, locales: readonly SiteLocale[]): Category {
  const id = fresh(), base = "guide.category." + id;
  name(lang, locales, base + ".title", "guideCategory");
  return { id, titleKey: base + ".title", introKey: base + ".intro", icon: "minecraft:book", contents: { style: "list" } };
}
function newEntry(lang: LangPack, locales: readonly SiteLocale[], categoryId: string): Entry {
  const id = fresh(), titleKey = `guide.entry.${id}.title`;
  name(lang, locales, titleKey, "guideEntry");
  return { id, categoryId, titleKey, icon: "minecraft:paper", pages: [{ parts: [textPart()] }] };
}

export function newGuide(locales: readonly SiteLocale[]): GuideDraft {
  const lang: LangPack = {};
  name(lang, locales, "guide.title", "guide");
  const category = newCategory(lang, locales);
  return { lang, guide: { titleKey: "guide.title", introKey: "guide.intro", contents: { style: "icons" },
    categories: [category], entries: [newEntry(lang, locales, category.id)] } };
}

export function addCategory({ guide, lang }: GuideDraft, locales: readonly SiteLocale[], after?: string) {
  lang = cloneLang(lang);
  const category = newCategory(lang, locales), categories = [...guide.categories];
  categories.splice(after ? categories.findIndex(item => item.id === after) + 1 : categories.length, 0, category);
  return { guide: { ...guide, categories }, lang, id: category.id };
}

/** After an entry, or at the end of a category. */
export function addEntry({ guide, lang }: GuideDraft, locales: readonly SiteLocale[], categoryId: string, after?: string) {
  lang = cloneLang(lang);
  const entry = newEntry(lang, locales, categoryId), entries = [...guide.entries];
  entries.splice(after ? entries.findIndex(item => item.id === after) + 1 : entries.length, 0, entry);
  return { guide: { ...guide, entries }, lang, id: entry.id };
}

function copyText(lang: LangPack, from: string, to: string) {
  for (const strings of Object.values(lang)) if (strings[from]) strings[to] = strings[from];
  return to;
}
/** Every text gets a key of its own, also those inside a recipe. */
const copyParts = (lang: LangPack, parts: GuidePart[]) => JSON.parse(JSON.stringify(parts), (key, value) =>
  key === "textKey" ? copyText(lang, value, "guide.text." + fresh()) : value) as GuidePart[];
function copyEntry(lang: LangPack, entry: Entry, categoryId = entry.categoryId): Entry {
  const id = fresh();
  return { ...entry, id, categoryId, titleKey: copyText(lang, entry.titleKey, `guide.entry.${id}.title`), pages: entry.pages.map(page => ({ parts: copyParts(lang, page.parts) })) };
}

export function copyOfEntry({ guide, lang }: GuideDraft, id: string) {
  lang = cloneLang(lang);
  const index = guide.entries.findIndex(item => item.id === id), entry = copyEntry(lang, guide.entries[index]);
  return { guide: { ...guide, entries: spliced(guide.entries, index + 1, 0, entry) }, lang, id: entry.id };
}
export function copyOfCategory({ guide, lang }: GuideDraft, id: string) {
  lang = cloneLang(lang);
  const index = guide.categories.findIndex(item => item.id === id), source = guide.categories[index], next = fresh(), base = "guide.category." + next;
  const category = { ...source, id: next, titleKey: copyText(lang, source.titleKey, base + ".title"), introKey: copyText(lang, source.introKey, base + ".intro"),
    ...(source.headingKey ? { headingKey: copyText(lang, source.headingKey, base + ".heading") } : {}) };
  const entries = guide.entries.filter(entry => entry.categoryId === id).map(entry => copyEntry(lang, entry, next));
  return { guide: { ...guide, categories: spliced(guide.categories, index + 1, 0, category), entries: [...guide.entries, ...entries] }, lang, id: next };
}

export const removeCategory = (guide: Guide, id: string): Guide =>
  ({ ...guide, categories: guide.categories.filter(item => item.id !== id), entries: guide.entries.filter(entry => entry.categoryId !== id) });
export const removeEntry = (guide: Guide, id: string): Guide => ({ ...guide, entries: guide.entries.filter(entry => entry.id !== id) });

function beside<T extends { id: string }>(items: T[], from: string, to: string, side: "before" | "after") {
  const source = items.find(item => item.id === from);
  if (!source || from === to) return items;
  const rest = items.filter(item => item !== source);
  return spliced(rest, rest.findIndex(item => item.id === to) + Number(side === "after"), 0, source);
}
export const moveCategory = (guide: Guide, from: string, to: string, side: "before" | "after"): Guide => ({ ...guide, categories: beside(guide.categories, from, to, side) });
/** Beside another entry, whose category it joins. */
export function moveEntry(guide: Guide, from: string, to: string, side: "before" | "after"): Guide {
  const target = guide.entries.find(entry => entry.id === to);
  if (!target) return guide;
  return { ...guide, entries: beside(guide.entries, from, to, side).map(entry => entry.id === from ? { ...entry, categoryId: target.categoryId } : entry) };
}
/** To the end of a category. */
export function sendEntry(guide: Guide, id: string, categoryId: string): Guide {
  const entry = guide.entries.find(item => item.id === id);
  return entry && entry.categoryId !== categoryId ? { ...guide, entries: [...guide.entries.filter(item => item !== entry), { ...entry, categoryId }] } : guide;
}

export const patchCategory = (guide: Guide, id: string, patch: Partial<Category>): Guide =>
  ({ ...guide, categories: guide.categories.map(item => item.id === id ? { ...item, ...patch } : item) });
export const patchEntry = (guide: Guide, id: string, patch: Partial<Entry>): Guide =>
  ({ ...guide, entries: guide.entries.map(item => item.id === id ? { ...item, ...patch } : item) });

const withPages = (guide: Guide, id: string, change: (pages: Entry["pages"]) => Entry["pages"]) =>
  patchEntry(guide, id, { pages: change(guide.entries.find(entry => entry.id === id)!.pages) });
export const addPage = (guide: Guide, id: string, index: number) => withPages(guide, id, pages => spliced(pages, index, 0, { parts: [textPart()] }));
/** The last page stays, without its parts. */
export const removePage = (guide: Guide, id: string, index: number) => withPages(guide, id, pages => pages.length > 1 ? spliced(pages, index, 1) : [{ parts: [] }]);
export const movePage = (guide: Guide, id: string, from: number, to: number) => withPages(guide, id, pages => spliced(spliced(pages, from, 1), to, 0, pages[from]));
export function copyPage({ guide, lang }: GuideDraft, id: string, index: number): GuideDraft {
  lang = cloneLang(lang);
  return { lang, guide: withPages(guide, id, pages => spliced(pages, index + 1, 0, { parts: copyParts(lang, pages[index].parts) })) };
}

export const changeParts = (guide: Guide, id: string, page: number, change: (parts: GuidePart[]) => GuidePart[]) =>
  withPages(guide, id, pages => pages.map((item, index) => index === page ? { parts: change(item.parts) } : item));
/** At the end of a page. A page that does not exist yet is made, and so is an empty left one before it. */
export const addParts = (guide: Guide, id: string, page: number, ...parts: GuidePart[]) => withPages(guide, id, pages =>
  Array.from({ length: Math.max(pages.length, page + 1) }, (_, index) => index === page ? { parts: [...pages[index]?.parts ?? [], ...parts] } : pages[index] ?? { parts: [] }));
export function addPart(guide: Guide, id: string, page: number, kind: "text" | "line") {
  const part: GuidePart = kind === "text" ? textPart() : { kind };
  return { part, guide: addParts(guide, id, page, part) };
}
/** How many more recipes and pictures a page can hold. */
export const freeBlocks = (parts: readonly GuidePart[]) => Math.min(GUIDE_LIMITS.blocks - parts.filter(isBlock).length, GUIDE_LIMITS.parts - parts.length);

/** Ends the last row of icons where it is now, so the next name starts a new one. */
export const closeRow = (contents: GuideContents, count: number): GuideContents =>
  contents.style === "icons" && count ? { style: "icons", rows: withRow(contents.rows, iconRows(count, contents.rows)) } : contents;
/** Room for one more icon in the last row, when the row was as long as the author wanted. */
export function growRow(contents: GuideContents, count: number): GuideContents {
  if (contents.style !== "icons" || !contents.rows || !count) return contents;
  const shown = iconRows(count, contents.rows), last = shown.length - 1;
  return contents.rows[last] === shown[last] && shown[last] < GUIDE_LIMITS.rowIcons ? { style: "icons", rows: withRow(contents.rows, [...shown.slice(0, -1), shown[last] + 1]) } : contents;
}
const withRow = (rows: readonly number[] = [], shown: readonly number[]) => [...shown, ...rows.slice(shown.length)];
/** The words below a picture. */
export function setCaption({ guide, lang }: GuideDraft, id: string, page: number, index: number, locale: string, text: string): GuideDraft {
  const part = guide.entries.find(entry => entry.id === id)!.pages[page].parts[index];
  if (part.kind !== "image" && part.kind !== "structure") return { guide, lang };
  const textKey = part.textKey ?? "guide.text." + fresh();
  return { lang: write(lang, locale, textKey, text), guide: changeParts(guide, id, page, parts => parts.map(item => item === part ? { ...part, textKey } : item)) };
}
const write = (lang: LangPack, locale: string, key: string, text: string) => ({ ...lang, [locale]: { ...lang[locale], [key]: text } });
/** A new text appears together with its first words, so an author who writes nothing changes nothing. */
export function addText({ guide, lang }: GuideDraft, id: string, page: number, locale: string, text: string): GuideDraft {
  const next = addPart(guide, id, page, "text");
  return { guide: next.guide, lang: write(lang, locale, next.part.kind === "text" ? next.part.textKey : "", text) };
}
/** A text without words in any language goes away, with the last page when it was alone there. The first page stays. */
export function dropText(guide: Guide, id: string, textKey: string): Guide {
  return withPages(guide, id, pages => {
    const next = pages.map(({ parts }) => ({ parts: parts.filter(part => part.kind !== "text" || part.textKey !== textKey) }));
    while (next.length > 1 && !next[next.length - 1].parts.length) next.pop();
    return next;
  });
}
/** The word above the names. Empty: the one of the game again. */
export function setHeading({ guide, lang }: GuideDraft, category: string | undefined, locale: string, text: string): GuideDraft {
  const topic = category ? guide.categories.find(item => item.id === category)! : guide;
  const headingKey = topic.headingKey ?? (category ? `guide.category.${category}.heading` : "guide.heading");
  lang = write(lang, locale, headingKey, text);
  const used = Object.values(lang).some(strings => strings[headingKey]?.trim());
  return { lang, guide: category ? patchCategory(guide, category, { headingKey: used ? headingKey : undefined }) : { ...guide, headingKey: used ? headingKey : undefined } };
}

/** What is still switched on where a text is cut. */
function openCodes(text: string) {
  let codes = "";
  for (const [code] of text.matchAll(/§./g)) codes = /§r/i.test(code) ? "" : codes.replace(code, "") + code;
  return codes;
}
function halves(text: string, at: number): [string, string] {
  const first = text.slice(0, at).trimEnd(), rest = text.slice(at).trimStart();
  return [first, rest && openCodes(first) + rest];
}

/**
 * Takes what does not fit in this language to the top of the next page. A text that is too long on its own is cut in two:
 * where the page ends in this language, and at about the same share of it in the others.
 */
export function moveOverflow({ guide, lang }: GuideDraft, id: string, page: number, locale: string, stations?: Stations): GuideDraft {
  const entry = guide.entries.find(item => item.id === id)!, { parts } = entry.pages[page];
  const { from } = pageFit(entry, page, lang, locale, stations);
  if (from === undefined || !from && page && parts[0].kind !== "text") return { guide, lang };
  let kept = parts.slice(0, from), moved = parts.slice(from);
  const [first] = moved;
  if (!from && first.kind === "text") {
    const own = resolveProjectText(lang, locale, first.textKey).value;
    const at = cutAt(own, Math.floor((GUIDE_BOOK.room - (page ? 0 : GUIDE_BOOK.heading)) / GUIDE_BOOK.text));
    if (!at) return { guide, lang };
    const rest = textPart() as Extract<GuidePart, { kind: "text" }>, share = at / own.length;
    lang = cloneLang(lang);
    for (const strings of Object.values(lang)) {
      const text = strings[first.textKey];
      if (!text) continue;
      [strings[first.textKey], strings[rest.textKey]] = halves(text, text === own ? at : nearBreak(text, share));
    }
    kept = [first];
    moved = [{ ...rest, ...(first.align ? { align: first.align } : {}) }, ...moved.slice(1)];
  }
  const next = entry.pages[page + 1];
  const joins = next && next.parts.length + moved.length <= GUIDE_LIMITS.parts && freeBlocks(next.parts) >= moved.filter(isBlock).length;
  if (!joins && entry.pages.length >= GUIDE_LIMITS.pages) return { guide, lang };
  // A new page starts with an empty text, which would only be in the way.
  const empty = (part: GuidePart) => part.kind === "text" && !resolveProjectText(lang, locale, part.textKey).value;
  return { lang, guide: withPages(guide, id, pages => [...pages.slice(0, page), { parts: kept },
    { parts: joins ? [...moved, ...(next.parts.length === 1 && empty(next.parts[0]) ? [] : next.parts)] : moved }, ...pages.slice(joins ? page + 2 : page + 1)]) };
}

/** The end of a sentence, or else a gap, closest to a share of the text. Both halves keep something. */
function nearBreak(text: string, share: number) {
  const goal = text.length * share;
  const closest = (pattern: RegExp) => [...text.matchAll(pattern)].map(match => match.index + match[0].length)
    .filter(at => text.slice(0, at).trim() && text.slice(at).trim()).sort((a, b) => Math.abs(a - goal) - Math.abs(b - goal))[0];
  const sentence = closest(/[。！？；\n]|[.!?;]\s/g);
  if (sentence !== undefined && Math.abs(sentence - goal) < text.length / 4) return sentence;
  return closest(/\s|[，、,]/g) ?? Math.max(1, Math.min(text.length - 1, Math.round(goal)));
}
