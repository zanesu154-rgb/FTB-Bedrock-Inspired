import type { Bounty, BountyBoard, BountyCost, BountyPool } from "../schema/quest";

// Mirror of public/template/Quests_BP/scripts/bounty/board.js.
// The runtime parity test checks the emitted JavaScript against the packed file.
export type BountyTimings = Record<"refresh" | "failed" | "abandon", number>;
export type BoardSlot =
  | { state: "empty"; readyAt: number; waitingForRefresh?: boolean; bountyId?: undefined }
  | { state: "offered"; bountyId: string; instance: number }
  | { state: "active" | "ready" | "failed"; bountyId: string; instance: number; acceptedAt: number; deadline?: number;
      record: { revision: number; complete: boolean; conditions: Record<string, unknown>; rewards: Record<string, unknown> } };

export type BoardState = {
  v: 1;
  lock?: number;
  completed?: number;
  serial: number;
  nextRefresh: number;
  slots: BoardSlot[];
  timings?: Partial<BountyTimings>;
};

type FilteredBoard = BountyBoard & { missingAddons?: (id: string) => string[] };
/** Pools and single bounties carry the same kind of requirement. */
type Qualifies = (entry: Pick<BountyPool, "requires">) => boolean;

export const BOUNTY_PROPERTY = "tzgq:bounty";
const ticks = (minutes: number) => Math.max(1, Math.round(minutes * 1200));
const empty = (readyAt: number): Extract<BoardSlot, { state: "empty" }> => ({ state: "empty", readyAt });

export function newBoard(now: number): BoardState {
  return { v: 1, serial: 0, nextRefresh: now, slots: [] };
}

export function rescheduleRefresh(state: BoardState, now: number, minutes: number) {
  state.nextRefresh = now + ticks(minutes);
  for (const slot of state.slots) {
    if (slot.state === "empty" && slot.waitingForRefresh) slot.readyAt = state.nextRefresh;
  }
}

export function boardBenefits(board: BountyBoard, reputation: number) {
  let slots = board.slots, discount = 0;
  for (const unlock of board.reputation?.unlocks ?? []) {
    if (reputation < unlock.at) continue;
    slots += unlock.slots ?? 0;
    discount = Math.max(discount, unlock.rerollDiscount ?? 0);
  }
  return { slots: Math.min(8, slots), discount };
}

function weighted<T extends { weight: number }>(entries: T[], random: () => number) {
  let position = random() * entries.reduce((sum, entry) => sum + entry.weight, 0);
  for (const entry of entries) {
    position -= entry.weight;
    if (position < 0) return entry;
  }
  return entries.at(-1);
}

export function drawOffer(pools: BountyPool[], used: Set<string>, qualifies: Qualifies, random = Math.random) {
  const candidates = pools.filter(qualifies).map(pool => ({
    weight: pool.weight, entries: pool.bounties.filter(bounty => !used.has(bounty.id) && qualifies(bounty)),
  })).filter(pool => pool.entries.length);
  if (!candidates.length) return undefined;
  const pool = weighted(candidates, random)!;
  return weighted(pool.entries, random);
}

/** Offered slots are redrawn and empty slots skip their cooldown. Accepted bounties never change. */
export function rerollSlots(state: BoardState, board: FilteredBoard, capacity: number, qualifies: Qualifies, only?: number) {
  const indices = state.slots.flatMap((slot, index) => {
    if (index >= capacity || (only !== undefined && only !== index)) return [];
    if (slot.state === "empty") return [index];
    return only === undefined && slot.state === "offered" && slot.instance !== state.lock ? [index] : [];
  });
  // Never charge for a refresh that cannot draw anything.
  const used = new Set(state.slots.flatMap((slot, index) => !indices.includes(index) && slot.bountyId ? [slot.bountyId] : []));
  if (board.missingAddons) {
    for (const pool of board.pools) for (const bounty of pool.bounties) if (board.missingAddons(bounty.id).length) used.add(bounty.id);
  }
  return board.pools.some(pool => qualifies(pool) && pool.bounties.some(bounty => !used.has(bounty.id) && qualifies(bounty))) ? indices : [];
}

