import { expect, it, vi } from "vitest";
import { ItemStack, loadRuntime, mockContainer } from "./chest-harness";

type Preference = {
  version: number; campaign: string; chapter?: string; page?: string; pages?: Record<string, string>;
  recent?: Omit<Preference, "version" | "recent">[];
};

function setup(initial: Preference | string, options: { failWrite?: boolean } = {}) {
  const { key, read, write } = loadRuntime<{
    key: (...parts: string[]) => string;
    read: (...args: unknown[]) => unknown;
    write: (...args: unknown[]) => void;
  }>("progress/store.js", ["key", "read", "write"], { world: {} });
  const name = key("book", "chest");
  const props = new Map([[name, typeof initial === "string" ? initial : JSON.stringify(initial)]]);
  const player = {
    id: "player", isValid: true,
    getComponent: () => undefined,
    getDynamicProperty: (property: string) => props.get(property),
    setDynamicProperty: (property: string, value: string) => {
      if (options.failWrite) throw Error("Cannot save player data");
      props.set(property, value);
    },
  };
  const chapter = (id: string) => ({ id, pages: [{ id: "first" }, { id: "second" }] });
  const campaigns = new Map(["trail", "other", "third", "fourth", "fifth"].map(id => [id, { id, chapters: [chapter("intro"), chapter("travel")] }]));
  const layouts = Object.fromEntries([...campaigns].map(([id, campaign]) => [id,
    Object.fromEntries(campaign.chapters.map(chapter => [chapter.id, { first: {}, second: {} }])),
  ]));
  type Current = { campaign: { id: string }; chapter: { id: string }; page: { id: string } };
  const choices = [...campaigns.keys()].map(id => ({ action: { kind: "modal_campaign", id } }));
  const runtime = loadRuntime<{
    selectPage: (player: unknown) => Current;
    populate: (view: unknown) => void;
    activate: (view: unknown, action: { kind: string; id?: string }) => void | Promise<void>;
    pollModal: (view: unknown) => void;
  }>("ui/chest.js", ["selectPage", "populate", "activate", "pollModal"], {
    ItemStack, campaigns, layouts, key, read, write, scopeFor: () => ({ id: "scope", revision: 0 }),
    chestSlots: () => [{ text: "page:test" }], inspect: vi.fn(), stateFor: vi.fn(), dependencyState: vi.fn(),
    bookModals: [{ tag: "|modal:campaign|", rows: choices, footer: [] }], modalStart: 100,
  });
  const openView = () => ({ ...runtime.selectPage(player), player, container: mockContainer(10), slots: [] });
  return {
    ...runtime, openView, player,
    readPreference: () => JSON.parse(props.get(name)!) as Preference,
    switchCampaign: async (id: string) => {
      const view = openView();
      await runtime.activate(view, { kind: "back" });
      view.container.setItem(100 + choices.findIndex(entry => entry.action.id === id));
      runtime.pollModal(view);
      expect(view.campaign.id).toBe(id);
    },
    readWithDefaultVersions: () => read(player, name, {}),
  };
}

it("migrates v1 and remembers each chapter after next, previous and reopen", () => {
  const runtime = setup({ version: 1, campaign: "trail", chapter: "intro", page: "second" });
  const view = runtime.openView();
  expect(view.page.id).toBe("second");
  runtime.populate(view);
  expect(runtime.readPreference()).toMatchObject({ version: 2, pages: { intro: "second" } });

  runtime.activate(view, { kind: "chapter", id: "travel" });
  expect(view.page.id).toBe("first");
  runtime.activate(view, { kind: "next" });
  expect(runtime.readPreference().pages).toEqual({ intro: "second", travel: "second" });

  runtime.activate(view, { kind: "chapter", id: "intro" });
  expect(view.page.id).toBe("second");
  runtime.activate(view, { kind: "prev" });
  expect(runtime.readPreference().pages).toEqual({ intro: "first", travel: "second" });
  runtime.activate(view, { kind: "chapter", id: "travel" });
  expect(runtime.openView()).toMatchObject({ chapter: { id: "travel" }, page: { id: "second" } });
  expect(() => runtime.readWithDefaultVersions()).toThrow(/invalid version/);
});

it("falls back to the first page if the remembered page has been removed", () => {
  const runtime = setup({ version: 2, campaign: "trail", chapter: "intro", pages: { intro: "removed", travel: "removed" } });
  const view = runtime.openView();
  expect(view.page.id).toBe("first");
  runtime.activate(view, { kind: "chapter", id: "travel" });
  expect(view.page.id).toBe("first");
  expect(runtime.readPreference().pages?.travel).toBe("first");
});

it("keeps same-named chapters independent when switching campaigns", async () => {
  const runtime = setup({ version: 2, campaign: "trail", chapter: "travel", pages: { travel: "second" } });
  await runtime.switchCampaign("other");
  expect(runtime.openView()).toMatchObject({ campaign: { id: "other" }, page: { id: "first" } });
  runtime.populate(runtime.openView());
  await runtime.switchCampaign("trail");
  expect(runtime.openView()).toMatchObject({ campaign: { id: "trail" }, chapter: { id: "travel" }, page: { id: "second" } });
});

it.each(["{invalid JSON", "x".repeat(8193)])("opens the default page after an unreadable save", raw => {
  const runtime = setup(raw);
  const view = runtime.openView();
  expect(view).toMatchObject({ chapter: { id: "intro" }, page: { id: "first" } });
  runtime.populate(view);
  expect(view.container.getItem(0)?.nameTag).toBe("page:test");
  expect(runtime.readPreference().pages).toEqual({ intro: "first" });
});

it("keeps navigating even when the game rejects preference writes", async () => {
  const runtime = setup("{broken", { failWrite: true });
  const view = runtime.openView();
  runtime.populate(view);
  runtime.activate(view, { kind: "next" });
  expect(view.page.id).toBe("second");
  expect(view.container.getItem(0)?.nameTag).toBe("page:test");
  await runtime.switchCampaign("other");
  expect(runtime.openView().page.id).toBe("first");
});

it("caps recent campaigns and bounds the data for a campaign with many saved chapters", async () => {
  const pages = Object.fromEntries(Array.from({ length: 90 }, (_, i) => [`chapter_${i}`.padEnd(32, "x"), "p".repeat(32)]));
  const runtime = setup({ version: 2, campaign: "trail", chapter: "travel", pages: { ...pages, travel: "second" } });
  runtime.populate(runtime.openView());
  expect(Object.keys(runtime.readPreference().pages!)).toHaveLength(24);
  expect(runtime.readPreference().pages?.travel).toBe("second");
  for (const id of ["other", "third", "fourth", "fifth"]) await runtime.switchCampaign(id);
  const saved = runtime.readPreference();
  expect(saved.recent?.map(entry => entry.campaign)).toEqual(["fourth", "third", "other"]);
  expect(Buffer.byteLength(JSON.stringify(saved))).toBeLessThan(8192);
});
