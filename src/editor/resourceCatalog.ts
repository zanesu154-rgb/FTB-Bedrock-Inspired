import { canStand } from "../guide/structure";
import type { ItemFamily } from "../skin/itemFamilies";
import catalog from "./officialCatalog.generated.json";
import { isTechnicalItem, type OfficialCatalog } from "./officialCatalog";
import { catalogKeyFor, type ImportedResources } from "./mainPack";
import { biomeItem, dimensionItem, representativeTextures } from "../schema/conditionArt";
import { editorArtwork, releaseEntityIcon, releaseIcon, type ReleaseArt } from "./releaseArt";
import { isResourceId, type Condition, type LeafReward, type Reward } from "../schema/quest";
import { VANILLA_ICONS } from "../skin/vanilla-icons";
import { shownIcon } from "../skin/itemArt";
import { GENERATED_VANILLA_NAMES } from "../skin/vanilla-icons.generated";
import { ENTITY_NAME_OVERRIDES } from "../skin/vanillaNameOverrides";
import { pickerName } from "./resourceNames";
import { resourceName, type SummaryContext } from "./forms/summaries";
import { conditionTargets, supportsAnyOf, withTargets } from "../schema/anyOf";

export type ResourceKind = "item" | "entity" | "dimension" | "biome";
export type ResourceTarget = {
  kind: ResourceKind;
  id: string;
  count?: number | string;
  allowCountRange?: boolean;
  alternatives?: string[];
  selectionLimit?: number;
  tame?: boolean;
  breed?: boolean;
  restriction?: "nearby_block" | "nearby_energy" | "active_multiblock" | "place_block" | "interact_entity" | "guide_block";
};
export const resourceLabels = { item: "ui.item", entity: "ui.entity", dimension: "ui.dimension", biome: "ui.biome" };
const types = { item: "item", entity: "kill", dimension: "reach_dimension", biome: "reach_biome" };
const builtIn: Record<"dimension" | "biome", string[]> = {
  dimension: ["overworld", "nether", "the_end"],
  biome: ["plains", "forest", "birch_forest", "dark_forest", "taiga", "desert", "savanna", "swamp", "mangrove_swamp", "jungle", "badlands", "ocean", "deep_ocean", "river", "beach", "snowy_plains", "meadow", "cherry_grove", "deep_dark", "lush_caves", "dripstone_caves", "hell", "crimson_forest", "warped_forest", "soul_sand_valley", "basalt_deltas", "the_end"],
};

const official: OfficialCatalog = catalog;

export function targetRestriction(type: Condition["type"]) {
  if (type === "tame") return { tame: true, selectionLimit: 8 };
  if (type === "breed") return { breed: true, selectionLimit: 8 };
  if (type === "nearby_energy" || type === "active_multiblock") return { restriction: type, selectionLimit: 8 } as const;
  return type === "nearby_block" || type === "place_block" || type === "interact_entity" ? { restriction: type } : {};
}

// Vanilla interactions include feeding, trading, riding, taming, using tools and buckets.
// Add-on entities can also implement interactions through scripts.
const interactiveEntities = new Set(`
  allay armadillo armor_stand axolotl bee boat camel camel_husk cat chest_boat chest_minecart chicken
  cod command_block_minecart copper_golem cow creeper dolphin donkey fox frog goat happy_ghast hoglin
  hopper_minecart horse iron_golem llama minecart mooshroom mule nautilus npc ocelot panda parrot pig
  piglin pufferfish rabbit salmon sheep skeleton_horse sniffer snow_golem strider tadpole trader_llama
  tropicalfish turtle villager villager_v2 wandering_trader wolf zombie_horse zombie_nautilus
  zombie_villager zombie_villager_v2
`.trim().split(/\s+/));

const unplaceable = new Set(`
  air water flowing_water lava flowing_lava fire soul_fire portal end_portal end_gateway
  bubble_column moving_block piston_arm_collision sticky_piston_arm_collision
  invisible_bedrock reserved6 unknown info_update info_update2 daylight_detector_inverted
  lit_furnace lit_blast_furnace lit_smoker lit_redstone_lamp lit_redstone_ore lit_deepslate_redstone_ore
  powered_comparator powered_repeater unlit_redstone_torch frosted_ice farmland dirt_path grass_path
  cave_vines_body_with_berries cave_vines_head_with_berries
`.trim().split(/\s+/));

