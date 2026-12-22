import { useEffect, useState } from "react";
import type { Bounty, BountyBoard } from "../schema/quest";
import {
  acceptOffer, boardBenefits, cooldown, discountedCost, fillOffers, newBoard, refreshBoard, rerollSlots, rescheduleRefresh,
  type BoardSlot, type BoardState, type BountyTimings,
} from "./bountyBoard";

type Preview = { state: BoardState; reputation: number };
type PreviewSlot = { readyAt: number } | {
  offer: Bounty; status: Exclude<BoardSlot["state"], "empty">; instance: number; deadline?: number;
};
type SlotAction = "lock" | "accept" | "ready" | "remove";
type Action = { kind: SlotAction; index: number; instance: number }
  | { kind: "refresh"; balance?: number; only?: number }
  | { kind: "timer"; key: keyof BountyTimings; minutes: number };

const tickNow = () => Math.floor(Date.now() / 50);
const startPreview = (tick: number): Preview => ({ state: newBoard(tick), reputation: 0 });

function effectiveTimings(board: BountyBoard, state: BoardState): BountyTimings {
  return {
    refresh: state.timings?.refresh ?? board.refreshMinutes,
    failed: state.timings?.failed ?? board.failedCooldownMinutes ?? 3,
    abandon: state.timings?.abandon ?? board.abandonCooldownMinutes ?? 8,
  };
}

const qualifier = (reputation: number, questComplete: (id: string) => boolean) => ({ requires }: Pick<BountyBoard["pools"][number], "requires">) =>
  reputation >= (requires?.reputation ?? -Infinity) && (!requires?.questId || questComplete(requires.questId));

export function advanceBountyPreview(previous: Preview | undefined, board: BountyBoard, tick: number,
  questComplete: (id: string) => boolean, action?: Action, random = Math.random): Preview {
  const state = previous ? structuredClone(previous.state) : newBoard(tick);
  let reputation = previous?.reputation ?? 0;
  const offers = new Map(board.pools.flatMap(pool => pool.bounties.map(offer => [offer.id, offer] as const)));
  const addReputation = (points: number) => {
    reputation = Math.min(2147483647, Math.max(-2147483648, reputation + points));
  };
  const qualifies = (entry: Pick<BountyBoard["pools"][number], "requires">) => qualifier(reputation, questComplete)(entry);
  // Like readBountyBoard, finish the current draw before applying failure penalties and rereading.
  const read = () => {
    let penalties: number[];
    do {
      penalties = [];
      refreshBoard(state, board, tick, boardBenefits(board, reputation), offers, qualifies,
        offer => penalties.push(-(offer.failReputation ?? 0)), random);
      penalties.forEach(addReputation);
    } while (penalties.length);
  };

  read();
  const { slots: capacity, discount } = boardBenefits(board, reputation);
  if (action?.kind === "refresh" && board.reroll) {
    const price = discountedCost(board.reroll.cost, discount);
    if (action.balance === undefined || action.balance >= price) {
      const slots = rerollSlots(state, board, capacity, qualifies, action.only);
      if (slots.length && action.only === undefined) rescheduleRefresh(state, tick, effectiveTimings(board, state).refresh);
      fillOffers(state, board, slots, qualifies, random);
    }
  } else if (action?.kind === "timer") {
    const { key, minutes } = action;
    if (Number.isFinite(minutes) && minutes >= 0 && minutes <= 1440 && (key !== "refresh" || minutes > 0)) {
      state.timings = { ...state.timings, [key]: minutes };
      if (key === "refresh") rescheduleRefresh(state, tick, minutes);
    }
  } else if (action && "index" in action) {
    const { index, instance, kind } = action;
    const slot = state.slots[index];
    if (slot && slot.state !== "empty" && slot.instance === instance) {
      const offer = offers.get(slot.bountyId)!;
      if (kind === "lock" && index < capacity && slot.state === "offered") {
        if (state.lock === instance) delete state.lock;
        else state.lock = instance;
      } else if (kind === "accept" && index < capacity) {
        // The shared acceptance rule counts active and ready slots in this latest state.
        acceptOffer(state, board, index, instance, offer, tick);
      } else if (kind === "ready" && slot.state === "active") {
        slot.state = "ready";
        slot.record.complete = true;
      } else if (kind === "remove" && slot.state !== "offered") {
        const timings = effectiveTimings(board, state);
        const minutes = slot.state === "ready" ? board.cooldownMinutes : slot.state === "failed" ? timings.failed : timings.abandon;
        if (slot.state === "ready") state.completed = (state.completed ?? 0) + 1;
        cooldown(state, index, tick, minutes);
        addReputation(slot.state === "ready" ? offer.reputation : slot.state === "active" ? -(offer.abandonReputation ?? 0) : 0);
        // The open preview reads the board again to show any newly unlocked or refillable slots.
        read();
      }
    }
  }
  return { state, reputation };
}

