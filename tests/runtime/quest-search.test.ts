import { expect, it, vi } from "vitest";
import { ItemStack, loadRuntime, mockContainer } from "./chest-harness";

type Any = Record<string, any>;

function book(quests: Any[], chapters: Any[] = [{ id: "ch" }], { mode = "solo", id = "book" } = {}) {
  const all: Any[] = quests.map(quest => ({ chapterId: "ch", pageId: "p", titleKey: "t." + quest.id, descriptionKey: "d." + quest.id, deps: [], depMode: "all", rewards: [],
    conditions: [{ id: "c", type: "kill", entityId: "minecraft:zombie", count: 3 }], ...quest }));
  return { id, titleKey: "t.book", progressMode: mode, quests: all, questsById: new Map(all.map(quest => [quest.id, quest])),
    chapters: chapters.map(chapter => ({ titleKey: "t." + chapter.id, pages: [{ id: "p" }], ...chapter })) } as Any;
}

function setup(campaigns: Any[], texts: Any) {
  const properties = new Map<string, unknown>();
  const world = { getDynamicProperty: () => undefined, setDynamicProperty: vi.fn() };
  const store = loadRuntime<Any>("progress/store.js", ["chapterForScope", "createProgressSnapshot", "questVisibility", "rollAllRepeatables", "scopeFor", "stateFor", "key", "write"], { world });
  const player: Any = { id: "p", isValid: true, getDynamicProperty: (key: string) => properties.get(key),
    setDynamicProperty: (key: string, value: unknown) => { if (value === undefined) properties.delete(key); else properties.set(key, value); }, sendMessage: vi.fn() };
  const questCounts = (_player: unknown, quest: Any, record: Any) => quest.conditions.map((entry: Any) => {
    const saved = record.conditions[entry.id];
    return [saved?.done ? entry.count : saved?.count ?? 0, entry.count ?? 1];
  });
  const search = loadRuntime<Any>("search/index.js", ["findQuests", "describeQuest", "openChapters", "RANGES"], { ...store, searchTexts: texts, questCounts });
  const map = new Map(campaigns.map(campaign => [campaign.id, campaign]));
  const save = (campaign: Any, id: string, complete: boolean, count = complete ? 3 : 0, rewards = {}) =>
    store.write(player, store.key("solo", campaign.id, id), { version: 1, revision: 1, complete, conditions: { c: { count, done: complete } }, rewards });
  const find = (query: string, range?: string) => search.findQuests(player, map, query, range).rows.map((row: Any) => row.quest.id);
  return { player, search, map, save, find, store };
}

const texts = (quests: Any, chapters: Any = { ch: "stone age\n石器时代" }) => ({ book: { chapters, quests } });

it("finds quests by name, chapter and item in any language, names first", () => {
  const campaign = book([{ id: "a" }, { id: "b" }, { id: "c" }]);
  const { find } = setup([campaign], texts({
    a: ["first steps\n第一步", "collect 4 x diamond\n收集 4 x 钻石\nminecraft:diamond"],
    b: ["diamond hands\n钻石之手", "minecraft:iron_ingot"], c: ["cooking\n烹饪", "minecraft:bread"] }));
  expect(find("DIAMOND")).toEqual(["b", "a"]);
  expect(find("钻石")).toEqual(["b", "a"]);
  expect(find("minecraft:bread")).toEqual(["c"]);
  expect(find("石器 烹饪")).toEqual(["c"]);
  expect(find("  ")).toEqual(["a", "b", "c"]);
  expect(find("diamond bread")).toEqual([]);
});

it("filters by state", () => {
  const campaign = book([{ id: "done" }, { id: "gift", rewards: [{ id: "r", type: "xp", amount: 1 }] }, { id: "now" }, { id: "later", deps: ["now"] }]);
  const { find, save } = setup([campaign], texts({}));
  save(campaign, "done", true);
  save(campaign, "gift", true);
  expect(find("", "claimable")).toEqual(["gift"]);
  expect(find("", "active")).toEqual(["now"]);
  expect(find("", "unfinished")).toEqual(["now", "later"]);
});

