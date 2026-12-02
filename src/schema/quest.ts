import { z } from "zod";
import { CONFIG_ID_MAX, RESOURCE_ID_MAX } from "./limits";

export function isConfigId(value: string): boolean {
  return new RegExp(`^[a-z0-9_]{1,${CONFIG_ID_MAX}}$`).test(value);
}

export function isResourceId(value: string): boolean {
  return value.length <= RESOURCE_ID_MAX && /^[a-z0-9_]+:[a-z0-9_./]+$/.test(value);
}

export function isLangKey(value: string): boolean {
  return /^[a-z0-9_.]+$/.test(value);
}

const configId = z.string().refine(isConfigId);
const resourceId = z.string().refine(isResourceId);
const langKey = z.string().refine(isLangKey);
const positiveInt = z.number().refine((value) => Number.isSafeInteger(value) && value >= 1);

export const shapes = ["circle", "square", "star", "star_small", "normal", "milestone"] as const;
export type Shape = (typeof shapes)[number];

const point = z.object({ x: z.number(), y: z.number() }).strict();

const edge = z
  .object({
    from: configId,
    to: configId,
    waypoints: z.array(point).optional(),
  })
  .strict();

const condition = z.discriminatedUnion("type", [
  z.object({ id: configId, type: z.literal("collect"), itemId: resourceId, count: positiveInt, consume: z.boolean().optional(), textKey: langKey.optional() }).strict(),
  z.object({ id: configId, type: z.literal("kill"), entityId: resourceId, count: positiveInt, textKey: langKey.optional() }).strict(),
  z.object({ id: configId, type: z.literal("reach_dimension"), dimensionId: resourceId, textKey: langKey.optional() }).strict(),
  z.object({ id: configId, type: z.literal("reach_biome"), biomeId: resourceId, dimensionId: resourceId.optional(), textKey: langKey.optional() }).strict(),
  z.object({ id: configId, type: z.literal("checkmark"), textKey: langKey.optional() }).strict(),
]);

const reward = z.discriminatedUnion("type", [
  z.object({ id: configId, type: z.literal("item"), itemId: resourceId, count: positiveInt, textKey: langKey.optional() }).strict(),
  z.object({ id: configId, type: z.literal("xp"), amount: positiveInt, unit: z.enum(["points", "levels"]), textKey: langKey.optional() }).strict(),
]);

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
    shape: z.enum(shapes).optional(),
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
    chapters: z.array(chapter).min(1),
    quests: z.array(quest),
  })
  .strict();

export const questConfigSchema = z
  .object({
    schemaVersion: z.literal(1),
    campaigns: z.array(campaign).min(1),
  })
  .strict();

export type QuestConfig = z.infer<typeof questConfigSchema>;
export type Campaign = QuestConfig["campaigns"][number];
export type Chapter = Campaign["chapters"][number];
export type Page = Chapter["pages"][number];
export type Quest = Campaign["quests"][number];
export type Edge = NonNullable<Page["edges"]>[number];
export type Condition = Quest["conditions"][number];
export type Reward = Quest["rewards"][number];

export function parseConfig(input: unknown): QuestConfig {
  return questConfigSchema.parse(input);
}

export function questShape(quest: Quest): Shape {
  return quest.shape ?? "normal";
}

export function questDepMode(quest: Quest): "all" | "any" {
  return quest.depMode ?? "all";
}
