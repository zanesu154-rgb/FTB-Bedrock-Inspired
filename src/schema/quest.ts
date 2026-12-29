import { TOAST_COLORS } from "../skin/toast";
import { isBackdrop } from "../skin/backdrop";
import { enchantIds, enchantTargets, MAX_ENCHANTED_ITEMS, MAX_ENCHANT_LEVEL, MAX_ENCHANTS } from "./enchant";
import { CONTENT, energyKinds, ENERGY_RADIUS, MAX_ENERGY, storedResources } from "./energy";
import { REVEAL_LIMIT } from "./reveal";
import { projectSounds, soundAssets, soundRef } from "./sounds";
import { uiText } from "../i18n/messages";
import { isProjectLocale } from "../i18n/registry";
import { z } from "zod";
import { isConfigId, isLangKey, isResourceId } from "./ids";
import { guideSchema } from "../guide/schema";
import { bookItemSchema } from "./bookItem";
import { COLOR, EDGE_COLORS, TEXT_COLORS } from "../skin/colors";
export { isConfigId, isLangKey, isResourceId } from "./ids";


export function isFamilyId(value: string): boolean {
  return /^[a-z0-9_-]{1,64}$/.test(value);
}

const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

export function isTagText(value: string): boolean {
  const trimmed = value.trim();
  return trimmed.length >= 1 && trimmed.length <= 64 && !CONTROL_CHARS.test(value);
}

export function isObjectiveText(value: string): boolean {
  const trimmed = value.trim();
  return trimmed.length >= 1 && trimmed.length <= 32 && !CONTROL_CHARS.test(value);
}

const configId = z.string().refine(isConfigId);
const resourceId = z.string().refine(isResourceId);
const langKey = z.string().refine(isLangKey);
const familyId = z.string().refine(isFamilyId);
const tagText = z.string().refine(isTagText);
const objectiveText = z.string().refine(isObjectiveText);
const finiteNumber = z.number().finite();
const coord3 = z.tuple([finiteNumber, finiteNumber, finiteNumber]);
const safeInt = z.number().refine((value) => Number.isSafeInteger(value));
const positiveInt = z.number().refine((value) => Number.isSafeInteger(value) && value >= 1);

export function parseItemRewardCount(text: string): number | string | undefined {
  const match = /^([0-9]+)(?:\s*-\s*([0-9]+))?$/.exec(text.trim());
  if (!match) return undefined;
  const min = Number(match[1]);
  if (!Number.isSafeInteger(min) || min < 1) return undefined;
  if (match[2] === undefined) return min;
  const max = Number(match[2]);
  if (!Number.isSafeInteger(max) || max < min) return undefined;
  return `${min}-${max}`;
}

const itemRewardCount = z.union([
  positiveInt,
  z.string().refine(value => parseItemRewardCount(value) === value),
]);
export function isItemRewardCount(value: unknown): boolean {
  return itemRewardCount.safeParse(value).success;
}

export const shapes = ["circle", "square", "diamond"] as const;
const storedShapes = [...shapes, "star", "star_small", "normal", "milestone"] as const;
export type Shape = (typeof shapes)[number];

const point = z.object({ x: z.number(), y: z.number() }).strict();

const edge = z
  .object({
    from: configId,
    to: configId,
    hidden: z.literal(true).optional(),
    decorative: z.literal(true).optional(),
    waypoints: z.array(point).optional(),
    route: z.enum(["tree", "diagonal", "angled", "orthogonal", "manual"]).optional(),
  })
  .strict();

const condition = z.discriminatedUnion("type", [
  z.object({ id: configId, type: z.literal("collect"), itemId: resourceId, count: positiveInt, consume: z.boolean().optional(), textKey: langKey.optional() }).strict(),
  z.object({ id: configId, type: z.literal("kill"), entityId: resourceId, count: positiveInt, textKey: langKey.optional() }).strict(),
  z.object({ id: configId, type: z.literal("reach_dimension"), dimensionId: resourceId, textKey: langKey.optional() }).strict(),
  z.object({ id: configId, type: z.literal("reach_biome"), biomeId: resourceId, dimensionId: resourceId.optional(), textKey: langKey.optional() }).strict(),
  z.object({ id: configId, type: z.literal("checkmark"), textKey: langKey.optional() }).strict(),
]);

const whenHeight = z.object({ min: finiteNumber.optional(), max: finiteNumber.optional() }).strict();
const whenArea = z.object({ dimensionId: resourceId, min: coord3, max: coord3 }).strict();
const modifierIds = z.array(resourceId).min(1).max(8).refine(ids => new Set(ids).size === ids.length, () => (
  { message: uiText("ui.tool.ids") }));