it("never names hidden or secret quests, chapters that are not shown, or missing add-ons", () => {
  const campaign = book([{ id: "open" }, { id: "hidden", deps: ["open"], visibility: "hidden" }, { id: "secret", deps: ["open"], visibility: "secret" },
    { id: "far", chapterId: "later" }, { id: "extra", chapterId: "addon" }, { id: "closed", chapterId: "shut" }],
  [{ id: "ch" }, { id: "later", hiddenUntilUnlocked: true, requires: { quests: ["open"], mode: "all" } }, { id: "addon" }, { id: "shut", requires: { quests: ["open", "secret"], mode: "all" } }]);
  campaign.missingAddons = (id: string) => id === "addon" ? ["Pack"] : [];
  const { find, search, player, save } = setup([campaign], texts({}));
  expect(find("")).toEqual(["open", "closed"]);
  // Naming what is missing gives nothing away either.
  const closed = campaign.questsById.get("closed");
  expect(search.describeQuest(player, campaign, closed)).toMatchObject({ state: "locked", open: false, needs: { kind: "all", titles: ["t.open", undefined] } });
  save(campaign, "open", true);
  expect(find("")).toEqual(["open", "hidden", "secret", "far", "closed"]);
});

it("tells what a quest still needs", () => {
  const campaign = book([{ id: "a" }, { id: "b" }, { id: "c" }, { id: "any", deps: ["a", "b"], depMode: "any" }, { id: "two", deps: ["a", "b", "c"], depMode: "count", depCount: 2 }, { id: "next", chapterId: "two" }],
    [{ id: "ch" }, { id: "two", requires: { previousChapter: true } }]);
  const { search, player, save } = setup([campaign], texts({}));
  const needs = (id: string) => search.describeQuest(player, campaign, campaign.questsById.get(id)).needs;
  expect(needs("any")).toEqual({ kind: "any", count: 1, titles: ["t.a", "t.b"] });
  expect(needs("two")).toEqual({ kind: "count", count: 2, titles: ["t.a", "t.b", "t.c"] });
  expect(needs("next")).toEqual({ kind: "chapter", titles: ["t.ch"] });
  save(campaign, "a", true);
  expect(needs("two")).toEqual({ kind: "count", count: 1, titles: ["t.b", "t.c"] });
  save(campaign, "b", false, 2);
  expect(search.describeQuest(player, campaign, campaign.questsById.get("b"))).toMatchObject({ state: "active", open: true, counts: [[2, 3]], needs: undefined });
});

it("says when a team is needed", () => {
  const campaign = book([{ id: "a" }], undefined, { mode: "team" });
  const { search, player, map } = setup([campaign], texts({}));
  expect(search.findQuests(player, map, "")).toEqual({ rows: [], teamless: true });
});

function forms(campaign: Any, texts: Any, answers: (string | unknown[] | undefined)[]) {
  const game = setup([campaign], texts);
  const screens: Any[] = [];
  const plain = (value: any): string => value === undefined ? "" : typeof value === "string" ? value
    : value.rawtext ? value.rawtext.map(plain).join("") : value.text ?? value.translate.replace("tzgq.ui.", "") + (value.with ? `(${value.with})` : "");
  const { ui } = loadRuntime<Any>("ui/session.js", ["ui"], {});
  const { stateText } = loadRuntime<Any>("ui/forms.js", ["stateText"], { ui });
  const { openSearchForm } = loadRuntime<Any>("search/form.js", ["openSearchForm"], {
    ui, layouts: { book: { ch: { p: { details: { a0: "x0" } } } } }, searchIcons: { "book/a1": "still" }, toastIcons: { "book/a0": "icon0", "book/a1": "egg" },
    RANGES: game.search.RANGES, openChapters: game.search.openChapters, stateText, findQuests: game.search.findQuests, describeQuest: game.search.describeQuest,
    ask: async (_player: unknown, _title: unknown, options: Any) => { screens.push({ ask: options.text, chosen: options.lists.map((list: Any) => list.chosen), chapters: options.lists[0].items.map(plain) }); return answers.shift(); },
    pick: async (_player: unknown, title: unknown, rows: any[], label: (row: any) => any, { body, back, icon }: Any) => {
      const buttons = rows.map(row => plain(label(row)));
      screens.push({ title: plain(title), body: plain(body), buttons, icons: rows.map(row => icon?.(row)), back: plain(back) });
      const answer = answers.shift() as string | undefined;
      if (answer === undefined || answer === "back") return answer;
      const index = buttons.findIndex(button => button.startsWith(answer));
      expect(index, answer + " in " + buttons).toBeGreaterThanOrEqual(0);
      return rows[index];
    },
  });
  const choose = vi.fn();
  return { ...game, screens, choose, run: () => openSearchForm(game.player, game.map, choose) };
}