export function allowedTarget(restriction: ResourceTarget["restriction"], id: string, imported: ImportedResources, release?: ReleaseArt) {
  if (!restriction) return true;
  const vanilla = id.startsWith("minecraft:");
  const short = id.slice("minecraft:".length);
  if (restriction === "interact_entity") return !vanilla || interactiveEntities.has(short);
  const resource = imported[id];
  // Machines come from UtilityCraft and the packs that extend it.
  if ((restriction === "nearby_energy" || restriction === "active_multiblock") && (vanilla || !resource)) return id.startsWith("utilitycraft:");
  if (restriction === "active_multiblock") return /_controller$|:primitive_forge$/.test(id);
  if (restriction === "guide_block" && vanilla) return canStand(id);
  if (resource?.kind === "block" || resource?.placeable) return true;
  return vanilla && (restriction === "nearby_block" || !unplaceable.has(short)) && (release?.catalog?.items[id]?.block ?? official.items[id]?.block ?? false);
}

export function targetFamilies(type: Condition["type"], families: ItemFamily[], imported: ImportedResources, release?: ReleaseArt) {
  if (type === "nearby_energy" || type === "active_multiblock") return [];
  if (type !== "nearby_block" && type !== "place_block") return families;
  return families.map(family => ({
    ...family, members: family.members.filter(id => allowedTarget(type, id, imported, release)),
  })).filter(family => family.members.length > 0);
}

export function resourceIds(kind: ResourceKind, context: SummaryContext, icons: Record<string, string | null>, release?: ReleaseArt) {
  const directory = release?.catalog ?? official;
  const imported = Object.keys(context.itemNames ?? {});
  if (kind === "item") return [...new Set([
    ...Object.keys(directory.items), ...imported.filter(id => isResourceId(id) && !id.startsWith("entity:") && !id.startsWith("minecraft:")),
    ...Object.keys(icons).filter(id => !id.startsWith("minecraft:") && isResourceId(id) && !id.startsWith("entity:")),
  ])];
  if (kind === "entity") return [...new Set([
    ...Object.keys(directory.entities), ...imported.filter(id => id.startsWith("entity:")).map(id => id.slice(7)),
  ])].filter(id => isResourceId(id) &&
    (!(id === "minecraft:villager" || id === "minecraft:zombie_villager") || !directory.entities[id + "_v2"]));
  const generated = kind === "biome" ? Object.keys(GENERATED_VANILLA_NAMES).filter(key => key.startsWith("biome/")).map(key => key.slice(6)) : [];
  const custom = imported.filter(key => key.startsWith(kind + ":")).map(key => key.slice(kind.length + 1));
  return [...new Set([...builtIn[kind].map(id => "minecraft:" + id), ...generated, ...custom])].filter(isResourceId);
}

// Older projects use bare entity IDs. Items and blocks share a separate key.
export const visibilityKey = (kind: ResourceKind, id: string) => kind === "item" ? "item:" + id : id;

export function technicalResource(kind: ResourceKind, id: string, imported: ImportedResources,
  visibility: Record<string, boolean>, release?: ReleaseArt) {
  if (kind === "item") {
    const visible = visibility[visibilityKey(kind, id)];
    if (imported[id] && visible !== undefined) return !visible;
    return imported[id]?.technical ?? isTechnicalItem(id);
  }
  if (kind !== "entity") return false;
  const entry = imported[catalogKeyFor("entity", id)];
  if (visibility[id] !== undefined) return !visibility[id];
  if (entry) return entry.technical ?? false;
  return (release?.catalog ?? official).entities[id]?.technical ?? false;
}

const artUrls = import.meta.glob<string>("./resource-art/**/*.png", { eager: true, query: "?url", import: "default" });
const art = (path?: string) => path ? artUrls[`./resource-art/${path}.png`] : undefined;

