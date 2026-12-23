import { isResourceId, recipeStations, type Recipe, type RecipeCell, type RecipeStation } from "../schema/quest";
import { blankRecipe, RECIPE_CELL_LIMIT, stationLayouts } from "../schema/recipe";
import { ITEM_FAMILIES } from "../skin/itemFamilies";

/** A cell of a recipe read from a pack. `potion` names what is in the bottle; quests keep that as a text. */
export type SourceCell = RecipeCell & { potion?: string };
export type SourceRecipe = { station: RecipeStation; inputs: (SourceCell | null)[]; output: SourceCell; shapeless?: true };
export type ItemTags = Record<string, readonly string[]>;

const mc = (names: string) => names.split(" ").map(name => "minecraft:" + name);
/** Vanilla item tags used by recipes. Families cover logs, planks, wool and the like. */
const vanillaTags: ItemTags = {
  ...Object.fromEntries(ITEM_FAMILIES.flatMap(({ tag, members }) => tag ? [[tag, members]] : [])),
  "minecraft:coals": mc("coal charcoal"),
  "minecraft:egg": mc("egg brown_egg blue_egg"),
  "minecraft:logs_that_burn": mc("oak_log spruce_log birch_log jungle_log acacia_log dark_oak_log mangrove_log cherry_log"),
  "minecraft:metal_nuggets": mc("iron_nugget gold_nugget copper_nugget"),
  "minecraft:mushrooms_for_stew": mc("brown_mushroom red_mushroom"),
  "minecraft:soul_fire_base_blocks": mc("soul_sand soul_soil"),
  "minecraft:stone_tool_materials": mc("cobblestone blackstone cobbled_deepslate"),
  "minecraft:stone_crafting_materials": mc("cobblestone blackstone cobbled_deepslate"),
  "minecraft:wooden_slabs": mc("oak_slab spruce_slab birch_slab jungle_slab acacia_slab dark_oak_slab mangrove_slab cherry_slab"),
};

const record = (value: unknown): Record<string, unknown> => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};

const woods = "oak spruce birch jungle acacia dark_oak".split(" ");
const colors = "white orange magenta light_blue yellow lime pink gray light_gray cyan purple blue brown green red black".split(" ");
const each = (names: string[], suffix: string, prefix = "") => names.map(name => prefix + name + suffix);
/** Items recipes still write as one ID and a data value. The current ID comes from the value's place in the list. */
const variants: Record<string, readonly string[]> = {
  banner_pattern: each("creeper skull flower mojang field_masoned bordure_indented piglin globe flow guster".split(" "), "_banner_pattern"),
  boat: [...each(woods, "_boat"), "mangrove_boat", "bamboo_raft", "cherry_boat", "pale_oak_boat"],
  carpet: each(colors, "_carpet"),
  chest_boat: [...each(woods, "_chest_boat"), "mangrove_chest_boat", "bamboo_chest_raft", "cherry_chest_boat", "pale_oak_chest_boat"],
  coal: ["coal", "charcoal"],
  dye: `ink_sac red_dye green_dye cocoa_beans lapis_lazuli purple_dye cyan_dye light_gray_dye gray_dye pink_dye lime_dye yellow_dye
    light_blue_dye magenta_dye orange_dye bone_meal black_dye brown_dye blue_dye white_dye glow_ink_sac`.split(/\s+/),
  fish: ["cod", "salmon", "tropical_fish", "pufferfish"],
  log: each(woods.slice(0, 4), "_log"), log2: each(woods.slice(4), "_log"),
  planks: each(woods, "_planks"),
  skull: "skeleton_skull wither_skeleton_skull zombie_head player_head creeper_head dragon_head piglin_head".split(" "),
  stone: "stone granite polished_granite diorite polished_diorite andesite polished_andesite".split(" "),
  wood: [...each(woods, "_wood"), "", "", ...each(woods, "_wood", "stripped_")],
  wool: each(colors, "_wool"),
};
const renamed: Record<string, string> = {
  appleenchanted: "enchanted_golden_apple", carrotonastick: "carrot_on_a_stick", chain: "iron_chain", chorus_fruit_popped: "popped_chorus_fruit",
  cooked_fish: "cooked_cod", darkoak_sign: "dark_oak_sign", emptymap: "empty_map", horsearmorgold: "golden_horse_armor",
  horsearmoriron: "iron_horse_armor", horsearmorleather: "leather_horse_armor", melon: "melon_slice", netherstar: "nether_star",
  record_5: "music_disc_5", sealantern: "sea_lantern", sign: "oak_sign", speckled_melon: "glistering_melon_slice", turtle_shell_piece: "turtle_scute",
};
function currentId(id: string, data: number) {
  if (!id.startsWith("minecraft:")) return id;
  const name = id.slice("minecraft:".length);
  // 32767 stands for any variant, so the first one is shown.
  const list = Object.hasOwn(variants, name) ? variants[name] : undefined;
  return "minecraft:" + (list ? list[data] || list[0] : Object.hasOwn(renamed, name) ? renamed[name] : name);
}

