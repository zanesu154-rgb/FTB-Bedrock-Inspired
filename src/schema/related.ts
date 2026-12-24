import type { LangPack } from "./lang";
import { descriptionLinks } from "./questLinks";
import type { Campaign, Quest, QuestVisibility } from "./quest";
import { revealIds } from "./reveal";

/** Quests one section can show, and the slots it takes with a heading above each group. */
export const RELATED_LIMIT = 4;
export const RELATED_SLOTS = RELATED_LIMIT + 2;
/** Flags come first in a slot's text, padded to this width; the language key follows. Mirrored in ui/chest.js. */
export const RELATED_FLAGS = 96;
export const RELATED_KEYS = { deps: "tzgq.rel.deps", quests: "tzgq.rel.quests", secret: "tzgq.rel.secret" } as const;
export const relatedNeedKey = (campaignId: string, questId: string) => `tzgq.rel.need.${campaignId}.${questId}`;

type Setting = NonNullable<Quest["related"]>;
/** What the script needs: `quests` holds the author's picks and then the quests the description links to. */
export type RelatedSetup = { deps?: true; quests?: string[]; hidden?: Setting["hidden"];
  /** The section goes below the description, because recipes take the right column. */ below?: true };
type Strings = { [locale: string]: Record<string, string> | undefined } | LangPack;

/** Quests the description links to, in any language. */
export function linkedQuestIds(campaign: Pick<Campaign, "quests">, quest: Quest, lang?: Strings) {
  const known = new Set(campaign.quests.map(entry => entry.id));
  const ids = new Set<string>();
  for (const strings of Object.values(lang ?? {})) for (const link of descriptionLinks(strings?.[quest.descriptionKey] ?? "")) {
    if (link.type === "quest" && known.has(link.id) && link.id !== quest.id) ids.add(link.id);
  }
  return [...ids];
}

/** Undefined when the section is off or has nothing to list. */
export function relatedSetup(campaign: Pick<Campaign, "quests">, quest: Quest, lang?: Strings): RelatedSetup | undefined {
  if (!quest.related) return undefined;
  const known = new Set(campaign.quests.map(entry => entry.id));
  const deps = quest.related.deps && quest.deps.some(id => known.has(id));
  const quests = [...new Set([...quest.related.quests ?? [], ...linkedQuestIds(campaign, quest, lang)])]
    .filter(id => id !== quest.id && known.has(id) && !(deps && quest.deps.includes(id)));
  if (!deps && !quests.length) return undefined;
  return { ...(deps ? { deps } : {}), ...(quests.length ? { quests } : {}), ...(quest.related.hidden ? { hidden: quest.related.hidden } : {}), ...(quest.recipes?.length ? { below: true } : {}) };
}

/** The most rows this quest can fill, headings included. */
export function relatedRowCount(quest: Quest, setup: RelatedSetup) {
  const deps = setup.deps ? new Set(quest.deps).size : 0, picks = setup.quests?.length ?? 0;
  return Math.min(RELATED_LIMIT, deps + picks) + Number(deps > 0) + Number(picks > 0);
}

/** Quests a "finish this first" line of this section may name. */
export function relatedNeeds(campaign: Pick<Campaign, "quests">, quest: Quest, setup: RelatedSetup) {
  if (setup.hidden !== "hint") return [];
  const byId = new Map(campaign.quests.map(entry => [entry.id, entry]));
  return [...new Set([...setup.deps ? quest.deps : [], ...setup.quests ?? []].flatMap(id => {
    const target = byId.get(id);
    return target ? revealIds(target).length ? revealIds(target) : target.deps : [];
  }))].filter(id => byId.has(id));
}

export type RelatedRow =
  | { kind: "heading"; key: string }
  | { kind: "quest"; quest: Quest; state: string }
  /** `need`: the quest to finish first, when the author asked for it and the player can see it. */
  | { kind: "secret"; need?: Quest };

/** Mirrors relatedRows in ui/chest.js. */
export function relatedRows(campaign: Pick<Campaign, "quests">, quest: Quest, setup: RelatedSetup, live: {
  visibility: (quest: Quest) => QuestVisibility; state: (quest: Quest) => string; complete: (id: string) => boolean;
}): RelatedRow[] {
  const byId = new Map(campaign.quests.map(entry => [entry.id, entry]));
  const show = (id: string): RelatedRow[] => {
    const target = byId.get(id);
    if (!target) return [];
    const visibility = live.visibility(target);
    if (visibility === "visible") return [{ kind: "quest", quest: target, state: live.state(target) }];
    if (visibility === "hidden" && !setup.hidden) return [];
    const need = setup.hidden === "hint" ? (target.reveal?.quests ?? target.deps).map(id => byId.get(id))
      .find(entry => entry && !live.complete(entry.id) && live.visibility(entry) === "visible") : undefined;
    return [{ kind: "secret", ...(need ? { need } : {}) }];
  };
  const picks = (setup.quests ?? []).flatMap(show).slice(0, RELATED_LIMIT);
  const deps = setup.deps ? [...new Set(quest.deps)] : [];
  const done = (id: string) => Number(live.complete(id));
  const before = deps.sort((a, b) => done(a) - done(b)).flatMap(show).slice(0, RELATED_LIMIT - picks.length);
  return [
    ...(before.length ? [{ kind: "heading", key: RELATED_KEYS.deps } as const, ...before] : []),
    ...(picks.length ? [{ kind: "heading", key: RELATED_KEYS.quests } as const, ...picks] : []),
  ];
}

const flagged = (flags: string, key = "") => flags.padEnd(RELATED_FLAGS, "_") + key;

/** The first letter of a row's text names its picture (relatedUi.ts); headings use the empty picture "n". */
export const relatedCode = (state: string) => state === "claimable" ? "q" : state[0];

/** Slot texts for the rows. A row that takes a second line is announced by the row above it as well, because
 * clicking a row takes its item away for a moment. */
export function relatedSlotTexts(rows: readonly RelatedRow[], campaignId: string, clickable = true, below?: boolean) {
  return Array.from({ length: RELATED_SLOTS }, (_, index) => {
    const row = rows[index], next = rows[index + 1];
    if (!row) return "n|blank|";
    const after = next?.kind === "secret" && next.need ? "|nneed|" : "";
    const press = clickable ? "|press|" : "";
    if (row.kind === "heading") return flagged("n|head|" + (index || below ? "" : "|side|") + after, row.key);
    if (row.kind === "quest") return flagged(relatedCode(row.state) + "|name|" + press + after, row.quest.titleKey);
    return row.need ? flagged("l|need|" + press + after, relatedNeedKey(campaignId, row.need.id)) : flagged("l|name|" + after, RELATED_KEYS.secret);
  });
}
