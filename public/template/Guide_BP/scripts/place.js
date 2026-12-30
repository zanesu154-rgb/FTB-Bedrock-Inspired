// Where the reader is in the book, and what the slots of the window hold there. docs/spec/guide-book.md
import { guide } from "./generated/guide.js";
import { slots, barSteps, freeRowIcons, pageIcons, pageNames, pageRows, rowIcons } from "./generated/window.js";

const byId = new Map(guide.entries.map(entry => [entry.id, entry]));
const entriesOf = category => guide.entries.filter(entry => entry.category === category.id);
/** With one category its entries stand on the first page. */
const only = guide.categories.length === 1 ? guide.categories[0] : undefined;

export const home = Object.freeze({ kind: "home", spread: 0 });

/** The names of the contents page by page: the item of each spot, or nothing where a row is shorter. */
export function contentsPages(items, contents) {
  const pages = [];
  if (contents.style === "list") {
    for (let first = 0; first < items.length; first += pageNames) pages.push(items.slice(first, first + pageNames));
  } else {
    for (let row = 0, next = 0; next < items.length; row++) {
      const size = contents.rows?.[row] ?? freeRowIcons;
      if (row % pageRows === 0) pages.push([]);
      items.slice(next, next + size).forEach((item, column) => { pages.at(-1)[row % pageRows * rowIcons + column] = item; });
      next += size;
    }
  }
  return pages;
}

const listOf = place => {
  const category = place.kind === "category" ? guide.categories.find(entry => entry.id === place.id) : only;
  return { category, pages: contentsPages(category ? entriesOf(category) : guide.categories, (category ?? guide).contents) };
};
/** The first two pages hold the introduction and one page of names, the others two pages of names. */
const spreadOf = page => page ? Math.floor((page + 1) / 2) : 0;
const within = (spread, last) => Math.min(Math.max(0, spread | 0), Math.max(0, last));

/** A place that a changed book no longer has leads back to the first page. */
export function placeOf(place) {
  if (place?.kind === "entry" && byId.has(place.id)) {
    return { ...place, spread: within(place.spread, Math.ceil(byId.get(place.id).pages.length / 2) - 1) };
  }
  const known = place?.kind === "home" || place?.kind === "category" && !only && guide.categories.some(category => category.id === place.id);
  return known ? { ...place, spread: within(place.spread, spreadOf(listOf(place).pages.length - 1)) } : home;
}

/** Back to the page of the contents where the name stands. */
export function backFrom(place) {
  const id = place.kind === "entry" && !only ? byId.get(place.id).category : undefined;
  const to = id ? { kind: "category", id } : home;
  const page = listOf(to).pages.findIndex(names => names.some(item => item?.id === place.id));
  return { ...to, spread: spreadOf(Math.max(0, page)) };
}

export const progress = (entries, read) => ({ done: entries.filter(entry => read.has(entry.id)).length, all: entries.length });

/** Empty and full are only shown when that is exactly true. */
export function barTag({ done, all }) {
  const step = done === 0 || !all ? 0 : done === all ? barSteps : Math.min(barSteps - 1, Math.max(1, Math.round(done / all * barSteps)));
  return `|b${step}|`;
}

// Names of items are white and slanted until a "§r".
const key = text => "§r%" + text;

function contentsPage(out, place, read) {
  const { category, pages } = listOf(place), { spread } = place;
  const { contents, heading } = category ?? guide;
  const last = spreadOf(pages.length - 1);
  out.text[slots.marker] = `|contents|${spread ? "more" : "first"}|${contents.style}|${category ? "entries" : "topics"}|${place.kind}|` +
    (place.kind === "home" ? "" : "back|") + (spread ? "prev|" : "") + (spread < last ? "next|" : "") + (pages[spread * 2] ? "" : "half|");
  if (heading) {
    out.text[slots.marker] += "named|";
    out.text[slots.heading] = key(heading);
  }
  if (!spread) {
    const topic = place.kind === "category" ? category : guide;
    const count = progress(place.kind === "category" ? entriesOf(category) : guide.entries, read);
    out.text[slots.title] = key(topic.title);
    if (topic.wide) out.text[slots.marker] += "wide|";
    if (topic.intro) out.text[slots.intro] = key(topic.intro);
    out.text[slots.progress] = `§r${count.done} / ${count.all}`;
    out.text[slots.bar] = barTag(count);
  }
  [spread ? pages[spread * 2 - 1] : [], pages[spread * 2] ?? []].forEach((names, side) => {
    let unread = "";
    for (let spot = 0; spot < pageIcons; spot++) {
      const index = side * pageIcons + spot, item = names[spot];
      out.text[slots.names + index] = item ? key(item.title) : "|blank|";
      if (!item) continue;
      out.press[slots.names + index] = { kind: category ? "entry" : "category", id: item.id, spread: 0 };
      out.icons[slots.icons + index] = item.icon;
      if (category ? !read.has(item.id) : entriesOf(item).some(({ id }) => !read.has(id))) unread += `|n${index}|`;
    }
    if (unread) out.text[slots.unread + side] = unread;
  });
  turn(out, place, last);
}

function turn(out, place, last) {
  if (place.spread) out.press[slots.prev] = { ...place, spread: place.spread - 1 };
  if (place.spread < last) out.press[slots.next] = { ...place, spread: place.spread + 1 };
}

function entryPage(out, place) {
  const entry = byId.get(place.id), pages = entry.pages.slice(place.spread * 2, place.spread * 2 + 2);
  const more = (place.spread + 1) * 2 < entry.pages.length;
  out.text[slots.marker] = `|entry|back|${place.spread ? "prev|" : "first|"}${more ? "next|" : ""}${entry.wide ? "wide|" : ""}`;
  out.text[slots.title] = key(entry.title);
  let tags = "";
  for (const page of pages) {
    tags += page.tags;
    for (const [slot, text] of page.texts) out.text[slot] = key(text);
    for (const [slot, turns] of page.items) out.items[slot] = turns;
  }
  out.text[slots.kinds] = tags || "|";
  turn(out, place, place.spread + (more ? 1 : 0));
}

/** `text` and `icons` by slot, the `items` that take turns in a slot of a recipe, and where pressing a slot leads. */
export function render(place, read) {
  const out = { text: {}, icons: {}, items: {}, press: {} };
  if (place.kind === "entry") entryPage(out, place);
  else contentsPage(out, place, read);
  if (place.kind !== "home") out.press[slots.back] = backFrom(place);
  for (const slot of Object.keys(out.press)) out.text[slot] ??= "|";
  return out;
}
