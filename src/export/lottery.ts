// Mirror of public/template/Quests_BP/scripts/ui/lottery.js (kept equal by tests/runtime/lottery.test.ts).
export const LOTTERY_IDLE_TICKS = 6;
export type LotteryPhase = "idle" | "spin" | "done";

export function lotteryDelays(): number[] {
  const delays: number[] = [];
  for (let gap = 1; gap < 8; gap *= 1.15) delays.push(Math.max(1, Math.round(gap)));
  delays.push(10, 13, 17);
  return delays;
}

export function lotteryStart(pick: number, size: number, steps = lotteryDelays().length) {
  return (((pick - steps) % size) + size) % size;
}

export function lotteryRare(pool: readonly { weight: number }[]): number[] {
  const weights = pool.map(entry => entry.weight);
  const low = Math.min(...weights);
  if (weights.every(weight => weight === low)) return [];
  return weights.flatMap((weight, index) => weight === low ? [index] : []);
}

const pad = (value: number) => String(value).padStart(2, "0");

export function lotteryTag(rewardIndex: number, position: number, phase: LotteryPhase,
  { rare = false, canSpin = false }: { rare?: boolean; canSpin?: boolean } = {}) {
  return `|lottery:${rewardIndex}||lot:${pad(position)}||lot_${phase}|` +
    (phase === "idle" ? canSpin ? "|lot_can|" : "|lot_view|" : "") + (rare ? "|lot_rare|" : "");
}

/** Whether a random reward plays the lottery (on unless turned off). */
export const lotteryAnimated = (reward: { type: string; animation?: false }) => reward.type === "random" && reward.animation !== false;
