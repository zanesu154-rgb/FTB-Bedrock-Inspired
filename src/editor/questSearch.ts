import type { Campaign, Quest } from "../schema/quest";
import { useEditor } from "../store/editorStore";
import { resourceName, type SummaryContext } from "./forms/summaries";

export function searchQuests(campaign: Campaign, query: string, context: SummaryContext) {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const locales = ["zh_CN", "en_US"] as const;
  return campaign.quests.filter(quest => {
    const terms = [quest.id, ...locales.map(locale => context.lang?.[locale][quest.titleKey] ?? "")];
    for (const condition of quest.conditions) {
      const id = condition.type === "collect" ? condition.itemId : condition.type === "kill" ? condition.entityId : undefined;
      if (id) terms.push(id, ...locales.map(locale => resourceName(id, condition.type, { ...context, locale })));
    }
    return tokens.every(token => terms.some(term => term.toLowerCase().includes(token)));
  });
}

export function jumpToQuest(campaignId: string, quest: Quest) {
  const store = useEditor.getState();
  store.openPage(campaignId, quest.chapterId, quest.pageId);
  store.setDisplay("graph");
  store.select({ kind: "quest", id: quest.id });
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const node = document.querySelector<SVGGElement>(`[data-quest="${CSS.escape(quest.id)}"]`);
    const viewport = node?.closest(".package-viewport");
    if (!node || !viewport) return;
    const bounds = node.getBoundingClientRect();
    const visible = viewport.getBoundingClientRect();
    viewport.scrollBy({
      left: bounds.left + bounds.width / 2 - visible.left - visible.width / 2,
      top: bounds.top + bounds.height / 2 - visible.top - visible.height / 2,
      behavior: "smooth",
    });
    node.animate([{ filter: "brightness(2) drop-shadow(0 0 4px #78aaff)" }, { filter: "none" }],
      { duration: 430, iterations: 2 });
    node.closest<HTMLElement>(".graph-embedded")?.focus({ preventScroll: true });
  }));
}