/** "stick", "minecraft:coal:1" or "minecraft:potion_type:awkward". */
function readId(text: string, data = 0): SourceCell | undefined {
  const parts = text.trim().split(":");
  if (/^potion_type$/i.test(parts[1] ?? "") && parts[2]) return { items: [{ itemId: "minecraft:potion" }], potion: parts[2].toLowerCase() };
  const id = parts.length === 1 ? "minecraft:" + parts[0] : parts.slice(0, 2).join(":");
  return isResourceId(id) ? { items: [{ itemId: currentId(id, Number(parts[2]) || data) }] } : undefined;
}

function readCell(value: unknown, tags: ItemTags): SourceCell | undefined {
  if (typeof value === "string") return readId(value);
  const entry = Array.isArray(value) ? record(value[0]) : record(value);
  const count = Number(entry.count);
  const amount = Number.isInteger(count) && count > 1 ? { count: Math.min(64, count) } : {};
  if (typeof entry.tag === "string") {
    const name = entry.tag.includes(":") ? entry.tag : "minecraft:" + entry.tag;
    const members = [...new Set([...vanillaTags[name] ?? [], ...tags[name] ?? []])].slice(0, RECIPE_CELL_LIMIT);
    return members.length ? { items: members.map(itemId => ({ itemId })), ...amount } : undefined;
  }
  const cell = typeof entry.item === "string" ? readId(entry.item, Number(entry.data) || 0) : undefined;
  return cell && { ...cell, ...amount };
}

/** The recipes one behavior pack file describes. Anything that cannot be shown truthfully is left out. */
export function readRecipes(data: unknown, tags: ItemTags = {}): SourceRecipe[] {
  const result: SourceRecipe[] = [];
  for (const [type, body] of Object.entries(record(data))) {
    const recipe = record(body);
    const stations = Array.isArray(recipe.tags) ? recipe.tags.filter((tag): tag is string => typeof tag === "string") : [];
    const cell = (value: unknown) => readCell(value, tags);
    const add = (station: RecipeStation, inputs: (SourceCell | undefined | null)[], output: SourceCell | undefined, extra?: { shapeless: true }) => {
      // undefined marks an ingredient that could not be read; null is an empty slot.
      if (!output || inputs.includes(undefined)) return;
      const places = stationLayouts[station].inputs.length;
      if (inputs.length > places) return;
      result.push({ station, inputs: Array.from({ length: places }, (_, i) => inputs[i] ?? null), output, ...extra });
    };
    if (type === "minecraft:recipe_shaped" && !stations.includes("deprecated")) {
      const rows = Array.isArray(recipe.pattern) ? recipe.pattern.filter((row): row is string => typeof row === "string") : [];
      const width = Math.max(0, ...rows.map(row => row.length));
      if (!width || width > 3 || rows.length > 3) continue;
      const key = record(recipe.key);
      const inputs: (SourceCell | undefined | null)[] = Array.from({ length: 9 }, () => null);
      const left = Math.floor((3 - width) / 2), top = Math.floor((3 - rows.length) / 2);
      rows.forEach((row, y) => [...row].forEach((char, x) => { if (char !== " ") inputs[(y + top) * 3 + x + left] = cell(key[char]); }));
      add("crafting", inputs, cell(recipe.result));
    } else if (type === "minecraft:recipe_shapeless" && !stations.some(tag => tag === "deprecated" || tag === "stonecutter")) {
      const inputs = (Array.isArray(recipe.ingredients) ? recipe.ingredients : []).flatMap(value => {
        const entry = cell(value);
        if (!entry?.count) return [entry];
        const { count, ...single } = entry;
        return Array.from({ length: count }, () => single);
      });
      if (!inputs.length) continue;
      if (stations.includes("cartography_table")) add("cartography", inputs, cell(recipe.result));
      else add("crafting", inputs, cell(recipe.result), { shapeless: true });
    } else if (type === "minecraft:recipe_furnace") {
      for (const station of ["furnace", "blast_furnace", "smoker"] as const) if (stations.includes(station)) add(station, [cell(recipe.input)], cell(recipe.output));
    } else if (type === "minecraft:recipe_smithing_transform") {
      add("smithing", [cell(recipe.template), cell(recipe.base), cell(recipe.addition)], cell(recipe.result));
    } else if (type === "minecraft:recipe_brewing_mix" || type === "minecraft:recipe_brewing_container") {
      add("brewing", [cell(recipe.reagent), cell(recipe.input), { items: [{ itemId: "minecraft:blaze_powder" }] }], cell(recipe.output));
    }
  }
  return result;
}

