// Lottery animation for random rewards (docs/spec/lottery.md). Pure helpers; chest.js drives the timing.
// Mirrored by src/export/lottery.ts and kept equal by tests/runtime/lottery.test.ts.

/** Ticks between steps while the pool idles past the pointer. */
export const LOTTERY_IDLE_TICKS = 6;

/** Gaps between spin steps: slowing from 1 tick to 8 by ×1.15, then 10, 13, 17: about 4.4 s, JJK's curve made shorter. */
export function lotteryDelays() {
  const delays = [];
  for (let gap = 1; gap < 8; gap *= 1.15) delays.push(Math.max(1, Math.round(gap)));
  delays.push(10, 13, 17);
  return delays;
}

/** Where the spin starts so its last step lands on `pick`. */
export function lotteryStart(pick, size, steps = lotteryDelays().length) {
  return (((pick - steps) % size) + size) % size;
}

/** Pool entries with the strictly lowest weight; none when every weight is the same. */
export function lotteryRare(pool) {
  const weights = pool.map(entry => entry.weight);
  const low = Math.min(...weights);
  if (weights.every(weight => weight === low)) return [];
  return weights.flatMap((weight, index) => weight === low ? [index] : []);
}

const pad = value => String(value).padStart(2, "0");

/** Tags for the detail state slot while the lottery panel is open. */
export function lotteryTag(rewardIndex, position, phase, { rare = false, canSpin = false } = {}) {
  return `|lottery:${rewardIndex}||lot:${pad(position)}||lot_${phase}|` +
    (phase === "idle" ? canSpin ? "|lot_can|" : "|lot_view|" : "") + (rare ? "|lot_rare|" : "");
}
