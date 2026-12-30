import { create } from "zustand";
import { contentsPages, contentsSpreads, onlyCategory } from "../../guide/layout";
import { GUIDE_LIMITS, type Guide, type GuideBlock } from "../../guide/schema";
import type { Issue } from "../../schema/validate";

export type GuidePlace = { kind: "home" | "category" | "entry"; id?: string; spread: number };
/** Stands for the key of a text that has no words yet. */
export const newText = (page: number) => "new text " + page;
type Spot = { page: number; index: number };

/** Where the author is in the guide. It is not saved. */
export const useGuideView = create<{ place: GuidePlace; part?: Spot; editing?: string;
  /** The recipe or picture whose window is open. Without an index a new one is made. */
  block?: { kind: GuideBlock["kind"]; page: number; index?: number };
  openBlock: (block?: { kind: GuideBlock["kind"]; page: number; index?: number }) => void;
  open: (place: Omit<GuidePlace, "spread"> & { spread?: number }, part?: Spot) => void;
  choose: (part?: Spot) => void; edit: (key?: string) => void;
}>(set => ({
  place: { kind: "home", spread: 0 },
  open: ({ kind, id, spread = 0 }, part) => set({ place: { kind, id, spread }, part, editing: undefined, block: undefined }),
  choose: part => set({ part }),
  edit: editing => set({ editing }),
  openBlock: block => set({ block }),
}));

/** The names that a contents page lists, and how the author wants them shown. */
export function listed(guide: Guide, place: GuidePlace) {
  const category = place.kind === "category" ? guide.categories.find(item => item.id === place.id) : onlyCategory(guide);
  const items = category ? guide.entries.filter(entry => entry.categoryId === category.id) : guide.categories;
  const { contents } = category ?? guide;
  return { category, items, contents, kind: category ? "entry" as const : "category" as const, pages: contentsPages<Guide["entries"][number] | Guide["categories"][number]>(items, contents) };
}

export const spreadsOf = (guide: Guide, place: GuidePlace) => place.kind === "entry"
  ? Math.ceil(guide.entries.find(entry => entry.id === place.id)!.pages.length / 2) : contentsSpreads(listed(guide, place).pages.length);

/** An entry can always be turned on to two more pages, up to the limit. They exist as soon as something stands on them. */
export function lastSpread(guide: Guide, place: GuidePlace) {
  const count = spreadsOf(guide, place);
  return place.kind === "entry" ? Math.min(count, Math.ceil(GUIDE_LIMITS.pages / 2) - 1) : count - 1;
}

/** A place that undo or another project took away leads to the first page. */
export function validPlace(guide: Guide, place: GuidePlace): GuidePlace {
  const list = place.kind === "entry" ? guide.entries : place.kind === "category" ? guide.categories : undefined;
  const known: GuidePlace = list && !list.some(item => item.id === place.id) ? { kind: "home", spread: 0 } : place;
  return { ...known, spread: Math.min(known.spread, lastSpread(guide, known)) };
}

export function openGuideIssue({ loc }: Issue) {
  if (loc?.guide) useGuideView.getState().open({ ...loc.guide, spread: Math.floor((loc.guide.page ?? 0) / 2) });
}
