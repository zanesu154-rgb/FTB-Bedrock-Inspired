import { gameLocales } from "../export/gameLanguages";
import { canonical, editable, questPrint } from "../export/questPrint";
import type { SiteLocale } from "../i18n/registry";
import type { LangPack } from "../schema/lang";
import { cloneLang } from "../schema/lang";
import { resolveProjectText } from "../schema/projectText";
import { questConfigSchema, type Quest, type QuestConfig } from "../schema/quest";
import type { Issue } from "../schema/validate";

/** Quests changed in the game, brought back into the project (docs/spec/ingame-editor.md §4.5). */
export const EDIT_PREFIX = "tzgq:e1:";
type Entry = { id: string; type?: string; gone?: boolean } & Record<string, unknown>;
/** What the scripts keep for a quest. Mirrors edit/store.js. */
export type Patch = {
  v: 1; build?: string; base?: string;
  title?: string; titleIn?: string; about?: string; aboutIn?: string;
  conditions?: Entry[]; rewards?: Entry[]; deps?: string[]; depMode?: Quest["depMode"]; depCount?: number;
  optional?: boolean; repeatable?: Quest["repeatable"] | null; autoClaim?: boolean;
};
export type GameEdit = { campaignId: string; questId: string; patch: Patch };

const CONTENT = ["title", "about", "conditions", "rewards", "deps", "depMode", "depCount", "optional", "repeatable", "autoClaim"];
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const list = (value: unknown) => value === undefined || Array.isArray(value) && value.every(item => object(item) && typeof item.id === "string");
const optional = (value: unknown, type: string) => value === undefined || typeof value === type;

/** The changes among the properties of a pack. A world is a file from anywhere, so nothing is taken for granted. */
export function parseEdits(values: ReadonlyMap<string, string>) {
  const edits: GameEdit[] = [];
  let unreadable = 0;
  for (const [name, text] of values) {
    if (!name.startsWith(EDIT_PREFIX)) continue;
    const [campaignId, questId, ...rest] = name.slice(EDIT_PREFIX.length).split(":");
    let patch: unknown;
    try { patch = JSON.parse(text); } catch { /* Counted below. */ }
    const ok = questId && !rest.length && object(patch) && patch.v === 1 && list(patch.conditions) && list(patch.rewards) &&
      ["title", "about", "base", "titleIn", "aboutIn", "depMode"].every(field => optional((patch as Record<string, unknown>)[field], "string")) &&
      (patch.deps === undefined || Array.isArray(patch.deps) && patch.deps.every(id => typeof id === "string")) &&
      optional(patch.depCount, "number") && (patch.repeatable === null || patch.repeatable === undefined || object(patch.repeatable));
    // Only a note of the game about a change that the pack already has.
    if (ok && !CONTENT.some(field => Object.hasOwn(patch as Patch, field))) continue;
    if (ok) edits.push({ campaignId, questId, patch: patch as Patch });
    else unreadable++;
  }
  return { edits, unreadable };
}

/** The language of the project that players with this game language read. */
export function textLocale(code: string | undefined): SiteLocale {
  return gameLocales.find(locale => locale === code) ?? gameLocales.find(locale => locale.slice(0, 2) === code?.slice(0, 2)) ?? "en_US";
}

function entries<T extends { id: string }>(own: readonly T[], saved: Entry[] | undefined, keepNew: boolean): T[] {
  if (!saved) return [...own];
  const next = saved.flatMap(({ gone, ...item }) => {
    if (gone) return [];
    if (item.type) return [item as unknown as T];
    const before = own.find(entry => entry.id === item.id);
    return before ? [{ ...before, ...item } as T] : [];
  });
  // Added on the web after the export: the game never saw it.
  return keepNew ? [...next, ...own.filter(entry => !saved.some(item => item.id === entry.id))] : next;
}

function withPatch(quest: Quest, patch: Patch): Quest {
  const next = { ...quest,
    conditions: entries(quest.conditions, patch.conditions, patch.base !== undefined),
    rewards: entries(quest.rewards, patch.rewards, patch.base !== undefined) };
  if (patch.optional !== undefined) { if (patch.optional) next.optional = true; else delete next.optional; }
  if (patch.autoClaim !== undefined) { if (patch.autoClaim) next.autoClaim = true; else delete next.autoClaim; }
  if (patch.repeatable !== undefined) { if (patch.repeatable) next.repeatable = patch.repeatable; else delete next.repeatable; }
  return next;
}

