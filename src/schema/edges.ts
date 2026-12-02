import type { QuestConfig, Edge } from "./quest";

export function pageEdges(config: QuestConfig, campaignId: string, chapterId: string, pageId: string): Edge[] {
  const campaign = config.campaigns.find((entry) => entry.id === campaignId);
  const page = campaign?.chapters.find((entry) => entry.id === chapterId)?.pages.find((entry) => entry.id === pageId);
  if (!campaign || !page) return [];
  if (page.edges) return page.edges;
  const edges: Edge[] = [];
  for (const quest of campaign.quests) {
    if (quest.chapterId !== chapterId || quest.pageId !== pageId) continue;
    for (const dep of quest.deps) {
      const from = campaign.quests.find((entry) => entry.id === dep);
      if (!from || from.chapterId !== chapterId || from.pageId !== pageId) continue;
      edges.push({ from: dep, to: quest.id });
    }
  }
  return edges;
}

export function samePageDepEdges(config: QuestConfig, campaignId: string, chapterId: string, pageId: string): Edge[] {
  const campaign = config.campaigns.find((entry) => entry.id === campaignId);
  if (!campaign) return [];
  const edges: Edge[] = [];
  for (const quest of campaign.quests) {
    if (quest.chapterId !== chapterId || quest.pageId !== pageId) continue;
    for (const dep of quest.deps) {
      const from = campaign.quests.find((entry) => entry.id === dep);
      if (!from || from.chapterId !== chapterId || from.pageId !== pageId) continue;
      edges.push({ from: dep, to: quest.id });
    }
  }
  return edges;
}