const eventWhen = z.object({
  held: z.object({ itemIds: modifierIds.optional(), itemTag: resourceId.optional(), empty: z.literal(true).optional() }).strict().optional(),
  onBlock: z.object({ blockIds: modifierIds, sneaking: z.literal(true).optional() }).strict().optional(),
  dimension: resourceId.optional(),
  biome: z.array(resourceId).min(1).max(8).optional(),
  height: whenHeight.optional(),
  area: whenArea.optional(),
  time: z.enum(["day", "night"]).optional(),
}).strict();
const withWhen = { when: eventWhen.optional(), textKey: langKey.optional() };
/** Any-of alternatives: the primary id plus these ids (and, for items, an item tag) all count. */
const altIds = z.array(resourceId).min(1).max(32).optional();
const groupId = z.string().regex(/^[a-z0-9_]{1,32}$/).optional();
const itemAlts = { itemIds: altIds, itemTag: resourceId.optional(), group: groupId };
const blockAlts = { blockIds: altIds, group: groupId };

const enchantment = z.object({ id: z.string().refine(id => enchantIds.includes(id)), level: z.number().int().min(1).max(MAX_ENCHANT_LEVEL) }).strict();

const conditionV2 = z.discriminatedUnion("type", [
  // An item takes the place of the kind of gear. No enchantment means any.
  z.object({
    id: configId, type: z.literal("enchanted_item"), target: z.enum(enchantTargets).default("any"), itemId: resourceId.optional(), ...itemAlts,
    enchantments: z.array(enchantment).max(MAX_ENCHANTS).refine(list => new Set(list.map(entry => entry.id)).size === list.length),
    match: z.literal("any").optional(), count: z.number().int().min(1).max(MAX_ENCHANTED_ITEMS).default(1), textKey: langKey.optional(),
  }).strict(),
  z.object({
    id: configId, type: z.literal("nearby_block"), blockId: resourceId, ...blockAlts,
    radius: z.number().int().min(2).max(8).default(6), dimensionId: resourceId.optional(),
    count: positiveInt.default(1), textKey: langKey.optional(),
  }).strict(),
  // A block takes the place of the kind of machine.
  z.object({
    id: configId, type: z.literal("nearby_energy"), resource: z.enum(storedResources).optional(), content: z.string().regex(CONTENT).optional(), target: z.enum(energyKinds).default("any"),
    blockId: resourceId.optional(), blockIds: z.array(resourceId).min(1).max(7).optional(),
    amount: positiveInt.refine(value => value <= MAX_ENERGY),
    radius: z.number().int().min(ENERGY_RADIUS.min).max(ENERGY_RADIUS.max).default(8), dimensionId: resourceId.optional(), textKey: langKey.optional(),
  }).strict(),
  z.object({ id: configId, type: z.literal("collect"), itemId: resourceId, ...itemAlts, sameItem: z.literal(true).optional(), count: positiveInt, consume: z.boolean().optional(), textKey: langKey.optional() }).strict(),
  z.object({ id: configId, type: z.literal("kill"), entityId: resourceId.optional(), entityIds: altIds, family: familyId.optional(), count: positiveInt, ...withWhen }).strict(),
  z.object({ id: configId, type: z.literal("tame"), entityId: resourceId.optional(), entityIds: z.array(resourceId).min(1).max(7).optional(), family: familyId.optional(), count: positiveInt, ...withWhen }).strict(),
  z.object({ id: configId, type: z.literal("breed"), entityId: resourceId.optional(), entityIds: z.array(resourceId).min(1).max(7).optional(), family: familyId.optional(), count: positiveInt, ...withWhen }).strict(),
  z.object({ id: configId, type: z.literal("break_block"), blockId: resourceId, ...blockAlts, count: positiveInt, ...withWhen }).strict(),
  z.object({ id: configId, type: z.literal("place_block"), blockId: resourceId, ...blockAlts, count: positiveInt, ...withWhen }).strict(),
  z.object({ id: configId, type: z.literal("interact_entity"), entityId: resourceId, entityIds: altIds, count: positiveInt, ...withWhen }).strict(),
  z.object({ id: configId, type: z.literal("use_item"), itemId: resourceId, ...itemAlts, count: positiveInt, ...withWhen }).strict(),
  z.object({ id: configId, type: z.literal("reach_dimension"), dimensionId: resourceId, textKey: langKey.optional() }).strict(),
  z.object({ id: configId, type: z.literal("reach_biome"), biomeId: resourceId, dimensionId: resourceId.optional(), textKey: langKey.optional() }).strict(),
  z.object({ id: configId, type: z.literal("reach_height"), y: finiteNumber, direction: z.enum(["above", "below"]), textKey: langKey.optional() }).strict(),
  z.object({ id: configId, type: z.literal("enter_structure"), structureId: resourceId, radius: z.number().int().min(16).max(64).default(32), textKey: langKey.optional() }).strict(),
  z.object({ id: configId, type: z.literal("reach_area"), dimensionId: resourceId, min: coord3, max: coord3, textKey: langKey.optional() }).strict(),
  z.object({ id: configId, type: z.literal("has_tag"), tag: tagText, textKey: langKey.optional() }).strict(),
  z.object({ id: configId, type: z.literal("scoreboard"), objective: objectiveText, min: safeInt, textKey: langKey.optional() }).strict(),
  z.object({ id: configId, type: z.literal("script_event"), eventId: resourceId, textKey: langKey.optional() }).strict(),
  z.object({ id: configId, type: z.literal("checkmark"), textKey: langKey.optional() }).strict(),
]).superRefine((value, ctx) => {
  if (value.type === "kill" || value.type === "tame" || value.type === "breed") {
    const hasEntity = value.entityId !== undefined;
    const hasFamily = value.family !== undefined;
    if (hasEntity === hasFamily && (value.type === "kill" || hasFamily || value.entityIds?.length)) {
      ctx.addIssue({
        code: "custom",
        path: [hasEntity ? "family" : "entityId"],
        message: hasEntity ? uiText("error.quest.107") : uiText("error.quest.108"),
      });
    }
    if (hasFamily && value.entityIds?.length) {
      ctx.addIssue({ code: "custom", path: ["entityIds"], message: uiText("error.quest.109") });
    }
  } else if (value.type === "reach_area") {
    for (let axis = 0; axis < 3; axis++) {
      if (value.min[axis] > value.max[axis]) {
        ctx.addIssue({
          code: "custom",
          path: ["max", axis],
          message: uiText("error.quest.110"),
        });
      }
    }
  }
  if ("when" in value && value.when) {
    refineWhen(value.when, ctx);
    const { held, onBlock } = value.when;
    if (held && !supportsHeld(value.type)) ctx.addIssue({ code: "custom", path: ["when", "held"], message: uiText("ui.tool.unsupported") });
    if (held && !held.itemIds?.length && !held.itemTag && !held.empty) {
      ctx.addIssue({ code: "custom", path: ["when", "held"], message: uiText("ui.tool.required") });
    }
    if (onBlock && value.type !== "use_item") ctx.addIssue({ code: "custom", path: ["when", "onBlock"], message: uiText("ui.tool.unsupported") });
  }
});

