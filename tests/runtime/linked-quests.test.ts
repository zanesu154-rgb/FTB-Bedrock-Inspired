import { expect, it, vi } from "vitest";
import { buildLayouts } from "../../src/export/layout";
import { linkScript } from "../../src/export/mcaddon";
import { loadSampleConfig } from "../helpers";
import { ItemStack, loadRuntime, mockContainer } from "./chest-harness";

/** "wastes" of the second chapter is also shown on the first page. */
async function book(link: Record<string, unknown> = {}, journal = false, locked = true) {
  const config = loadSampleConfig();
  const source = config.campaigns[0];
  for (const chapter of source.chapters) delete chapter.requires;
  for (const quest of source.quests) { quest.deps = []; delete quest.reveal; delete quest.visibility; }
  for (const chapter of source.chapters) for (const page of chapter.pages) delete page.edges;
  const second = source.chapters.find(chapter => chapter.id === "beyond")!;
  if (locked) second.requires = { quests: ["ready"], mode: "all" };
  Object.assign(source.quests.find(quest => quest.id === "wastes")!, { deps: ["ready"], links: [{ chapterId: "start", pageId: "route", x: 60, y: 160, ...link }] });
  const built = await buildLayouts(config, undefined, journal);
  const campaign = { ...source, questsById: new Map(source.quests.map(quest => [quest.id, quest])) };
  const done = new Set<string>();
  const scope = { id: "scope", revision: 0 };
  const entity = { remove: vi.fn(), isValid: true };
  const container = mockContainer(700);
  const player = { id: "p", getComponent: () => undefined, sendMessage: vi.fn() };
  const { chestSlots } = loadRuntime<{ chestSlots: unknown }>("ui/chestSlots.js", ["chestSlots"], {}, text => linkScript(text, true));
  const runtime = loadRuntime<Record<string, (...args: any[]) => any>>("ui/chest.js",
    ["populate", "activate", "showQuest", "navigateToQuest", "pollDetail", "claimChapter", "snapshotFor", "showJournalFlow"], {
    ItemStack, campaigns: new Map([[campaign.id, campaign]]), bountyDefinitions: [], key: () => "", read: (_: unknown, __: string, fallback: unknown) => fallback ?? {}, write: vi.fn(),
    layouts: built.tree, bookModals: built.modals, modalStart: built.modalStart, inspect: vi.fn(), dependencyState: () => "locked", ui: (id: string) => id,
    scopeFor: () => scope, chestSlots,
    recordFor: (_: unknown, quest: { id: string }) => ({ revision: 0, complete: done.has(quest.id), rewards: {}, conditions: {} }),
    stateFor: (_: unknown, __: unknown, quest: { id: string; deps: string[] }) => done.has(quest.id) ? "complete" : quest.deps.every(id => done.has(id)) ? "active" : "locked",
    detailPageTag: (page: string, id: string) => `${page}|detail:${id}|`,
    detailSlots: () => [{ text: "back", action: { kind: "back" } }],
    resetDetail: (view: { detail?: unknown }, restore: (view: unknown) => void) => { view.detail = undefined; restore(view); },
  }, text => linkScript(text, true));
  const view: any = { campaign, chapter: campaign.chapters[0], page: campaign.chapters[0].pages[0], entity, player, scope, container, slots: [] };
  runtime.populate(view);
  const slot = (id: string) => view.slots.find((entry: any, index: number) => index > 0 && (entry?.action?.id === id));
  return { built, runtime, view, done, slot, campaign };
}

it("exports a link as a node that reuses the quest's own details", async () => {
  const { built } = await book({ shape: "square" });
  const [first, second] = [built.pages.find(page => page.pageId === "route")!, built.pages.find(page => page.pageId === "expedition")!];
  expect(first.actions.some(action => action.kind === "quest" && action.id === "wastes")).toBe(true);
  expect(first.details!.some(({ quest }) => quest.id === "wastes")).toBe(false);
  const tree = built.tree as any;
  expect(tree.trail.start.route.details.wastes).toBe(second.details!.find(({ quest }) => quest.id === "wastes")!.id);
  expect(tree.trail.start.route.links).toEqual({ wastes: { shape: "square" } });
  expect(tree.trail.beyond.expedition.links).toBeUndefined();
});

it("opens in place, also while the quest's own chapter is locked, and returns to the same page", async () => {
  const { runtime, view, slot, done, campaign } = await book({ shape: "square" });
  expect(slot("wastes").text).toContain("start_frame_square_locked");
  runtime.activate(view, slot("wastes").action);
  expect(view.detail.quest.id).toBe("wastes");
  expect([view.chapter.id, view.page.id]).toEqual(["start", "route"]);
  view.detail = undefined;
  done.add("ready");
  runtime.populate(view);
  expect(slot("wastes").text).toContain("start_frame_square_active");
  // An arrow to a quest this page links to stays here too; without a link it changes page.
  expect(runtime.navigateToQuest(view, "wastes")).toBe(true);
  expect(view.page.id).toBe("route");
  view.detail = undefined;
  expect(runtime.navigateToQuest(view, "nether")).toBe(true);
  expect(view.page.id).toBe("expedition");
  // Without a link, a quest of another chapter cannot be opened from this page.
  Object.assign(view, { chapter: campaign.chapters[0], page: campaign.chapters[0].pages[0], detail: undefined });
  runtime.showQuest(view, "nether");
  expect(view.detail).toBeUndefined();
});

it("hides a gated link until the quest's chapter is open and the quest shows on its page", async () => {
  const { runtime, view, slot, done, campaign } = await book({ hideUntilOriginal: true });
  expect(slot("wastes")).toBeUndefined();
  runtime.showQuest(view, "wastes");
  expect(view.detail).toBeUndefined();
  done.add("ready");
  runtime.populate(view);
  expect(slot("wastes")).toBeDefined();
  // Chapter open, but the quest is out of sight on its own look-ahead page.
  const quest = campaign.questsById.get("wastes")!;
  Object.assign(campaign.questsById.get("nether")!, { deps: ["hunter"] });
  quest.deps = ["nether"];
  campaign.chapters.find(chapter => chapter.id === "beyond")!.pages[0].visibilityMode = "lookahead";
  runtime.populate(view);
  expect(slot("wastes")).toBeUndefined();
});

it("lists a link once in the journal's other chapter and stays on its page", async () => {
  const { runtime, view, slot } = await book({}, true);
  const rows = () => view.slots.filter((entry: any) => entry?.action?.kind === "journalQuest" && entry.action.id === "wastes");
  expect(rows()).toHaveLength(1);
  runtime.activate(view, slot("wastes").action);
  expect([view.detail.quest.id, view.chapter.id, view.page.id]).toEqual(["wastes", "start", "route"]);
  const open = await book({}, true, false);
  // The chapter is open: one row beside the quest itself, one in the chapter that links to it.
  expect(open.view.slots.filter((entry: any) => entry?.action?.id === "wastes")).toHaveLength(2);
});

it("leaves the scripts of books without links untouched", () => {
  expect(linkScript("a\n// @links-begin\nb\n// @links-end\nc/*@links*/, d/*@end*/;\n", false)).toBe("a\nc;\n");
});
