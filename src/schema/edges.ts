import { pageNodes } from "./links";
import type { QuestConfig, Edge, Quest } from "./quest";

export function pageEdges(config: QuestConfig, campaignId: string, chapterId: string, pageId: string): Edge[] {
  const campaign = config.campaigns.find((entry) => entry.id === campaignId);
  const page = campaign?.chapters.find((entry) => entry.id === chapterId)?.pages.find((entry) => entry.id === pageId);
  if (!campaign || !page) return [];
  return page.edges ?? samePageDepEdges(config, campaignId, chapterId, pageId);
}

/** Every prerequisite whose two ends are both on the page, linked quests included. */
export function samePageDepEdges(config: QuestConfig, campaignId: string, chapterId: string, pageId: string): Edge[] {
  const quests = pageNodes(config.campaigns.find((entry) => entry.id === campaignId), chapterId, pageId);
  const here = new Set(quests.map(quest => quest.id));
  return quests.flatMap(quest => quest.deps.filter(dep => here.has(dep)).map(dep => ({ from: dep, to: quest.id })));
}

export function edgeHidden(edge: Edge, target?: Quest) {
  return !!(edge.hidden || target?.hideIncomingEdges);
}

// Preserve source order so layout slots, raster geometry and hover copies share indices.
export function visibleEdges(edges: Edge[], quests: Quest[]) {
  const byId = new Map(quests.map(q => [q.id, q]));
  return edges.filter(e => byId.has(e.from) && byId.has(e.to) && !edgeHidden(e, byId.get(e.to)));
}

export function exportedEdges(config: QuestConfig, campaignId: string, chapterId: string, pageId: string) {
  const quests = pageNodes(config.campaigns.find(c => c.id === campaignId), chapterId, pageId);
  return visibleEdges(pageEdges(config, campaignId, chapterId, pageId), quests);
}
