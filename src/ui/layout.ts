import { useSyncExternalStore } from "react";

/** Editor layout (spec mobile §4.1). */
export type Layout = "portrait" | "compact" | "wide";

const PORTRAIT = "(orientation: portrait) and (max-width: 1100px)";
const COMPACT = "(max-width: 900px)";
const TOUCH = "(pointer: coarse)";
const queries = [PORTRAIT, COMPACT, TOUCH];

const subscribe = (listener: () => void) => {
  const lists = queries.map(query => window.matchMedia(query));
  for (const list of lists) list.addEventListener("change", listener);
  return () => { for (const list of lists) list.removeEventListener("change", listener); };
};

export function currentLayout(): Layout {
  if (window.matchMedia(PORTRAIT).matches) return "portrait";
  return window.matchMedia(COMPACT).matches ? "compact" : "wide";
}

export const isTouch = () => window.matchMedia(TOUCH).matches;

export function useLayout(): Layout {
  return useSyncExternalStore(subscribe, currentLayout, () => "wide" as const);
}

export function useTouch(): boolean {
  return useSyncExternalStore(subscribe, isTouch, () => false);
}
