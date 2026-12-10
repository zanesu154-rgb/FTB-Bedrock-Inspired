// Lottery animation for random rewards (docs/spec/lottery.md). Pure helpers; chest.js drives the timing.
// Mirrored by src/export/lottery.ts and kept equal by tests/runtime/lottery.test.ts.

/** Steps per cell while rolling: the strip slides a quarter cell at a time. */
export const LOTTERY_SUB = 4;
/** Length of a spin (6 s). */
export const LOTTERY_SPIN_TICKS = 120;
/** Cells a spin travels at least before it can stop. */
const LOTTERY_MIN_CELLS = 30;

/** Cells to travel from position 0 so the strip stops on `pick`. */
export function lotteryDistance(pick, size) {
  return LOTTERY_MIN_CELLS + ((pick - LOTTERY_MIN_CELLS) % size + size) % size;
}

/** Where the strip is `tick` ticks into a spin: ease-out quadratic, quantised to quarter cells. */
export function lotteryFrame(tick, distance, size) {
  const x = Math.min(1, Math.max(0, tick / LOTTERY_SPIN_TICKS));
  const quarters = x >= 1 ? distance * LOTTERY_SUB : Math.floor(distance * LOTTERY_SUB * (1 - (1 - x) ** 2));
  return { position: Math.floor(quarters / LOTTERY_SUB) % size, sub: quarters % LOTTERY_SUB, cells: Math.floor(quarters / LOTTERY_SUB) };
}

/** Rarities a reward can carry; epic and legend wins also play the totem sound. */
export const LOTTERY_RARITIES = ["common", "uncommon", "rare", "epic", "legend"];
export const lotteryBigWin = rarity => rarity === "epic" || rarity === "legend";

const pad = value => String(value).padStart(2, "0");

/** Tags for the detail state slot while the lottery panel is open. */
export function lotteryTag(rewardIndex, position, sub, phase, { canSpin = false, rarity } = {}) {
  const level = LOTTERY_RARITIES.indexOf(rarity);
  const state = phase === "idle" ? `|lot_idle|${canSpin ? "|lot_can|" : "|lot_view|"}` :
    `|lot_${phase}||lot_roll|${phase === "done" && level > 0 ? `|rar:${level}|` : ""}`;
  return `|lottery:${rewardIndex}||lot:${pad(position)}||lot_q${sub}|${state}`;
}
