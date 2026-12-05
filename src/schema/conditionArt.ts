export const dimensionItems: Record<string, string> = {
  "minecraft:overworld": "minecraft:grass_block",
  "minecraft:nether": "minecraft:netherrack",
  "minecraft:the_end": "minecraft:end_stone",
};

export function biomeItem(id: string) {
  if (/nether|hell|crimson|warped|basalt|soul_sand/.test(id)) return "minecraft:netherrack";
  if (/the_end|end_/.test(id)) return "minecraft:end_stone";
  if (/snow|frozen|ice/.test(id)) return "minecraft:snow";
  if (/desert|beach|badlands/.test(id)) return "minecraft:sand";
  if (/ocean|river/.test(id)) return "minecraft:water_bucket";
  return "minecraft:grass_block";
}

export const representativeTextures: Record<string, string> = {
  "minecraft:grass_block": "textures/blocks/grass_top",
  "minecraft:netherrack": "textures/blocks/netherrack",
  "minecraft:end_stone": "textures/blocks/end_stone",
  "minecraft:snow": "textures/blocks/snow",
};

export const spawnEggTextures = Object.fromEntries(
  ["zombie", "skeleton", "creeper", "spider", "cow", "pig", "chicken", "sheep", "enderman", "villager"]
    .map(name => [`minecraft:${name}_spawn_egg`, `textures/items/spawn_eggs/spawn_egg_${name}`]),
);