/**
 * One line per recipe: "crafting;iron_ingot;…;iron_block". The vanilla list and imported packs keep recipes this
 * way because a pack can have thousands of them. `*` after the station marks a shapeless recipe, `|` separates
 * items that can stand in for each other, `*n` is a count and `@type` a potion.
 */
export function packRecipe({ station, inputs, output, shapeless }: SourceRecipe): string {
  const text = (cell: SourceCell | null) => !cell ? "" : cell.items.map(item => item.itemId.replace(/^minecraft:/, "")).join("|") +
    (cell.count ? "*" + cell.count : "") + (cell.potion ? "@" + cell.potion : "");
  return [station + (shapeless ? "*" : ""), ...inputs.map(text), text(output)].join(";");
}

export function unpackRecipe(line: string): SourceRecipe | undefined {
  const [head, ...cells] = line.split(";");
  const station = recipeStations.find(id => id === head.replace("*", ""));
  if (!station || cells.length !== stationLayouts[station].inputs.length + 1) return;
  const parsed = cells.map((text): SourceCell | null => {
    const match = /^([^*@]+)(?:\*(\d+))?(?:@(.+))?$/.exec(text);
    return match && { items: match[1].split("|").map(id => ({ itemId: id.includes(":") ? id : "minecraft:" + id })),
      ...(match[2] ? { count: Number(match[2]) } : {}), ...(match[3] ? { potion: match[3] } : {}) };
  });
  const output = parsed.pop();
  return output ? { station, inputs: parsed, output, ...(head.endsWith("*") ? { shapeless: true } : {}) } : undefined;
}

export type PotionNames = Record<string, Record<string, string>>;

/** Name of a brewed potion. Longer and stronger ones share the plain potion's name in the game, so they get a note. */
export function potionName(type: string, names: PotionNames, locale: string, long: (potion: string) => string): string | undefined {
  const [, grade, plain] = /^(?:(long|strong)_)?(.+)$/.exec(type)!;
  // Plain water keeps the item's own name.
  if (type === "water") return;
  const exact = names[type], entry = exact ?? names[plain];
  const name = entry?.[locale] ?? entry?.en_US;
  if (!name) return;
  return exact || !grade ? name : grade === "strong" ? `${name} II` : long(name);
}

/** Turns a listed recipe into one a quest can keep. `name` gives a potion's cell its text. */
export function fromSource(source: SourceRecipe, id: string, name: (potion: string) => string | undefined): Recipe {
  const keep = (cell: SourceCell | null): RecipeCell | null => {
    if (!cell) return null;
    const { potion, ...rest } = cell;
    const textKey = potion && name(potion);
    return textKey ? { ...rest, textKey } : rest;
  };
  return { ...blankRecipe(id, source.station), inputs: source.inputs.map(keep), output: keep(source.output), ...(source.shapeless ? { shapeless: true } : {}) };
}