export function useBountyPreview(board: BountyBoard | undefined, open: boolean, questComplete: (id: string) => boolean) {
  const [tick, setTick] = useState(tickNow);
  // Boards keep their simulation while another one is open. Editing a board restarts its own.
  const [saved, setSaved] = useState<{ boards: Record<string, { board: BountyBoard; state: BoardState; balance?: number }>; scores: Record<string, number> }>(
    { boards: {}, scores: {} });
  const objective = board?.reputation?.objective ?? "tzgq_rep";
  const entry = board && saved.boards[board.id]?.board === board ? saved.boards[board.id] : undefined;
  const preview: Preview = entry ? { state: entry.state, reputation: saved.scores[objective] ?? 0 } : startPreview(tick);
  const balance = entry?.balance;
  const setBalance = (value: number | undefined) => setSaved(current => !entry || !board ? current :
    ({ ...current, boards: { ...current.boards, [board.id]: { ...current.boards[board.id], balance: value } } }));
  useEffect(() => {
    const current = tickNow();
    setTick(current);
    update(current);
  }, [board]);

  useEffect(() => {
    if (!open || !board) return;
    setTick(tickNow());
    const timer = window.setInterval(() => setTick(tickNow()), 1000);
    return () => window.clearInterval(timer);
  }, [board, open]);

  function update(at: number, action?: Action) {
    if (!board) return;
    // React can replay an updater. Reuse the same random draws for each replay.
    const draws: number[] = [];
    setSaved(current => {
      let index = 0;
      const last = current.boards[board.id];
      const kept = last?.board === board ? last : undefined;
      const { state, reputation } = advanceBountyPreview(kept && { state: kept.state, reputation: current.scores[objective] ?? 0 },
        board, at, questComplete, action, () => {
          const draw = index++;
          return draws[draw] ?? (draws[draw] = Math.random());
        });
      return { boards: { ...current.boards, [board.id]: { board, state, balance: kept?.balance } }, scores: { ...current.scores, [objective]: reputation } };
    });
  }

  useEffect(() => {
    if (open) update(tick);
  }, [board, open, tick]);

  function dispatch(action: Action) {
    const current = tickNow();
    setTick(current);
    update(current, action);
  }

  const { state, reputation } = preview;
  const benefits = board ? boardBenefits(board, reputation) : { slots: 0, discount: 0 };
  const price = board?.reroll && discountedCost(board.reroll.cost, benefits.discount);
  const affordable = price === undefined || balance === undefined || balance >= price;
  const canRefresh = (only?: number) => Boolean(board && affordable && price !== undefined &&
    rerollSlots(state, board, benefits.slots, qualifier(reputation, questComplete), only).length);
  const active = state.slots.filter(slot => slot.state === "active" || slot.state === "ready").length;
  const offers = new Map(board?.pools.flatMap(pool => pool.bounties.map(offer => [offer.id, offer] as const)));
  const slots = state.slots.map((slot): PreviewSlot | undefined => {
    if (slot.state === "empty") return { readyAt: slot.readyAt * 50 };
    const offer = offers.get(slot.bountyId);
    if (!offer) return undefined;
    return {
      offer, status: slot.state, instance: slot.instance,
      deadline: slot.state !== "offered" && slot.deadline !== undefined ? slot.deadline * 50 : undefined,
    };
  });
  return {
    lock: state.lock, completed: state.completed ?? 0, active,
    slots, reputation, capacity: benefits.slots, nextRefresh: state.nextRefresh * 50, now: tick * 50,
    canAccept: Boolean(board && active < board.maxActive),
    canRefresh: canRefresh(), canRefreshSlot: canRefresh, nextInstance: state.serial + 1,
    price, affordable, balance, setBalance,
    timings: board && effectiveTimings(board, state),
    act: (index: number, kind: SlotAction) => {
      const slot = state.slots[index];
      if (slot && slot.state !== "empty") dispatch({ kind, index, instance: slot.instance });
    },
    refresh: (only?: number) => dispatch({ kind: "refresh", balance, only }),
    setTimer: (key: keyof BountyTimings, minutes: number) => dispatch({ kind: "timer", key, minutes }),
  };
}
