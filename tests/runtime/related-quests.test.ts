import { expect, it, vi } from "vitest";
import { buildLayouts } from "../../src/export/layout";
import { linkScript } from "../../src/export/mcaddon";
import { RELATED_SLOTS, relatedRows, relatedSetup, relatedSlotTexts } from "../../src/schema/related";
import type { Quest } from "../../src/schema/quest";
import { loadSampleConfig } from "../helpers";
import { ItemStack, loadRuntime, mockContainer } from "./chest-harness";

/** The last quest of the first page requires two quests, one of them out of sight. */
async function book(related: NonNullable<Quest["related"]>, journal = false, visibility: "hidden" | "secret" = "hidden") {
  const config = loadSampleConfig();
  const source = config.campaigns[0];
  for (const chapter of source.chapters) { delete chapter.requires; for (const page of chapter.pages) delete page.edges; }
  for (const quest of source.quests) { quest.deps = []; delete quest.reveal; delete quest.visibility; delete quest.exclusiveGroup; }
  source.quests.push({ ...structuredClone(source.quests.find(quest => quest.pageId === "route")!), id: "extra", x: 200, y: 200 });
  const [first, second, veiled, last] = source.quests.filter(quest => quest.pageId === "route");
  const other = source.quests.find(quest => quest.chapterId === "beyond")!;
  Object.assign(veiled, { deps: [first.id, second.id], visibility, reveal: { quests: [first.id, second.id], mode: "all" } });
  Object.assign(last, { deps: [first.id, veiled.id], related });
  const built = await buildLayouts(config, undefined, journal);
  const campaign = { ...source, questsById: new Map(source.quests.map(quest => [quest.id, quest])) };
  const done = new Set<string>();
  const scope = { id: "scope", revision: 0 }, container = mockContainer(700);
  const transform = (text: string) => linkScript(text, false);
  const { chestSlots } = loadRuntime<{ chestSlots: unknown }>("ui/chestSlots.js", ["chestSlots"], {}, transform);
  const stateFor = (_: unknown, __: unknown, quest: Quest) => done.has(quest.id) ? "complete" : quest.deps.every(id => done.has(id)) ? "active" : "locked";
  const runtime = loadRuntime<Record<string, (...args: any[]) => any>>("ui/chest.js",
    ["populate", "showQuest", "updateDetail", "pollDetail", "snapshotFor", "visibilityFor"], {
    ItemStack, campaigns: new Map([[campaign.id, campaign]]), bountyDefinitions: [], key: () => "", read: (_: unknown, __: string, fallback: unknown) => fallback ?? {}, write: vi.fn(),
    layouts: built.tree, bookModals: built.modals, modalStart: built.modalStart, inspect: vi.fn(), dependencyState: () => "locked", ui: (id: string) => id,
    scopeFor: () => scope, chestSlots, stateFor, countsFor: () => new Map(), scoresFor: () => new Map(), counts: () => new Map(),
    recordFor: (_: unknown, quest: { id: string }) => ({ revision: 0, complete: done.has(quest.id), rewards: {}, conditions: {} }),
    detailPageTag: (page: string, id: string) => `${page}|detail:${id}|`,
    detailSlots: () => [{ text: "back", action: { kind: "back" } }],
    resetDetail: (view: { detail?: unknown }, restore: (view: unknown) => void) => { view.detail = undefined; restore(view); },
  }, transform);
  const view: any = { campaign, chapter: campaign.chapters[0], page: campaign.chapters[0].pages[0], entity: { remove: vi.fn(), isValid: true },
    player: { id: "p", getComponent: () => undefined, sendMessage: vi.fn() }, scope, container, slots: [] };
  runtime.populate(view);
  const rows = () => {
    view.detail = undefined;
    runtime.showQuest(view, last.id);
    return view.detail.slots.slice(-RELATED_SLOTS).map((slot: any) => ({ text: slot.text, id: slot.action?.id }));
  };
  const setup = relatedSetup(source, last)!;
  /** The preview draws the same rows from the project. */
  const preview = () => relatedSlotTexts(relatedRows(source, last, setup, {
    visibility: quest => runtime.visibilityFor(view, quest, runtime.snapshotFor(view)), state: quest => stateFor(0, 0, quest), complete: id => done.has(id),
  }), campaign.id);
  return { rows, preview, runtime, view, done, first, second, veiled, last, other };
}
/** Order of flags does not matter to the UI. */
const parts = (text: string) => [text.split(/_{2,}/)[0].split("|").filter(Boolean).sort().join(" "), text.slice(96)];

