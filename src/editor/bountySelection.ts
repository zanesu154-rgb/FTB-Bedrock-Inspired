import { useSyncExternalStore } from "react";
import type { BountyBoard, QuestConfig } from "../schema/quest";
import { useEditor } from "../store/editorStore";

/** What the bounty editor has open. The book, the bounty list on the left and the properties panel all follow it. */
export type BountySelection = { kind: "info" } | { kind: "bounty" | "pool"; id: string };

const info: BountySelection = { kind: "info" };
const listeners = new Set<() => void>();
let current: BountySelection = info;
/** Where the book returns when its pool list closes. */
let lastBounty: BountySelection = info;

/** The open board. A board that no longer exists falls back to the first one. */
let boardId: string | undefined;

const pick = (config: QuestConfig, id: string | undefined) => config.bounties?.find(board => board.id === id) ?? config.bounties?.[0];
export const currentBoard = () => pick(useEditor.getState().config, boardId);

export function useBoard(): BountyBoard | undefined {
  const id = useSyncExternalStore(subscribe, () => boardId);
  return useEditor(state => pick(state.config, id));
}

/** Opens something on a board; without a board ID, on the open one. */
export function selectBounty(next: BountySelection = info, board?: string) {
  if (board) {
    if (board !== boardId) lastBounty = info;
    boardId = board;
  }
  current = next;
  if (next.kind !== "pool") lastBounty = next;
  for (const listener of listeners) listener();
}

export const leavePools = () => selectBounty(lastBounty);

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** Entries that no longer exist (deleted, undone, another project) fall back to the board itself. */
export function useBountySelection(board: BountyBoard | undefined): BountySelection {
  const selection = useSyncExternalStore(subscribe, () => current);
  if (selection.kind === "info") return selection;
  const { kind, id } = selection;
  const exists = board?.pools.some(pool => kind === "pool" ? pool.id === id : pool.bounties.some(offer => offer.id === id));
  return exists ? selection : info;
}
