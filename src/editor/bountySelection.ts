import { useSyncExternalStore } from "react";
import type { BountyBoard } from "../schema/quest";

/** What the bounty editor has open. The book, the bounty list on the left and the properties panel all follow it. */
export type BountySelection = { kind: "info" } | { kind: "bounty" | "pool"; id: string };

const info: BountySelection = { kind: "info" };
const listeners = new Set<() => void>();
let current: BountySelection = info;
/** The page open in the book. Pools have no page, so choosing one leaves the book where it is. */
let page: BountySelection = info;

export function selectBounty(next: BountySelection = info) {
  current = next;
  if (next.kind !== "pool") page = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** Entries that no longer exist (deleted, undone, another project) fall back to the board itself. */
export function useBountySelection(board: BountyBoard | undefined, book = false): BountySelection {
  const selection = useSyncExternalStore(subscribe, () => book ? page : current);
  if (selection.kind === "info") return selection;
  const { kind, id } = selection;
  const exists = board?.pools.some(pool => kind === "pool" ? pool.id === id : pool.bounties.some(offer => offer.id === id));
  return exists ? selection : info;
}
