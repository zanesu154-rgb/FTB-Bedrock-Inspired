// Where the reader is in the book, and what the slots of the window hold there. docs/spec/guide-book.md
import { guide } from "./generated/guide.js";
import { slots, barSteps, partsPerPage, namesAtOnce, rowIcons, unreadPerSlot } from "./generated/window.js";

const byId = new Map(guide.entries.map(entry => [entry.id, entry]));
const entriesOf = category => guide.entries.filter(entry => entry.category === category.id);
/** With one category its entries stand on the first page. */
const only = guide.categories.length === 1 ? guide.categories[0] : undefined;

export const home = Object.freeze({ kind: "home" });

/** A place that a changed book no longer has leads back to the first page. */
export function placeOf(place) {
  if (place?.kind === "category" && !only && guide.categories.some(category => category.id === place.id)) return place;
  if (place?.kind === "entry" && byId.has(place.id)) {
    return { ...place, spread: Math.min(Math.max(0, place.spread | 0), Math.ceil(byId.get(place.id).pages.length / 2) - 1) };
  }
  return home;
}

export function backFrom(place) {
  if (place.kind !== "entry" || only) return home;
  return { kind: "category", id: byId.get(place.id).category };
}

export const progress = (entries, read) => ({ done: entries.filter(entry => read.has(entry.id)).length, all: entries.length });

/** Empty and full are only shown when that is exactly true. */
export function barCode({ done, all }) {
  const step = done === 0 || !all ? 0 : done === all ? barSteps : Math.min(barSteps - 1, Math.max(1, Math.round(done / all * barSteps)));
  return String.fromCharCode(97 + Math.floor(step / 7), 97 + step % 7);
}

/** The slot of every icon. Rows are shorter where the author wants it, so some slots stay unused. */
export function spots(count, contents) {
  if (contents.style === "list") return Array.from({ length: count }, (_, index) => index);
  const result = [];
  for (let row = 0; result.length < count; row++) {
    const size = Math.min(count - result.length, contents.rows?.[row] ?? rowIcons);
    for (let column = 0; column < size; column++) result.push(row * rowIcons + column);
  }
  return result;
}

const key = text => "%" + text;

function contentsPage(out, place, read) {
  const category = place.kind === "category" ? guide.categories.find(entry => entry.id === place.id) : only;
  const shown = category ? entriesOf(category) : guide.categories;
  const contents = category?.contents ?? guide.contents;
  const topic = place.kind === "category" ? category : guide;
  const count = progress(place.kind === "category" ? shown : guide.entries, read);
  out.text[slots.marker] = `|contents|${place.kind}|${contents.style}|${category ? "entries" : "topics"}|${place.kind === "home" ? "" : "back|"}`;
  out.text[slots.title] = key(topic.title);
  if (topic.intro) out.text[slots.intro] = key(topic.intro);
  out.text[slots.progress] = `§r${count.done} / ${count.all}`;
  out.text[slots.bar] = barCode(count);
  for (let index = 0; index < namesAtOnce; index++) out.text[slots.names + index] = "|blank|";
  const unread = [];
  spots(shown.length, contents).forEach((spot, index) => {
    const entry = shown[index];
    out.text[slots.names + spot] = key(entry.title);
    out.press[slots.names + spot] = { kind: category ? "entry" : "category", id: entry.id, spread: 0 };
    out.icons[slots.icons + spot] = entry.icon;
    if (category ? !read.has(entry.id) : entriesOf(entry).some(({ id }) => !read.has(id))) unread.push(spot);
  });
  for (const spot of unread) {
    const slot = slots.unread + Math.floor(spot / unreadPerSlot);
    out.text[slot] = (out.text[slot] ?? "") + `|n${spot}|`;
  }
}

function entryPage(out, place) {
  const entry = byId.get(place.id), pages = entry.pages.slice(place.spread * 2, place.spread * 2 + 2);
  const more = (place.spread + 1) * 2 < entry.pages.length;
  out.text[slots.marker] = `|entry|back|${place.spread ? "prev|" : "first|"}${more ? "next|" : ""}`;
  out.text[slots.title] = key(entry.title);
  let kinds = "";
  pages.forEach((parts, side) => parts.forEach((part, index) => {
    if (part.text) out.text[(side ? slots.right : slots.left) + index] = key(part.text);
    kinds += `|${side * partsPerPage + index}${part.kind}|`;
  }));
  out.text[slots.kinds] = kinds || "|";
  if (place.spread) out.press[slots.prev] = { ...place, spread: place.spread - 1 };
  if (more) out.press[slots.next] = { ...place, spread: place.spread + 1 };
}

/** `text` and `icons` by slot, and where pressing a slot leads. */
export function render(place, read) {
  const out = { text: {}, icons: {}, press: {} };
  if (place.kind === "entry") entryPage(out, place);
  else contentsPage(out, place, read);
  if (place.kind !== "home") out.press[slots.back] = backFrom(place);
  for (const slot of Object.keys(out.press)) out.text[slot] ??= "|";
  return out;
}