export function supportsHeld(type: string) {
  return (type === "kill" || type === "tame" || type === "breed") || type === "break_block" || type === "interact_entity";
}

function refineWhen(when: z.infer<typeof eventWhen>, ctx: z.RefinementCtx) {
  if (when.biome && new Set(when.biome).size !== when.biome.length) {
    ctx.addIssue({ code: "custom", path: ["when", "biome"], message: uiText("error.quest.111") });
  }
  if (when.height && when.height.min === undefined && when.height.max === undefined) {
    ctx.addIssue({ code: "custom", path: ["when", "height"], message: uiText("error.quest.112") });
  }
  if (when.height?.min !== undefined && when.height.max !== undefined && when.height.min > when.height.max) {
    ctx.addIssue({ code: "custom", path: ["when", "height", "max"], message: uiText("error.quest.113") });
  }
  if (when.area) {
    for (let axis = 0; axis < 3; axis++) {
      if (when.area.min[axis] > when.area.max[axis]) {
        ctx.addIssue({ code: "custom", path: ["when", "area", "max", axis], message: uiText("error.quest.110") });
      }
    }
  }
  if (when.dimension && when.area && when.dimension !== when.area.dimensionId) {
    ctx.addIssue({ code: "custom", path: ["when", "dimension"], message: uiText("error.quest.114") });
  }
}

export function normalizeCommand(value: string): string {
  return value.trim().replace(/^\/+/, "");
}

export function isCommandText(value: string): boolean {
  const normalized = normalizeCommand(value);
  return normalized.length >= 1 && normalized.length <= 512 && !CONTROL_CHARS.test(value);
}

export function normalizeLootTable(value: string): string {
  return value.trim().replace(/^loot_tables\//, "").replace(/\.json$/, "");
}

export function isLootTablePath(value: string): boolean {
  const normalized = normalizeLootTable(value);
  return normalized.length >= 1 && normalized.length <= 128 &&
    !CONTROL_CHARS.test(value) && !normalized.includes("..") &&
    !normalized.startsWith("/") && /^[a-z0-9_./-]+$/.test(normalized);
}

const commandText = z.string().refine(isCommandText);
const lootTablePath = z.string().refine(isLootTablePath);

/** How rare a reward is; drawn as its frame in the lottery (docs/spec/lottery.md). Unset counts as common. */
export const rarity = z.enum(["common", "uncommon", "rare", "epic", "legend"]);

/** Adds to (or, when negative, takes from) the claiming player's score (docs/spec/scoreboard-reward.md). */
const scoreReward = {
  objective: objectiveText, amount: z.number().int().min(-2147483648).max(2147483647),
  textKey: langKey.optional(), icon: z.string().optional(), rarity: rarity.optional(),
};
const leafRewardV2 = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("bundle"),
    items: z.array(z.object({ itemId: resourceId, count: itemRewardCount }).strict()).min(2).max(8),
    textKey: langKey, icon: z.string().optional(), rarity: rarity.optional(),
  }).strict(),
  z.object({ type: z.literal("item"), itemId: resourceId, count: itemRewardCount, textKey: langKey.optional(), rarity: rarity.optional() }).strict(),
  z.object({ type: z.literal("xp"), amount: positiveInt, unit: z.enum(["points", "levels"]), textKey: langKey.optional(), rarity: rarity.optional() }).strict(),
  z.object({ type: z.literal("scoreboard"), ...scoreReward }).strict(),
  z.object({ type: z.literal("command"), command: commandText, textKey: langKey, icon: z.string().optional(), rarity: rarity.optional() }).strict(),
  z.object({ type: z.literal("loot_table"), table: lootTablePath, textKey: langKey.optional(), icon: z.string().optional(), rarity: rarity.optional() }).strict(),
]);

