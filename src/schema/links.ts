import type { Campaign, Quest, QuestConfig, QuestLink } from "./quest";

/**
 * A quest where one page shows it (docs/spec/linked-quests.md). On its own page this is the quest itself; on
 * another page it is the same quest at the link's position, with `link` set.
 */
export type PageNode = Quest & { link?: QuestLink };
type Place = { chapterId: string; pageId: string };

export const isAt = (place: Place, chapterId: string, pageId: string) => place.chapterId === chapterId && place.pageId === pageId;
export const linkAt = (quest: Quest, chapterId: string, pageId: string) =>
  isAt(quest, chapterId, pageId) ? undefined : quest.links?.find(link => isAt(link, chapterId, pageId));

/** The page a node is on: the link's, or the quest's own. */
export const placeOf = (node: PageNode): Place => node.link ?? node;

// The canvas compares nodes by identity to see what changed since the last export, so a view lives as long as its quest.
const views = new WeakMap<Quest, Map<QuestLink, PageNode>>();

export function linkedNode(quest: Quest, link: QuestLink): PageNode {
  let known = views.get(quest);
  if (!known) views.set(quest, known = new Map());
  let view = known.get(link);
  if (!view) known.set(link, view = { ...quest, x: link.x, y: link.y, shape: link.shape ?? quest.shape, frameSize: link.frameSize ?? quest.frameSize, link });
  return view;
}

/** The page's node for a quest, if the page shows it. */
export function nodeAt(quest: Quest, chapterId: string, pageId: string): PageNode | undefined {
  if (isAt(quest, chapterId, pageId)) return quest;
  const link = linkAt(quest, chapterId, pageId);
  return link && linkedNode(quest, link);
}

/** Everything a page shows, in the order of the campaign's quests. A quest appears at most once. */
export const pageNodes = (campaign: Pick<Campaign, "quests"> | undefined, chapterId: string, pageId: string): PageNode[] =>
  (campaign?.quests ?? []).flatMap(quest => nodeAt(quest, chapterId, pageId) ?? []);

export const hasLinks = (config: QuestConfig) => config.campaigns.some(campaign => campaign.quests.some(quest => quest.links?.length));

export function withLinks(quest: Quest, links: QuestLink[]): Quest {
  const { links: _, ...rest } = quest;
  return links.length ? { ...rest, links } : rest;
}

type Placement = Partial<Pick<QuestLink, "x" | "y" | "shape" | "frameSize">>;
/** Moves or reshapes the node of a page: the quest on its own page, the link anywhere else. */
export function placeNode(quest: Quest, chapterId: string, pageId: string, patch: Placement): Quest {
  if (isAt(quest, chapterId, pageId)) return { ...quest, ...patch };
  if (!linkAt(quest, chapterId, pageId)) return quest;
  return { ...quest, links: quest.links!.map(link => isAt(link, chapterId, pageId) ? { ...link, ...patch } : link) };
}

/** Drops links to pages that no longer exist and links onto the quest's own page. */
export function pruneLinks(campaign: Pick<Campaign, "chapters">, quest: Quest): Quest {
  if (!quest.links) return quest;
  const links = quest.links.filter((link, index, all) => !isAt(link, quest.chapterId, quest.pageId) &&
    campaign.chapters.some(chapter => chapter.id === link.chapterId && chapter.pages.some(page => page.id === link.pageId)) &&
    all.findIndex(other => isAt(other, link.chapterId, link.pageId)) === index);
  return links.length === quest.links.length ? quest : withLinks(quest, links);
}
