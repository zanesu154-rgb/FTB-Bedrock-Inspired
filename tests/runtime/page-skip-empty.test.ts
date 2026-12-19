import { expect, it, vi } from "vitest";
import { ItemStack, loadRuntime, mockContainer } from "./chest-harness";

function setup() {
  const pages = ["first", "middle", "last"].map(id => ({ id, skipWhenEmpty: true, visibilityMode: "all" }));
  const chapter = { id: "start", pages };
  const quests = pages.map(({ id }) => ({ id, visibility: "hidden", deps: ["root"] }));
  const campaign = { id: "trail", chapters: [chapter], quests, questsById: new Map(quests.map(q => [q.id, q])) };
  const actions = [{kind:"prev"}, {kind:"next"}];
  const layouts = { trail: { start: Object.fromEntries(pages.map(({id}) => [id, {details: {[id]: id}, actions}])) } };
  const unlocked = vi.fn((id: string) => id !== "middle");
  const snapshot = { campaign, complete: () => false, unlocked };
  const scope = { id: "scope", revision: 0 };
  const player = { id: "player", getComponent: () => undefined };
  const saved = { version: 2, campaign: "trail", chapter: "start", pages: { start: "middle" } };
  const runtime = loadRuntime<{
    skipPage: (c: unknown, ch: unknown, p: unknown, snap: unknown) => boolean;
    selectPage: (player: unknown) => {page: typeof pages[number]};
    activate: (view: unknown, action: unknown) => void;
    refreshGraph: (view: unknown, snap: unknown) => void;
  }>("ui/chest.js", ["skipPage", "selectPage", "activate", "refreshGraph"], {
    ItemStack, layouts, campaigns: new Map([["trail",campaign]]), scopeFor: () => scope,
    key: () => "book", read: () => saved, write: vi.fn(), createProgressSnapshot: () => snapshot,
    rollAllRepeatables: vi.fn(), inspect: vi.fn(), dependencyState: vi.fn(),
    chestSlots: () => [{text:"page:test"}, ...actions.map(action => ({action}))],
  });
  const view = { campaign, chapter, page: pages[0], scope, player, container: mockContainer(10),
    slots: [] as { text?: string }[], sidebar: { campaign: campaign.id, seen: new Set(["start"]) } };
  return { view, pages, quests, unlocked, layouts,
    skip: () => runtime.skipPage(campaign, chapter, pages[1], snapshot),
    restore: () => runtime.selectPage(player).page.id,
    turn: (kind: string) => runtime.activate(view, {kind}),
    refresh: () => runtime.refreshGraph(view, snapshot) };
}

it("checks only the target layout and keeps question marks, mixed pages and decoration", () => {
  const {skip, unlocked, quests, pages, layouts} = setup();
  expect(skip()).toBe(true);
  expect(unlocked.mock.calls).toEqual([["middle"]]);
  quests[1].visibility = "secret";
  expect(skip()).toBe(false);
  pages[1].visibilityMode = "lookahead";
  expect(skip()).toBe(true);
  const middle = layouts.trail.start.middle;
  middle.details = {middle:"m",first:"f"};
  quests[0].deps = [];
  expect(skip()).toBe(false);
  middle.details = {};
  expect(skip()).toBe(false);
  middle.details = {middle:"m"};
  pages[1].skipWhenEmpty = false;
  expect(skip()).toBe(false);
});

it("skips in both directions and restores a remembered page only once unlocked", () => {
  const {restore, turn, view, unlocked} = setup();
  expect(restore()).toBe("first");
  turn("prev");
  expect(view.page.id).toBe("first");
  turn("next");
  expect(view.page.id).toBe("last");
  turn("next");
  expect(view.page.id).toBe("last");
  turn("prev");
  unlocked.mockReturnValue(true);
  expect(restore()).toBe("middle");
  turn("next");
  expect(view.page.id).toBe("middle");
});

it("falls back to the first usable page, or page one if all are hidden, and refreshes both buttons", () => {
  const {restore, turn, view, refresh, unlocked} = setup();
  unlocked.mockImplementation(id => id === "last");
  expect(restore()).toBe("last");
  unlocked.mockReturnValue(false);
  expect(restore()).toBe("first");
  refresh();
  expect(view.slots.slice(1).map(slot => slot.text)).toEqual(["|batch_disabled|","|batch_disabled|"]);
  turn("next");
  expect(view.page.id).toBe("first");
  unlocked.mockReturnValue(true);
  refresh();
  expect(view.slots[2].text).toBeUndefined();
  turn("next");
  expect(view.page.id).toBe("middle");
});

it("points the page hover label at the actual destination when skipping empty pages", () => {
  const { pages, view, refresh, unlocked } = setup();
  Object.assign(pages[1], { titleKey: "middle.title" });
  Object.assign(pages[2], { titleKey: "last.title" });
  refresh();
  expect(view.slots[2].text).toBe("|page:2|");
  unlocked.mockReturnValue(true);
  refresh();
  expect(view.slots[2].text).toBe("|page:1|");
});