const randomPoolEntry = z.object({ reward: leafRewardV2, weight: positiveInt }).strict();

const reward = z.discriminatedUnion("type", [
  z.object({ id: configId, type: z.literal("item"), itemId: resourceId, count: positiveInt, textKey: langKey.optional() }).strict(),
  z.object({ id: configId, type: z.literal("xp"), amount: positiveInt, unit: z.enum(["points", "levels"]), textKey: langKey.optional() }).strict(),
]);

const rewardV2 = z.discriminatedUnion("type", [
  // rarity colours the reward's name in tooltips (docs/spec/ftb-parity.md §5).
  z.object({ id: configId, type: z.literal("item"), itemId: resourceId, count: itemRewardCount, textKey: langKey.optional(), rarity: rarity.optional() }).strict(),
  z.object({ id: configId, type: z.literal("xp"), amount: positiveInt, unit: z.enum(["points", "levels"]), textKey: langKey.optional(), rarity: rarity.optional() }).strict(),
  z.object({ id: configId, type: z.literal("scoreboard"), ...scoreReward }).strict(),
  z.object({ id: configId, type: z.literal("command"), command: commandText, textKey: langKey, icon: z.string().optional(), rarity: rarity.optional() }).strict(),
  z.object({ id: configId, type: z.literal("loot_table"), table: lootTablePath, textKey: langKey.optional(), icon: z.string().optional(), rarity: rarity.optional() }).strict(),
  z.object({
    id: configId, type: z.literal("random"), pool: z.array(randomPoolEntry).min(1).max(8), textKey: langKey.optional(), icon: z.string().optional(),
    /** Lottery animation when claimed (docs/spec/lottery.md); on unless false. */
    animation: z.literal(false).optional(),
  }).strict(),
  z.object({ id: configId, type: z.literal("choice"), options: z.array(leafRewardV2).min(2).max(4), textKey: langKey.optional(), icon: z.string().optional() }).strict(),
]).superRefine((value, ctx) => {
  if (value.type === "random") {
    let total = 0;
    for (const entry of value.pool) {
      total += entry.weight;
      if (!Number.isSafeInteger(total)) {
        ctx.addIssue({ code: "custom", path: ["pool"], message: uiText("error.quest.115") });
        break;
      }
    }
  }
});