export function fillOffers(state: BoardState, board: FilteredBoard, indices: number[], qualifies: Qualifies, random?: () => number) {
  if (indices.length && board.missingAddons) {
    const missing = board.missingAddons;
    const pools = board.pools.map(pool => ({
      ...pool, bounties: pool.bounties.filter(entry => !missing(entry.id).length),
    })).filter(pool => pool.bounties.length);
    board = { ...board, pools };
  }
  const replace = new Set(indices);
  const used = new Set(state.slots.flatMap((slot, index) => !replace.has(index) && slot.bountyId ? [slot.bountyId] : []));
  for (const index of indices) {
    const bounty = drawOffer(board.pools, used, qualifies, random);
    if (!bounty) {
      state.slots[index] = { ...empty(state.nextRefresh), waitingForRefresh: true };
      continue;
    }
    used.add(bounty.id);
    state.slots[index] = { state: "offered", bountyId: bounty.id, instance: ++state.serial };
  }
}

export function cooldown(state: BoardState, index: number, now: number, minutes: number) {
  state.slots[index] = empty(minutes ? now + ticks(minutes) : now);
}

export function refreshBoard(state: BoardState, board: FilteredBoard, now: number, benefits: { slots: number }, offers: ReadonlyMap<string, Bounty>,
  qualifies: Qualifies, fail?: (bounty: Bounty) => void, random?: () => number) {
  const fresh = now >= state.nextRefresh;
  if (fresh) {
    const period = ticks(state.timings?.refresh ?? board.refreshMinutes);
    state.nextRefresh += (Math.floor((now - state.nextRefresh) / period) + 1) * period;
  }
  while (state.slots.length < benefits.slots) state.slots.push(empty(now));
  const changes: number[] = [];
  for (const [index, slot] of state.slots.entries()) {
    const bounty = offers.get(slot.bountyId!);
    if (bounty && board.missingAddons?.(bounty.id).length) {
      // Redraw unaccepted offers, but leave the player's accepted records untouched.
      if (slot.state === "offered" && index < benefits.slots) changes.push(index);
      continue;
    }
    if (slot.bountyId && !bounty) state.slots[index] = empty(now);
    else if (slot.state === "active" && slot.deadline !== undefined && now >= slot.deadline) {
      slot.state = "failed";
      fail?.(bounty!);
      continue;
    }
    const current = state.slots[index];
    if (index >= benefits.slots) {
      if (current.state === "offered") state.slots[index] = empty(now);
      continue;
    }
    if ((fresh && current.state === "offered") || (current.state === "empty" && now >= current.readyAt)) changes.push(index);
  }
  if (state.lock !== undefined) {
    const locked = state.slots.findIndex(slot => slot.state === "offered" && slot.instance === state.lock);
    const offer = locked < 0 ? undefined : offers.get(state.slots[locked].bountyId!);
    if (!offer || locked >= benefits.slots || board.missingAddons?.(offer.id).length ||
        !board.pools.some(pool => pool.bounties.some(entry => entry.id === offer.id && qualifies(entry)) && qualifies(pool))) {
      delete state.lock;
      if (offer && locked < benefits.slots && !changes.includes(locked)) changes.push(locked);
    } else {
      const position = changes.indexOf(locked);
      if (position >= 0) changes.splice(position, 1);
    }
  }
  fillOffers(state, board, changes, qualifies, random);
}

export function acceptOffer(state: BoardState, board: FilteredBoard, index: number, instance: number, bounty: Bounty | undefined, now: number) {
  const slot = state.slots[index];
  if (!bounty || slot?.state !== "offered" || slot.instance !== instance) return false;
  if (board.missingAddons?.(bounty.id).length) return false;
  const active = state.slots.filter(entry => entry.state === "active" || entry.state === "ready").length;
  const inactive = board.missingAddons ? state.slots.filter(entry =>
    (entry.state === "active" || entry.state === "ready") && board.missingAddons?.(entry.bountyId).length).length : 0;
  if (inactive) board = { ...board, maxActive: board.maxActive + inactive };
  if (active >= board.maxActive) return false;
  if (state.lock === instance) delete state.lock;
  state.slots[index] = {
    ...slot, state: "active", acceptedAt: now,
    ...(bounty.timeLimitMinutes ? { deadline: now + ticks(bounty.timeLimitMinutes) } : {}),
    record: { revision: 0, complete: false, conditions: {}, rewards: {} },
  };
  return true;
}

export const discountedCost = (cost: BountyCost, discount: number) => Math.ceil(("count" in cost ? cost.count : cost.amount) * (100 - discount) / 100);
