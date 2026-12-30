import { z } from "zod";
import { isConfigId, isLangKey, isResourceId } from "../schema/ids";
import { recipeTextKeys } from "../schema/recipe";
import { recipe } from "../schema/recipeShape";

/** A book to read, without quests (docs/spec/guide-book.md). */
const configId = z.string().refine(isConfigId);
const langKey = z.string().refine(isLangKey);
const itemId = z.string().refine(isResourceId);

export const GUIDE_LIMITS = { categories: 32, entries: 200, pages: 20, parts: 12, blocks: 4, imageWidth: 126, imageHeight: 140, structureSize: 9, structureBlocks: 24, structureIcons: 1500, iconSizes: [6, 32], rowIcons: 5, freeRowIcons: 4, pageRows: 5, pageNames: 9 } as const;

/** `rows`: how many icons each row holds. Rows that are not listed hold four. */
const contents = z.discriminatedUnion("style", [
  z.object({ style: z.literal("icons"), rows: z.array(z.number().int().min(1).max(GUIDE_LIMITS.rowIcons)).min(1).optional() }).strict(),
  z.object({ style: z.literal("list") }).strict(),
]);
const part = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("text"), textKey: langKey, align: z.literal("center").optional() }).strict(),
  z.object({ kind: z.literal("line") }).strict(),
  z.object({ kind: z.literal("recipe"), recipe }).strict(),
  /** A picture of the author's, stored with the project's background images. The size is that on the page. */
  z.object({ kind: z.literal("image"), assetId: configId, width: z.number().int().min(1).max(GUIDE_LIMITS.imageWidth),
    height: z.number().int().min(1).max(GUIDE_LIMITS.imageHeight), textKey: langKey.optional() }).strict(),
]);
const edge = z.number().int().min(1).max(GUIDE_LIMITS.structureSize);
/** Blocks drawn from the icons of the game (src/guide/structure.ts). `size`: along x, up, along z. */
const structure = z.object({ kind: z.literal("structure"), size: z.tuple([edge, edge, edge]), blockIds: z.array(itemId).max(GUIDE_LIMITS.structureBlocks),
  cells: z.array(z.number().int().min(0).max(GUIDE_LIMITS.structureBlocks)),
  /** Largest size of an icon. Without it a picture is as large as the page allows. */
  iconSize: z.number().int().min(GUIDE_LIMITS.iconSizes[0]).max(GUIDE_LIMITS.iconSizes[1]).optional(), textKey: langKey.optional() }).strict();
const checkedPart = z.union([part, structure]).superRefine((value, ctx) => {
  if (value.kind === "structure" && (value.cells.length !== value.size[0] * value.size[1] * value.size[2] || value.cells.some(cell => cell > value.blockIds.length)))
    ctx.addIssue({ code: "custom", path: ["cells"], message: "cells" });
});
const page = z.object({ parts: z.array(checkedPart).max(GUIDE_LIMITS.parts) }).strict();
const category = z.object({ id: configId, titleKey: langKey, introKey: langKey, headingKey: langKey.optional(), icon: itemId, contents }).strict();
const entry = z.object({ id: configId, categoryId: configId, titleKey: langKey, icon: itemId,
  pages: z.array(page).min(1).max(GUIDE_LIMITS.pages) }).strict();

export const guideSchema = z.object({
  titleKey: langKey, introKey: langKey,
  /** Above the names of the contents. Without it the game writes its own word there. */
  headingKey: langKey.optional(), contents,
  categories: z.array(category).max(GUIDE_LIMITS.categories),
  entries: z.array(entry).max(GUIDE_LIMITS.entries),
}).strict();

export type Guide = z.infer<typeof guideSchema>;
export type GuideContents = z.infer<typeof contents>;
export type GuidePart = z.infer<typeof checkedPart>;
/** What has a size of its own. A page holds only a few, because each needs its own place in the window. */
export type GuideBlock = Extract<GuidePart, { kind: "recipe" | "image" | "structure" }>;
export const isBlock = (item: GuidePart): item is GuideBlock => item.kind !== "text" && item.kind !== "line";
export const guideParts = (guide: Guide) => guide.entries.flatMap(entry => entry.pages.flatMap(page => page.parts));

export type GuideProblem = { code: "categories" | "entries" | "duplicate" | "category" | "text" | "blocks" | "structure"; id?: string };

/** How many icons each row holds: first as the author wants it, then four each. */
export function iconRows(count: number, rows: readonly number[] = []) {
  const result: number[] = [];
  for (let left = count; left > 0;) {
    const size = Math.min(left, rows[result.length] ?? GUIDE_LIMITS.freeRowIcons);
    result.push(size);
    left -= size;
  }
  return result;
}

/** The author's words of a part. */
export const partKeys = (item: GuidePart) => item.kind === "recipe" ? recipeTextKeys({ recipes: [item.recipe] }) : item.kind !== "line" && item.textKey ? [item.textKey] : [];
export function guideKeys(guide: Guide) {
  return [...new Set([...[guide, ...guide.categories].flatMap(({ titleKey, introKey, headingKey }) => [titleKey, introKey, ...headingKey ? [headingKey] : []]),
    ...guide.entries.flatMap(entry => [entry.titleKey, ...entry.pages.flatMap(page => page.parts.flatMap(partKeys))])])];
}

/** The texts of more than one line. */
export function guideParagraphs(guide: Guide) {
  return [guide.introKey, ...guide.categories.map(entry => entry.introKey),
    ...guideParts(guide).flatMap(item => item.kind === "recipe" ? [] : partKeys(item))];
}

/** What stops the export. `written` says whether a text exists in any language. */
export function guideProblems(guide: Guide, written: (key: string) => boolean): GuideProblem[] {
  const problems: GuideProblem[] = [];
  if (!guide.categories.length) problems.push({ code: "categories" });
  if (!guide.entries.length) problems.push({ code: "entries" });
  for (const list of [guide.categories, guide.entries]) {
    const seen = new Set<string>();
    for (const { id } of list) {
      if (seen.has(id)) problems.push({ code: "duplicate", id });
      seen.add(id);
    }
  }
  const known = new Set(guide.categories.map(entry => entry.id));
  for (const entry of guide.entries) if (!known.has(entry.categoryId)) problems.push({ code: "category", id: entry.id });
  for (const entry of guide.entries) if (entry.pages.some(page => page.parts.filter(isBlock).length > GUIDE_LIMITS.blocks)) problems.push({ code: "blocks", id: entry.id });
  for (const entry of guide.entries) if (entry.pages.some(page => page.parts.some(item => item.kind === "structure" && !item.cells.some(Boolean)))) problems.push({ code: "structure", id: entry.id });
  // An intro may stay empty, a name may not.
  for (const key of [guide.titleKey, ...guide.categories.map(entry => entry.titleKey), ...guide.entries.map(entry => entry.titleKey)]) {
    if (!written(key)) problems.push({ code: "text", id: key });
  }
  return problems;
}