export const recipeStations = ["crafting", "furnace", "smithing", "anvil", "grindstone", "brewing"] as const;
const recipeCell = z.object({
  /** Several items can stand in for each other; their icons rotate. */
  items: z.array(z.object({ itemId: resourceId,
    /** What is in a potion bottle, as brewing recipes name it: "swiftness", "long_swiftness" (src/schema/potions.ts). */
    potion: z.string().regex(/^[a-z0-9_]+$/).optional() }).strict()).min(1),
  count: z.number().int().min(1).max(64).optional(),
  textKey: langKey.optional(),
}).strict();
/** What is in a tank of a custom station: "water", "lava" or a picture of the author's. */
const recipeFluid = z.object({ picture: configId, textKey: langKey.optional(), /** In mB. */ amount: z.number().int().min(1).max(1_000_000_000).optional() }).strict();
/** Shown to players only: it never makes anything craftable (docs/spec/recipe-display.md). */
const recipe = z.object({
  id: configId, station: z.enum([...recipeStations, "custom"]),
  /** Which of the project's own stations, for "custom" (docs/spec/custom-stations.md). */
  stationId: configId.optional(),
  /** One entry per input of the station (src/schema/recipe.ts). */
  inputs: z.array(recipeCell.nullable()), output: recipeCell.nullable(),
  /** What a custom station makes besides `output`, one entry per further output slot. */
  moreOutputs: z.array(recipeCell.nullable()).min(1).optional(),
  /** One entry per tank of a custom station. */
  fluids: z.array(recipeFluid.nullable()).min(1).optional(),
  shapeless: z.literal(true).optional(),
  /** The author's own words under the picture, instead of the list of materials. */
  textKey: langKey.optional(),
  /** Other inputs that make the same thing at the same station. The picture takes turns showing them. */
  ways: z.array(z.array(recipeCell.nullable())).min(1).optional(),
}).strict();
const pixel = z.number().int().min(-1024).max(1024);
const pixels = z.number().int().min(1).max(1024);
const stationSlot = z.object({
  /** Top left of the 16×16 icon. */
  x: pixel, y: pixel,
  /** The frame drawn around it. A picture that already shows the slot needs none. */
  frame: z.enum(["none", "slot", "large"]),
  required: z.literal(true).optional(),
  /** A 16×16 picture that says what belongs here. It gives way to the item. */
  hint: configId.optional(),
}).strict();
/** Holds a liquid or gas. The box is where the liquid shows. */
const stationTank = z.object({
  x: pixel, y: pixel, width: pixels, height: pixels,
  output: z.literal(true).optional(), required: z.literal(true).optional(),
  /** Draws a plain tank around it, for pages without one of their own. */
  frame: z.literal(true).optional(),
}).strict();
const quarterTurns = z.union([z.literal(1), z.literal(2), z.literal(3)]);
const stationPart = z.discriminatedUnion("kind", [
  /** Clockwise quarter turns; x and y are the top left of the turned picture. */
  z.object({ kind: z.literal("arrow"), x: pixel, y: pixel, turn: quarterTurns.optional() }).strict(),
  z.object({ kind: z.enum(["plus", "flame", "energy"]), x: pixel, y: pixel }).strict(),
  /** A picture of the author's, stored with the project's background images. */
  z.object({ kind: z.literal("image"), assetId: configId, x: pixel, y: pixel, width: pixels, height: pixels,
    /** Drawn over the slot frames instead of under them. */
    front: z.literal(true).optional(), turn: quarterTurns.optional() }).strict(),
]);
/** A machine page of the author's own, for showing recipes. */
const station = z.object({
  id: configId, titleKey: langKey,
  /** Item or block shown in the station list. */
  icon: resourceId.optional(),
  size: z.tuple([pixels, pixels]),
  /** Later parts cover earlier ones; slot frames come last. */
  parts: z.array(stationPart), inputs: z.array(stationSlot), outputs: z.array(stationSlot),
  tanks: z.array(stationTank).min(1).optional(),
}).strict();
export type Station = z.infer<typeof station>;
export type StationTank = z.infer<typeof stationTank>;
export type StationSlot = z.infer<typeof stationSlot>;
export type StationPart = z.infer<typeof stationPart>;
export type RecipeStation = (typeof recipeStations)[number];
export type RecipeFluid = z.infer<typeof recipeFluid>;
export type RecipeCell = z.infer<typeof recipeCell>;
export type Recipe = z.infer<typeof recipe>;
// Before release the three furnaces were separate stations and there was a cartography table.
const recipes = z.preprocess(value => {
  if (!Array.isArray(value)) return value;
  const list = value.filter(entry => entry?.station !== "cartography").map(entry =>
    entry?.station === "blast_furnace" || entry?.station === "smoker" ? { ...entry, station: "furnace" } : entry);
  return list.length ? list : undefined;
}, z.array(recipe).min(1).optional());

const quest = z
  .object({
    id: configId,
    chapterId: configId,
    pageId: configId,
    x: z.number(),
    y: z.number(),
    titleKey: langKey,
    descriptionKey: langKey,
    icon: z.string(),
    shape: z.enum(storedShapes).optional(),
    frameSize: z.number().int().min(16).max(96).optional(),
    deps: z.array(configId),
    depMode: z.enum(["all", "any"]).optional(),
    conditions: z.array(condition),
    rewards: z.array(reward),
  })
  .strict();

const page = z
  .object({
    id: configId,
    width: positiveInt,
    height: positiveInt,
    edges: z.array(edge).optional(),
  })
  .strict();

export const lockedProgressValues = ["complete", "remember", "afterUnlock"] as const;
export type LockedProgress = (typeof lockedProgressValues)[number];
const lockedProgress = z.enum(lockedProgressValues).optional();

const chapter = z
  .object({
    id: configId,
    titleKey: langKey,
    icon: z.string(),
    order: positiveInt,
    pages: z.array(page).min(1),
    /** Editor grouping only. Omitted from quests_config.js. */
    branch: z.enum(["main", "side"]).optional(),
  })
  .strict();

const campaign = z
  .object({
    id: configId,
    titleKey: langKey,
    progressMode: z.enum(["solo", "team"]),
    lockedProgress,
    chapters: z.array(chapter).min(1),
    quests: z.array(quest),
  })
  .strict();

export const questConfigV1Schema = z
  .object({
    schemaVersion: z.literal(1),
    includeMainPackDependencies: z.boolean().optional(),
    campaigns: z.array(campaign).min(1),
  })
  .strict();

