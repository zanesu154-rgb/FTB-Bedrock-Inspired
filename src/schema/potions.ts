import names from "./potionNames.generated.json";

/** Potion types as brewing recipes name them, and what their bottles are called in texture files. */
const art: Record<string, string> = {
  awkward: "", mundane: "", long_mundane: "", thick: "", swiftness: "moveSpeed", strength: "damageBoost", healing: "heal", harming: "harm",
  leaping: "jump", regeneration: "regeneration", poison: "poison", weakness: "weakness", slowness: "moveSlowdown", nightvision: "nightVision",
  invisibility: "invisibility", fire_resistance: "fireResistance", water_breathing: "waterBreathing", turtle_master: "turtleMaster",
  slow_falling: "slowFall", wind_charged: "windCharged", weaving: "weaving", oozing: "oozing", infested: "infested", freezing: "freezing", wither: "wither",
};
const bottles = ["minecraft:potion", "minecraft:splash_potion", "minecraft:lingering_potion"];
const table: Record<string, Record<string, string[]>> = names.names;

export const potionTypes: readonly string[] = names.types;
export const isPotion = (itemId: string) => bottles.includes(itemId);

function split(type: string) {
  const [, grade, plain] = /^(?:(long|strong)_)?(.+)$/.exec(type)!;
  return Object.hasOwn(art, type) ? { base: type } : { base: plain, grade };
}

/** Name of a filled bottle. Longer and stronger potions share the plain one's name in the game, so they get a note. */
export function potionName(itemId: string, type: string, locale: string, long: (potion: string) => string): string | undefined {
  const { base, grade } = split(type);
  const name = (table[base]?.[locale] ?? table[base]?.en_US)?.[bottles.indexOf(itemId)];
  return !name || !grade ? name : grade === "strong" ? `${name} II` : long(name);
}

/** The game's own texture of a filled bottle. */
export function potionTexture(itemId: string, type: string): string | undefined {
  const name = art[split(type).base];
  if (name === undefined || !isPotion(itemId)) return;
  const kind = itemId.slice("minecraft:".length).replace(/_?potion$/, "");
  return "textures/items/potion_bottle_" + ([kind, name].filter(Boolean).join("_") || "drinkable");
}

export const potionTextures = bottles.flatMap(id => Object.keys(art).map(type => potionTexture(id, type)!));
