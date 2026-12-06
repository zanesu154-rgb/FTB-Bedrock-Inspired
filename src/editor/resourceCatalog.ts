import { biomeItem, dimensionItems, representativeTextures } from "../schema/conditionArt";
import { editorArtwork, releaseEntityIcon, releaseIcon, type ReleaseArt } from "./releaseArt";
import { isResourceId, type Condition, type Reward } from "../schema/quest";
import { vanillaItemNameIds } from "../export/detailUi";
import { VANILLA_ICONS } from "../skin/vanilla-icons";
import { shownIcon } from "../skin/itemArt";
import { GENERATED_VANILLA_NAMES } from "../skin/vanilla-icons.generated";
import { pickerNames } from "./resourceNames";
import { resourceName, type SummaryContext } from "./forms/summaries";

export type ResourceKind = "item" | "entity" | "dimension" | "biome";
export type ResourceTarget = { kind: ResourceKind; id: string; count?: number };
export const resourceLabels = { item: "物品", entity: "实体", dimension: "维度", biome: "群系" };
const types = { item: "item", entity: "kill", dimension: "reach_dimension", biome: "reach_biome" };
const builtIn: Record<Exclude<ResourceKind, "item">, string[]> = {
  entity: ["zombie", "skeleton", "creeper", "spider", "enderman", "blaze", "witch", "piglin", "slime", "warden", "wither", "ender_dragon", "pig", "cow", "chicken", "sheep", "villager"],
  dimension: ["overworld", "nether", "the_end"],
  biome: ["plains", "forest", "birch_forest", "dark_forest", "taiga", "desert", "savanna", "swamp", "mangrove_swamp", "jungle", "badlands", "ocean", "deep_ocean", "river", "beach", "snowy_plains", "meadow", "cherry_grove", "deep_dark", "lush_caves", "dripstone_caves", "hell", "crimson_forest", "warped_forest", "soul_sand_valley", "basalt_deltas", "the_end"],
};

export function resourceIds(kind: ResourceKind, context: SummaryContext, icons: Record<string, string | null>, release?: ReleaseArt) {
  const generated = Object.keys(GENERATED_VANILLA_NAMES).filter(key => key.startsWith(kind + "/")).map(key => key.slice(kind.length + 1));
  const releaseItems = [...(release?.blocks ?? []), ...(release?.items ?? [])].map(id => "minecraft:" + id);
  const eggs = [...(release?.items ?? [])].filter(id => id.endsWith("_spawn_egg")).map(id => "minecraft:" + id.slice(0, -10));
  return [...new Set(kind === "item" ? [...vanillaItemNameIds, ...releaseItems, ...Object.keys(context.itemNames ?? {}), ...Object.keys(icons)]
    : [...builtIn[kind].map(id => "minecraft:" + id), ...(kind === "dimension" ? [] : generated), ...(kind === "entity" ? [...eggs, ...Object.keys(context.itemNames ?? {}).filter(key => key.startsWith("entity:")).map(key => key.slice(7))] : [])])].filter(isResourceId);
}

const artUrls = import.meta.glob<string>("./resource-art/**/*.png", { eager: true, query: "?url", import: "default" });
const art = (path?: string) => path ? artUrls[`./resource-art/${path}.png`] : undefined;

function representativeIcon(kind: ResourceKind, id: string, release?: ReleaseArt) {
  const item = kind === "dimension" ? dimensionItems[id] : kind === "biome" ? biomeItem(id) : undefined;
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
  const names = vanilla ? pickerNames[`${kind}/${vanilla}`] : undefined;
  const en = resourceName(id, types[kind], { ...context, locale: "en_US" });
  const zh = resourceName(id, types[kind], { ...context, locale: "zh_CN" });
  return { id, icon, en_US: en === id ? names?.[0] ?? en : en, zh_CN: zh === id ? names?.[1] ?? zh : zh };
}

export function entryTarget(entry: Condition | Reward): ResourceTarget | undefined {
  if ("itemId" in entry) return { kind: "item", id: entry.itemId, count: entry.count };
  if ("entityId" in entry) return { kind: "entity", id: entry.entityId, count: entry.count };
  if ("biomeId" in entry) return { kind: "biome", id: entry.biomeId };
  if (entry.type === "reach_dimension") return { kind: "dimension", id: entry.dimensionId };
}

export function withResource<T extends Condition | Reward>(entry: T, id: string, count?: number): T {
  if ("itemId" in entry) return { ...entry, itemId: id, count: count ?? entry.count };
  if ("entityId" in entry) return { ...entry, entityId: id, count: count ?? entry.count };
  if ("biomeId" in entry) return { ...entry, biomeId: id };
  if (entry.type === "reach_dimension") return { ...entry, dimensionId: id };
  return entry;
}
