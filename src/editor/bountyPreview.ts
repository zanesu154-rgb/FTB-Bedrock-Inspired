import { useEffect, useState } from "react";
import type { Bounty, BountyBoard } from "../schema/quest";

type OfferSlot = { offer: Bounty; status: "offered" | "active" | "ready" | "failed"; deadline?: number };
type Slot = OfferSlot | { readyAt: number } | undefined;
type PreviewBoard = { slots: Slot[]; reputation: number; nextRefresh: number };

export function useBountyPreview(board: BountyBoard | undefined, open: boolean, questComplete: (id: string) => boolean) {
  const [now, setNow] = useState(Date.now);
  const [preview, setPreview] = useState<PreviewBoard>({ slots: [], reputation: 0, nextRefresh: 0 });

  function fill(state: PreviewBoard, tick: number, refresh: boolean, manual = false) {
    if (!board) return state;
    const capacity = slotsFor(board, state.reputation);
    const slots = Array.from({ length: Math.max(capacity, state.slots.length) }, (_, index) => {
      const slot = state.slots[index];
      return index >= capacity && slot && "offer" in slot && slot.status === "offered" ? undefined : slot;
    });
    const replace = slots.map((slot, index) => index < capacity && (
      slot && "offer" in slot ? refresh && slot.status === "offered" : !manual && (!slot || tick >= slot.readyAt)));
    const used = new Set(slots.flatMap((slot, index) => !replace[index] && slot && "offer" in slot ? [slot.offer.id] : []));
    const pools = board.pools.filter(pool => state.reputation >= (pool.requires?.reputation ?? 0) &&
      (!pool.requires?.questId || questComplete(pool.requires.questId)));
    for (let index = 0; index < slots.length; index++) {
      if (!replace[index]) continue;
      const candidates = pools.map(pool => ({ ...pool, bounties: pool.bounties.filter(offer => !used.has(offer.id)) }))
        .filter(pool => pool.bounties.length);
      const pool = weighted(candidates);
      const offer = pool && weighted(pool.bounties);
      slots[index] = offer ? { offer, status: "offered" } : { readyAt: state.nextRefresh };
      if (offer) used.add(offer.id);
    }
    return { ...state, slots };
  }

  useEffect(() => {
    const tick = Date.now();
    setNow(tick);
    setPreview(fill({ slots: [], reputation: 0, nextRefresh: tick + (board?.refreshMinutes ?? 5) * 60000 }, tick, false));
  // Reset the simulated player when the authored board changes.
  }, [board]);

  useEffect(() => {
    if (!open || !board) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [board, open]);

  useEffect(() => {
    if (!board || !open || !preview.nextRefresh) return;
    const expired = preview.slots.some(slot => slot && "offer" in slot && slot.status === "active" && slot.deadline !== undefined && slot.deadline <= now);
    const refresh = now >= preview.nextRefresh;
    const capacity = slotsFor(board, preview.reputation);
    const refill = preview.slots.some((slot, index) => index < capacity && slot && "readyAt" in slot && slot.readyAt <= now);
    if (!expired && !refresh && !refill) return;
    setPreview(current => {
      let reputation = current.reputation;
      const slots = current.slots.map(slot => {
        if (!slot || !("offer" in slot) || slot.status !== "active" || slot.deadline === undefined || slot.deadline > now) return slot;
        reputation -= slot.offer.failReputation ?? 0;
        return { ...slot, status: "failed" } as const;
      });
      return fill({ slots, reputation, nextRefresh: refresh ? now + board.refreshMinutes * 60000 : current.nextRefresh }, now, refresh);
    });
  }, [now, board, open, preview]);

  const capacity = board ? slotsFor(board, preview.reputation) : 0;
  const active = preview.slots.filter(slot => slot && "offer" in slot && (slot.status === "active" || slot.status === "ready")).length;
  const canAccept = Boolean(board && active < board.maxActive);
  const canRefresh = preview.slots.some((slot, index) => index < capacity && slot && "offer" in slot && slot.status === "offered");

  function act(index: number, action: "accept" | "ready" | "remove") {
    if (!board) return;
    const tick = Date.now();
    setNow(tick);
    setPreview(current => {
      const slot = current.slots[index];
      if (!slot || !("offer" in slot)) return current;
      const slots = current.slots.slice();
      let reputation = current.reputation;
      if (action === "accept" && slot.status === "offered" && canAccept && index < capacity) {
        slots[index] = { ...slot, status: "active", deadline: slot.offer.timeLimitMinutes ? tick + slot.offer.timeLimitMinutes * 60000 : undefined };
      } else if (action === "ready" && slot.status === "active") {
        slots[index] = { ...slot, status: "ready" };
      } else if (action === "remove" && slot.status !== "offered") {
        const minutes = slot.status === "ready" ? board.cooldownMinutes : slot.status === "failed" ? board.failedCooldownMinutes : board.abandonCooldownMinutes;
        reputation += slot.status === "ready" ? slot.offer.reputation : slot.status === "active" ? -(slot.offer.abandonReputation ?? 0) : 0;
        slots[index] = { readyAt: tick + minutes * 60000 };
      } else return current;
      return fill({ ...current, slots, reputation }, tick, false);
    });
  }

  return { ...preview, now, capacity, canAccept, canRefresh, act,
    refresh: () => setPreview(current => fill(current, Date.now(), true, true)) };
}

function slotsFor(board: BountyBoard, reputation: number) {
  return board.slots + (board.reputation?.unlocks ?? [])
    .reduce((count, rule) => count + (reputation >= rule.at ? rule.slots ?? 0 : 0), 0);
}

function weighted<T extends { weight: number }>(entries: readonly T[]): T | undefined {
  let roll = Math.random() * entries.reduce((sum, entry) => sum + entry.weight, 0);
  return entries.find(entry => (roll -= entry.weight) < 0);
}