const chapterRequirement = z.union([
  z.object({ quests: z.array(configId).min(1), mode: z.enum(["all", "any"]) }).strict(),
  z.object({ previousChapter: z.literal(true) }).strict(),
]);

export const MAX_COOLDOWN_SEC = 31_536_000;

export const backgroundFits = ["stretch", "cover", "tile", "original"] as const;
export const backgroundScrolls = ["fixed", "scroll"] as const;
const backgroundPlacement = z.object({
  x: finiteNumber,
  y: finiteNumber,
  width: z.number().finite().positive(),
  height: z.number().finite().positive(),
}).strict();
const backgroundConfig = z.object({
  assetId: configId,
  fit: z.enum(backgroundFits).optional(),
  opacity: z.number().min(0.05).max(1).optional(),
  scroll: z.enum(backgroundScrolls).optional(),
  placement: backgroundPlacement.optional(),
}).strict();
const backgroundLayer = backgroundConfig.extend({
  id: configId, visible: z.boolean().default(true), aboveGraph: z.boolean().default(false),
  fileName: z.string().optional(), lockAspect: z.boolean().optional(),
});
export type BackgroundLayer = z.infer<typeof backgroundLayer>;

const backgroundLayers = z.array(backgroundLayer).refine(list => new Set(list.map(layer => layer.id)).size === list.length).optional();

const pageV2 = page.extend({
  titleKey: langKey.optional(),
  backgroundLayers,
  skipWhenEmpty: z.boolean().optional(),
  visibilityMode: z.enum(["all", "lookahead"]).optional(),
  /** undefined follows the chapter, null clears this page, an object overrides it. */
  background: backgroundConfig.nullable().optional(),
});
export type BackgroundFit = (typeof backgroundFits)[number];
export type BackgroundScroll = (typeof backgroundScrolls)[number];
export type BackgroundConfig = z.infer<typeof backgroundConfig>;

