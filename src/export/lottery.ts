// Mirror of public/template/Quests_BP/scripts/ui/lottery.js (kept equal by tests/runtime/lottery.test.ts).
export const LOTTERY_SUB = 4;
export const LOTTERY_SPIN_TICKS = 120;
const LOTTERY_MIN_CELLS = 30;
export type LotteryPhase = "idle" | "spin" | "done";

export function lotteryDistance(pick: number, size: number) {
  return LOTTERY_MIN_CELLS + ((pick - LOTTERY_MIN_CELLS) % size + size) % size;
}

export function lotteryFrame(tick: number, distance: number, size: number) {
  const x = Math.min(1, Math.max(0, tick / LOTTERY_SPIN_TICKS));
  const quarters = x >= 1 ? distance * LOTTERY_SUB : Math.floor(distance * LOTTERY_SUB * (1 - (1 - x) ** 2));
  return { position: Math.floor(quarters / LOTTERY_SUB) % size, sub: quarters % LOTTERY_SUB, cells: Math.floor(quarters / LOTTERY_SUB) };
}

export const LOTTERY_RARITIES = ["common", "uncommon", "rare", "epic", "legend"] as const;
export type Rarity = typeof LOTTERY_RARITIES[number];
export const lotteryBigWin = (rarity?: string) => rarity === "epic" || rarity === "legend";
/**
 * Name colours by rarity, as Minecraft's own item rarities (§e uncommon, §b rare, §d epic) plus §6 gold for
 * legend; common keeps the default text colour (docs/spec/ftb-parity.md §5).
 */
export const RARITY_COLORS: Readonly<Record<Rarity, [number, number, number] | undefined>> = {
  common: undefined, uncommon: [1, 1, 0.333], rare: [0.333, 1, 1], epic: [1, 0.333, 1], legend: [1, 0.667, 0],
};
export const rarityColor = (rarity?: string) => RARITY_COLORS[rarity as Rarity];

const pad = (value: number) => String(value).padStart(2, "0");

export function lotteryTag(rewardIndex: number, position: number, sub: number, phase: LotteryPhase,
  { canSpin = false, rarity }: { canSpin?: boolean; rarity?: string } = {}) {
  const level = LOTTERY_RARITIES.indexOf(rarity as Rarity);
  const state = phase === "idle" ? `|lot_idle|${canSpin ? "|lot_can|" : "|lot_view|"}` :
    `|lot_${phase}||lot_roll|${phase === "done" && level > 0 ? `|rar:${level}|` : ""}`;
  return `|lottery:${rewardIndex}||lot:${pad(position)}||lot_q${sub}|${state}`;
}

/** Whether a random reward plays the lottery (on unless turned off). */
export const lotteryAnimated = (reward: { type: string; animation?: false }) => reward.type === "random" && reward.animation !== false;