it("pages through the matches, shows a summary with icons, and closes once a quest is chosen", async () => {
  const campaign = book(Array.from({ length: 45 }, (_, i) => ({ id: "a" + i })));
  const { run, screens, choose } = forms(campaign, texts({}), [["", 0, 0], "search_next", "search_next", "search_previous", "search_previous", "t.a0", "back", "t.a0", "search_view"]);
  await run();
  expect(screens[1].buttons).toHaveLength(22);
  expect(screens[1].buttons.slice(-2)).toEqual(["search_next", "search_again"]);
  expect(screens[1].icons.slice(0, 2)).toEqual(["icon0", "still"]);
  expect(screens[1].buttons[0]).toBe("t.a0 · §6§ladmin_state_active§r\n§8t.ch");
  expect(screens[3].body).toBe("search_found(45) · search_page(3,3)");
  expect(screens[3].buttons).toHaveLength(7);
  expect(screens[6]).toMatchObject({ title: "t.a0", buttons: ["search_view"], back: "admin_back" });
  expect(screens[6].body).toContain("d.a0\n\nsearch_conditions\n- tzgq.detail.x0.condition.0§r  0/3");
  expect(screens).toHaveLength(9);
  expect(choose).toHaveBeenCalledExactlyOnceWith(campaign, campaign.questsById.get("a0"));
});

it("keeps the words when searching again, and does not offer the book for a closed chapter", async () => {
  const campaign = book([{ id: "a0" }, { id: "b", chapterId: "two" }], [{ id: "ch" }, { id: "two", requires: { quests: ["a0"], mode: "all" } }]);
  const { run, screens, choose } = forms(campaign, texts({ b: ["bread", ""] }), [["bread", 0, 3], "t.b", "search_before t.a0", "back", "back", "search_again", undefined]);
  await run();
  expect(screens[2]).toMatchObject({ buttons: ["search_before t.a0\n§6§ladmin_state_active§r"], icons: ["icon0"], back: "admin_back" });
  expect(screens[2].body).toContain("§r · §cadmin_state_locked§r");
  expect([screens[3].title, screens[4].title]).toEqual(["t.a0", "t.b"]);
  expect(screens[2].body).toContain("search_needs_all\n- t.a0\n\nsearch_chapter_closed");
  expect(screens[6]).toEqual({ ask: "bread", chosen: [0, 3], chapters: ["search_every_chapter", "t.ch · 0/1"] });
  expect(choose).not.toHaveBeenCalled();
});

it("lists the quests of one open chapter, and opens a quest that comes before", async () => {
  const campaign = book([{ id: "a0" }, { id: "b", chapterId: "two" }, { id: "c", chapterId: "two", deps: ["b"] }, { id: "d", chapterId: "three" }],
    [{ id: "ch" }, { id: "two" }, { id: "three", requires: { quests: ["c"], mode: "all" } }]);
  const { run, screens, choose, save } = forms(campaign, texts({}), [["", 2, 0], "search_again", ["", 2, 0], "t.c", "search_before t.b", "search_view"]);
  save(campaign, "a0", true);
  await run();
  expect(screens[0].chapters).toEqual(["search_every_chapter", "t.ch · 1/1", "t.two · 0/2"]);
  expect(screens[1]).toMatchObject({ body: "t.two\nsearch_found(2)", buttons: ["t.b · §6§ladmin_state_active§r\n§8t.two", "t.c · §cadmin_state_locked§r\n§8t.two", "search_again"] });
  expect(screens[2].chosen).toEqual([2, 0]);
  expect(choose).toHaveBeenCalledExactlyOnceWith(campaign, campaign.questsById.get("b"));
});

function use(open: (player: Any, campaigns: unknown, choose: (...args: any[]) => void) => Promise<void> = async () => {}) {
  const timers: { at: number; run: () => void }[] = [];
  const system: Any = { currentTick: 100, runTimeout: (run: () => void, ticks: number) => timers.push({ at: system.currentTick + ticks, run }) };
  const pass = (ticks: number) => { system.currentTick += ticks; for (const timer of timers.splice(0)) if (timer.at <= system.currentTick) timer.run(); else timers.push(timer); };
  const openSearchForm = vi.fn(open);
  const pin = { at: -Infinity };
  const { ui } = loadRuntime<Any>("ui/session.js", ["ui"], {});
  const api = loadRuntime<Any>("ui/bookUse.js", ["aimedQuest", "takeAimedQuest", "openSearch", "useWhileSneaking", "tellBookUse", "bookHeld", "bookPutAway"], {
    system, campaigns: new Map(), openSearchForm, lastPinMessage: () => pin.at, ui });
  const properties = new Map<string, unknown>();
  class Book extends ItemStack { lore: any[] = []; getRawLore() { return this.lore; } setLore(lore: any[]) { this.lore = lore; } }
  const bag = { ...mockContainer(9) };
  bag.setItem(2, new Book("tzgq:quest_book", 1));
  const setActionBar = vi.fn();
  const player: Any = { id: "p", isValid: true, isSneaking: false, selectedSlotIndex: 2, sendMessage: vi.fn(), onScreenDisplay: { setActionBar },
    getDynamicProperty: (key: string) => properties.get(key), setDynamicProperty: (key: string, value: unknown) => properties.set(key, value) };
  const said = () => player.sendMessage.mock.calls.map(([message]: Any[]) => (message.rawtext?.[1] ?? message).translate.replace("tzgq.ui.", ""));
  const bar = () => setActionBar.mock.calls.map(([message]) => message.translate.replace("tzgq.ui.", ""));
  return { api, system, pass, openSearchForm, pin, player, bag, said, bar };
}
const quest = [{ id: "book" }, { id: "a", titleKey: "t.a" }];