const chapterV2 = chapter.extend({
  color: z.string().regex(/^#[0-9a-f]{6}$/i).optional(),
  completionSound: soundRef.optional(),
  pages: z.array(pageV2).min(1),
  requires: chapterRequirement.optional(),
  hiddenUntilUnlocked: z.boolean().optional(),
  /** Chapter completion toast. Omitted means follow the book export switch. */
  completionToast: z.enum(["on", "off"]).optional(),
  backgroundLayers,
  /** undefined follows the book, null clears this chapter, an object overrides the book. */
  background: backgroundConfig.nullable().optional(),
  /** Sidebar group (campaign.chapterGroups[].id); omitted means ungrouped, listed before the groups. */
  group: configId.optional(),
  lockedProgress,
});
const chapterGroup = z.object({
  id: configId,
  titleKey: langKey,
  /** Folded the first time a player sees it. */
  collapsed: z.boolean().optional(),
}).strict();
export type ChapterGroup = z.infer<typeof chapterGroup>;
const questLink = z.object({
  chapterId: configId, pageId: configId, x: z.number(), y: z.number(),
  /** Unset follows the quest itself. */
  shape: z.enum(storedShapes).optional(),
  frameSize: z.number().int().min(16).max(96).optional(),
  /** Shown only once players can see the quest on its own page. */
  hideUntilOriginal: z.literal(true).optional(),
}).strict();
export type QuestLink = z.infer<typeof questLink>;
const toastText = z.object({ headingKey: langKey.optional(), nameKey: langKey.optional() }).strict();
const questV2 = quest.extend({
  /** Other pages that show this quest (docs/spec/linked-quests.md). */
  links: z.array(questLink).min(1).optional(),
  /** Lists quests in the details; present = shown (docs/spec/related-quests.md). */
  related: z.object({ deps: z.literal(true).optional(), quests: z.array(configId).min(1).max(4).optional(),
    hidden: z.enum(["secret", "hint"]).optional() }).strict().optional(),
  hideIncomingEdges: z.literal(true).optional(),
  completionSound: soundRef.optional(),
  /** The lines of its completion toast; missing ones say what they always did (docs/spec/toast-editing.md). */
  toast: toastText.optional(),
  iconIds: z.array(z.string().min(1)).min(1).max(15).optional(),
  conditions: z.array(conditionV2),
  rewards: z.array(rewardV2),
  depMode: z.enum(["all", "any", "count"]).optional(),
  depCount: positiveInt.optional(),
  optional: z.boolean().optional(),
  reveal: z.object({ quests: z.array(configId).min(1).max(REVEAL_LIMIT), mode: z.union([z.enum(["all", "any"]), positiveInt]).optional() }).strict().optional(),
  // Editor-only, omitted from runtime configuration (see reveal.ts).
  revealEmpty: z.literal(true).optional(),
  visibility: z.enum(["visible", "secret", "hidden"]).optional(),
  repeatable: z.object({ cooldownSec: z.number().int().min(1).max(MAX_COOLDOWN_SEC) }).strict().optional(),
  autoClaim: z.boolean().optional(),
  excludeFromClaimAll: z.literal(true).optional(),
  lockedProgress,
  /** Quests of a campaign sharing this id: only one of them can be completed (docs/spec/exclusive-quests.md). */
  exclusiveGroup: configId.optional(),
  recipes,
})
  .superRefine((value, ctx) => {
    if ((value.depMode === "count") !== (value.depCount !== undefined)) {
      ctx.addIssue({ code: "custom", path: ["depCount"], message: uiText("error.quest.116") });
    }
  });
export const bountyWoods = ["oak", "birch", "bamboo", "spruce", "jungle", "warped", "cherry", "mangrove", "dark_oak", "crimson"] as const;
const bountyObjective = z.string().regex(/^[A-Za-z0-9_.-]{1,16}$/);
const nonNegativeInt = z.number().int().min(0).max(2147483647);
const bountyMinutes = z.number().finite().positive().max(1440);
const bountyCostSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("item"), itemId: resourceId, count: nonNegativeInt }).strict(),
  z.object({ type: z.literal("xp"), amount: nonNegativeInt, unit: z.enum(["points", "levels"]) }).strict(),
  z.object({ type: z.literal("scoreboard"), objective: bountyObjective, amount: nonNegativeInt }).strict(),
]);
const bountySchema = z.object({
  id: configId, titleKey: langKey, descriptionKey: langKey, icon: z.string().min(1),
  rarity: rarity.optional(), sign: z.enum(bountyWoods).optional(),
  weight: positiveInt, conditions: z.array(conditionV2).min(1).max(12), rewards: z.array(rewardV2).min(1).max(12),
  reputation: nonNegativeInt.default(1),
  failReputation: nonNegativeInt.optional(), abandonReputation: nonNegativeInt.optional(),
  timeLimitMinutes: bountyMinutes.optional(), noDeath: z.boolean().optional(), wanted: z.boolean().optional(),
  /** The lines of its two toasts (docs/spec/bounty-toast.md). */
  toast: toastText.optional(), failToast: toastText.optional(),
  recipes,
  /** The bounty can only be drawn once this quest is complete. */
  requires: z.object({ questId: configId }).strict().optional(),
}).strict();
const bountyPoolSchema = z.object({
  id: configId, weight: positiveInt,
  /** Shown in the editor only; players never see pools. */
  name: z.string().trim().min(1).max(64).optional(),
  requires: z.object({ reputation: nonNegativeInt.optional(), questId: configId.optional() }).strict().optional(),
  bounties: z.array(bountySchema).min(1).max(16),
}).strict();
export const bountyBoardSchema = z.object({
  /** Names the board in players' saves, so it never changes. Projects made before several boards existed have none. */
  id: configId.default("bounty"),
  titleKey: langKey, icon: z.string().min(1),
  unlock: z.union([z.object({ questId: configId }).strict(), z.object({ chapterId: configId }).strict()]).optional(),
  slots: z.number().int().min(1).max(8).default(4),
  maxActive: z.number().int().min(1).max(8).optional(),
  refreshMinutes: bountyMinutes.default(5),
  cooldownMinutes: z.number().finite().min(0).max(1440).default(5),
  failedCooldownMinutes: z.number().finite().min(0).max(1440).default(3),
  abandonCooldownMinutes: z.number().finite().min(0).max(1440).default(8),
  reroll: z.object({ cost: bountyCostSchema }).strict().optional(),
  reputation: z.object({
    objective: bountyObjective.default("tzgq_rep"),
    unlocks: z.array(z.object({
      at: nonNegativeInt, slots: z.number().int().min(1).max(8).optional(),
      rerollDiscount: z.number().int().min(0).max(100).optional(),
    }).strict()),
  }).strict().optional(),
  pools: z.array(bountyPoolSchema).min(1),
}).strict().transform(value => ({ ...value, maxActive: value.maxActive ?? Math.min(2, value.slots) }));

export type BountyWood = typeof bountyWoods[number];
export type Bounty = z.infer<typeof bountySchema>;
export type BountyPool = z.infer<typeof bountyPoolSchema>;
export type BountyBoard = z.infer<typeof bountyBoardSchema>;
export type BountyCost = z.infer<typeof bountyCostSchema>;

const color = z.string().regex(COLOR).optional();
const colorGroup = <K extends string>(names: readonly K[]) =>
  z.object(Object.fromEntries(names.map(name => [name, color])) as Record<K, typeof color>).strict().optional();
const bookColorsSchema = z.object({ edges: colorGroup(EDGE_COLORS), text: colorGroup(TEXT_COLORS) }).strict();

