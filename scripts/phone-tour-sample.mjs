// Cuts the small phone sample out of the full one. Run again after changing public/tour/demo-project.json.
// Layout: two short pages with big nodes and an empty middle for the quest the visitor adds (docs/spec/phone-tour.md).
import { readFileSync, writeFileSync } from "node:fs";

const sample = JSON.parse(readFileSync("public/tour/demo-project.json", "utf8"));
const pages = {
  ch1_awakening: { q_wake: [32, 34], q_woodcutting: [100, 34], q_workbench: [168, 34], q_stone_age: [168, 96] },
  ch2_agri_redstone: { q_seedy_place: [32, 65], q_ranch_life: [100, 34], q_shepherd_wool: [100, 96], q_orchard_feast: [168, 65] },
};
const pageTitle = "tzgq.campaign.beat_the_bedrock.page.main";
const source = sample.config.campaigns[0];
const kept = new Set(Object.values(pages).flatMap(Object.keys));
const quests = Object.keys(pages).flatMap(chapter => Object.entries(pages[chapter]).map(([id, [x, y]]) => {
  const { repeatable: _repeatable, frameSize: _size, reveal: _reveal, ...quest } = source.quests.find(entry => entry.id === id);
  return { ...quest, x, y, deps: quest.deps.filter(dep => kept.has(dep)) };
}));
const campaign = {
  id: source.id, titleKey: source.titleKey, progressMode: source.progressMode, quests,
  chapters: source.chapters.filter(chapter => pages[chapter.id]).map(({ id, titleKey, icon, order }) => ({
    id, titleKey, icon, order,
    pages: [{ id: "route", titleKey: pageTitle, width: 200, height: 130, edges: quests.filter(quest => quest.chapterId === id)
      .flatMap(quest => quest.deps.map(from => ({ from, to: quest.id }))) }],
  })),
};
const config = { schemaVersion: sample.config.schemaVersion, campaigns: [campaign] };
const used = JSON.stringify(config);
const lang = Object.fromEntries(Object.entries(sample.lang).map(([locale, texts]) =>
  [locale, Object.fromEntries(Object.entries(texts).filter(([key]) => key === "pack.name" || used.includes(`"${key}"`)))]));
// These two also announce chapters that the small sample leaves out.
for (const texts of Object.values(lang)) for (const id of ["q_workbench", "q_stone_age"]) {
  const key = quests.find(quest => quest.id === id).descriptionKey;
  texts[key] = texts[key].split("\n")[0];
}
lang.zh_CN[pageTitle] = "主线";
lang.en_US[pageTitle] = "Main path";
const first = quests[0];
writeFileSync("public/tour/demo-phone.json", JSON.stringify({
  ...sample, name: "BTB", bookTarget: { kind: "phone" }, config, lang,
  view: { ...sample.view, chapterId: first.chapterId, pageId: first.pageId, zoom: 1, selection: null },
  blobs: sample.blobs.filter(blob => used.includes(`"${blob.logicalId}"`)),
}) + "\n");