it("explains the book once, in three lines, after the player has loaded", () => {
  const { api, pass, player, said, bag } = use();
  api.tellBookUse(player, "bag");
  api.bookHeld(player, bag, false);
  expect(said()).toEqual([]);
  pass(60);
  expect(said()).toEqual(["book_given_bag", "book_how_open", "book_how_search"]);
  expect(player.sendMessage.mock.calls.map(([message]: Any[]) => message.rawtext[0].text)).toEqual(["[BTB] ", "[BTB] ", "[BTB] "]);
  expect(player.sendMessage.mock.calls[0][0].rawtext[1].with).toEqual({ rawtext: [{ translate: "tzgq.ui.book" }] });
  api.bookHeld(player, bag, false);
  api.tellBookUse(player);
  pass(60);
  expect(said()).toHaveLength(3);
  const other = use();
  other.api.bookHeld(other.player, other.bag, false);
  other.pass(60);
  expect(other.said()[0]).toBe("book_how");
});

it("adds the line to the item without losing the book", () => {
  const { api, player, bag } = use();
  api.bookHeld(player, bag, false);
  expect(bag.getItem(2)).toMatchObject({ typeId: "tzgq:quest_book", lore: [{ translate: "tzgq.ui.book_lore" }] });
  const setItem = vi.spyOn(bag, "setItem");
  api.bookPutAway("p");
  api.bookHeld(player, bag, false);
  expect(setItem).not.toHaveBeenCalled();
});

it("hints while sneaking, and gives way to pinned progress", () => {
  const { api, system, pin, player, bag, bar } = use();
  api.bookHeld(player, bag, false);
  expect(bar()).toEqual([]);
  player.isSneaking = true;
  pin.at = system.currentTick - 10;
  api.bookHeld(player, bag, false);
  expect(bar()).toEqual([]);
  system.currentTick += 60;
  api.bookHeld(player, bag, false);
  api.bookHeld(player, bag, false);
  expect(bar()).toEqual(["book_sneak"]);
  system.currentTick += 30;
  api.bookHeld(player, bag, true);
  expect(bar()).toHaveLength(1);
});

it("opens one search at a time and remembers the chosen quest for a minute", async () => {
  let finish = () => {};
  const { api, system, pass, openSearchForm, player, bag, said, bar } = use((_player, _campaigns, choose) => new Promise(resolve => { finish = () => { choose(...quest); resolve(); }; }));
  api.useWhileSneaking(player);
  api.useWhileSneaking(player);
  expect(openSearchForm).toHaveBeenCalledOnce();
  finish();
  await new Promise(resolve => setTimeout(resolve));
  api.bookHeld(player, bag, false);
  expect(bar()).toEqual(["book_aimed"]);
  // Using the book again opens it instead. If the game refuses while sneaking, say so and keep the quest.
  player.isSneaking = true;
  api.useWhileSneaking(player);
  api.useWhileSneaking(player);
  pass(10);
  expect(openSearchForm).toHaveBeenCalledOnce();
  expect(said()).toEqual(["book_stand"]);
  expect(api.takeAimedQuest("p")).toMatchObject({ campaign: "book", quest: "a" });
  expect(api.aimedQuest("p")).toBeUndefined();
  api.openSearch(player);
  finish();
  system.currentTick += 1201;
  expect(api.aimedQuest("p")).toBeUndefined();
});

it("forgets the chosen quest when the book is put away, but not before it was taken out", async () => {
  const { api, player, bag } = use(async (_player, _campaigns, choose) => choose(...quest));
  api.openSearch(player);
  api.bookPutAway("p");
  expect(api.aimedQuest("p")).toBeDefined();
  api.bookHeld(player, bag, false);
  api.bookPutAway("p");
  expect(api.aimedQuest("p")).toBeUndefined();
});
