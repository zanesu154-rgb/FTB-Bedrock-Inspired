import { create } from "zustand";
import { contentsPages, contentsSpreads, onlyCategory } from "../../guide/layout";
import type { Guide } from "../../guide/schema";
import type { Issue } from "../../schema/validate";

export type GuidePlace = { kind: "home" | "category" | "entry"; id?: string; spread: number };
type Spot = { page: number; index: number };

/** Where the author is in the guide. It is not saved. */
export const useGuideView = create<{ place: GuidePlace; part?: Spot; editing?: string;
  open: (place: Omit<GuidePlace, "spread"> & { spread?: number }, part?: Spot) => void;
  choose: (part?: Spot) => void; edit: (key?: string) => void;
}>(set => ({
  place: { kind: "home", spread: 0 },
  open: ({ kind, id, spread = 0 }, part) => set({ place: { kind, id, spread }, part, editing: undefined }),
  choose: part => set({ part }),
  edit: editing => set({ editing }),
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

/** A place that undo or another project took away leads to the first page. */
export function validPlace(guide: Guide, place: GuidePlace): GuidePlace {
  const list = place.kind === "entry" ? guide.entries : place.kind === "category" ? guide.categories : undefined;
  const known: GuidePlace = list && !list.some(item => item.id === place.id) ? { kind: "home", spread: 0 } : place;
  return { ...known, spread: Math.min(known.spread, spreadsOf(guide, known) - 1) };
}

export function openGuideIssue({ loc }: Issue) {
  if (loc?.guide) useGuideView.getState().open({ ...loc.guide, spread: Math.floor((loc.guide.page ?? 0) / 2) });
}
