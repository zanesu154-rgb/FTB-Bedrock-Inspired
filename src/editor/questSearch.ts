import { registered } from "../i18n/registry";
import type { Campaign, Quest } from "../schema/quest";
import { conditionTargets, groupName } from "../schema/anyOf";
import { useEditor } from "../store/editorStore";
import { resourceName, type SummaryContext } from "./forms/summaries";

export function searchQuests(campaign: Campaign, query: string, context: SummaryContext) {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const locales = registered.map(row => row.id);
  return campaign.quests.filter(quest => {
    const terms = [quest.id, ...locales.map(locale => context.lang?.[locale]?.[quest.titleKey] ?? "")];
    for (const condition of quest.conditions) {
      if ((condition.type === "kill" || condition.type === "tame" || condition.type === "breed") && condition.family) {
        terms.push(condition.family);
        continue;
      }
      if (condition.type === "has_tag") { terms.push(condition.tag); continue; }
      if (condition.type === "scoreboard") { terms.push(condition.objective); continue; }
      if (condition.type === "script_event") { terms.push(condition.eventId); continue; }
      for (const alt of conditionTargets(condition).slice(1)) {
        terms.push(alt, ...locales.map(locale => resourceName(alt, condition.type, { ...context, locale })));
      }
      const group = groupName(condition);
      if (group) terms.push(group.en_US, group.zh_CN);
      const id = "itemId" in condition ? condition.itemId
        : "blockId" in condition ? condition.blockId
        : "entityId" in condition && condition.entityId ? condition.entityId
        : condition.type === "enter_structure" ? condition.structureId
        : condition.type === "reach_area" ? condition.dimensionId
        : undefined;
      if (id) terms.push(id, ...locales.map(locale => resourceName(id, condition.type === "reach_area" ? "reach_dimension" : condition.type, { ...context, locale })));
    }
    return tokens.every(token => terms.some(term => term.toLowerCase().includes(token)));
  });
}

let jumpFrame = 0;

/** Opens a quest on its own page, or on a page that links to it. */
export function jumpToQuest(campaignId: string, quest: Quest, place: { chapterId: string; pageId: string } = quest) {
  const store = useEditor.getState();
  store.openPage(campaignId, place.chapterId, place.pageId);
  store.setDisplay("graph");
  store.select({ kind: "quest", id: quest.id });
  cancelAnimationFrame(jumpFrame);
  document.querySelector<HTMLElement>(".package-viewport .package-scaled")?.style.removeProperty("margin");
  let previous: DOMRect | undefined;
  let frames = 0;
  const settle = () => {
    frames++;
    const current = useEditor.getState();
    if (current.campaignId !== campaignId || current.chapterId !== place.chapterId || current.pageId !== place.pageId) return;
    const node = document.querySelector<SVGGElement>(`[data-quest="${CSS.escape(quest.id)}"]`);
    const viewport = node?.closest(".package-viewport");
    const scene = node?.closest<HTMLElement>(".package-scaled");
    const size = scene?.getBoundingClientRect();
    // Fit is recalculated after the new page and side panels are measured.
    if (frames < 10 && (!size?.width || !size.height || size.width !== previous?.width || size.height !== previous.height)) {
      previous = size;
      jumpFrame = requestAnimationFrame(settle);
      return;
    }
    if (!node || !viewport || !scene) return;
    node.animate([{ filter: "brightness(2) drop-shadow(0 0 4px #78aaff)" }, { filter: "none" }],
      { duration: 430, iterations: 2 });
    node.closest<HTMLElement>(".graph-embedded")?.focus({ preventScroll: true });
    if (viewport.scrollWidth <= viewport.clientWidth && viewport.scrollHeight <= viewport.clientHeight) return;
    const centerOffset = () => {
      const bounds = node.getBoundingClientRect();
      const visible = viewport.getBoundingClientRect();
      return {
        left: bounds.left + bounds.width / 2 - visible.left - viewport.clientWidth / 2,
        top: bounds.top + bounds.height / 2 - visible.top - viewport.clientHeight / 2,
      };
    };
    const target = centerOffset();
    const left = viewport.scrollLeft + target.left;
    const top = viewport.scrollTop + target.top;
    // Allow the camera to reach nodes near the edges.
    if (left < -1 || left > viewport.scrollWidth - viewport.clientWidth + 1 ||
        top < -1 || top > viewport.scrollHeight - viewport.clientHeight + 1) {
      scene.style.margin = `${viewport.clientHeight / 2}px ${viewport.clientWidth / 2}px`;
    }
    viewport.scrollBy({ ...centerOffset(), behavior: "smooth" });
  };
  jumpFrame = requestAnimationFrame(settle);
}