/** Adds or removes one prerequisite with its lines (updateDependency of the editor). */
export type LinkQuests = (config: QuestConfig, campaignId: string, from: string, to: string, add: boolean) => QuestConfig;

const keyOf = (edit: { campaignId: string; questId: string }) => edit.campaignId + "/" + edit.questId;
export const findQuest = (config: QuestConfig, campaignId: string, questId: string) =>
  config.campaigns.find(campaign => campaign.id === campaignId)?.quests.find(quest => quest.id === questId);

/** The project with these changes. `failed`: quests whose prerequisites would go round in a circle. */
export function applyEdits(config: QuestConfig, lang: LangPack, edits: readonly GameEdit[], link: LinkQuests) {
  const texts = cloneLang(lang);
  const byKey = new Map(edits.map(edit => [keyOf(edit), edit]));
  const change = (current: QuestConfig, update: (quest: Quest, edit: GameEdit) => Quest): QuestConfig => ({ ...current, campaigns: current.campaigns.map(campaign => ({
    ...campaign, quests: campaign.quests.map(quest => {
      const edit = byKey.get(campaign.id + "/" + quest.id);
      return edit ? update(quest, edit) : quest;
    }) })) });
  let next = change(config, (quest, edit) => withPatch(quest, edit.patch));
  const used = new Map<string, number>();
  for (const { quests } of config.campaigns) for (const { titleKey, descriptionKey } of quests) for (const key of [titleKey, descriptionKey]) used.set(key, (used.get(key) ?? 0) + 1);
  for (const { campaignId, questId, patch } of edits) {
    const quest = findQuest(config, campaignId, questId);
    if (!quest) continue;
    for (const [field, text, locale] of [["titleKey", patch.title, patch.titleIn], ["descriptionKey", patch.about, patch.aboutIn]] as const) {
      if (text === undefined) continue;
      let key = quest[field];
      // Quests can share a text. In the game only this one was changed.
      if (used.get(key)! > 1) {
        const old = key, base = `tzgq.campaign.${campaignId}.${questId}${field === "titleKey" ? "" : "_desc"}`;
        for (let n = 1; used.has(key); n++) key = n > 1 ? `${base}_${n}` : base;
        used.set(key, 1);
        for (const table of Object.values(texts)) if (table?.[old] !== undefined) table[key] = table[old];
        next = change(next, (own, edit) => keyOf(edit) === campaignId + "/" + questId ? { ...own, [field]: key } : own);
      }
      (texts[textLocale(locale)] ??= {})[key] = text;
    }
  }

  const linked = edits.filter(edit => edit.patch.deps && findQuest(config, edit.campaignId, edit.questId));
  if (!linked.length) return { config: next, lang: texts, failed: [] as string[] };
  const wanted = (edit: GameEdit) => [...new Set(edit.patch.deps)].filter(id => id !== edit.questId && findQuest(config, edit.campaignId, id));
  // Whether everything can be reached only counts once all quests have their new prerequisites.
  next = change(next, (quest, { patch }) => {
    if (!patch.deps) return quest;
    const { depCount: _count, ...rest } = quest;
    return { ...rest, depMode: "any" };
  });
  for (const add of [false, true]) for (const edit of linked) {
    const goal = wanted(edit), has = findQuest(next, edit.campaignId, edit.questId)!.deps;
    for (const id of add ? goal.filter(id => !has.includes(id)) : [...new Set(has)].filter(id => !goal.includes(id))) next = link(next, edit.campaignId, id, edit.questId, add);
  }
  next = change(next, (quest, { patch }) => {
    if (!patch.deps) return quest;
    const count = patch.depMode === "count" ? Math.min(patch.depCount ?? 1, quest.deps.length) : 0;
    return { ...quest, depMode: count ? "count" : patch.depMode === "any" ? "any" : "all", ...(count ? { depCount: count } : {}) };
  });
  const failed = linked.filter(edit => canonical(wanted(edit).sort()) !== canonical([...new Set(findQuest(next, edit.campaignId, edit.questId)!.deps)].sort())).map(keyOf);
  return { config: next, lang: texts, failed };
}