it("lists prerequisites, unfinished ones first, and leaves out hidden quests", async () => {
  const { rows, preview, done, first, veiled, second } = await book({ deps: true });
  expect(rows().map((row: any) => row.id)).toEqual([undefined, first.id, undefined, undefined, undefined, undefined]);
  expect(rows()[2].text).toBe("n|blank|");
  done.add(first.id).add(second.id);
  expect(rows().map((row: any) => row.id)).toEqual([undefined, veiled.id, first.id, undefined, undefined, undefined]);
  expect(rows()[2].text).toMatch(/^c\|name\|/);
  expect(rows().map((row: any) => parts(row.text))).toEqual(preview().map(parts));
});

it("shows hidden prerequisites as ??? or names the first quest to finish", async () => {
  const secret = await book({ deps: true, hidden: "secret" });
  expect(secret.rows()[2]).toEqual({ text: expect.stringContaining("tzgq.rel.secret"), id: undefined });
  const hint = await book({ deps: true, hidden: "hint" });
  expect(hint.rows()[2]).toEqual({ text: expect.stringContaining(`tzgq.rel.need.trail.${hint.first.id}`), id: hint.first.id });
  hint.done.add(hint.first.id);
  expect(hint.rows()[1].id).toBe(hint.second.id);
  expect(hint.rows().map((row: any) => parts(row.text))).toEqual(hint.preview().map(parts));
});

it.each([false, true])("opens the listed quest on its own page (journal: %s)", async journal => {
  const { rows, view, runtime, other } = await book({ quests: ["nether"] }, journal);
  expect(rows()[0].text).toContain("tzgq.rel.quests");
  const start = view.detail.start, index = view.detail.slots.length - RELATED_SLOTS + 1;
  const target = view.detail.slots[index].action.id;
  // The list is narrowed to this chapter, with the other one folded.
  if (journal) Object.assign(view.journal, { scope: view.chapter.id, filter: "active", folded: new Set([other.chapterId]) });
  view.container.setItem(start + index, undefined);
  runtime.pollDetail(view, runtime.snapshotFor(view));
  expect(view.detail.quest.id).toBe(target);
  expect([target, view.chapter.id]).toEqual(["nether", "beyond"]);
  if (journal) {
    expect(view.journal).toMatchObject({ scope: "beyond", filter: "all" });
    expect(view.journal.folded.size).toBe(0);
    expect(view.slots.find((slot: any) => slot.action?.kind === "ribbon" && slot.action.id === "beyond").text).toBe("|selected|");
    expect(view.slots.find((slot: any) => slot.action?.id === "nether").text).toContain("|selected|");
  }
});

it("leaves the journal's bookmark, filter and folds alone when the quest is in the list", async () => {
  const { rows, view, runtime, second, other } = await book({ deps: true, quests: ["extra"] }, true);
  rows();
  Object.assign(view.journal, { scope: second.chapterId, folded: new Set([other.chapterId]) });
  const index = view.detail.slots.findIndex((slot: any) => slot?.action?.kind === "related_quest" && slot.action.id !== undefined);
  const target = view.detail.slots[index].action.id;
  view.container.setItem(view.detail.start + index, undefined);
  runtime.pollDetail(view, runtime.snapshotFor(view));
  expect(view.detail.quest.id).toBe(target);
  expect(view.journal).toMatchObject({ scope: second.chapterId, filter: "all" });
  expect([...view.journal.folded]).toEqual([other.chapterId]);
});
