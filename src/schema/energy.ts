import type { ImportedResources } from "../editor/mainPack";

/** Energy stored by UtilityCraft machines (docs/spec/energy-condition.md). */
export const energyKinds = ["any", "battery", "machine", "generator"] as const;
export type EnergyKind = (typeof energyKinds)[number];
export const MAX_ENERGY = 1e15;
export const ENERGY_RADIUS = { min: 2, max: 16 } as const;
/** Every machine has one of these entities, so using the condition means using the pack that defines it. */
export const ENERGY_ENTITY = "utilitycraft:machine_entity";

const units = [["P", 1e15], ["T", 1e12], ["G", 1e9], ["M", 1e6], ["K", 1e3]] as const;

/** 64000 → "64K". Amounts that do not shorten cleanly keep all their digits. */
export function formatEnergy(amount: number): string {
  for (const [unit, size] of units) {
    if (amount < size) continue;
    const short = Number((amount / size).toFixed(3));
    if (Math.round(short * size) === amount) return short + unit;
    break;
  }
  return String(amount);
}

/** Reads "64000", "64,000", "64K" or "1.5 M"; undefined unless it is a whole amount in range. */
export function parseEnergy(text: string): number | undefined {
  const match = /^(\d+(?:\.\d+)?)\s*([kmgtp]?)(?:\s*de)?$/i.exec(text.trim().replace(/[,\uff0c]/g, ""));
  if (!match) return undefined;
  const size = units.find(([unit]) => unit === match[2].toUpperCase())?.[1] ?? 1;
  const amount = Math.round(Number(match[1]) * size * 1000) / 1000;
  return Number.isSafeInteger(amount) && amount >= 1 && amount <= MAX_ENERGY ? amount : undefined;
}

export const hasEnergyPack = (resources: ImportedResources = {}) => Object.keys(resources).some(key => key.includes("utilitycraft:"));