export type Comparison = {
  rows: (GameEdit & {
    key: string;
    before: Quest;
    after: Quest;
    /** The quest was changed on the web since the export. */
    changed: boolean;
    /** Why it cannot be merged: messages of the project check. */
    problems: string[];
  })[];
  /** Quests that are already like in the game. */
  same: number;
  /** Quests the project does not have. */
  missing: string[];
};
export type CheckProject = (config: QuestConfig, lang: LangPack) => Issue[];

const problemKey = (issue: Issue) => canonical([issue.code, issue.loc, issue.message]);
/** New errors by quest; "" holds those of no particular quest. */
function newProblems(config: QuestConfig, before: ReadonlySet<string>, lang: LangPack, check: CheckProject) {
  const found = new Map<string, Set<string>>();
  const add = (key: string, text: string) => { if (!found.has(key)) found.set(key, new Set()); found.get(key)!.add(text); };
  const parsed = questConfigSchema.safeParse(config);
  if (!parsed.success) {
    for (const { path, message } of parsed.error.issues) {
      const campaign = path[0] === "campaigns" ? config.campaigns[Number(path[1])] : undefined;
      const quest = path[2] === "quests" ? campaign?.quests[Number(path[3])] : undefined;
      add(quest ? campaign!.id + "/" + quest.id : "", `${path.slice(4).join(".")}: ${message}`);
    }
    return found;
  }
  for (const issue of check(config, lang)) {
    if (issue.severity !== "error" || before.has(problemKey(issue))) continue;
    add(issue.loc?.questId ? issue.loc.campaignId + "/" + issue.loc.questId : "", issue.message);
  }
  return found;
}

const errorsOf = (config: QuestConfig, lang: LangPack, check: CheckProject) =>
  new Set(check(config, lang).filter(issue => issue.severity === "error").map(problemKey));

export function compareEdits(config: QuestConfig, lang: LangPack, edits: readonly GameEdit[], link: LinkQuests, check: CheckProject): Comparison {
  const missing: string[] = [], rows: Comparison["rows"] = [];
  let same = 0;
  const known = edits.filter(edit => findQuest(config, edit.campaignId, edit.questId) || !missing.push(keyOf(edit)));
  const every = applyEdits(config, lang, known, link);
  for (const edit of known) {
    const before = findQuest(config, edit.campaignId, edit.questId)!;
    const after = findQuest(every.config, edit.campaignId, edit.questId)!;
    const texts = ([[edit.patch.title, before.titleKey, edit.patch.titleIn], [edit.patch.about, before.descriptionKey, edit.patch.aboutIn]] as const)
      .every(([text, key, locale]) => text === undefined || resolveProjectText(lang, textLocale(locale), key).value === text);
    // A circle leaves the prerequisites as they were, which is not the same as nothing to do.
    if (texts && canonical(editable(before)) === canonical(editable(after)) && !every.failed.includes(keyOf(edit))) { same++; continue; }
    rows.push({ ...edit, key: keyOf(edit), before, after, problems: [],
      changed: edit.patch.base !== undefined && edit.patch.base !== questPrint(before, lang) });
  }
  // Changes can need each other, so only those are blocked which stay wrong together with all others.
  const errors = errorsOf(config, lang, check);
  for (let open = rows; open.length;) {
    const { config: next, lang: texts, failed } = applyEdits(config, lang, open, link);
    const found = newProblems(next, errors, texts, check);
    const bad = open.filter(row => failed.includes(row.key) || found.has(row.key));
    // Nothing to blame directly, for example a chapter that cannot be reached any more: look at each alone.
    if (!bad.length && found.size) for (const row of open) {
      const alone = applyEdits(config, lang, [row], link);
      const own = newProblems(alone.config, errors, alone.lang, check);
      if (own.size) { found.set(row.key, new Set([...own.values()].flatMap(texts => [...texts]))); bad.push(row); }
    }
    if (!bad.length) break;
    for (const row of bad) row.problems = [...found.get(row.key) ?? [""]];
    open = open.filter(row => !bad.includes(row));
  }
  return { rows, same, missing };
}

/** What is wrong with exactly these changes together. */
export function mergeProblems(config: QuestConfig, lang: LangPack, edits: readonly GameEdit[], link: LinkQuests, check: CheckProject): string[] {
  const next = applyEdits(config, lang, edits, link);
  const found = newProblems(next.config, errorsOf(config, lang, check), next.lang, check);
  return [...new Set([...next.failed, ...[...found.values()].flatMap(texts => [...texts])])];
}
