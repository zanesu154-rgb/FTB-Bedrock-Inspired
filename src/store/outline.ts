import { deadlockPath } from "../schema/dependencies";
import { questIdLimit } from "../schema/propertyKeys";
import { pageNodes, withLinks } from "../schema/links";
import type { QuestConfig, QuestLink } from "../schema/quest";

export type TreeItem = { kind: "campaign" | "group" | "chapter" | "page"; parent: string; id: string };
export type TreePosition = "before" | "after" | "inside";

export function acceptsDrop(source: TreeItem, target: TreeItem) {
  if (source.kind === target.kind) return source.parent !== target.parent || source.id !== target.id;
  return source.kind === "page" && target.kind === "chapter" && source.parent !== target.parent + "/" + target.id ||
    source.kind === "chapter" && (target.kind === "group" || target.kind === "campaign") ||
    source.kind === "group" && target.kind === "campaign" && source.parent !== target.id;
}

function availableId(id: string, items: { id: string }[], prefix: string) {
  const used = new Set(items.map(item => item.id));
  if (!used.has(id)) return id;
  let n = 1;
  while (used.has(prefix + n)) n++;
  return prefix + n;
}

export function moveOutline(original: QuestConfig, source: TreeItem, target: TreeItem, position: TreePosition, frozen: string[]) {
  if (!acceptsDrop(source, target) || (position === "inside") !== (source.kind !== target.kind)) return;
  const config = structuredClone(original);
  function insert<T extends { id: string }>(items: T[], moved: T[]) {
    const index = items.findIndex(item => item.id === target.id);
    items.splice(position === "inside" ? items.length : index + Number(position === "after"), 0, ...moved);
  }
  if (source.kind === "campaign") {
    const index = config.campaigns.findIndex(c => c.id === source.id);
    if (index < 0) return;
    insert(config.campaigns, config.campaigns.splice(index, 1));
    return { config };
  }
  const [fromId, fromChapter] = source.parent.split("/");
  const [toId, toChapter] = target.kind === "campaign" ? [target.id] : target.parent.split("/");
  const from = config.campaigns.find(c => c.id === fromId);
  const to = config.campaigns.find(c => c.id === toId);
  if (!from || !to) return;
  const moved = new Set<string>();
  // Links travel with the page they are on.
  const movedLinks = new Set<QuestLink>();
  const relink = (matches: (link: QuestLink) => boolean, place: Partial<QuestLink>) => {
    for (const link of from.quests.flatMap(quest => quest.links ?? [])) if (!movedLinks.has(link) && matches(link)) {
      movedLinks.add(link);
      Object.assign(link, place);
    }
  };
  if (source.kind === "page") {
    const origin = from.chapters.find(c => c.id === fromChapter);
    const dest = to.chapters.find(c => c.id === (target.kind === "chapter" ? target.id : toChapter));
    if (!origin || !dest) return;
    const index = origin.pages.findIndex(p => p.id === source.id);
    if (index < 0) return;
    const [page] = origin.pages.splice(index, 1);
    // A chapter must retain at least one page. Edges and overrides travel with the original.
    if (!origin.pages.length) origin.pages.push({ id: page.id, width: page.width, height: page.height });
    page.id = availableId(page.id, dest.pages, "page_");
    insert(dest.pages, [page]);
    for (const quest of from.quests) {
      if (quest.chapterId !== origin.id || quest.pageId !== source.id) continue;
      moved.add(quest.id);
      quest.chapterId = dest.id;
      quest.pageId = page.id;
    }
    relink(link => link.chapterId === origin.id && link.pageId === source.id, { chapterId: dest.id, pageId: page.id });
    if (dest.requires && "quests" in dest.requires && dest.requires.quests.some(id => moved.has(id))) return;
  } else {
    const group = source.kind === "group";
    const chapters = from.chapters.filter(c => group ? c.group === source.id : c.id === source.id);
    if (group) {
      const groups = from.chapterGroups ?? [];
      const index = groups.findIndex(g => g.id === source.id);
      if (index < 0) return;
      const [entry] = groups.splice(index, 1);
      const dest = to.chapterGroups ??= [];
      entry.id = availableId(entry.id, dest, "group_");
      insert(dest, [entry]);
      if (from === to) return { config };
      for (const chapter of chapters) chapter.group = entry.id;
    } else {
      if (!chapters.length) return;
      const groupId = target.kind === "group" ? target.id : target.kind === "chapter" ?
        to.chapters.find(c => c.id === target.id)?.group : undefined;
      if (groupId) chapters[0].group = groupId;
      else delete chapters[0].group;
    }
    from.chapters = from.chapters.filter(c => !chapters.includes(c));
    if (from !== to && (!from.chapters.length || to.chapters.length + chapters.length + (to.chapterGroups?.length ?? 0) > 99)) return;
    to.chapters.sort((a, b) => a.order - b.order);
    chapters.sort((a, b) => a.order - b.order);
    for (const chapter of chapters) {
      const old = chapter.id;
      chapter.id = availableId(old, to.chapters, "chapter_");
      if (chapter.id !== old && config.bounties?.some(({ unlock }) => unlock && "chapterId" in unlock && unlock.chapterId === old)) return;
      for (const q of from.quests) if (q.chapterId === old && !moved.has(q.id)) {
        moved.add(q.id);
        q.chapterId = chapter.id;
      }
      relink(link => link.chapterId === old, { chapterId: chapter.id });
      if (group) to.chapters.push(chapter);
      else insert(to.chapters, [chapter]);
    }
    to.chapters.forEach((chapter, i) => { chapter.order = i + 1; });
  }
  if (from !== to) {
    const taken = new Set(to.quests.map(q => q.id));
    for (const id of moved) {
      if (taken.has(id) || id.length > questIdLimit(to) || frozen.includes(from.id + "/" + id) || frozen.includes(to.id + "/" + id)) return;
    }
    // Progress is kept per series, so a link and its quest cannot end up in different ones.
    from.quests = from.quests.map(q => q.links ? withLinks(q, q.links.filter(link => movedLinks.has(link) === moved.has(q.id))) : q);
    to.quests.push(...from.quests.filter(q => moved.has(q.id)));
    from.quests = from.quests.filter(q => !moved.has(q.id));
    for (const campaign of [from, to]) {
      for (const chapter of campaign.chapters) for (const page of chapter.pages) if (movedLinks.size || moved.size) {
        const here = new Set(pageNodes(campaign, chapter.id, page.id).map(q => q.id));
        if (page.edges) page.edges = page.edges.filter(edge => here.has(edge.from) && here.has(edge.to));
      }
      const ids = new Set(campaign.quests.map(q => q.id));
      // A section lists quests of its own series only; unlike prerequisites, leaving one out changes no progress.
      campaign.quests = campaign.quests.map(q => {
        if (!q.related?.quests?.some(id => !ids.has(id))) return q;
        const { quests, ...related } = q.related;
        const kept = quests.filter(id => ids.has(id));
        return { ...q, related: { ...related, ...(kept.length ? { quests: kept } : {}) } };
      });
      if (campaign.quests.some(q => q.deps.some(id => !ids.has(id)) || q.reveal?.quests.some(id => !ids.has(id))) ||
          campaign.chapters.some(c => c.requires && "quests" in c.requires && c.requires.quests.some(id => !ids.has(id)))) return;
    }
  }
  for (const c of new Set([from, to])) {
    if (deadlockPath(c) && !deadlockPath(original.campaigns.find(entry => entry.id === c.id)!)) return;
  }
  return { config, transfer: from !== to && moved.size ? { from: from.id, to: to.id, ids: [...moved] } : undefined };
}
