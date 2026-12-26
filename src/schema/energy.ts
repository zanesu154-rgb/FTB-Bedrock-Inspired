import type { ImportedResources } from "../editor/mainPack";

/** Energy, liquids and gases stored by UtilityCraft machines (docs/spec/energy-condition.md, docs/spec/liquid-gas-condition.md). */
export const energyKinds = ["any", "battery", "machine", "generator", "tank"] as const;
export type EnergyKind = (typeof energyKinds)[number];
/** No resource means energy, as in projects made before liquids and gases. */
export const storedResources = ["liquid", "gas"] as const;
export type StoredResource = (typeof storedResources)[number];
type Stored = { resource?: StoredResource };

export const targetsFor = (resource?: StoredResource): EnergyKind[] => resource ? ["any", "tank", "machine", "generator"] : ["any", "battery", "machine", "generator"];
export const defaultAmount = (resource?: StoredResource) => resource ? 8000 : 64000;
export const defaultBlock = (resource?: StoredResource) => "utilitycraft:" + (resource ? `basic_${resource === "liquid" ? "fluid" : "gas"}_tank` : "crusher");
export const storedIcon = ({ resource }: Stored) => resource === "liquid" ? "minecraft:water_bucket" : resource === "gas" ? "minecraft:glass_bottle" : "minecraft:redstone";

/** What UtilityCraft 3.6.3 can store, by its internal names. Gases go without their "_gas" ending. */
export const knownContents: Record<StoredResource, readonly string[]> = {
  liquid: ["water", "lava", "milk", "xp", "crude_oil", "petroleum", "diesel", "heavy_water", "sulfuric_acid", "saline_coolant"],
  gas: ["hydrogen", "oxygen", "methane", "steam", "fluorine", "hydrogen_fluoride", "heated_saline_coolant", "nuclear_waste",
    "natural_uranium_hexafluoride", "enriched_uranium_hexafluoride", "depleted_uranium_hexafluoride"],
};
export const CONTENT = /^[a-z0-9_]{1,64}$/;

/** "Hydrogen Gas" → "hydrogen"; undefined when the text cannot be a name. */
export function contentId(text: string, resource: StoredResource): string | undefined {
  const id = text.trim().toLowerCase().replace(/[\s_-]+/g, "_");
  const short = resource === "gas" ? id.replace(/_gas$/, "") : id;
  return CONTENT.test(short) ? short : undefined;
}

/** "liquid_oxygen" → "Liquid Oxygen", for names without a translation. */
export const contentTitle = (id: string) => id.split("_").filter(Boolean).map(word => word[0].toUpperCase() + word.slice(1)).join(" ") || id;

/** Packs that extend UtilityCraft bring a tank entity for each liquid or gas they add. */
export function packContents(resource: StoredResource, resources: ImportedResources = {}): string[] {
  const tank = `entity:utilitycraft:${resource === "liquid" ? "fluid" : "gas"}_tank_`;
  const found = Object.keys(resources).flatMap(key => key.startsWith(tank) ? contentId(key.slice(tank.length), resource) ?? [] : []);
  return [...new Set(found)].filter(id => !knownContents[resource].includes(id)).sort();
}

const TANK = /^utilitycraft:(basic|advanced|expert|ultimate)_(fluid|gas)_tank$/;
const TANK_SIZE: Record<string, number> = { basic: 8000, advanced: 32000, expert: 128000, ultimate: 512000 };

/** Why none of the chosen tanks can ever hold this, if that is certain. */
export function tankProblem(resource: StoredResource | undefined, blocks: string[], amount: number): "kind" | "size" | undefined {
  const tanks = blocks.map(id => TANK.exec(id));
  if (!tanks.length || tanks.some(tank => !tank)) return undefined;
  const fitting = tanks.filter(tank => resource && tank![2] === (resource === "liquid" ? "fluid" : "gas"));
  if (!fitting.length) return "kind";
  return fitting.every(tank => TANK_SIZE[tank![1]] < amount) ? "size" : undefined;
}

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

/** Liquids and gases are stored in mB and shown in buckets of 1000 mB. */
export const formatBuckets = (amount: number) => formatEnergy(amount / 1000);
export function parseBuckets(text: string): number | undefined {
  const match = /^(\d+(?:\.\d+)?)\s*([kmgt]?)$/i.exec(text.trim().replace(/[,\uff0c]/g, ""));
  if (!match) return undefined;
  const size = units.find(([unit]) => unit === match[2].toUpperCase())?.[1] ?? 1;
  const exact = Number(match[1]) * size * 1000, amount = Math.round(exact);
  return Math.abs(exact - amount) < 1e-6 * Math.max(1, amount) && amount >= 1 && amount <= MAX_ENERGY ? amount : undefined;
}

export const hasEnergyPack = (resources: ImportedResources = {}) => Object.keys(resources).some(key => key.includes("utilitycraft:"));