function representativeIcon(kind: ResourceKind, id: string, release?: ReleaseArt) {
  const item = kind === "dimension" ? dimensionItem(id) : kind === "biome" ? biomeItem(id) : undefined;
  if (!item) return undefined;
  return releaseIcon(release, item) ?? shownIcon(item) ?? art(representativeTextures[item]?.replace(/^textures\//, ""));
}

export function describeResource(kind: ResourceKind, id: string, context: SummaryContext, icons: Record<string, string | null>, release?: ReleaseArt, uploadedIds?: ReadonlySet<string>) {
  const vanilla = id.startsWith("minecraft:") ? id.slice("minecraft:".length) : undefined;
  const egg = id + "_spawn_egg";
  const icon = kind === "item" ? editorArtwork(id, icons, release, uploadedIds) ?? art(VANILLA_ICONS[id]?.replace(/^textures\//, "")) :
    kind === "entity" ? (uploadedIds?.has(id) ? icons[id] : icons["entity:" + id]) ?? releaseEntityIcon(release, id) ?? shownIcon(id) ?? icons[egg] ?? releaseIcon(release, egg, true) ?? shownIcon(egg) ??
      (vanilla && art(`items/spawn_eggs/spawn_egg_${vanilla}`)) :
    representativeIcon(kind, id, release);
  const path = kind + "/" + vanilla;
  const directory = release?.catalog ?? official;
  const entityOverride = kind === "entity" ? ENTITY_NAME_OVERRIDES[id] : undefined;
  const officialName = kind === "entity" ? directory.entities[id] : kind === "item" ? directory.items[id] : undefined;
  const imported = context.itemNames?.[catalogKeyFor(kind, id)];
  const en = imported?.en_US ?? imported?.zh_CN ?? entityOverride?.en_US ?? officialName?.en_US ?? resourceName(id, types[kind], { ...context, locale: "en_US" });
  const zh = imported?.zh_CN ?? imported?.en_US ?? entityOverride?.zh_CN ?? officialName?.zh_CN ?? resourceName(id, types[kind], { ...context, locale: "zh_CN" });
  return { id, icon, en_US: en === id ? pickerName(path, "en_US") ?? en : en, zh_CN: zh === id ? pickerName(path, "zh_CN") ?? zh : zh };
}

export function entryTarget(entry: Condition | Reward | LeafReward): ResourceTarget | undefined {
  if (entry.type === "bundle") return { kind: "item", id: entry.icon || entry.items[0]?.itemId || "" };
  const alternatives = supportsAnyOf(entry) ? conditionTargets(entry).slice(1) : undefined;
  if (entry.type === "enchanted_item") return entry.itemId ? { kind: "item", id: entry.itemId, alternatives } : undefined;
  if ("itemId" in entry) return { kind: "item", id: entry.itemId, count: entry.count, allowCountRange: entry.type === "item", alternatives };
  if (entry.type === "nearby_energy" || entry.type === "active_multiblock") return entry.blockId ? { kind: "item", id: entry.blockId, ...targetRestriction(entry.type), alternatives } : undefined;
  if ("blockId" in entry) return { kind: "item", id: entry.blockId, ...targetRestriction(entry.type), count: entry.count, alternatives };
  if ("entityId" in entry && entry.entityId) return { kind: "entity", id: entry.entityId, ...targetRestriction(entry.type), count: entry.count, alternatives };
  if ("biomeId" in entry) return { kind: "biome", id: entry.biomeId };
  if (entry.type === "reach_dimension" || entry.type === "reach_area") return { kind: "dimension", id: entry.dimensionId };
}

export function withResource<T extends Condition | Reward>(entry: T, id: string, count?: number | string, alternatives?: string[]): T {
  if (entry.type === "item") return { ...entry, itemId: id, count: count ?? entry.count };
  if (entry.type === "nearby_energy" || entry.type === "active_multiblock" || entry.type === "enchanted_item") return withTargets(entry, id, alternatives ?? conditionTargets(entry).slice(1)) as T;
  const fixedCount = typeof count === "number" ? count : undefined;
  if (alternatives && supportsAnyOf(entry)) {
    const previous = conditionTargets(entry);
    if (previous.length !== alternatives.length + 1 || previous[0] !== id ||
        alternatives.some((other, index) => other !== previous[index + 1])) {
      return withTargets({ ...entry, count: fixedCount ?? entry.count }, id, alternatives) as T;
    }
  }
  if ("itemId" in entry) return { ...entry, itemId: id, count: fixedCount ?? entry.count };
  if ("blockId" in entry) return { ...entry, blockId: id, count: fixedCount ?? entry.count };
  if ("entityId" in entry && entry.entityId !== undefined) return { ...entry, entityId: id, count: fixedCount ?? entry.count };
  if ("biomeId" in entry) return { ...entry, biomeId: id };
  if (entry.type === "reach_dimension" || entry.type === "reach_area") return { ...entry, dimensionId: id };
  return entry;
}