export const questConfigSchema = questConfigV1Schema.extend({
  addonDependencyMode: z.enum(["required", "optional"]).optional(),
  missingChapterPolicy: z.enum(["satisfied", "blocked"]).optional(),
  bookItem: bookItemSchema.optional(),
  pinActionBar: z.boolean().optional(),
  /** Exported add-ons carry a backup of the project unless this is false (docs/spec/pack-backup.md). */
  embedBackup: z.literal(false).optional(),
  /** Administrators can change quests in the game; needs a newer Bedrock (docs/spec/ingame-editor.md). */
  ingameEditing: z.literal(true).optional(),
  journalFlowchart: z.boolean().optional(),
  /** How much of the game shows through the quest canvas, in percent. Missing means none. */
  canvasTransparency: z.number().int().min(0).max(100).optional(),
  /** A vanilla block tiled over the canvas (docs/spec/block-backdrop.md). */
  canvasBlock: z.object({ texture: z.string().refine(isBackdrop), brightness: z.number().int().min(10).max(100).optional() }).strict().optional(),
  /** The author's colours for lines and texts (docs/spec/book-colors.md). */
  colors: bookColorsSchema.optional(),
  /** The completion toasts of the whole book (docs/spec/toast-editing.md). */
  toast: z.object({ style: z.enum(["btb", "wupo", "ba"]).optional(), maxVisible: z.number().int().min(1).max(5).optional(),
    colors: colorGroup(TOAST_COLORS) }).strict().optional(),
  /** Languages checked for missing texts besides the main one. Editor only. */
  checkedLocales: z.array(z.string().refine(isProjectLocale)).optional(),
  sounds: projectSounds.optional(),
  soundAssets: soundAssets.optional(),
  schemaVersion: z.literal(2),
  campaigns: z.array(campaign.extend({ chapters: z.array(chapterV2).min(1), quests: z.array(questV2),
    chapterGroups: z.array(chapterGroup).optional() })),
  /** A book to read instead of quests (docs/spec/guide-book.md). */
  guide: guideSchema.optional(),
  backgroundLayers,
  background: backgroundConfig.optional(),
  bounties: z.array(bountyBoardSchema).max(8).optional(),
  stations: z.array(station).min(1).optional(),
  /** Before several boards (docs/spec/multi-bounty.md §7). */
  bounty: bountyBoardSchema.optional(),
}).superRefine(({ guide, campaigns }, ctx) => {
  if (guide && campaigns.length) ctx.addIssue({ code: "too_big", type: "array", maximum: 0, inclusive: true, path: ["campaigns"] });
  if (!guide && !campaigns.length) ctx.addIssue({ code: "too_small", type: "array", minimum: 1, inclusive: true, path: ["campaigns"] });
}).transform(({ includeMainPackDependencies, bounty, bounties, ...rest }) => {
  const boards = [...(bounty ? [bounty] : []), ...(bounties ?? [])];
  const config = { ...rest, ...(boards.length ? { bounties: boards } : {}) };
  // The legacy checkbox was session-only. Do not materialize defaults in old projects.
  if (!config.addonDependencyMode && includeMainPackDependencies !== undefined) {
    config.addonDependencyMode = includeMainPackDependencies ? "required" : "optional";
  }
  return config;
});

export function upgradeV1toV2(input: unknown) {
  return questConfigSchema.parse({ ...questConfigV1Schema.parse(input), schemaVersion: 2 });
}

export type QuestConfig = z.infer<typeof questConfigSchema>;
export type Campaign = QuestConfig["campaigns"][number];
export type Chapter = Campaign["chapters"][number];
export type Page = Chapter["pages"][number];
export type Quest = Campaign["quests"][number];
export type QuestVisibility = NonNullable<Quest["visibility"]>;
export type PageVisibilityMode = NonNullable<Page["visibilityMode"]>;
export type Edge = NonNullable<Page["edges"]>[number];
export type Condition = Quest["conditions"][number];

export function usesStructures(config: QuestConfig): boolean {
  const hasEntry = (task: { conditions: Condition[] }) => task.conditions.some(c => c.type === "enter_structure");
  return config.campaigns.some(c => c.quests.some(hasEntry)) ||
    !!config.bounties?.some(board => board.pools.some(pool => pool.bounties.some(hasEntry)));
}
export type EventWhen = NonNullable<Extract<Condition, { when?: unknown }>["when"]>;
export type Reward = Quest["rewards"][number];
export type LeafReward = z.infer<typeof leafRewardV2>;

export function parseConfig(input: unknown): QuestConfig {
  return input && typeof input === "object" && "schemaVersion" in input && input.schemaVersion === 1
    ? upgradeV1toV2(input) : questConfigSchema.parse(input);
}

export function normalizeShape(shape?: string): Shape {
  if (shape === "square") return "square";
  if (shape === "diamond" || shape === "star" || shape === "star_small" || shape === "milestone") return "diamond";
  return "circle";
}

export function questShape(quest: Quest): Shape {
  return normalizeShape(quest.shape);
}

export function questDepMode(quest: Quest): "all" | "any" | "count" {
  return quest.depMode ?? "all";
}
