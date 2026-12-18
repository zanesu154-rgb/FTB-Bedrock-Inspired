// The backup stores quests on campaigns, with chapterId/pageId references.
export function shapeOf(bytes, language) {
  const { config, lang } = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  const shape = { chapters: 0, quests: 0, chapterList: [] };
  const locales = [language.replace("-", "_"), "en_US", "zh_CN", ...Object.keys(lang)];
  for (const campaign of config.campaigns) {
    const groups = new Map(campaign.chapters.map((ch) => [ch.id, []]));
    for (const quest of campaign.quests) groups.get(quest.chapterId)?.push(quest);
    shape.quests += campaign.quests.length;
    for (const chapter of [...campaign.chapters].sort((a, b) => a.order - b.order)) {
      const quests = groups.get(chapter.id);
      if (shape.chapters++ === 0 && quests.length) shape.preview = preview(chapter, quests);
      if (shape.chapterList.length < 60) {
        const name =
          locales
            .map((key) => lang[key]?.[chapter.titleKey])
            .find((value) => typeof value === "string" && value.trim()) || chapter.id;
        shape.chapterList.push({ name, quests: quests.length });
      }
    }
  }
  return shape;
}

function preview(chapter, quests) {
  const points = [],
    links = [];
  let offset = 0;
  for (const page of chapter.pages) {
    const members = quests.filter((q) => q.pageId === page.id);
    for (const q of members) {
      if (points.length === 40) break;
      points.push({ ...q, x: q.x + offset });
    }
    links.push(...(page.edges ?? members.flatMap((q) => q.deps.map((from) => ({ from, to: q.id })))));
    if (points.length === 40) break;
    offset += page.width;
  }
  const index = new Map(points.map((q, i) => [q.id, i]));
  const edges = [];
  const incoming = new Set(),
    outgoing = new Set();
  for (const link of links) {
    const a = index.get(link.from),
      b = index.get(link.to);
    if (a === undefined || b === undefined || link.hidden || points[b].hideIncomingEdges) continue;
    edges.push([a, b]);
    outgoing.add(a);
    incoming.add(b);
  }
  function normalize(axis) {
    const values = points.map((p) => p[axis]);
    const lo = Math.min(...values),
      hi = Math.max(...values);
    return (value) => (hi === lo ? 50 : Math.round(100 * ((value - lo) / (hi - lo))));
  }
  const x = normalize("x"),
    y = normalize("y");
  return {
    nodes: points.map((q, i) => ({
      x: x(q.x),
      y: y(q.y),
      kind: !incoming.has(i) ? "start" : outgoing.has(i) ? "normal" : "end",
    })),
    edges,
  };
}
